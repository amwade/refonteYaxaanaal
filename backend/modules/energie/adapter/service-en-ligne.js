'use strict';
// Compteurs Wi-Fi réglés avec l'application Smart Life ou Tuya, lus par le service en ligne de leur fabricant : ni boîtier ni passerelle sur
// le site. Lecture seule. Le compteur envoie ses mesures quand elles changent, toutes les 5 à 10 min en général, et le service les garde :
// la plateforme relit ces envois datés au lieu d'interroger le compteur (service/compteur-differe.js).
// Documentation du service, lue le 26 déc. 2026 :
//   signature   https://developer.tuya.com/en/docs/iot/new-singnature?id=Kbw0q34cs2e5g
//   mesures     https://developer.tuya.com/en/docs/cloud/116cc8bf6f?id=Kcp2kwfrpe719
//   historique  https://developer.tuya.com/en/docs/cloud/f06dc21023?id=Kcp2l1a9zj0i3
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const { derived, plausible } = require('./cle-locale');

const PROTOCOL = 'service-en-ligne';
// Seules adresses contactées : le centre se choisit dans cette liste, jamais par une adresse saisie
const CENTRES = {
  'us-ouest': ["Amérique de l'Ouest (Western America)", 'openapi.tuyaus.com'],
  'us-est': ["Amérique de l'Est (Eastern America)", 'openapi-ueaz.tuyaus.com'],
  'eu-centre': ['Europe centrale (Central Europe)', 'openapi.tuyaeu.com'],
  'eu-ouest': ["Europe de l'Ouest (Western Europe)", 'openapi-weaz.tuyaeu.com']
};
const TIMEOUT_MS = 15000, MAX_BYTES = 2e6, PAGE = 100, MAX_PAGES = 80;
const PAUSE_MS = 5 * 60000, LONG_PAUSE_MS = 60 * 60000; // après un refus : redemander plus tôt ne ferait qu'user le quota
const VIDE = crypto.createHash('sha256').update('').digest('hex');
// Mesures lues : [clé, diviseur]. L'énergie est un ajout depuis l'envoi précédent, en Wh, pas un cumul
const CODES = { cur_voltage: ['v', 10], cur_current: ['a', 1000], cur_power: ['w', 10], add_ele: ['e', 1] };

const RENOUVELER = 'dans le projet du compteur, sur le site de développement de son fabricant';
// Refus du service : [message, attente avant un nouvel essai]
const REFUS = {
  1004: ["Access Secret refusé : il est faux, ou d'un autre projet", PAUSE_MS],
  1005: ['Access ID inconnu dans ce centre de données', PAUSE_MS],
  1013: ["L'heure de la plateforme est fausse : le service refuse ses demandes", PAUSE_MS],
  1106: ["Ce projet n'a pas accès à cet appareil : Device ID faux, ou application mobile non reliée au projet", PAUSE_MS],
  1114: ['Le projet limite les adresses autorisées : retirer cette liste, ou y ajouter celle de la plateforme', PAUSE_MS],
  2007: ["Appel refusé : la plateforme est dans une autre région que ce centre de données", LONG_PAUSE_MS],
  2009: ['Appareil inconnu dans ce centre de données', PAUSE_MS],
  28841001: [`Aucun abonnement au service en ligne : l'activer ${RENOUVELER} (Cloud, My Services, IoT Core)`, LONG_PAUSE_MS],
  28841002: [`L'abonnement d'essai au service en ligne est terminé : le prolonger ${RENOUVELER} (Cloud, My Services)`, LONG_PAUSE_MS],
  28841004: ["Le nombre d'appels gratuits du mois est épuisé : la lecture reprendra au renouvellement du quota", LONG_PAUSE_MS],
  28841101: ["Le projet n'est pas abonné à la lecture des appareils (Service API, IoT Core)", LONG_PAUSE_MS],
  28841102: ["L'abonnement du projet à la lecture des appareils est terminé (Service API, IoT Core)", LONG_PAUSE_MS],
  28841105: ["Le projet n'est pas autorisé à lire les appareils (Service API, Go to Authorize, IoT Core)", LONG_PAUSE_MS],
  28841106: ["Le projet n'est pas autorisé à lire les appareils (Service API, Go to Authorize, IoT Core)", LONG_PAUSE_MS]
};
const JETON_PERDU = [1010, 1011];
const enMs = (t) => (Number(t) < 1e12 ? Number(t) * 1000 : Number(t)); // certaines réponses sont en secondes
const nombre = (x) => (x !== null && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null);

function signer({ id, secret, jeton = '', t, nonce = '', entetes = [], url }) {
  const texte = ['GET', VIDE, entetes.map(([k, v]) => `${k}:${v}\n`).join(''), url].join('\n');
  return crypto.createHmac('sha256', secret).update(id + jeton + t + nonce + texte).digest('hex').toUpperCase();
}
const adresse = (chemin, q = {}) => { const c = Object.keys(q).sort(); return chemin + (c.length ? `?${c.map((k) => `${k}=${q[k]}`).join('&')}` : ''); };

// Le message du service peut citer sa marque ou une adresse : seul son code est repris, sauf pour un refus inconnu
function refus(r) {
  const [texte, pauseMs] = REFUS[r.code] || [`Refus du service en ligne : ${String(r.msg || 'sans raison').replace(/tuya|smart ?life/gi, '').replace(/\d{1,3}(\.\d{1,3}){3}/g, '').trim().slice(0, 100)}`, PAUSE_MS];
  return Object.assign(new Error(`${texte} (code ${r.code})`), { code: r.code, refused: true, pauseMs });
}

class Service {
  // connexion : port local d'un passage vers le service (outil d'essai) ; YAX_SERVICE_COMPTEUR_API : faux service, essais seulement
  constructor({ id, secret, hote, connexion = null, timeoutMs = TIMEOUT_MS }) { Object.assign(this, { id, secret, hote, connexion, timeoutMs, jeton: '', fin: 0, appels: 0 }); }

  demander(url, headers) {
    const essai = process.env.YAX_SERVICE_COMPTEUR_API ? new URL(process.env.YAX_SERVICE_COMPTEUR_API) : null, c = this.connexion;
    const vers = essai ? { host: essai.hostname, port: essai.port } : { host: c ? '127.0.0.1' : this.hote, port: c || 443, servername: this.hote };
    this.appels++;
    return new Promise((ok, ko) => {
      const d = (essai?.protocol === 'http:' ? http : https).request({ ...vers, path: url, headers: { ...headers, host: this.hote }, timeout: this.timeoutMs }, (res) => {
        let s = '';
        res.setEncoding('utf8');
        res.on('data', (x) => { s += x; if (s.length > MAX_BYTES) d.destroy(new Error('réponse trop longue')); });
        res.on('end', () => { try { ok(JSON.parse(s)); } catch { ko(new Error(`réponse illisible (code ${res.statusCode})`)); } });
      });
      d.on('timeout', () => d.destroy(new Error(`pas de réponse en ${this.timeoutMs / 1000} s`)));
      d.on('error', (e) => ko(new Error({ ENOTFOUND: 'adresse introuvable, vérifier la connexion à Internet', ECONNREFUSED: 'connexion refusée', ECONNRESET: 'connexion coupée', EHOSTUNREACH: 'injoignable', ENETUNREACH: 'pas de connexion à Internet', ETIMEDOUT: 'délai dépassé' }[e.code] || e.message)));
      d.end();
    });
  }

  async appeler(chemin, q, jeton = '') {
    const url = adresse(chemin, q), t = String(Date.now()), nonce = crypto.randomUUID();
    let r;
    try {
      r = await this.demander(url, { client_id: this.id, sign: signer({ id: this.id, secret: this.secret, jeton, t, nonce, url }), sign_method: 'HMAC-SHA256', t, nonce, ...(jeton ? { access_token: jeton } : {}) });
    } catch (e) { throw new Error(`Service en ligne du compteur : ${e.message}`); }
    if (!r?.success) throw refus(r || {});
    return r.result || {};
  }

  // Jeton d'accès, valable environ 2 h, gardé en mémoire seulement
  async ouvrir() {
    const r = await this.appeler('/v1.0/token', { grant_type: 1 });
    this.jeton = String(r.access_token || '');
    this.fin = Date.now() + (Number(r.expire_time) || 0) * 1000 - 60000;
  }

  async lire(chemin, q) {
    if (!this.jeton || Date.now() >= this.fin) await this.ouvrir();
    try { return await this.appeler(chemin, q, this.jeton); } catch (e) {
      if (!JETON_PERDU.includes(e.code)) throw e;
      await this.ouvrir(); // jeton remplacé entre-temps : un seul nouvel essai
      return this.appeler(chemin, q, this.jeton);
    }
  }

  fiche(app) { return this.lire(`/v2.0/cloud/thing/${app}`); }
  async valeurs(app) { return (await this.lire(`/v2.0/cloud/thing/${app}/shadow/properties`)).properties || []; }
  // Envois gardés entre deux dates (ms), les plus récents d'abord ; complet : faux si la limite de pages est atteinte
  async envois(app, codes, de, a, pages = MAX_PAGES) {
    const out = [];
    let cle = '';
    for (let i = 0; i < pages; i++) {
      const r = await this.lire(`/v2.0/cloud/thing/${app}/report-logs`, { codes: codes.join(','), start_time: de, end_time: a, size: PAGE, ...(cle ? { last_row_key: encodeURIComponent(cle) } : {}) });
      const l = r.logs || r.list || [];
      out.push(...l.map((x) => ({ ts: enMs(x.event_time), code: x.code, x: nombre(x.value) })));
      if (!r.has_more || !l.length || !r.last_row_key) return { out, complet: true };
      cle = r.last_row_key;
    }
    return { out, complet: false };
  }
}

// État d'un compteur monophasé, sous la forme lue par service/compteurs.js. Puissance apparente et facteur de puissance : calculés
function etat({ v = null, a = null, w = null }) {
  const m = { v, a, w }, c = plausible(m) ? derived(m) : null;
  return { 'em1:0': { voltage: v, current: a, act_power: w, aprt_power: c?.va ?? null, pf: c?.pf ?? null, freq: null, ...(c ? { calculated: c.calculated } : {}) } };
}

class OnlineClient {
  constructor({ centre, accessId, secret, deviceId }) {
    this.delayed = true; // mesures datées et relues après coup : voir Meters.follow()
    this.deviceId = deviceId;
    this.service = new Service({ id: accessId, secret, hote: CENTRES[centre]?.[1] });
  }

  // Dernières valeurs connues du service : essai d'un compteur qu'on ajoute
  async call(method) {
    if (method === 'Shelly.GetDeviceInfo') return { id: this.deviceId, app: null };
    if (method !== 'Shelly.GetStatus') throw new Error('Ce compteur se lit seulement : il ne reçoit aucune commande');
    const l = await this.service.valeurs(this.deviceId), m = {};
    for (const p of l) if (CODES[p.code] && nombre(p.value) !== null) m[CODES[p.code][0]] = nombre(p.value) / CODES[p.code][1];
    if (!plausible({ v: m.v ?? null, a: m.a ?? null, w: m.w ?? null }) || !l.some((p) => p.code === 'add_ele')) {
      throw Object.assign(new Error(`Le service répond, mais ne donne pas les mesures d'un compteur monophasé. Mesures reçues : ${l.map((p) => p.code).join(', ').slice(0, 400) || 'aucune'}`), { unknown: true });
    }
    return etat(m);
  }

  status(m) { return etat(m); }
  async online() { return Boolean((await this.service.fiche(this.deviceId)).is_online); }

  // Mesures envoyées par le compteur sur [from, to], dans l'ordre : { ts, k: 'v' | 'a' | 'w' | 'e', x }
  async sent(from, to) {
    const { out } = await this.service.envois(this.deviceId, Object.keys(CODES), from, to);
    return out.filter((x) => CODES[x.code] && x.x !== null && x.x >= (x.code === 'cur_power' ? -Infinity : 0) && x.ts >= from && x.ts <= to)
      .map((x) => ({ ts: x.ts, k: CODES[x.code][0], x: x.x / CODES[x.code][1] })).sort((p, q) => p.ts - q.ts);
  }
}

module.exports = { PROTOCOL, CENTRES, CODES, Service, OnlineClient, etat, signer, adresse, enMs };

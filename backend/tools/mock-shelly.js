// Simulateur de Shelly Gen3 — pour tester la plateforme sans l'appareil réel.
// Usage : node tools/mock-shelly.js [port] [motDePasse] [profil]
//   profils : clim (1PM, par défaut) · lampe (1PM) · 2pm (Shelly 2PM : relais 1 = lampe, relais 2 = climatiseur)
//             relais (1 Gen3 : relais sans mesure) · pm (Shelly PM Mini : mesure seule, sans relais) · 3em (compteur triphasé) · em1 (Pro EM : compteur monophasé)
//             dimmer (variateur) · cover (2PM Gen3 en mode volet ; MOCK_CALIBRE=0 : non calibré, MOCK_COURSE : durée de la course en s)
//   /sim/mural?on=1|0 : interrupteur mural · /sim/cover?calibre=1|0
// Puis dans config.json : "host": "127.0.0.1:<port>"
// Compteurs (3em, em1, et pm s'il sert de compteur), champs de la documentation du fabricant :
//   /sim/meter?kw=X         puissance fixée à X kW (négative : énergie réinjectée dans le réseau)
//   /sim/meter?addKwh=X     X kWh de plus au compteur cumulé · /sim/meter?addRetKwh=X : de plus à l'énergie réinjectée
//   /sim/meter?ret=0|1      le module donne ou non l'énergie réinjectée
// Essais du courant (sans mot de passe, sur l'adresse du simulateur) :
//   /sim/power?off=N      coupure de N s : plus aucune réponse, puis redémarrage (uptime à zéro, relais selon initial_state)
//   /sim/power?off=N&net=1  panne du réseau de N s : plus de réponse, sans redémarrage
//   /sim/voltage?v=X      tension fixée à X V (v=0 : retour à 228-232 V)
//   /sim/input?id=N&state=1|0  contact sec de l'entrée N (groupe électrogène)
// Raccordement par Internet (WebSocket sortant, comme Ws.SetConfig d'un vrai module) :
//   MOCK_LIEN=wss://127.0.0.1:3444/m/<jeton>  MOCK_LIEN_CA=<autorité de la passerelle, PEM ou DER>
//   le simulateur se connecte, envoie son état complet, répond aux demandes RPC et se reconnecte après une coupure
//   (/sim/power coupe aussi la liaison).
// Outil de raccordement (tools/raccordement.js) : Ws.GetConfig|SetConfig|GetStatus, Shelly.PutUserCA, Shelly.SetAuth,
//   Shelly.Reboot (3 s sans réponse, puis le réglage Ws écrit prend effet), Mqtt.GetConfig ; POST /rpc (trame JSON-RPC).
//   MOCK_MQTT_CA=1 : MQTT déjà réglé avec l'autorité déposée (user_ca.pem), que l'outil ne doit pas remplacer.
// Capteurs Bluetooth relayés (profil lampe, ou MOCK_BLU=1 ; MOCK_BLU=0 : aucun), lus par Shelly.GetComponents comme sur un
// 1PM Gen3 en 1.3.3 (pages de 9 composants, noms des mesures avec des codes \u00e9) :
//   /sim/blu?motion=1|0   mouvement vu ou fini      /sim/blu?temp=31.5      température
//   /sim/blu?hum=75       humidité (fixée)          /sim/blu?lux=300        luminosité (fixée)
//   /sim/blu?battery=12   pile des deux capteurs    /sim/blu?silent=ht|motion|none   capteur qui n'envoie plus rien
//   /sim/blu?remove=ht|motion|none                  capteur retiré du module

const http = require('http');
const crypto = require('crypto');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const port = Number(process.argv[2]) || 8081;
const password = process.argv[3] || '';
const profile = process.argv[4] || 'clim';
const PROFILES = {
  clim: { app: 'S1PMG3', model: 'S3SW-001P16EU', comp: 'switch', loads: ['clim'] },
  lampe: { app: 'S1PMG3', model: 'S3SW-001P16EU', comp: 'switch', loads: ['lampe'] },
  '2pm': { app: 'S2PMG3', model: 'S3SW-002P16EU', comp: 'switch', loads: ['lampe', 'clim'] },
  pm: { app: 'MiniPMG3', model: 'S3PM-001PCEU16', comp: 'pm1', loads: ['clim'] },
  // Relais qui ne mesure rien (1 Gen3) : refusé comme compteur monophasé
  relais: { app: 'S1G3', model: 'S3SW-001X16EU', comp: 'switch', loads: ['lampe'], sansMesure: true },
  // Compteur triphasé (compteur général d'un site) : /sim/meter?kw=X fixe la puissance appelée
  '3em': { app: 'Pro3EM', model: 'SPEM-003CEBEU', comp: 'em', loads: [] },
  // Compteur monophasé (Pro EM : deux pinces et un relais qui ne mesure rien) : /sim/meter règle la première pince
  em1: { app: 'ProEM', model: 'SPEM-002CEBEU50', comp: 'em1', loads: [] },
  // Variateur (light:0) et volet (cover:0, module à deux relais réglé en mode volet)
  dimmer: { app: 'Dimmer0110VPMG3', model: 'S3DM-0010WW', comp: 'light', loads: ['variateur'] },
  cover: { app: 'S2PMG3', model: 'S3SW-002P16EU', comp: 'cover', loads: [] }
};
const P = PROFILES[profile] || PROFILES.clim;
const realm = `${P.app.toLowerCase()}-simulateur-${port}`;
let authHa1 = password ? sha256(`admin:${realm}:${password}`) : null; // Shelly.SetAuth peut le changer
const MAC = `AABBCC${port.toString(16).toUpperCase().padStart(6, '0')}`; // une adresse MAC par simulateur
const nonces = new Set();
let bootTs = Date.now() - 3 * 86400000; // en service depuis 3 jours
let downUntil = 0, voltOverride = 0;
const inputOn = {}; // /sim/input?id=0&state=1 : contact sec d'une entrée
// /sim/slow?ms=N : relevé Shelly.GetStatus (HTTP) servi N ms après la demande, état lu au moment de répondre comme un
// module lent ; GET /sim/slow → { ms, pending } (relevés en attente). Sert à faire se chevaucher deux relevés.
let statusDelay = 0, statusPending = 0;
// Plannings du module (Schedule.*) : 20 au plus, 5 appels chacun (documentation du fabricant), gardés au redémarrage ;
// heure locale décalée de MOCK_UTC_OFFSET secondes ; /sim/clock?lost=1 : heure perdue (unixtime null), /sim/schedule?fire=<id>
// exécute un planning comme le ferait le module à son heure (source « loopback », relevée sur un vrai module le 11 déc. 2026)
const schedule = { rev: 0, next: 1, jobs: [] };
const UTC_OFFSET = Number(process.env.MOCK_UTC_OFFSET) || 0;
let clockLost = false;

// Un canal par relais (ou une seule mesure pour le PM Mini)
// ---------- Capteurs Bluetooth (composants BTHome) ----------
const BLU_ON = process.env.MOCK_BLU ? process.env.MOCK_BLU === '1' : profile === 'lampe';
const hex2 = (n) => (n & 255).toString(16).padStart(2, '0');
const BLU = {
  ht: { addr: `7c:c6:b6:00:${hex2(port >> 8)}:${hex2(port)}`, name: 'CRI Température et Humidité ', ts: 0, packet: 100, rssi: -73, battery: 100, temp: 26.2, hum: 37, silent: false, removed: false },
  motion: { addr: `0c:ae:5f:00:${hex2(port >> 8)}:${hex2(port)}`, name: 'Détecteur de mouvement', ts: 0, packet: 20, rssi: -66, battery: 100, lux: 96, motion: false, mts: 0, silent: false, removed: false }
};
const escName = (x) => x.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`); // comme le module : « Temp\u00e9rature »
function bluTick() {
  const now = Math.floor(Date.now() / 1000), ht = BLU.ht, mo = BLU.motion;
  // Température et humidité : un envoi par minute, valeurs qui varient un peu
  if (!ht.silent && now - ht.ts >= 60) {
    ht.ts = now; ht.packet = (ht.packet + 1) % 256;
    if (!ht.fixed) ht.temp = Math.round((25.5 + Math.sin(now / 1800) * 1.2 + (Math.random() - 0.5) * 0.2) * 10) / 10;
    if (!ht.humFixed) ht.hum = Math.round(37 + Math.sin(now / 2400) * 4);
  }
  // Mouvement : envoi à chaque changement, et toutes les 2 min tant qu'il y a du mouvement
  if (!mo.silent && mo.motion && now - mo.ts >= 120) { mo.ts = mo.mts = now; mo.packet = (mo.packet + 1) % 256; }
}
function bluComponents() {
  bluTick();
  const out = [];
  const dev = (id, d) => out.push({ key: `bthomedevice:${id}`, status: { id, rssi: d.rssi, battery: d.battery, packet_id: d.packet, last_updated_ts: d.ts },
    config: { id, addr: d.addr, name: d.name, key: null, meta: { ui: { view: 'regular' } } } });
  const sen = (id, d, obj, label, value, ts = d.ts) => out.push({ key: `bthomesensor:${id}`,
    status: value === undefined ? { id, last_updated_ts: 0 } : { id, value, last_updated_ts: ts },
    config: { id, addr: d.addr, name: escName(`${d.name} · ${label}`), obj_id: obj, idx: 0, meta: null } });
  const ht = BLU.ht, mo = BLU.motion;
  if (!ht.removed) dev(200, ht);
  if (!mo.removed) dev(201, mo);
  if (!ht.removed) { sen(200, ht, 46, 'humidité', ht.hum); sen(201, ht, 69, 'température', ht.temp); sen(202, ht, 1, 'batterie', ht.battery); sen(203, ht, 58, 'bouton'); }
  if (!mo.removed) { sen(204, mo, 33, 'mouvement', mo.motion, mo.mts); sen(205, mo, 58, 'bouton'); sen(206, mo, 5, 'luminosité', mo.lux); sen(207, mo, 1, 'batterie', mo.battery); }
  return out;
}

const channels = P.loads.map((load, i) => ({ load, output: true, source: 'init', timer: null, energyWh: 1520.4 + i * 80, last: Date.now(), initial: 'restore_last', brightness: 60 }));
// Volet : position de 0 (fermé) à 100 (ouvert), déplacement en COURSE_S secondes ; non calibré, il ne donne ni ne prend de position
const COURSE_S = Number(process.env.MOCK_COURSE) || 10;
const volet = { pos: 100, target: null, dir: null, last: Date.now(), wh: 12, calibre: process.env.MOCK_CALIBRE !== '0', source: 'init', state: 'open', lastDir: null };
function coverTick() {
  const now = Date.now(), s = (now - volet.last) / 1000; volet.last = now;
  if (!volet.dir) return;
  const end = volet.target ?? (volet.dir === 'open' ? 100 : 0), step = (s * 100) / COURSE_S;
  volet.wh += (150 * s) / 3600;
  volet.pos = volet.dir === 'open' ? Math.min(end, volet.pos + step) : Math.max(end, volet.pos - step);
  if (volet.pos === end) { volet.dir = null; volet.state = end === 100 ? 'open' : end === 0 ? 'closed' : 'stopped'; }
}
function coverMove(target, via) {
  coverTick();
  volet.source = via; volet.target = target;
  if (Math.abs(target - volet.pos) < 0.01) { volet.dir = null; return; }
  volet.dir = volet.lastDir = target > volet.pos ? 'open' : 'close';
  volet.state = volet.dir === 'open' ? 'opening' : 'closing';
}
function coverStatus() {
  coverTick();
  const w = volet.dir ? 150 : 0;
  return { 'cover:0': { id: 0, source: volet.source, state: volet.state, apower: w, voltage: 230.1, current: w ? 0.68 : 0, pf: w ? 0.96 : 0, freq: 50, aenergy: { total: cent(volet.wh) },
    temperature: { tC: 40.1, tF: 104.2 }, pos_control: volet.calibre, last_direction: volet.lastDir, ...(volet.calibre ? { current_pos: Math.round(volet.pos), target_pos: volet.dir ? Math.round(volet.target) : null } : {}) } };
}
const INITIAL = ['off', 'on', 'restore_last', 'match_input'];
// fixed : puissance imposée (/sim/meter?kw=) à un module de mesure seule ; ret : le module compte-t-il l'énergie réinjectée ?
const meter = { kw: Number(process.env.MOCK_KW) || (P.comp === 'em1' ? 2.4 : 30), fixed: Boolean(process.env.MOCK_KW), wh: 125000, retWh: 0, ret: true, last: Date.now() };
const cent = (x) => Math.round(x * 100) / 100;
function meterStatus() {
  const now = Date.now(), wh = (meter.kw * 1000 * (now - meter.last)) / 3600000;
  if (wh >= 0) meter.wh += wh; else meter.retWh -= wh;
  meter.last = now;
  const w = meter.kw * 1000;
  if (P.comp === 'em1') {
    const one = (id, x) => ({ [`em1:${id}`]: { id, voltage: 230.2, current: cent(Math.abs(x) / 230.2 / 0.95), act_power: Math.round(x * 10) / 10, aprt_power: Math.round((Math.abs(x) / 0.95) * 10) / 10, pf: x ? 0.95 : 0, freq: 50.01, calibration: 'factory' } });
    const data = (id, a, b) => ({ [`em1data:${id}`]: { id, total_act_energy: cent(a), ...(meter.ret ? { total_act_ret_energy: cent(b) } : {}) } });
    return { ...one(0, w), ...data(0, meter.wh, meter.retWh), ...one(1, 0), ...data(1, 0, 0), 'switch:0': { id: 0, source: 'init', output: false, temperature: { tC: 38.4, tF: 101.1 } } };
  }
  const abs = Math.abs(w); // courants et puissances apparentes restent positifs quand l'énergie repart vers le réseau
  const em = { id: 0, total_act_power: Math.round(w * 10) / 10, total_aprt_power: Math.round((abs / 0.92) * 10) / 10, total_current: Math.round((abs / 228) * 100) / 100, n_current: Math.round(abs / 228 * 0.06 * 100) / 100 };
  for (const [p, part] of [['a', 0.36], ['b', 0.33], ['c', 0.31]]) {
    Object.assign(em, { [`${p}_voltage`]: 228.4, [`${p}_act_power`]: Math.round(w * part * 10) / 10, [`${p}_aprt_power`]: Math.round((abs * part / 0.92) * 10) / 10,
      [`${p}_pf`]: 0.92, [`${p}_freq`]: 50.01, [`${p}_current`]: Math.round(((abs * part) / 228) * 100) / 100 });
  }
  return { 'em:0': em, 'emdata:0': { id: 0, total_act: cent(meter.wh), ...(meter.ret ? { total_act_ret: cent(meter.retWh) } : {}) } };
}
// Retour du courant : le module redémarre, chaque relais prend son état de démarrage (initial_state)
function boot() {
  bootTs = Date.now();
  for (const ch of channels) {
    ch.output = ch.initial === 'on' ? true : ch.initial === 'restore_last' ? ch.output : false;
    ch.source = 'init'; ch.timer = null; ch.last = Date.now();
  }
  console.log(`Courant revenu : relais ${channels.map((c) => (c.output ? 'allumé' : 'éteint')).join(', ')}`);
}

function power(ch) {
  if (P.comp === 'pm1' && meter.fixed) return Math.round(meter.kw * 10000) / 10;
  if (!ch.output) return 0;
  if (ch.load === 'variateur') return Math.round(ch.brightness * 4) / 10; // 40 W à pleine intensité
  if (ch.load === 'lampe') return Math.round((9 + Math.random() * 0.6) * 10) / 10; // ampoule LED ~9 W
  const h = new Date().getHours();
  const base = h >= 8 && h <= 18 ? 950 : 180; // climatiseur : compresseur en journée
  return Math.round((base + (Math.random() - 0.5) * 120) * 10) / 10;
}

function tick(ch) {
  const now = Date.now();
  if (ch.timer && now / 1000 >= ch.timer.start + ch.timer.duration) { ch.output = !ch.output; ch.source = 'timer'; ch.timer = null; }
  const p = power(ch), wh = (p * (now - ch.last)) / 3600000;
  if (wh >= 0) ch.energyWh += wh; else ch.retWh = (ch.retWh || 0) - wh;
  ch.last = now;
  return p;
}

function authorized(req) {
  if (!authHa1) return true;
  const h = req.headers.authorization || '';
  if (!h.startsWith('Digest ')) return false;
  const p = {};
  h.replace(/(\w+)=("([^"]*)"|[^,\s]+)/g, (_, k, v, q) => { p[k] = q !== undefined ? q : v; });
  if (!nonces.has(p.nonce)) return false;
  const ha1 = authHa1;
  const ha2 = sha256(`${req.method}:${p.uri}`);
  return p.response === sha256(`${ha1}:${p.nonce}:${p.nc}:${p.cnonce}:${p.qop}:${ha2}`);
}

// Une demande RPC, en HTTP (/rpc/<Méthode>?…) ou par la liaison sortante ; q.get(nom) comme URLSearchParams.
// via : source notée par le relais pour une commande (HTTP_in en HTTP sur le réseau local ; WSS_out par la liaison
// sortante, valeur relevée sur un vrai module le 11 déc. 2026).
function rpc(method, q, via) {
  const ok = (result) => ({ result }), err = (code, message) => ({ error: { code, message } });
  let changed = false;
  const r = (() => {
    // Canal visé par Switch.Set / Switch.Toggle (?id=n)
    const target = (comp = 'switch') => {
      const ch = channels[Number(q.get('id')) || 0];
      return P.comp === comp ? ch : null;
    };

    switch (method) {
      case 'Shelly.GetDeviceInfo':
        return ok({ name: null, id: realm, mac: MAC, slot: 0, model: P.model, gen: 3,
          fw_id: '20250101-000000/1.5.0-sim', ver: '1.5.0', app: P.app, auth_en: Boolean(authHa1), auth_domain: authHa1 ? realm : null });
      case 'Shelly.GetStatus': {
        const out = {};
        channels.forEach((ch, id) => {
          const p = tick(ch);
          const v = voltOverride ? Math.round((voltOverride + (Math.random() - 0.5)) * 10) / 10 : Math.round((228 + Math.random() * 4) * 10) / 10;
          const mesure = { id, apower: p, voltage: v, freq: 50, current: Math.round((Math.abs(p) / v) * 1000) / 1000, pf: ch.output ? 0.92 : 0,
            aenergy: { total: Math.round(ch.energyWh * 1000) / 1000, by_minute: [0, 0, 0], minute_ts: Math.floor(Date.now() / 1000) },
            ...(meter.ret ? { ret_aenergy: { total: Math.round((ch.retWh || 0) * 1000) / 1000, by_minute: [0, 0, 0], minute_ts: Math.floor(Date.now() / 1000) } } : {}) };
          if (P.comp === 'switch') {
            out[`switch:${id}`] = { ...(P.sansMesure ? { id } : mesure), source: ch.source, output: ch.output, temperature: { tC: 41.2, tF: 106.2 },
              ...(ch.timer ? { timer_started_at: ch.timer.start, timer_duration: ch.timer.duration } : {}) };
            out[`input:${id}`] = { id, state: Boolean(inputOn[id]) };
          } else if (P.comp === 'light') {
            const { freq, pf, ret_aenergy: _ret, ...reste } = mesure;
            out[`light:${id}`] = { ...reste, source: ch.source, output: ch.output, brightness: ch.brightness, temperature: { tC: 44.3, tF: 111.7 },
              ...(ch.timer ? { timer_started_at: ch.timer.start, timer_duration: ch.timer.duration } : {}) };
          } else out[`pm1:${id}`] = { ...mesure, aprtpower: Math.round((Math.abs(p) / 0.92) * 10) / 10 };
        });
        if (P.comp === 'em' || P.comp === 'em1') Object.assign(out, meterStatus());
        if (P.comp === 'cover') Object.assign(out, coverStatus());
        return ok({ ...out, wifi: { sta_ip: '127.0.0.1', status: 'got ip', ssid: 'EPT', rssi: -58 },
          sys: { uptime: Math.floor((Date.now() - bootTs) / 1000), available_updates: {}, ...clockNow(), schedule_rev: schedule.rev, utc_offset: UTC_OFFSET },
          ws: { connected: Boolean(lienWs) } });
      }
      case 'Shelly.GetComponents': {
        // Composants ajoutés (dynamic_only) : capteurs Bluetooth ; pages de 9, comme le 1PM Gen3 en 1.3.3
        const only = q.get('dynamic_only') === 'true';
        let inc = [];
        try { inc = JSON.parse(q.get('include') || '[]'); } catch { return err(-103, 'Invalid argument include'); }
        const all = [...(only ? [] : []), ...(BLU_ON ? bluComponents() : [])];
        const offset = Math.max(0, Number(q.get('offset')) || 0);
        const page = all.slice(offset, offset + 9).map((c) => ({ key: c.key, ...(inc.includes('status') ? { status: c.status } : {}), ...(inc.includes('config') ? { config: c.config } : {}) }));
        return ok({ components: page, cfg_rev: 40, offset, total: all.length });
      }
      case 'Switch.Set': {
        const ch = target();
        if (!ch) return err(404, 'No handler for Switch.Set');
        tick(ch);
        const was = ch.output; ch.output = q.get('on') === 'true'; ch.source = via; changed = true;
        const ta = Number(q.get('toggle_after'));
        ch.timer = ta > 0 ? { start: Date.now() / 1000, duration: ta } : null;
        return ok({ was_on: was });
      }
      case 'Light.Set': {
        const ch = target('light'), on = q.get('on'), b = q.get('brightness');
        if (!ch) return err(404, 'No handler for Light.Set');
        if (on === null && b === null) return err(-103, "Missing required argument 'on' or 'brightness'!");
        if (b !== null && !(Number(b) >= 0 && Number(b) <= 100)) return err(-103, "Invalid argument 'brightness'!");
        tick(ch);
        if (b !== null) ch.brightness = Math.round(Number(b));
        if (on !== null) {
          ch.output = on === 'true';
          const ta = Number(q.get('toggle_after'));
          ch.timer = ta > 0 ? { start: Date.now() / 1000, duration: ta } : null;
        }
        ch.source = via; changed = true;
        return ok(null);
      }
      case 'Cover.Open': case 'Cover.Close': case 'Cover.Stop': case 'Cover.GoToPosition': {
        if (P.comp !== 'cover' || (Number(q.get('id')) || 0) !== 0) return err(404, `No handler for ${method}`);
        if (method === 'Cover.GoToPosition') {
          if (!volet.calibre) return err(-106, 'Cover is not calibrated');
          const pos = Number(q.get('pos'));
          if (q.get('pos') === null || !(pos >= 0 && pos <= 100)) return err(-103, "Invalid argument 'pos'!");
          coverMove(pos, via);
        } else if (method === 'Cover.Stop') { coverTick(); if (volet.dir) { volet.dir = null; volet.state = 'stopped'; } volet.source = via; }
        else coverMove(method === 'Cover.Open' ? 100 : 0, via);
        changed = true;
        return ok(null);
      }
      case 'Switch.GetConfig': {
        const ch = target();
        if (!ch) return err(404, 'No handler for Switch.GetConfig');
        const id = Number(q.get('id')) || 0;
        return ok({ id, name: null, in_mode: 'follow', initial_state: ch.initial, auto_on: false, auto_on_delay: 60, auto_off: false, auto_off_delay: 60, power_limit: 4480, voltage_limit: 280, current_limit: 16 });
      }
      case 'Switch.SetConfig': {
        const ch = target();
        if (!ch) return err(404, 'No handler for Switch.SetConfig');
        let cfg = {};
        try { cfg = JSON.parse(q.get('config') || '{}'); } catch { return err(-103, 'Invalid argument config'); }
        if ('initial_state' in cfg) {
          if (!INITIAL.includes(cfg.initial_state)) return err(-103, 'Invalid argument initial_state');
          ch.initial = cfg.initial_state;
          console.log(`Relais ${Number(q.get('id')) || 0} : initial_state = ${ch.initial}`);
        }
        return ok({ restart_required: false });
      }
      case 'Switch.Toggle': {
        const ch = target();
        if (!ch) return err(404, 'No handler for Switch.Toggle');
        tick(ch);
        const was = ch.output; ch.output = !ch.output; ch.source = via; changed = true; ch.timer = null;
        return ok({ was_on: was });
      }
      // ---------- Réglages écrits par l'outil de raccordement ----------
      case 'Ws.GetConfig': return ok({ ...wsCfg });
      case 'Ws.GetStatus': return ok({ connected: Boolean(lienWs) });
      case 'Ws.SetConfig': {
        let cfg;
        try { cfg = JSON.parse(q.get('config') || 'null'); } catch { cfg = null; }
        if (!cfg || typeof cfg !== 'object') return err(-103, 'Invalid argument config');
        // Comme un vrai module (Mini 1PM Gen3 2.2.1) : null refusé, alors que Ws.GetConfig le rend quand rien n'est réglé
        if ('server' in cfg && typeof cfg.server !== 'string') return err(-103, "Invalid argument 'server': string is expected!");
        if ('server' in cfg && cfg.server !== '' && !/^wss?:\/\/.+/.test(cfg.server)) return err(-103, 'Invalid argument server');
        if ('ssl_ca' in cfg && ![null, '*', 'ca.pem', 'user_ca.pem'].includes(cfg.ssl_ca)) return err(-103, 'Invalid argument ssl_ca');
        for (const k of ['enable', 'server', 'ssl_ca']) if (k in cfg) wsCfg[k] = k === 'enable' ? cfg.enable === true : cfg[k];
        if (wsCfg.server === '') wsCfg.server = null; // chaîne vide acceptée et rendue null, comme un vrai module
        console.log(`Ws.SetConfig : ${wsCfg.enable ? 'activé' : 'désactivé'}, autorité ${wsCfg.ssl_ca} (au prochain redémarrage)`);
        return ok({ restart_required: true });
      }
      case 'Shelly.PutUserCA': {
        const data = q.get('data'), append = q.get('append') === 'true';
        if (data === null) userCa = null;
        else userCa = append && userCa ? userCa + data : data;
        console.log(`Shelly.PutUserCA : ${userCa ? `${userCa.length} octets` : 'retirée'}`);
        return ok({ len: userCa ? userCa.length : 0 });
      }
      case 'Shelly.SetAuth': {
        if (q.get('user') !== 'admin' || q.get('realm') !== realm) return err(-103, 'Invalid argument realm');
        const h = q.get('ha1');
        if (h !== null && !/^[0-9a-f]{64}$/.test(h)) return err(-103, 'Invalid argument ha1');
        authHa1 = h; nonces.clear();
        console.log(`Shelly.SetAuth : mot de passe ${h ? 'activé' : 'retiré'}`);
        return ok(null);
      }
      case 'Shelly.Reboot': {
        const delay = Math.min(Number(q.get('delay_ms')) || 500, 5000);
        setTimeout(reboot, delay);
        return ok(null);
      }
      // ---------- Plannings (Schedule.*) ----------
      case 'Schedule.List': return ok({ jobs: schedule.jobs.map((j) => ({ ...j })), rev: schedule.rev });
      case 'Schedule.Create':
      case 'Schedule.Update': {
        const up = method === 'Schedule.Update', id = Number(q.get('id'));
        const job = up ? schedule.jobs.find((j) => j.id === id) : null;
        if (up && !job) return err(-105, `Argument 'id', value ${q.get('id')} not found!`);
        let calls = up ? job.calls : null;
        if (q.get('calls') !== null) { try { calls = JSON.parse(q.get('calls')); } catch { return err(-103, "Invalid argument 'calls'"); } }
        const timespec = q.get('timespec') ?? job?.timespec;
        if (typeof timespec !== 'string' || ![5, 6, 7].includes(timespec.trim().split(/\s+/).length)) return err(-103, "Invalid argument 'timespec'");
        if (!Array.isArray(calls) || !calls.length || calls.length > 5 || calls.some((c) => !c || typeof c.method !== 'string')) return err(-103, "Invalid argument 'calls'");
        if (!up && schedule.jobs.length >= 20) return err(-103, 'Max number of schedules reached');
        const enable = q.get('enable') === null ? (job ? job.enable : true) : q.get('enable') === 'true';
        if (up) Object.assign(job, { enable, timespec, calls });
        else schedule.jobs.push({ id: schedule.next++, enable, timespec, calls });
        schedule.rev++;
        console.log(`${method} : ${timespec} (${schedule.jobs.length} planning${schedule.jobs.length > 1 ? 's' : ''})`);
        return ok(up ? { rev: schedule.rev } : { id: schedule.next - 1, rev: schedule.rev });
      }
      case 'Schedule.Delete': {
        const id = Number(q.get('id')), i = schedule.jobs.findIndex((j) => j.id === id);
        if (i < 0) return err(-105, `Argument 'id', value ${q.get('id')} not found!`);
        schedule.jobs.splice(i, 1); schedule.rev++;
        return ok({ rev: schedule.rev });
      }
      case 'Schedule.DeleteAll': schedule.jobs = []; schedule.rev++; return ok({ rev: schedule.rev });
      case 'Mqtt.GetConfig':
        return ok(process.env.MOCK_MQTT_CA === '1'
          ? { enable: true, server: 'courtier.exemple:8883', client_id: realm, user: null, ssl_ca: 'user_ca.pem', topic_prefix: realm, rpc_ntf: true, status_ntf: false, use_client_cert: false, enable_rpc: true, enable_control: true }
          : { enable: false, server: null, client_id: realm, user: null, ssl_ca: null, topic_prefix: realm, rpc_ntf: true, status_ntf: false, use_client_cert: false, enable_rpc: true, enable_control: true });
      default:
        return err(404, `No handler for ${method}`);
    }
  })();
  if (changed) notifyLien();
  return r;
}

// Heure du module (sys.time, sys.unixtime) : null quand elle est perdue
function clockNow() {
  if (clockLost) return { time: null, unixtime: null };
  const t = Date.now() + UTC_OFFSET * 1000, d = new Date(t);
  return { time: `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`, unixtime: Math.floor(Date.now() / 1000) };
}

// Paramètres d'une trame JSON (POST /rpc ou liaison sortante) → interface q.get(nom) de rpc()
const paramsQ = (prm = {}) => ({ get: (k) => (prm[k] === undefined || prm[k] === null ? null : typeof prm[k] === 'object' ? JSON.stringify(prm[k]) : String(prm[k])) });

http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/rpc') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    return req.on('end', () => handle(req, res, Buffer.concat(chunks).toString('utf8')));
  }
  handle(req, res, null);
}).listen(port, process.env.MOCK_HOST || undefined, () => console.log(`Shelly ${P.app} simulé (${profile}, ${{ em: 'compteur triphasé', em1: 'compteur monophasé', light: 'variateur', cover: 'volet' }[P.comp] || `${channels.length} ${P.comp === 'switch' ? 'relais' : 'mesure sans relais'}`}) sur http://127.0.0.1:${port}${password ? ' (mot de passe activé)' : ''}`));

function handle(req, res, postBody) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/sim/power') {
    const off = Math.max(1, Number(url.searchParams.get('off')) || 30), net = url.searchParams.get('net') === '1';
    downUntil = Date.now() + off * 1000;
    lienCut();
    setTimeout(() => { if (!net) boot(); }, off * 1000);
    console.log(`${net ? 'Panne du réseau' : 'Coupure de courant'} de ${off} s`);
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(`${net ? 'réseau' : 'courant'} coupé ${off} s\n`);
  }
  if (url.pathname === '/sim/schedule') {
    const fire = url.searchParams.get('fire');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (fire === null) return res.end(JSON.stringify({ rev: schedule.rev, jobs: schedule.jobs, clock: !clockLost, utc_offset: UTC_OFFSET }));
    const job = schedule.jobs.find((j) => j.id === Number(fire));
    if (!job) return res.end(JSON.stringify({ fired: false, why: 'planning inconnu' }));
    if (clockLost || !job.enable) return res.end(JSON.stringify({ fired: false, why: clockLost ? 'heure du module inconnue' : 'planning désactivé' }));
    const results = job.calls.map((c) => rpc(c.method, paramsQ(c.params || {}), 'loopback'));
    console.log(`Planning ${job.id} exécuté (${job.timespec})`);
    return res.end(JSON.stringify({ fired: true, results }));
  }
  if (url.pathname === '/sim/clock') {
    clockLost = url.searchParams.get('lost') === '1';
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(`heure du module ${clockLost ? 'perdue' : 'connue'}\n`);
  }
  if (url.pathname === '/sim/slow') {
    if (url.searchParams.has('ms')) statusDelay = Math.max(0, Math.min(4000, Number(url.searchParams.get('ms')) || 0));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ms: statusDelay, pending: statusPending }));
  }
  if (url.pathname === '/sim/meter') {
    const q = url.searchParams, pm = P.comp === 'pm1' ? channels[0] : null;
    if (pm) tick(pm); else meterStatus(); // énergie comptée jusqu'ici avec l'ancienne puissance
    if (q.has('kw')) { meter.kw = Number(q.get('kw')) || 0; meter.fixed = true; }
    const add = (Number(q.get('addKwh')) || 0) * 1000, addRet = (Number(q.get('addRetKwh')) || 0) * 1000;
    if (pm) { pm.energyWh += add; pm.retWh = (pm.retWh || 0) + addRet; } else { meter.wh += add; meter.retWh += addRet; }
    if (q.has('ret')) meter.ret = q.get('ret') === '1';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ kw: meter.kw, kwh: (pm ? pm.energyWh : meter.wh) / 1000, retKwh: meter.ret ? (pm ? pm.retWh || 0 : meter.retWh) / 1000 : null }));
  }
  // Interrupteur mural : ?on=1|0 (source « switch »), volet calibré ou non : ?calibre=1|0
  if (url.pathname === '/sim/mural' || url.pathname === '/sim/cover') {
    const q = url.searchParams, ch = channels[0];
    if (q.has('on') && ch) { tick(ch); ch.output = q.get('on') === '1'; ch.source = 'switch'; }
    if (q.has('calibre')) volet.calibre = q.get('calibre') === '1';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(P.comp === 'cover' ? { ...coverStatus()['cover:0'] } : { output: ch?.output, brightness: ch?.brightness, timer: ch?.timer || null }));
  }
  if (url.pathname === '/sim/input') {
    const id = Number(url.searchParams.get('id')) || 0;
    if (url.searchParams.has('state')) inputOn[id] = url.searchParams.get('state') === '1';
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ id, state: Boolean(inputOn[id]) }));
  }
  if (url.pathname === '/sim/voltage') {
    voltOverride = Number(url.searchParams.get('v')) || 0;
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(`tension ${voltOverride || 'normale'}\n`);
  }
  if (url.pathname === '/sim/blu') {
    const q = url.searchParams, now = Math.floor(Date.now() / 1000), mo = BLU.motion, ht = BLU.ht;
    if (q.has('motion')) { mo.motion = q.get('motion') === '1'; mo.ts = mo.mts = now; mo.packet = (mo.packet + 1) % 256; if (!mo.luxFixed) mo.lux = mo.motion ? 140 : 96; }
    if (q.has('hum')) { ht.hum = Number(q.get('hum')); ht.humFixed = true; ht.ts = 0; }
    if (q.has('lux')) { mo.lux = Number(q.get('lux')); mo.luxFixed = true; mo.ts = now; mo.packet = (mo.packet + 1) % 256; }
    if (q.has('temp')) { ht.temp = Number(q.get('temp')); ht.fixed = true; ht.ts = 0; }
    if (q.has('battery')) { ht.battery = mo.battery = Number(q.get('battery')); }
    if (q.has('silent')) { const w = q.get('silent'); ht.silent = w === 'ht'; mo.silent = w === 'motion'; }
    if (q.has('remove')) { const w = q.get('remove'); ht.removed = w === 'ht'; mo.removed = w === 'motion'; }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end(`capteurs : ${JSON.stringify({ motion: mo.motion, temp: ht.temp, battery: ht.battery, silent: ht.silent ? 'ht' : mo.silent ? 'motion' : 'none', removed: ht.removed ? 'ht' : mo.removed ? 'motion' : 'none' })}\n`);
  }
  if (Date.now() < downUntil) return req.socket.destroy(); // module éteint ou hors réseau : aucune réponse
  let frame = null;
  if (postBody !== null) {
    try { frame = JSON.parse(postBody); } catch { frame = null; }
    if (!frame || typeof frame.method !== 'string') { res.writeHead(400, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ code: -32700, message: 'Parse error' })); }
  }
  const method = frame ? frame.method : url.pathname.replace('/rpc/', '');
  const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const fail = (code, message) => { res.writeHead(code === 404 ? 404 : 400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ code, message })); };

  // Identification sans mot de passe, comme un vrai module (recherche des modules du réseau)
  if (url.pathname === '/shelly') {
    return json({ name: null, id: realm, mac: MAC, slot: 0, model: P.model, gen: 3, fw_id: '20250101-000000/1.5.0-sim', ver: '1.5.0', app: P.app,
      auth_en: Boolean(authHa1), auth_domain: authHa1 ? realm : null });
  }
  if (method !== 'Shelly.GetDeviceInfo' && !authorized(req)) {
    const nonce = Math.floor(Date.now() / 1000).toString(16);
    nonces.add(nonce);
    res.writeHead(401, { 'WWW-Authenticate': `Digest qop="auth", realm="${realm}", nonce="${nonce}", algorithm=SHA-256` });
    return res.end();
  }

  const answer = () => {
    const r = rpc(method, frame ? paramsQ(frame.params) : url.searchParams, 'HTTP_in');
    if (frame) return json({ id: frame.id, src: realm, ...(r.error ? { error: r.error } : { result: r.result }) });
    if (r.error) return fail(r.error.code, r.error.message);
    return json(r.result);
  };
  if (method !== 'Shelly.GetStatus' || !statusDelay) return answer();
  statusPending++;
  setTimeout(() => { statusPending--; answer(); }, statusDelay);
}

// ---------- Recherche mDNS « _shelly._tcp.local » : répond en unicast aux requêtes venant de ce PC, comme un vrai module ----------
{
  const dgram = require('dgram'), os = require('os');
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
  // Adresse annoncée : MOCK_IP, sinon MOCK_HOST (127.0.0.1 sur le banc), sinon l'adresse du PC sur le réseau local
  const ip = process.env.MOCK_IP || (/^\d+\.\d+\.\d+\.\d+$/.test(process.env.MOCK_HOST || '') ? process.env.MOCK_HOST : (lan[0] && lan[0].address) || '127.0.0.1');
  // Simulateur : ne répond qu'aux sondes venant de ce PC (pas aux autres logiciels du réseau)
  const fromThisPc = (a) => a === '127.0.0.1' || lan.some((i) => i.address === a);
  const name = (n) => Buffer.concat([...n.split('.').map((l) => Buffer.concat([Buffer.from([Buffer.byteLength(l)]), Buffer.from(l)])), Buffer.from([0])]);
  const rr = (n, type, cls, data) => { const h = Buffer.alloc(10); h.writeUInt16BE(type, 0); h.writeUInt16BE(cls, 2); h.writeUInt32BE(120, 4); h.writeUInt16BE(data.length, 8); return Buffer.concat([name(n), h, data]); };
  const SERVICE = '_shelly._tcp.local', inst = `${realm}.${SERVICE}`, host = `${realm}.local`;
  const txt = Buffer.concat(['gen=3', `app=${P.app}`, 'ver=1.5.0'].map((t) => Buffer.concat([Buffer.from([t.length]), Buffer.from(t)])));
  const srv = Buffer.concat([Buffer.from([0, 0, 0, 0, port >> 8, port & 255]), name(host)]);
  const md = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  md.on('error', (e) => console.log(`  mDNS indisponible : ${e.message}`));
  md.on('message', (msg, r) => {
    if (!fromThisPc(r.address) || msg.length < 12 || (msg[2] & 0x80) || !msg.includes(name(SERVICE))) return; // requêtes seulement
    const h = Buffer.alloc(12);
    msg.copy(h, 0, 0, 2); h.writeUInt16BE(0x8400, 2); h.writeUInt16BE(4, 6);
    md.send(Buffer.concat([h, rr(SERVICE, 12, 1, name(inst)), rr(inst, 33, 0x8001, srv), rr(inst, 16, 0x8001, txt),
      rr(host, 1, 0x8001, Buffer.from(ip.split('.').map(Number)))]), r.port, r.address);
  });
  md.bind(5353, () => { for (const i of lan) { try { md.addMembership('224.0.0.251', i.address); } catch {} } });
}

// ---------- Raccordement par Internet : liaison WebSocket sortante ----------
// Réglage écrit (wsCfg, Ws.GetConfig) et réglage en service (wsOn) : comme un vrai module, un Ws.SetConfig ne prend effet
// qu'au redémarrage. Au départ : MOCK_LIEN (+ MOCK_LIEN_CA, autorité déposée), sinon liaison désactivée.
const fs = require('fs');
const { connectWebSocket } = require('../core/websocket');
const toPem = (b) => (b[0] === 0x30 ? `-----BEGIN CERTIFICATE-----\n${b.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n` : b.toString('utf8'));
let userCa = process.env.MOCK_LIEN_CA ? toPem(fs.readFileSync(process.env.MOCK_LIEN_CA)) : null;
const wsCfg = { enable: Boolean(process.env.MOCK_LIEN), server: process.env.MOCK_LIEN || null, ssl_ca: process.env.MOCK_LIEN_CA ? 'user_ca.pem' : 'ca.pem' };
let wsOn = { ...wsCfg };
let lienWs = null, lienGen = 0, retry = 2000;
function notifyLien() {
  if (!lienWs) return;
  const params = { ts: Date.now() / 1000 };
  channels.forEach((ch, id) => { if (P.comp === 'switch' || P.comp === 'light') params[`${P.comp}:${id}`] = { id, output: ch.output, source: ch.source }; });
  lienWs.send(JSON.stringify({ src: realm, dst: 'yaxaanaal', method: 'NotifyStatus', params }));
}
function lienCut() { if (lienWs) { lienWs.terminate(); lienWs = null; } }
// Redémarrage demandé (Shelly.Reboot) : 3 s sans réponse, relais selon initial_state, réglage Ws écrit mis en service
function reboot() {
  console.log('Redémarrage du module');
  downUntil = Date.now() + 3000;
  lienGen++; lienCut();
  setTimeout(() => { boot(); wsOn = { ...wsCfg }; lienStart(); }, 3000);
}
function lienStart() {
  if (!wsOn.enable || !wsOn.server) return;
  const gen = ++lienGen;
  retry = 2000;
  if (wsOn.ssl_ca === 'user_ca.pem' && !userCa) console.log('Liaison par Internet : aucune autorité déposée (user_ca.pem)');
  const again = () => { if (gen !== lienGen) return; setTimeout(connect, Math.max(retry, downUntil - Date.now() + 500)); retry = Math.min(retry * 2, 30000); };
  async function connect() {
    if (gen !== lienGen) return;
    if (Date.now() < downUntil) return again();
    // user_ca.pem : seule l'autorité déposée ; ca.pem : autorités reconnues (celles du système ici) ; '*' : sans vérification
    const opts = wsOn.ssl_ca === 'user_ca.pem' ? { ca: userCa || '-' } : {};
    let ws;
    try { ws = await connectWebSocket(wsOn.server, opts); } catch (e) { console.log(`Liaison par Internet impossible : ${e.message}`); return again(); }
    if (gen !== lienGen) return ws.terminate();
    retry = 2000; lienWs = ws;
    console.log('Liaison par Internet ouverte');
    ws.send(JSON.stringify({ src: realm, dst: 'yaxaanaal', method: 'NotifyFullStatus', params: { ts: Date.now() / 1000, ...rpc('Shelly.GetStatus', new URLSearchParams(), 'WSS_out').result } }));
    ws.on('message', (text) => {
      let m;
      try { m = JSON.parse(text); } catch { return; }
      if (typeof m.method !== 'string' || m.id === undefined || Date.now() < downUntil) return;
      const r = rpc(m.method, paramsQ(m.params || {}), 'WSS_out');
      ws.send(JSON.stringify({ id: m.id, src: realm, dst: m.src, ...(r.error ? { error: r.error } : { result: r.result }) }));
    });
    ws.on('close', (code) => { if (lienWs === ws) lienWs = null; console.log(`Liaison par Internet fermée (${code})`); again(); });
  }
  connect();
}
lienStart();

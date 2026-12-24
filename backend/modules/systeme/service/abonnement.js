'use strict';
// Relevé d'usage envoyé à la console de l'éditeur, pour suivre l'abonnement du client. Désactivé tant qu'un administrateur
// de la passerelle n'a pas saisi l'adresse de la console et la clé remise par l'éditeur.
// Toutes les 5 min partent quatre valeurs, et rien d'autre : version du logiciel, nombre de sites, d'équipements et
// d'équipements en ligne. Ni nom, ni adresse, ni mesure. La console ne peut rien demander ni commander en retour.
// Réglage : config.subscription = { url, key, linkedAt, linkedBy, stoppedAt } ; la clé n'est jamais renvoyée ni journalisée.
const PERIODE_MS = 5 * 60000, PREMIER_MS = 60000, DELAI_MS = 15000, REPONSE_MAX = 1000;
const CLE = /^YAXS1-[\w-]{43}$/;
const httpError = (status, message, extra) => Object.assign(new Error(message), { status, ...extra });

// Adresse réduite à son origine : HTTPS exigé, sauf vers ce PC même (essais)
function checkUrl(v) {
  let u;
  try { u = new URL(String(v || '').trim()); } catch { throw httpError(400, 'Adresse de la console invalide : elle commence par https://'); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === '127.0.0.1')) throw httpError(400, 'Adresse de la console : HTTPS exigé');
  if (u.username || u.password || u.search || u.hash || u.pathname !== '/') throw httpError(400, 'Adresse de la console : https:// suivi de son nom, sans chemin ni identifiant');
  return u.origin;
}
function checkKey(v) {
  const k = String(v || '').trim();
  if (!CLE.test(k)) throw httpError(400, "Clé d'usage invalide : elle commence par YAXS1- et compte 49 caractères");
  return k;
}
// Panne réseau dite sans adresse IP ni message technique
function raison(e) {
  const code = e.cause?.code || e.code || '';
  if (e.name === 'TimeoutError') return 'La console ne répond pas';
  if (/CERT|SELF_SIGNED|UNABLE_TO|TLS|SSL/.test(code)) return "Certificat HTTPS de la console refusé : il doit être reconnu et porter son nom";
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return "Nom de la console introuvable : vérifiez son adresse et l'accès à Internet";
  return 'Console injoignable';
}
async function lireReponse(r) {
  const morceaux = [];
  let taille = 0;
  for await (const m of r.body || []) { taille += m.length; if (taille > REPONSE_MAX) break; morceaux.push(m); }
  try { return JSON.parse(Buffer.concat(morceaux).toString('utf8')); } catch { return null; }
}

class Abonnement {
  constructor({ config, save, logEvent, releve, now = Date.now }) {
    Object.assign(this, { config, save, logEvent, releve, now });
    this.lastSentAt = null; this.lastError = null; this.enCours = false; // mémoire seulement
  }
  start() {
    this.premier = setTimeout(() => this.passage(), PREMIER_MS); // les équipements ont eu le temps de répondre
    this.minuterie = setInterval(() => this.passage(), PERIODE_MS);
    this.premier.unref?.(); this.minuterie.unref?.();
  }

  // État du réglage, sans la clé ; « sent » : exactement ce qui part (ou partirait) vers la console
  view() {
    const s = this.config.subscription, commun = { everyMin: PERIODE_MS / 60000, sent: { v: 1, ...this.releve() } };
    if (!s) return { enabled: false, ...commun };
    return { enabled: true, url: s.url, linkedAt: s.linkedAt, linkedBy: s.linkedBy || '', stopped: Boolean(s.stoppedAt), stoppedAt: s.stoppedAt || null,
      lastSentAt: this.lastSentAt, lastError: this.lastError, ...commun };
  }

  async envoyer({ url, key }) {
    let r, corps;
    try {
      r = await fetch(`${url}/api/usage`, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(DELAI_MS),
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ v: 1, ...this.releve() }) });
      corps = await lireReponse(r);
    } catch (e) { throw httpError(502, raison(e)); }
    if (r.status === 401) throw httpError(400, "Clé refusée par la console de l'éditeur : demandez-en une nouvelle à votre fournisseur", { refused: true });
    if (r.status === 429) throw httpError(502, 'La console demande de patienter : réessayez dans quelques minutes');
    if (r.status !== 200 || corps?.ok !== true) throw httpError(502, `Cette adresse ne répond pas comme la console de l'éditeur (réponse ${r.status})`);
  }

  // Le réglage n'est gardé qu'après un premier relevé accepté ; un échec laisse l'ancien en place
  async activer(body, by = '') {
    const next = { url: checkUrl(body?.url), key: checkKey(body?.key) };
    await this.envoyer(next);
    this.config.subscription = { ...next, linkedAt: this.now(), linkedBy: by.split(' · ')[0] }; // le nom, sans le poste
    this.save();
    this.lastSentAt = this.now(); this.lastError = null;
    this.logEvent('plateforme', 'admin', "Relevé d'usage vers la console de l'éditeur activé", new URL(next.url).host, by);
  }
  desactiver(by) {
    if (!this.config.subscription) throw httpError(404, "Aucun relevé d'usage n'est réglé");
    delete this.config.subscription;
    this.save();
    this.lastSentAt = this.lastError = null;
    this.logEvent('plateforme', 'admin', "Relevé d'usage vers la console de l'éditeur retiré", '', by);
  }

  // Un essai par passage, jamais de boucle. Clé refusée : tout s'arrête jusqu'à une nouvelle saisie, et l'arrêt est gardé.
  async passage() {
    const s = this.config.subscription;
    if (!s || s.stoppedAt || this.enCours) return;
    this.enCours = true;
    try {
      await this.envoyer(s);
      if (this.config.subscription === s) { this.lastSentAt = this.now(); this.lastError = null; }
    } catch (e) {
      if (this.config.subscription !== s) return; // retiré ou remplacé pendant l'envoi
      this.lastError = e.message;
      if (!e.refused) return;
      s.stoppedAt = this.now();
      this.save();
      this.logEvent('plateforme', 'admin', "Relevé d'usage arrêté : clé refusée par la console de l'éditeur", 'plus aucun envoi avant une nouvelle clé');
    } finally { this.enCours = false; }
  }
}

exports.Abonnement = Abonnement;
exports.checkUrl = checkUrl;
exports.checkKey = checkKey;

exports.demarrer = (app) => {
  app.abonnement = new Abonnement({
    config: app.config, save: app.saveConfig, logEvent: app.logEvent,
    releve: () => ({ version: app.VERSION, sites: app.localSites.list().length, devices: app.devices.size, devicesOnline: [...app.devices.values()].filter((d) => d.online).length })
  });
  app.abonnement.start();
};

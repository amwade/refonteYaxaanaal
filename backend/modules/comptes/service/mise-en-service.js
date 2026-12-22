// Code de mise en service : il permet de créer le premier compte du back-office, ou de restaurer une sauvegarde, depuis
// un poste du réseau local du site, pour un boîtier sans écran ni clavier. Sur le PC de la passerelle (localhost), il
// n'est pas demandé.
// - Créé au premier démarrage sans compte, gardé dans data/mise-en-service.json (0600) ; imprimé sur l'étiquette du boîtier
//   par le script d'installation, affiché au démarrage et par « node tools/mise-en-service.js ».
// - 12 signes sans caractères ambigus (≈ 59 bits). Jamais renvoyé par l'API ni écrit dans le journal ; jamais sauvegardé
//   (propre au boîtier, exclu de collect() dans lib/sauvegarde.js).
// - 5 codes faux depuis un poste le bloquent 5 min ; 20 codes faux en 15 min bloquent tous les postes 15 min.
// - Effacé dès que le premier compte existe.
'use strict';
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../../core/repository/fichiers');
const { randomCode, formatCode, normCode, sameCode } = require('./codes');

const LEN = 12, IP_TRIES = 5, IP_LOCK = 5 * 60000, ALL_TRIES = 20, ALL_WINDOW = 15 * 60000, ALL_LOCK = 15 * 60000;
const httpError = (status, message) => Object.assign(new Error(message), { status });
const hm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

class SetupCode {
  constructor({ dataDir, logEvent = () => {} }) {
    this.file = path.join(dataDir, 'mise-en-service.json');
    this.logEvent = logEvent;
    this.ipFails = new Map(); // poste → { n, until }
    this.fails = []; // heures des codes faux, tous postes confondus
    this.lockedUntil = 0;
  }
  // Relu à chaque fois : « node tools/mise-en-service.js nouveau » peut le changer pendant que la passerelle tourne
  read() {
    try {
      const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return typeof j.code === 'string' && j.code.length === LEN ? j : null;
    } catch { return null; }
  }
  ensure() { return this.read()?.code || this.renew(); }
  renew() {
    const code = randomCode(LEN);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    writeAtomic(this.file, JSON.stringify({ code, createdAt: Date.now() }), { mode: 0o600 });
    return code;
  }
  clear() { try { fs.unlinkSync(this.file); } catch { /* déjà effacé */ } }
  lockOf(ip, now = Date.now()) {
    if (this.lockedUntil > now) return this.lockedUntil;
    const f = this.ipFails.get(ip);
    return f && f.until > now ? f.until : null;
  }
  // Vérifie le code saisi ; lève 400, 403 ou 423
  check(input, ip, where) {
    const now = Date.now(), lock = this.lockOf(ip, now);
    if (lock) throw httpError(423, `Trop de codes de mise en service erronés : nouvel essai possible à ${hm(lock)}`);
    if (!normCode(input)) throw httpError(400, "Saisissez le code de mise en service imprimé sur l'étiquette du boîtier");
    const cur = this.read();
    if (cur && normCode(input).length === LEN && sameCode(input, cur.code)) { this.ipFails.delete(ip); return true; }
    const f = this.ipFails.get(ip) || { n: 0, until: 0 };
    f.n += 1;
    this.fails = this.fails.filter((t) => now - t < ALL_WINDOW).concat(now);
    if (this.fails.length >= ALL_TRIES) {
      this.fails = []; this.lockedUntil = now + ALL_LOCK;
      this.logEvent('back-office', 'login', `Mise en service bloquée 15 min : ${ALL_TRIES} codes erronés`, where);
      throw httpError(423, `Code de mise en service incorrect. Trop d'essais erronés sur ce boîtier : nouvel essai possible à ${hm(this.lockedUntil)}`);
    }
    if (f.n >= IP_TRIES) {
      this.ipFails.set(ip, { n: 0, until: now + IP_LOCK });
      this.logEvent('back-office', 'login', `Mise en service bloquée 5 min pour un poste : ${IP_TRIES} codes erronés`, where);
      throw httpError(423, `Code de mise en service incorrect. ${IP_TRIES} essais erronés : ce poste est bloqué jusqu'à ${hm(now + IP_LOCK)}`);
    }
    this.ipFails.set(ip, f);
    const left = IP_TRIES - f.n;
    throw httpError(403, `Code de mise en service incorrect (encore ${left} essai${left > 1 ? 's' : ''} avant blocage)`);
  }
}

module.exports = { SetupCode, formatSetupCode: formatCode };

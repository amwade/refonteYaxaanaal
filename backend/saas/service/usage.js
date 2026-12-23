'use strict';
// Relevés d'usage envoyés par les passerelles des clients.
// - Clé « YAXS1-… » de 256 bits, montrée une seule fois : le registre n'en garde que l'empreinte SHA-256.
// - Un relevé ne porte que la version du logiciel et trois nombres (sites, équipements, équipements en ligne). Tout autre
//   champ est ignoré.
// - usage.json garde le dernier relevé de chaque passerelle, sans historique. Perdu, il se refait en 5 min.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeAtomic } = require('../../core/repository/fichiers');
const { erreur } = require('../commun');

const EN_LIGNE_MS = 15 * 60000;
const PAR_MINUTE = 6;                                    // relevés acceptés d'une passerelle en une minute
const FAUSSES = 10, BLOCAGE_MS = 15 * 60000, ADRESSES = 5000; // clés fausses depuis une adresse, puis blocage
const VIDER_MS = 10000;
const MAX = { sites: 1000, devices: 100000 };
const CLE = /^YAXS1-[\w-]{43}$/;
const empreinte = (cle) => crypto.createHash('sha256').update(cle).digest();

function lireReleve(corps) {
  if (!corps || corps.v !== 1) throw erreur(400, 'Relevé invalide : version de relevé inconnue.');
  const nombre = (k, max) => {
    const n = corps[k];
    if (!Number.isInteger(n) || n < 0 || n > max) throw erreur(400, `Relevé invalide : « ${k} » doit être un entier de 0 à ${max}.`);
    return n;
  };
  const sites = nombre('sites', MAX.sites), devices = nombre('devices', MAX.devices);
  return { version: String(typeof corps.version === 'string' ? corps.version : '').replace(/[^\w.+-]/g, '').slice(0, 20), sites, devices, devicesOnline: nombre('devicesOnline', devices) };
}

class Usage {
  constructor({ dossier, registre, audit, horloge = Date.now }) {
    Object.assign(this, { registre, audit, horloge });
    this.fichier = path.join(dossier, 'usage.json');
    this.releves = this.lire();
    this.modifie = false;
    this.debits = new Map();  // passerelle -> heures des relevés de la dernière minute
    this.echecs = new Map();  // adresse -> { n, debut, jusqua }
    this.notee = 0;           // dernière ligne d'audit d'un blocage
    this.minuterie = setInterval(() => this.vider(), VIDER_MS);
    this.minuterie.unref();
  }

  lire() {
    let j = {};
    try { j = JSON.parse(fs.readFileSync(this.fichier, 'utf8')) || {}; } catch { /* premier démarrage ou fichier perdu */ }
    const connues = new Set(this.registre.donnees.passerelles.map((p) => p.id));
    return Object.fromEntries(Object.entries(j).filter(([id, r]) => connues.has(id) && Number.isFinite(r?.at)));
  }
  vider() {
    if (!this.modifie) return;
    try { writeAtomic(this.fichier, JSON.stringify(this.releves), { mode: 0o600 }); this.modifie = false; } catch (e) { console.error(`Relevés d'usage : écriture impossible (${e.code || e.message}).`); }
  }
  fermer() { clearInterval(this.minuterie); this.vider(); }

  // ---------- Clés ----------
  creerCle() {
    const cle = `YAXS1-${crypto.randomBytes(32).toString('base64url')}`;
    return { cle, hash: empreinte(cle).toString('hex') };
  }
  passerelleDe(cle) {
    if (!CLE.test(cle)) return null;
    const h = empreinte(cle);
    return this.registre.donnees.passerelles.find((p) => crypto.timingSafeEqual(Buffer.from(p.keyHash, 'hex'), h)) || null;
  }
  // Clé inconnue ou retirée. Le blocage ne vise que les clés fausses : plusieurs clients peuvent sortir sur Internet par la
  // même adresse (opérateur mobile), une passerelle dont la clé est bonne n'est donc jamais bloquée par une autre.
  refuser(ip) {
    const t = this.horloge(), f = this.echecs.get(ip) || { n: 0, debut: t, jusqua: 0 };
    if (f.jusqua > t) throw Object.assign(erreur(429, 'Trop de clés fausses depuis cette adresse.'), { apres: Math.ceil((f.jusqua - t) / 1000) });
    if (t - f.debut > BLOCAGE_MS) { f.n = 0; f.debut = t; }
    f.n += 1;
    if (f.n >= FAUSSES) {
      f.n = 0; f.jusqua = t + BLOCAGE_MS;
      if (t - this.notee > 60000) { this.notee = t; this.audit.ajouter(`Relevés d’usage : poste ${ip} bloqué 15 min après ${FAUSSES} clés fausses`); }
    }
    this.echecs.delete(ip); this.echecs.set(ip, f); // la plus récente en dernier
    if (this.echecs.size > ADRESSES) this.echecs.delete(this.echecs.keys().next().value);
    throw erreur(401, 'Clé inconnue ou retirée.');
  }
  limiter(id) {
    const t = this.horloge(), recents = (this.debits.get(id) || []).filter((x) => t - x < 60000);
    if (recents.length >= PAR_MINUTE) throw Object.assign(erreur(429, 'Relevés trop rapprochés.'), { apres: Math.ceil((recents[0] + 60000 - t) / 1000) });
    this.debits.set(id, recents.concat(t));
  }

  // ---------- Relevés ----------
  recevoir(cle, corps, ip) {
    const p = this.passerelleDe(cle);
    if (!p) this.refuser(ip);
    this.limiter(p.id);
    const releve = lireReleve(corps), premier = !this.releves[p.id];
    this.releves[p.id] = { at: this.horloge(), ...releve };
    this.modifie = true;
    if (premier) this.audit.ajouter(`Premier relevé reçu · ${this.registre.donnees.clients.find((c) => c.id === p.client)?.name} · ${p.name}`);
    return { ok: true };
  }
  oublier(id) { if (this.releves[id]) { delete this.releves[id]; this.modifie = true; } this.debits.delete(id); }

  // Fiche d'une passerelle, sans l'empreinte de sa clé
  vue(p) {
    const r = this.releves[p.id];
    return { id: p.id, name: p.name, createdAt: p.createdAt, state: !r ? 'En attente' : this.horloge() - r.at < EN_LIGNE_MS ? 'En ligne' : 'Hors ligne',
      lastSeen: r?.at || null, version: r?.version || '', sites: r?.sites || 0, devices: r?.devices || 0, devicesOnline: r?.devicesOnline || 0 };
  }
  // Totaux d'un client. Une passerelle jamais entendue n'est pas encore installée : elle ne compte ni en ligne ni hors ligne.
  // Une passerelle hors ligne garde les nombres de son dernier relevé : le parc du client n'a pas disparu.
  totaux(vues) {
    const vus = vues.filter((v) => v.lastSeen), somme = (k) => vus.reduce((n, v) => n + v[k], 0), online = vus.filter((v) => v.state === 'En ligne').length;
    return { sites: somme('sites'), devices: somme('devices'), online, offline: vus.length - online };
  }
}

module.exports = { Usage, lireReleve, empreinte, EN_LIGNE_MS, PAR_MINUTE, FAUSSES, BLOCAGE_MS };

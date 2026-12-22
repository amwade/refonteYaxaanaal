// Base des utilisateurs du contrôle d'accès et coffre des données biométriques.
// - Fiches : <données>/acces/utilisateurs.json (nom, matricule, service, badge, droits, validité).
// - Photos de visage, modèles d'empreinte et codes PIN : chiffrés en AES-256-GCM. La clé (<données>/acces/cle.bin,
//   lisible par le seul compte qui lance la passerelle) est créée au premier démarrage. Sans elle, les données
//   biométriques sauvegardées sont illisibles : à sauvegarder avec le dossier, et à protéger comme lui.
'use strict';
const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FINGERS = ['Pouce droit', 'Index droit', 'Majeur droit', 'Annulaire droit', 'Auriculaire droit',
  'Pouce gauche', 'Index gauche', 'Majeur gauche', 'Annulaire gauche', 'Auriculaire gauche'];
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);

class AccessVault {
  constructor(dir) {
    this.dir = dir;
    this.bioDir = path.join(dir, 'biometrie');
    fs.mkdirSync(this.bioDir, { recursive: true, mode: 0o700 });
    const keyFile = path.join(dir, 'cle.bin');
    if (!depot.existe(keyFile)) depot.ecrire(keyFile, crypto.randomBytes(32), { mode: 0o600 });
    this.key = depot.lire(keyFile);
    if (this.key.length !== 32) throw new Error(`Clé de chiffrement invalide : ${keyFile}`);
    this.file = path.join(dir, 'utilisateurs.json');
    try { this.users = JSON.parse(depot.lire(this.file, 'utf8')); } catch { this.users = []; }
  }

  save() {
    depot.ecrire(this.file, JSON.stringify(this.users, null, 1), { mode: 0o600 });
  }

  encrypt(buf) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([c.update(buf), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), enc]);
  }
  decrypt(buf) {
    const d = crypto.createDecipheriv('aes-256-gcm', this.key, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
  }

  get(id) { return this.users.find((u) => u.id === String(id)); }
  add(u) { this.users.push(u); this.save(); return u; }
  remove(id) {
    this.users = this.users.filter((u) => u.id !== String(id));
    depot.supprimer(path.join(this.bioDir, String(id)), { recursive: true, force: true });
    this.save();
  }

  // Les matricules sont des chiffres (contrôlés à l'entrée) : aucun risque de sortir du dossier
  bioFile(id, name) { return path.join(this.bioDir, String(id), name); }
  writeBio(id, name, buf) {
    fs.mkdirSync(path.join(this.bioDir, String(id)), { recursive: true, mode: 0o700 });
    depot.ecrire(this.bioFile(id, name), this.encrypt(buf), { mode: 0o600 });
  }
  readBio(id, name) {
    try { return this.decrypt(depot.lire(this.bioFile(id, name))); } catch { return null; }
  }
  dropBio(id, name) { depot.supprimer(this.bioFile(id, name), { force: true }); }

  // Visage : photo JPEG
  setFace(u, jpeg, source) {
    this.writeBio(u.id, 'visage.jpg', jpeg);
    u.face = { hash: sha(jpeg), size: jpeg.length, at: Date.now(), source };
    this.save();
  }
  face(u) { return u.face ? this.readBio(u.id, 'visage.jpg') : null; }
  clearFace(u) { this.dropBio(u.id, 'visage.jpg'); u.face = null; this.save(); }

  // Empreintes : modèle propre à chaque marque (un modèle Hikvision ne sert pas sur un ZKTeco)
  setFinger(u, finger, brand, data, source) {
    const name = `empreinte-${brand}-${finger}.bin`;
    this.writeBio(u.id, name, data);
    u.fingers = (u.fingers || []).filter((f) => !(f.finger === finger && f.brand === brand));
    u.fingers.push({ finger, brand, hash: sha(data), at: Date.now(), source });
    u.fingers.sort((a, b) => a.finger - b.finger || a.brand.localeCompare(b.brand));
    this.save();
  }
  finger(u, finger, brand) { return this.readBio(u.id, `empreinte-${brand}-${finger}.bin`); }
  clearFinger(u, finger) {
    for (const f of (u.fingers || []).filter((x) => x.finger === finger)) this.dropBio(u.id, `empreinte-${f.brand}-${f.finger}.bin`);
    u.fingers = (u.fingers || []).filter((f) => f.finger !== finger);
    this.save();
  }

  // Code PIN (facultatif) : il doit être renvoyé en clair aux terminaux, donc chiffré plutôt que haché
  setPin(u, pin) { u.pin = pin ? this.encrypt(Buffer.from(String(pin))).toString('base64') : null; }
  pin(u) {
    try { return u.pin ? this.decrypt(Buffer.from(u.pin, 'base64')).toString() : ''; } catch { return ''; }
  }
}

module.exports = { AccessVault, FINGERS, sha };

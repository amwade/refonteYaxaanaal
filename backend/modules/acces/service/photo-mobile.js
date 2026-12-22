// Photo prise avec un téléphone : la fiche affiche un QR code, le téléphone n'a pas de compte. Le lien porte un jeton tiré au
// hasard, valable 10 minutes pour une seule photo d'une seule personne ; la page qu'il ouvre ne montre aucun nom.
'use strict';
const crypto = require('crypto');

const TTL = 10 * 60000;
const hash = (t) => crypto.createHash('sha256').update(String(t || '')).digest('hex');

class PhotoLinks {
  constructor({ ttl = TTL, now = Date.now } = {}) { this.ttl = ttl; this.now = now; this.links = new Map(); }
  sweep() { for (const [k, v] of this.links) if (v.expiresAt <= this.now()) this.links.delete(k); }
  // Un seul lien par personne : le précédent cesse de valoir
  create(userId, by) {
    this.sweep();
    for (const [k, v] of this.links) if (v.userId === userId) this.links.delete(k);
    const token = crypto.randomBytes(24).toString('base64url');
    const link = { userId, by, expiresAt: this.now() + this.ttl };
    this.links.set(hash(token), link);
    return { token, expiresAt: link.expiresAt };
  }
  peek(token) { this.sweep(); return this.links.get(hash(token)) || null; }
  drop(token) { this.links.delete(hash(token)); }
}

module.exports = { PhotoLinks };

'use strict';
// Recherche des compteurs à clé locale (modules/energie/adapter/cle-locale.js) : ces appareils s'annoncent d'eux-mêmes toutes les
// 5 à 10 secondes sur le réseau (UDP 6666 et 6667). La passerelle écoute seulement : rien n'est envoyé, aucun identifiant demandé.
// Une annonce ne dit pas s'il s'agit d'un compteur : tout appareil de cette famille est montré, avec son identifiant à comparer.
const crypto = require('crypto');
const dgram = require('dgram');
const { VERSIONS, unpack, ecb } = require('../../energie/adapter/cle-locale');

const PORTS = [6666, 6667];
const LISTEN_MS = 15000;
const KEY = crypto.createHash('md5').update('yGAdlopoPVldABfn').digest(); // clé publique des annonces, la même pour tous les appareils

// Annonce lue, ou null : { address, deviceId, version, supported }. L'adresse est celle de l'expéditeur, pas celle qu'il déclare
function readAnnounce(msg, from) {
  try {
    const f = unpack(msg, msg.readUInt32BE(0) === 0x6699 ? KEY : null);
    if (!f?.ok) return null;
    let p = f.payload;
    if (p[0] !== 0x7b && p.length % 16 === 0) p = ecb(KEY, p, { dec: true });
    const text = p.toString('utf8'), j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const id = String(j.gwId || ''), version = String(j.version || '');
    if (!/^[\w-]{8,40}$/.test(id) || !/^\d\.\d$/.test(version)) return null;
    return { address: from, deviceId: id, version, supported: VERSIONS.includes(version) };
  } catch { return null; }
}

// → { items, seconds }. ports et ms : pour les essais
async function discoverMeters({ ports = PORTS, ms = LISTEN_MS } = {}) {
  const found = new Map(), sockets = [];
  const listen = (port) => new Promise((resolve) => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    s.on('message', (m, r) => { const a = readAnnounce(m, r.address); if (a && found.size < 200) found.set(a.deviceId, a); });
    s.once('error', () => { try { s.close(); } catch { /* déjà fermé */ } resolve(false); });
    s.bind(port, () => { sockets.push(s); resolve(true); });
  });
  const ok = await Promise.all(ports.map(listen));
  if (!ok.some(Boolean)) throw Object.assign(new Error("Recherche impossible : un autre programme de ce PC occupe déjà l'écoute du réseau (ports 6666 et 6667)"), { status: 409 });
  await new Promise((r) => setTimeout(r, ms));
  sockets.forEach((s) => s.close());
  return { items: [...found.values()].sort((a, b) => a.address.localeCompare(b.address, 'fr', { numeric: true })), seconds: Math.round(ms / 1000) };
}

module.exports = { discoverMeters, readAnnounce };

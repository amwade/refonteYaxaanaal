'use strict';
// Appareil joint par un boîtier de site. Les clients des appareils (centrale, terminaux) donnent le boîtier de leur fiche ;
// le gestionnaire des boîtiers, posé au démarrage, fournit le port local qui le relie à l'appareil.
let boxes = null;
const setBoxes = (b) => { boxes = b; }; // { route(id) → (hôte, port) → { host, port }, name(id) }

// Port local relié à un appareil du site, pour une connexion TCP simple (compteur à clé locale)
const route = (via, host, port) => boxes.route(via)(host, port);

async function viaFetch(via, url, opts = {}) {
  if (!via) return fetch(url, opts);
  const u = new URL(url);
  const t = await route(via, u.hostname, Number(u.port) || 80);
  u.hostname = t.host;
  u.port = String(t.port);
  return fetch(u, { ...opts, headers: { ...opts.headers, connection: 'close' } });
}
const boxName = (id) => (id ? boxes?.name(id) ?? '' : '');

module.exports = { setBoxes, route, viaFetch, boxName };

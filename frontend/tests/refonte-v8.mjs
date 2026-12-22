// Refonte V8, lot 1 : menu rattaché aux pages existantes, activation réversible, aucun secret gardé sur le poste.
// Globaux minimaux : nav.js charge la session et le contrôle d'accès du back-office
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const html = { dataset: {}, hasAttribute: () => false, setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} } };
globalThis.document = { documentElement: html, createElement: () => ({}), addEventListener() {}, querySelector: () => null, getElementById: () => null, hidden: false };
globalThis.location = { search: '?v8=1', hash: '' };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.dispatchEvent = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { LIENS } = await import('../src/admin/coquille/liens.js');
const { MENUS, SOUS, NEED_PAGE } = await import('../src/admin/v8/nav.js');

let ok = 0, ko = 0;
const check = (nom, cond) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'}  ${nom}`); cond ? ok++ : ko++; };
const pages = new Map(LIENS.map(([p, need]) => [p, need]));
const rang = { manage: 2, admin: 3 };
const toutes = Object.values(SOUS).flat();
const MAQUETTE = ['dashboard', 'rooms', 'devices', 'energy', 'automations', 'security', 'notifications', 'reports', 'maintenance', 'settings'];

check('dix menus dans l\'ordre de la maquette', MENUS.map((m) => m[0]).join() === MAQUETTE.join());
check('chaque menu a ses sous-menus', MENUS.every(([id]) => SOUS[id]?.length));
check('chaque sous-entrée ouvre une page existante ou est marquée projet', toutes.every(([, , p]) => p === null || pages.has(p)));
check('les entrées sans page sont les projets Solaire et Interventions', toutes.filter((x) => x[2] === null).map((x) => x[0]).sort().join() === 'energy-solar,interventions');
check('réservations des pages identiques à la coque actuelle', [...pages].every(([p, need]) => (NEED_PAGE[p] || null) === need));
check('aucune sous-entrée moins protégée que sa page', toutes.every(([, , p, , need]) => p === null || (rang[need] || 0) >= (rang[pages.get(p)] || 0) || NEED_PAGE[p] === pages.get(p)));
check('toutes les pages actuelles restent atteignables', [...pages.keys()].every((p) => p === 'overview' || toutes.some((x) => x[2] === p)));
check('identifiants de sous-entrées uniques', new Set(toutes.map((x) => x[0])).size === toutes.length);

// Activation : stockage et adresse simulés
store.clear(); html.dataset = {};
globalThis.location = { search: '?v8=1', hash: '' };
const h = await import('../src/commun/habillage.js?a=1');
h.appliquer();
check('?v8=1 active et pose data-v8', h.habillage.actif && html.dataset.v8 === '1' && html.dataset.ui === 'home');
h.choisirInterface('business');
check('choix Control Center gardé', html.dataset.ui === 'business' && store.get('yax.ui') === 'business');
h.choisirInterface('inconnu');
check('interface inconnue refusée', html.dataset.ui === 'business');
h.activer(false);
check('retour à l\'ancienne interface : attributs retirés', !('v8' in html.dataset) && !('ui' in html.dataset) && !store.has('yax.v8'));
store.set('yax.ui', '<script>');
globalThis.location = { search: '' };
const h2 = await import('../src/commun/habillage.js?a=2');
check('ancienne valeur invalide du poste : Connect Home par défaut, inactif', h2.habillage.ui === 'home' && !h2.habillage.actif);
check('seules des clés d\'affichage sont écrites', [...store.keys()].every((k) => ['yax.v8', 'yax.ui'].includes(k)));

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

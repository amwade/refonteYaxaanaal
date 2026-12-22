// Refonte V8, lot 1 : menu rattaché aux pages existantes, activation réversible, aucun secret gardé sur le poste.
import { LIENS } from '../src/admin/coquille/liens.js';
import { MENU_V8, ICONE_V8 } from '../src/admin/coquille/menu-v8.js';

let ok = 0, ko = 0;
const check = (nom, cond) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'}  ${nom}`); cond ? ok++ : ko++; };
const pages = new Map(LIENS.map(([p, need]) => [p, need]));
const rang = { manage: 2, admin: 3 };

check('chaque entrée ouvre une page existante', MENU_V8.every(([, , page]) => pages.has(page)));
check('chaque sous-entrée ouvre une page existante ou est marquée projet', MENU_V8.every(([, , , , sous]) => sous.every(([, p]) => p === null || pages.has(p))));
check('aucune entrée moins protégée que sa page', MENU_V8.every(([, , page, need]) => (rang[need] || 0) >= (rang[pages.get(page)] || 0)));
check('aucune sous-entrée moins protégée que sa page', MENU_V8.every(([, , , need, sous]) => sous.every(([, p, sn]) => p === null || Math.max(rang[sn] || 0, rang[need] || 0) >= (rang[pages.get(p)] || 0))));
check('chaque entrée a une icône', MENU_V8.every(([id]) => pages.has(ICONE_V8[id])));
check('dix entrées comme la maquette', MENU_V8.length === 10);
check('toutes les pages actuelles restent atteignables', [...pages.keys()].every((p) => MENU_V8.some(([, , page, , sous]) => page === p || sous.some(([, sp]) => sp === p))));

// Activation : stockage et adresse simulés
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const html = { dataset: {} };
globalThis.document = { documentElement: html, createElement: () => ({}) };
globalThis.location = { search: '?v8=1' };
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

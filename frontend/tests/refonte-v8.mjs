// Refonte V8 : menu rattaché aux pages existantes, activation réversible, aucun secret gardé sur le poste (lot 1) ;
// section gardée au rechargement, pièce choisie, règles d'affichage des équipements et des pièces (lot 3).
// Globaux minimaux : nav.js charge la session et le contrôle d'accès du back-office
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
// Onglet du navigateur rechargé sur la section Espaces et pièces (page partagée avec Équipements et Capteurs)
const session = new Map([['yax.v8.sous', 'rooms']]);
globalThis.sessionStorage = { getItem: (k) => (session.has(k) ? session.get(k) : null), setItem: (k, v) => session.set(k, String(v)), removeItem: (k) => session.delete(k) };
const html = { dataset: {}, hasAttribute: () => false, setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} } };
globalThis.document = { documentElement: html, createElement: () => ({}), addEventListener() {}, querySelector: () => null, getElementById: () => null, hidden: false };
globalThis.location = { search: '?v8=1', hash: '' };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.dispatchEvent = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { LIENS } = await import('../src/admin/coquille/liens.js');
const { MENUS, SOUS, NEED_PAGE, ECRANS_V8, nav, suivre, filtres, voirPiece, sousVisible, menuVisible } = await import('../src/admin/v8/nav.js');
const D = await import('../src/admin/v8/donnees.js');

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

// Lot 3 : navigation
check('écrans refaits : des sections qui existent', [...ECRANS_V8].every((id) => toutes.some((x) => x[0] === id)));
suivre('overview');
check('démarrage sur la vue d\'ensemble : tableau de bord', nav.sous === 'dashboard');
suivre('devices');
check('rechargement : la section gardée (Espaces et pièces) est rouverte, pas Équipements', nav.sous === 'rooms');
globalThis.location = { search: '', hash: 'devices' };
voirPiece('Bâtiment A\u001fSalle 1');
check('pièce choisie : écran Équipements filtré sur elle, autres filtres remis à zéro', nav.sous === 'devices' && filtres.piece === 'Bâtiment A\u001fSalle 1' && filtres.etat === 'tous' && filtres.recherche === '' && session.get('yax.v8.sous') === 'devices');
check('section gardée seulement pour l\'onglet du navigateur (sessionStorage), sans secret', [...session.keys()].join() === 'yax.v8.sous');

// Connect Home : pas d'Administration (maquette) ; paramètres du site gardés pour un compte qui peut les régler
// (mêmes instances de la session et de l'habillage que nav.js)
const { session: sess } = await import('../src/commun/session.js');
const { habillage: hab } = await import('../src/commun/habillage.js');
const sx = (id) => sousVisible(toutes.find((x) => x[0] === id));
sess.me = { can: { operate: true, manage: true, admin: true } };
hab.ui = 'nexus';
check('Nexus : Administration complète pour un administrateur', menuVisible('settings', 'nexus') && sx('settings') && sx('users') && sx('system'));
hab.ui = 'home';
check('Connect Home : Administration absente du menu, comptes et sauvegarde masqués', !menuVisible('settings', 'home') && !sx('users') && !sx('system'));
check('Connect Home : paramètres du site, horaires et tarifs gardés', sx('settings') && sx('schedules') && sx('energy-tariffs'));
sess.me = { can: { operate: true } };
check('Connect Home : paramètres du site fermés à un opérateur', !sx('settings') && !sx('schedules'));
sess.me = null;

// Lot 3 : règles d'affichage
const dv = (o) => ({ id: o.id || 'x', name: 'Équipement', online: true, relay: true, type: 'ac', status: { output: false, apower: 0 }, ...o });
const ps = D.piecesDe([dv({ id: 1, building: 'B', room: 'Salle 2' }), dv({ id: 2, building: 'A', room: 'Salle 1', status: { output: true, apower: 40 } }),
  dv({ id: 3, building: '', room: 'Hall' }), dv({ id: 4, building: 'A', room: '' }), dv({ id: 5, building: ' A ', room: 'Salle 1 ' })]);
check('pièces : bâtiment puis pièce, lieux non renseignés en dernier', ps.map((p) => `${p.batiment}/${p.nom}`).join() === 'A/Salle 1,A/Sans pièce,B/Salle 2,/Hall');
check('pièces : même pièce malgré les espaces saisis, nombre et équipements en marche', ps[0].n === 2 && ps[0].actifs === 1);
check('état : hors ligne', D.etatEquipement(dv({ online: false }))[1] === 'Hors ligne');
check('état : en attente de raccordement (pas une panne)', D.etatEquipement(dv({ online: false, link: { state: 'waiting' } }))[1] === 'En attente de raccordement');
check('état : en marche hors horaires en orange', D.etatEquipement(dv({ offHoursNow: true, status: { output: true, apower: 450 } })).join() === 'warn,En marche hors horaires');
check('état : éclairage allumé hors horaires', D.etatEquipement(dv({ type: 'light', offHoursNow: true, status: { output: true, apower: 12 } }))[1] === 'Allumé hors horaires');
check('état : sous 3 W, pas de « hors horaires » (même règle que la fiche)', D.etatEquipement(dv({ offHoursNow: true, status: { output: true, apower: 1 } }))[1] === 'En marche');
check('état : module de mesure seule', D.etatEquipement(dv({ relay: false }))[1] === 'Mesure seule');
check('filtre « Hors horaires »', D.selonEtat(dv({ offHoursNow: true, status: { output: true, apower: 450 } }), 'hors-horaires') && !D.selonEtat(dv({}), 'hors-horaires'));
check('filtre « Actifs » : en marche et en ligne', D.selonEtat(dv({ status: { output: true } }), 'actifs') && !D.selonEtat(dv({ online: false, status: { output: true } }), 'actifs'));
check('recherche : pièce sans tenir compte de la casse, jamais l\'adresse du module', D.correspond(dv({ room: 'Salle 1' }), 'SALLE') && !D.correspond(dv({ host: '192.0.2.15' }), '192.0'));
check('puissance : une décimale sous 10 W', D.watts(0.4) === '0,4 W' && D.watts(0) === '0 W');
const cp = (o) => D.pastilleCapteur({ state: 'ok', kind: 'climate', values: { temperature: 25, battery: 90 }, ...o });
check('capteur : « En ligne » quand tout va bien, même pour un détecteur sans mouvement', cp({}).join() === 'good,En ligne' && cp({ kind: 'motion', motion: false }).join() === 'good,En ligne');
check('capteur muet : texte court en orange', cp({ state: 'silent', heardAt: Date.now() - 3600e3 }).join() === 'warn,Aucune nouvelle');
check('capteur : module relais injoignable en rouge, première lecture en gris', cp({ state: 'module' }).join() === 'bad,Module relais injoignable' && cp({ state: 'wait' })[0] === '');
check('capteur : pile faible en orange', cp({ values: { battery: 15 } })[0] === 'warn' && cp({ values: { battery: 15 } })[1].startsWith('Pile faible'));

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

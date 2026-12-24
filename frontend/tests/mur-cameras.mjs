// Mur de caméras dans un navigateur simulé : dispositions, pages, placement gardé sur le poste, agrandissement,
// flux principal ou secondaire, images fixes, états vide et injoignable.
import { JSDOM, VirtualConsole } from 'jsdom';
import { readFileSync } from 'node:fs';

const fichier = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const PAGE = fichier('../mur-cameras.html').replace(/<script[\s\S]*?<\/script>/g, '');

const attendre = (ms = 80) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };

const cam = (n, o = {}) => ({ id: `c${n}`, name: `Caméra ${n}`, room: n === 1 ? 'Hall' : '', site: 'principal', online: true, live: true, hasSubStream: true, hasSnapshot: true, ...o });

async function ouvrir({ cameras, sites, choix, role, video = { installed: false, running: false } }) {
  const erreurs = [], appels = [];
  const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.join(' '))).on('warn', () => {});
  const dom = new JSDOM(PAGE, { runScripts: 'outside-only', url: 'http://127.0.0.1/mur-cameras', virtualConsole: vc, pretendToBeVisual: true });
  const w = dom.window, minuteurs = [];
  w.setInterval = (f, ms) => { minuteurs.push({ f, ms }); return 0; };
  w.clearInterval = () => {};
  w.HTMLElement.prototype.requestFullscreen = async function () { appels.push('plein écran'); };
  if (choix) w.localStorage.setItem('yax.murcam', JSON.stringify(choix));
  w.URL.createObjectURL = () => 'blob:essai';
  w.URL.revokeObjectURL = () => {};
  w.fetch = async (url) => {
    appels.push(String(url));
    const route = String(url).replace(/^\/api\//, '').split('?')[0];
    if (route.endsWith('/snapshot')) return { status: 200, ok: true, blob: async () => ({}) };
    const r = route === 'cameras' ? cameras : route === 'video' ? video : route === 'config' ? { sites } : route === 'auth/me' ? { user: role ? { role } : null } : null;
    return r ? { status: 200, ok: true, json: async () => structuredClone(r) } : { status: 500, ok: false, json: async () => ({}) };
  };
  w.eval(fichier('../dist-essai/murcameras.js'));
  await attendre(150);
  const d = w.document;
  return {
    w, d, erreurs, appels, minuteurs,
    noms: () => [...d.querySelectorAll('.mur-case')].map((x) => x.dataset.cam || '-').join(' '),
    cliquer: async (s) => { d.querySelector(s).click(); await attendre(); },
    changer: async (s, v) => { const e = d.querySelector(s); e.value = v; e.dispatchEvent(new w.Event('change', { bubbles: true })); await attendre(); },
    touche: async (key) => { d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true })); await attendre(); },
    seconde: async (n = 1) => { const m = minuteurs.find((x) => x.ms === 1000); for (let i = 0; i < n; i += 1) m.f(); await attendre(); },
    gardé: () => JSON.parse(w.localStorage.getItem('yax.murcam'))
  };
}

const sept = [1, 2, 3, 4, 5, 6, 7].map((n) => cam(n));
let m = await ouvrir({ cameras: sept });
check('quatre cases par défaut, deux pages', m.noms() === 'c1 c2 c3 c4' && m.d.querySelector('[data-page-n]').textContent === 'Page 1/2', m.noms());
check('lecture par la vue de la supervision', m.appels.some((u) => u === '/api/cameras?vue=supervision'), m.appels.join(' '));
check('images demandées pour les seules cases affichées', ['c1', 'c4'].every((c) => m.appels.some((u) => u.includes(`/${c}/snapshot`))) && !m.appels.some((u) => u.includes('/c5/snapshot')));
check('image et nom avec la pièce', m.d.querySelector('[data-cam="c1"] img') && m.d.querySelector('[data-cam="c1"] .mur-n').textContent === 'Caméra 1 · Hall');
await m.cliquer('[data-page="1"]');
check('page suivante, cases libres', m.noms() === 'c5 c6 c7 -', m.noms());
await m.touche('ArrowRight');
check('flèche du clavier : retour à la première page', m.noms() === 'c1 c2 c3 c4', m.noms());
await m.cliquer('[data-cases="9"]');
check('neuf cases, une seule page', m.noms() === 'c1 c2 c3 c4 c5 c6 c7 - -' && !m.d.querySelector('[data-page-n]'), m.noms());
await m.cliquer('[data-cases="6"]');
await m.cliquer('[data-placer]');
await m.changer('[data-cam="c1"] .mur-choix', 'c3');
check('placement : les deux caméras échangent leur case', m.noms() === 'c3 c2 c1 c4 c5 c6', m.noms());
check('placement gardé sur le poste', m.gardé().ordre.slice(0, 3).join(' ') === 'c3 c2 c1' && m.gardé().cases === 6, JSON.stringify(m.gardé()));
await m.cliquer('[data-placer]');
await m.cliquer('[data-cam="c2"] .mur-zoom');
check('agrandissement', m.noms() === 'c2', m.noms());
await m.touche('Escape');
check('Échap : retour au mur', m.noms() === 'c3 c2 c1 c4 c5 c6', m.noms());
await m.changer('select[name="defilement"]', '10');
await m.seconde(9);
check('pas de défilement avant le délai', m.noms().startsWith('c3'), m.noms());
await m.seconde(1);
check('défilement au bout de 10 s', m.noms() === 'c7 - - - - -', m.noms());
await m.cliquer('[data-plein]');
check('plein écran demandé au navigateur', m.appels.includes('plein écran'));
check('aucune erreur', !m.erreurs.length, m.erreurs.join(' | '));

m = await ouvrir({ cameras: sept, choix: { cases: 6, ordre: ['c7', 'disparue', 'c1'], defilement: 'x', mode: 'autre' } });
check('choix repris au retour, valeurs inconnues ignorées', m.noms() === 'c7 c1 c2 c3 c4 c5' && m.d.querySelector('select[name="defilement"]').value === '0', m.noms());

m = await ouvrir({ cameras: [cam(1), cam(2, { online: false }), cam(3, { hasSubStream: false }), cam(4, { snapshotPausedUntil: Date.now() + 60000 }), cam(5), cam(6)], choix: { cases: 6 }, video: { installed: true, running: true } });
check('hors ligne : message, aucune image demandée', m.d.querySelector('[data-cam="c2"] .cam-center').textContent === 'Caméra hors ligne' && !m.appels.some((u) => u.includes('/c2/snapshot')));
check('mot de passe refusé : aucune demande', m.d.querySelector('[data-cam="c4"] .cam-center').textContent.startsWith('Mot de passe refusé') && !m.appels.some((u) => u.includes('/c4/snapshot')));

m = await ouvrir({ cameras: [cam(1, { restricted: true, live: false, hasSnapshot: false })] });
check('contenu non autorisé depuis Internet : seulement l\'état', m.d.querySelector('[data-cam="c1"] .cam-center').textContent === 'Contenu non autorisé depuis Internet' && !m.appels.some((u) => u.includes('/c1/')));

m = await ouvrir({ cameras: [cam(1), cam(2, { site: 'maison' })], sites: [{ id: 'principal', name: 'EPT' }, { id: 'maison', name: 'Ma maison' }] });
await m.changer('select[name="site"]', 'maison');
check('choix du site', m.noms() === 'c2 - - -', m.noms());

for (const [role, attendu] of [[null, false], ['operator', false], ['manager', true]]) {
  m = await ouvrir({ cameras: [cam(1)], role });
  await m.cliquer('[data-cam="c1"] .mur-zoom');
  check(`lien des réglages ${attendu ? 'affiché' : 'absent'} (${role || 'sans session'})`, Boolean(m.d.querySelector('[data-reglages]')) === attendu && (!attendu || m.d.querySelector('[data-reglages]').getAttribute('href') === '/admin/#cameras/c1'));
}

m = await ouvrir({ cameras: [] });
check('état vide', m.d.querySelector('.mur-vide')?.textContent === "Aucune caméra. Les caméras s'ajoutent dans l'espace client.");
m = await ouvrir({ cameras: null });
check('passerelle injoignable', /Passerelle injoignable depuis/.test(m.d.querySelector('.offline-banner')?.textContent || '') && m.d.querySelector('.mur-vide')?.textContent === 'Chargement des caméras…');

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

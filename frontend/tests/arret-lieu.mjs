// Éteindre une pièce ou un bâtiment, dans un navigateur simulé : poste connecté seulement, cases cochées d'office,
// une commande par équipement coché, échec partiel, bouton retiré quand plus rien n'est en marche.
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const attendre = (ms = 80) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };

async function ouvrir({ connecte, page = '' }) {
  const eq = (id, name, type, building, room, o = {}) => ({ id, name, type, typeLabel: type, building, room, relay: true, online: true, status: { output: true, apower: 50 }, ...o });
  const equipements = [
    eq('lampe', 'Lampe', 'light', 'Bâtiment A', 'Bureau'),
    eq('clim', 'Climatiseur', 'ac', 'Bâtiment A', 'Salle'),
    eq('frigo', 'Réfrigérateur', 'other', 'Bâtiment A', 'Bureau'),
    eq('panne', 'Ventilateur', 'other', 'Bâtiment A', 'Bureau', { online: false, status: null }),
    eq('mesure', 'Compteur', 'other', 'Bâtiment A', 'Salle', { relay: false }),
    eq('eteinte', 'Veilleuse', 'light', 'Bâtiment B', 'Hall', { status: { output: false, apower: 0 } })
  ];
  const envois = [], refuses = new Set();
  const erreurs = [];
  const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.join(' '))).on('warn', () => {});
  const dom = new JSDOM(sansScripts('../index.html'), { runScripts: 'outside-only', url: `http://127.0.0.1/${page}`, virtualConsole: vc });
  const w = dom.window, d = w.document;
  w.setInterval = () => 0;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.CSS = { escape: (s) => String(s) };
  w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
  w.Chart = class { static defaults = { font: {} }; constructor(ctx, cfg) { this.data = cfg.data; } update() {} destroy() {} };
  const rep = (status, body) => ({ status, ok: status < 300, json: async () => structuredClone(body) });
  w.fetch = async (url, o = {}) => {
    const route = String(url).replace(/^\/api\/?/, '').split('?')[0];
    const m = route.match(/^devices\/(\w+)\/switch$/);
    if (m && o.method === 'POST') {
      envois.push([m[1], JSON.parse(o.body).on]);
      if (refuses.has(m[1])) return rep(502, { error: 'Module injoignable' });
      equipements.find((x) => x.id === m[1]).status = { output: false, apower: 0 };
      return rep(200, {});
    }
    if (route === 'config') return rep(200, { bucketMinutes: 5, tariffPerKwh: 100, currency: 'FCFA', siteName: 'Essai', occupancy: { start: '00:00', end: '24:00', days: [0, 1, 2, 3, 4, 5, 6] } });
    if (route === 'auth/me') return rep(200, { user: connecte ? { name: 'Essai', role: 'operator', can: { operate: true } } : null });
    if (route === 'devices') return rep(200, equipements);
    if (route === 'video') return rep(200, { installed: false, running: false });
    if (route.endsWith('/history') || ['cameras', 'alarms', 'sensors', 'events', 'alerts'].includes(route)) return rep(200, []);
    return rep(404, { error: 'Introuvable' });
  };
  w.eval(lire('../pages/theme.js'));
  w.eval(lire('../dist-essai/supervision.js'));
  await attendre(250);
  return { w, d, envois, refuses, erreurs };
}
const txt = (d, s) => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim();
const boutons = (d, zone) => [...d.querySelectorAll(`${zone} .place-off`)].map((b) => b.getAttribute('aria-label'));
const cases = (d) => [...d.querySelectorAll('#m-off input[name=off]')].map((c) => `${c.value}:${c.checked ? 1 : 0}`).join(' ');
const valider = async (w, d) => { d.querySelector('#m-off').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await attendre(200); };

{
  const { d, erreurs } = await ouvrir({ connecte: false });
  check('sans session : aucun bouton', !d.querySelector('.place-off'), boutons(d, 'body'));
  check('sans session : aucune erreur', !erreurs.length, erreurs);
}
{
  const { w, d, envois, refuses, erreurs } = await ouvrir({ connecte: true });
  check('bouton sur le bâtiment en marche seulement', boutons(d, '#dev-grid').join() === 'Éteindre : Bâtiment A', boutons(d, '#dev-grid'));
  d.querySelector('#dev-grid .place-off').click(); await attendre();
  check('titre : le lieu', txt(d, '#m-off-t') === 'Éteindre : Bâtiment A', txt(d, '#m-off-t'));
  check('éclairage et climatiseur cochés, autre non', cases(d).split(' ').sort().join(' ') === 'clim:1 frigo:0 lampe:1', cases(d));
  check('hors ligne et sans relais signalés', /1 hors ligne, non proposé\./.test(txt(d, '#m-off')) && /1 sans relais/.test(txt(d, '#m-off')), txt(d, '#m-off'));
  check('nombre sur le bouton de validation', txt(d, '#m-off-ok') === 'Éteindre 2 équipements', txt(d, '#m-off-ok'));
  refuses.add('clim');
  await valider(w, d);
  check('une commande par équipement coché, jamais les autres', envois.map((e) => e.join()).sort().join(' ') === 'clim,false lampe,false', JSON.stringify(envois));
  check('échec partiel : fenêtre gardée avec le motif', !d.querySelector('#m-off').hidden && txt(d, '#m-off .form-err') === 'Non éteint : Climatiseur : Module injoignable', txt(d, '#m-off .form-err'));
  check('échec partiel : le titre reste le lieu, la case reste cochée', txt(d, '#m-off-t') === 'Éteindre : Bâtiment A' && cases(d).split(' ').sort().join(' ') === 'clim:1 frigo:0', cases(d));
  refuses.clear(); envois.length = 0;
  await valider(w, d);
  check('second essai : seul le climatiseur', envois.map((e) => e.join()).join(' ') === 'clim,false' && d.querySelector('#m-off').hidden, JSON.stringify(envois));
  check('le réfrigérateur en marche garde le bouton', boutons(d, '#dev-grid').length === 1, boutons(d, '#dev-grid'));
  check('connecté : aucune erreur', !erreurs.length, erreurs);
}
{
  const { w, d, erreurs } = await ouvrir({ connecte: true, page: '#devices' });
  check('sans regroupement ni lieu choisi : pas de bouton', !d.querySelector('#page-devices .place-off'), boutons(d, '#page-devices'));
  const piece = d.querySelector('select[data-place="room"]');
  piece.value = 'Bureau'; piece.dispatchEvent(new w.Event('change', { bubbles: true })); await attendre();
  check('pièce choisie : bouton dans la barre', txt(d, '.place-bar .place-off') === 'Éteindre la pièce' && boutons(d, '.place-bar').join() === 'Éteindre la pièce : Bureau', boutons(d, '.place-bar'));
  d.querySelector('.place-bar .place-off').click(); await attendre();
  check('pièce : ses équipements seulement', cases(d).split(' ').sort().join(' ') === 'frigo:0 lampe:1', cases(d));
  d.querySelector('#m-off [data-close]').click(); await attendre();
  piece.value = ''; piece.dispatchEvent(new w.Event('change', { bubbles: true })); await attendre();
  d.querySelector('[data-place-group="room"]').click(); await attendre();
  check('regroupé par pièce : un bouton par pièce en marche', boutons(d, '#dev-detail').join() === 'Éteindre : Bâtiment A › Bureau,Éteindre : Bâtiment A › Salle', boutons(d, '#dev-detail'));
  d.querySelectorAll('#dev-detail .place-off')[1].click(); await attendre();
  check('pièce « Salle » : le climatiseur, le compteur signalé', cases(d) === 'clim:1' && /1 sans relais/.test(txt(d, '#m-off')), cases(d));
  check('pièces : aucune erreur', !erreurs.length, erreurs);
}
console.log(`${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

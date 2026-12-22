// Filtres de la liste des équipements (Domotique et énergie) dans un navigateur simulé : nombres, fiches affichées,
// combinaison avec la pièce et la recherche, groupes vides masqués, message quand rien ne correspond.
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const attendre = (ms = 80) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };

const eq = (id, name, room, o = {}) => ({ id, name, type: 'light', typeLabel: 'Éclairage', building: 'Bâtiment A', room, relay: true, online: true, status: { output: true, apower: 50 }, ...o });
const equipements = [
  eq('nuit', 'Couloir', 'Hall', { offHoursNow: true }),
  eq('jour', 'Bureau', 'Bureau'),
  eq('arret', 'Veilleuse', 'Bureau', { status: { output: false, apower: 0 } }),
  eq('panne', 'Coffret', 'Hall', { online: false, status: null }),
  eq('mesure', 'Compteur', 'Bureau', { relay: false, status: { apower: 120 } })
];
const erreurs = [];
const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.join(' '))).on('warn', () => {});
const dom = new JSDOM(sansScripts('../index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1/#devices', virtualConsole: vc });
const w = dom.window, d = w.document;
w.setInterval = () => 0;
w.matchMedia = () => ({ matches: false, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.CSS = { escape: (s) => String(s) };
w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
w.Chart = class { static defaults = { font: {} }; constructor(ctx, cfg) { this.data = cfg.data; } update() {} destroy() {} };
w.fetch = async (url) => {
  const route = String(url).replace(/^\/api\/?/, '').split('?')[0];
  const r = route === 'config' ? { bucketMinutes: 5, currency: 'FCFA', siteName: 'Essai', occupancy: { start: '00:00', end: '24:00', days: [0, 1, 2, 3, 4, 5, 6] } }
    : route === 'auth/me' ? { user: null } : route === 'devices' ? equipements : route === 'video' ? { installed: false }
      : route.endsWith('/history') || ['cameras', 'alarms', 'sensors'].includes(route) ? [] : undefined;
  return r === undefined ? { status: 404, ok: false, json: async () => ({ error: 'Introuvable' }) } : { status: 200, ok: true, json: async () => structuredClone(r) };
};
w.eval(lire('../pages/theme.js'));
w.eval(lire('../dist-essai/supervision.js'));
await attendre(250);

const nombres = () => [...d.querySelectorAll('.etat-filtre button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
const fiches = () => [...d.querySelectorAll('#dev-detail article')].filter((a) => !a.hidden).map((a) => a.id.slice(4)).sort().join(' ');
const choisir = async (k) => { d.querySelector(`[data-etat="${k}"]`).click(); await attendre(); };
const piece = async (v) => { const s = d.querySelector('select[data-place="room"]'); s.value = v; s.dispatchEvent(new w.Event('change', { bubbles: true })); await attendre(); };

check('quatre filtres avec leur nombre', nombres() === 'Tous 5 | En marche 3 | Hors horaires 1 | Hors ligne 1', nombres());
check('sans filtre : tout est affiché', fiches() === 'arret jour mesure nuit panne', fiches());
await choisir('marche');
check('en marche : relais fermés et mesure au-dessus du seuil', fiches() === 'jour mesure nuit', fiches());
check('bouton choisi annoncé', d.querySelector('[data-etat="marche"]').getAttribute('aria-pressed') === 'true');
await choisir('horaires');
check('hors horaires', fiches() === 'nuit', fiches());
await choisir('ligne');
check('hors ligne', fiches() === 'panne', fiches());
await piece('Bureau');
check('avec la pièce : nombres de la pièce', nombres() === 'Tous 3 | En marche 2 | Hors horaires 0 | Hors ligne 0', nombres());
check('rien ne correspond : message', fiches() === '' && d.querySelector('.etat-vide')?.textContent === 'Aucun équipement hors ligne à cet endroit.', d.querySelector('.etat-vide')?.textContent);
await choisir('tous');
check('retour à « Tous » : message retiré', fiches() === 'arret jour mesure' && !d.querySelector('.etat-vide'), fiches());
await piece('');
d.querySelector('[data-place-group="room"]').click(); await attendre();
await choisir('horaires');
const groupes = () => [...d.querySelectorAll('#dev-detail .place-group')].filter((g) => !g.hidden).map((g) => g.querySelector('h3').textContent.trim()).join();
check('regroupé : les pièces sans résultat sont masquées', groupes() === 'Bâtiment A › Hall', groupes());
check('le tableau de bord n’est pas filtré', [...d.querySelectorAll('#dev-grid .dev-row:not([aria-hidden])')].filter((l) => !l.hidden).length === 5);
check('aucune erreur', !erreurs.length, erreurs);
console.log(`${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

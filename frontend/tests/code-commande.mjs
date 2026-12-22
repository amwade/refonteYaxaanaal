// Équipement protégé par un code de commande, dans un navigateur simulé (supervision, poste connecté) : le premier essai part sans code,
// la fenêtre de commande demande le code, un code faux garde la fenêtre ouverte avec le message du serveur, le bon code commande.
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const attendre = (ms = 80) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };

const eq = (id, name, o = {}) => ({ id, name, type: 'ac', typeLabel: 'Climatiseur', building: 'Bâtiment A', room: 'Salle', relay: true, online: true, status: { output: true, apower: 900 }, ...o });
const equipements = [eq('clim', 'Climatiseur', { codeLock: true }), eq('lampe', 'Lampe', { type: 'light', typeLabel: 'Éclairage' })];
const envois = [], erreurs = [];
const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.join(' '))).on('warn', () => {});
const dom = new JSDOM(sansScripts('../index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1/', virtualConsole: vc });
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
    const b = JSON.parse(o.body);
    envois.push([m[1], b.on, b.code ?? null]);
    if (m[1] === 'clim') {
      if (!b.code) return rep(403, { error: 'Climatiseur est protégé par un code de commande', reason: 'code' });
      if (b.code !== '4821') return rep(403, { error: 'Code incorrect (encore 4 essais avant blocage des commandes)', reason: 'code' });
    }
    equipements.find((x) => x.id === m[1]).status = { output: b.on, apower: b.on ? 900 : 0 };
    return rep(200, {});
  }
  if (route === 'config') return rep(200, { bucketMinutes: 5, tariffPerKwh: 100, currency: 'FCFA', siteName: 'Essai', occupancy: { start: '00:00', end: '24:00', days: [0, 1, 2, 3, 4, 5, 6] } });
  if (route === 'auth/me') return rep(200, { user: { name: 'Essai', role: 'operator', can: { operate: true } } });
  if (route === 'devices') return rep(200, equipements);
  if (route === 'video') return rep(200, { installed: false, running: false });
  if (route.endsWith('/history') || ['cameras', 'alarms', 'sensors', 'events', 'alerts'].includes(route)) return rep(200, []);
  return rep(404, { error: 'Introuvable' });
};
w.eval(lire('../pages/theme.js'));
w.eval(lire('../dist-essai/supervision.js'));
await attendre(250);

const txt = (s) => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim();
const interrupteur = (id) => d.querySelector(`#dev-grid button.switch[data-id="${id}"]`);
const soumettre = async (code) => {
  const f = d.querySelector('#m-relay'); f.querySelector('input[name=code]').value = code;
  f.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await attendre(200);
};

interrupteur('lampe').click(); await attendre(200);
check('équipement sans code : une seule commande, aucune fenêtre', envois.length === 1 && envois[0].join() === 'lampe,false,' && d.querySelector('#m-relay').hidden, JSON.stringify(envois));
envois.length = 0;
interrupteur('clim').click(); await attendre(200);
check('équipement protégé : premier essai sans code', envois.length === 1 && envois[0].join() === 'clim,false,', JSON.stringify(envois));
check('la fenêtre demande le code', !d.querySelector('#m-relay').hidden && /Éteindre · Climatiseur/.test(txt('#m-relay-t')) && !d.querySelector('#m-relay-code').hidden, txt('#m-relay-t'));
check('le texte dit que l\'équipement est protégé', /protégé/.test(txt('#m-relay-d')), txt('#m-relay-d'));
await soumettre('0000');
check('code faux : fenêtre gardée avec le message du serveur', !d.querySelector('#m-relay').hidden && /encore 4 essais/.test(txt('#m-relay .form-err')), txt('#m-relay .form-err'));
await soumettre('4821');
check('bon code : envoyé avec la commande, fenêtre fermée', envois.at(-1).join() === 'clim,false,4821' && d.querySelector('#m-relay').hidden, JSON.stringify(envois));
check('aucune erreur dans la page', !erreurs.length, erreurs.slice(0, 2).join(' | '));

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

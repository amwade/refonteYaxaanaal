// Objectif du mois sur le tableau de bord, dans un navigateur simulé : absent, en cours, rythme trop élevé, dépassé.
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };

async function ouvrir(objective) {
  const mois = { period: 'month', currency: 'FCFA', since: '2026-10-14', days: 11, objective,
    devices: [{ id: 'clim', name: 'Climatiseur', type: 'ac', building: '', room: '', site: 'principal', tariff: 100, cmp: { wh: 9000, prevWh: 10000, ok: true } }],
    buckets: Array.from({ length: 12 }, (_, i) => ({ key: `m${i}`, ts: new Date(2026, 11, 1 + i).getTime(), d: { clim: [1000, 0] } })) };
  const erreurs = [];
  const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.join(' '))).on('warn', () => {});
  const dom = new JSDOM(sansScripts('../index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1/', virtualConsole: vc });
  const w = dom.window, d = w.document;
  w.setInterval = () => 0;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.CSS = { escape: (s) => String(s) };
  w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
  w.Chart = class { static defaults = { font: {} }; constructor(ctx, cfg) { this.data = cfg.data; } update() {} destroy() {} };
  w.fetch = async (url) => {
    const route = String(url).replace(/^\/api\/?/, '').split('?')[0];
    const r = route === 'config' ? { bucketMinutes: 5, tariffPerKwh: 100, currency: 'FCFA', siteName: 'Essai', occupancy: { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] } }
      : route === 'auth/me' ? { user: null } : route === 'energy/history' ? mois : route === 'video' ? { installed: false }
        : route.endsWith('/history') || ['devices', 'cameras', 'alarms', 'sensors'].includes(route) ? [] : undefined;
    return r === undefined ? { status: 404, ok: false, json: async () => ({ error: 'Introuvable' }) } : { status: 200, ok: true, json: async () => structuredClone(r) };
  };
  w.eval(lire('../pages/theme.js'));
  w.eval(lire('../dist-essai/supervision.js'));
  await attendre(200);
  const txt = (s) => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim();
  return { d, txt, erreurs, jauge: d.querySelector('.obj-bar') };
}

let p = await ouvrir(null);
check('sans objectif : ni jauge ni rythme', !p.jauge && !p.d.querySelector('#k-obj-pace') && p.txt('#k-month') === '12,0', p.txt('#k-month-box'));
p = await ouvrir({ month: '2026-12', targetWh: 20000, wh: 12000, pct: 60, projectedWh: 31000 });
check('en cours : part et jauge', p.txt('#k-obj') === 'sur un objectif de 20,0 kWh · 60 %' && p.jauge.getAttribute('aria-valuenow') === '60' && !p.jauge.classList.contains('warn'), p.txt('#k-month-box'));
check('rythme au-dessus de l’objectif : en orange', /environ 31,0 kWh au 31 /.test(p.txt('#k-obj-pace')) && p.d.querySelector('#k-obj-pace').classList.contains('warn'), p.txt('#k-obj-pace'));
p = await ouvrir({ month: '2026-12', targetWh: 14000, wh: 12000, pct: 85, projectedWh: 13000 });
check('à 80 % : jauge en orange, rythme sous l’objectif sans orange', p.jauge.classList.contains('warn') && !p.d.querySelector('#k-obj-pace').classList.contains('warn'), p.txt('#k-month-box'));
p = await ouvrir({ month: '2026-12', targetWh: 10000, wh: 12000, pct: 120, projectedWh: null });
check('dépassé : jauge pleine, écart écrit, pas de rythme', p.txt('#k-obj-over') === 'Objectif dépassé de 2,00 kWh' && p.jauge.querySelector('span').style.width === '100%' && !p.d.querySelector('#k-obj-pace'), p.txt('#k-month-box'));
check('aucune erreur', !p.erreurs.length, p.erreurs);
console.log(`${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

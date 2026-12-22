// Page Contrôle d'accès de la supervision : le pointage remplace « Derniers passages ». Chiffres sans nom pour tous,
// tableau nominatif seulement avec une session de gestionnaire ou d'administrateur.
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const attendre = (ms = 80) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };
const txt = (d, s) => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim();
const aujourdhui = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const totals = { present: 7, late: 2, absent: 3, excused: 1, expected: 4 };
const jour = { date: aujourdhui, holiday: '', totals, rows: [{ id: 'M-014', name: 'Awa Diop', department: 'Scolarité', expected: '08:00', arrival: '08:12', departure: '', minutes: 0, state: 'late', stateLabel: 'En retard', late: 12 }] };
const mois = { month: aujourdhui.slice(0, 7), people: [{ id: 'M-014', name: 'Awa Diop', department: 'Scolarité', workDays: 10, present: 9, absent: 1, excused: 0, late: 2, lateMinutes: 20, early: 0, missingOut: 1, minutes: 4200 }] };

async function supervision(me) {
  const demandes = [];
  const erreurs = [];
  const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', () => {}).on('warn', () => {});
  const dom = new JSDOM(sansScripts('../index.html'), { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://127.0.0.1/#access', virtualConsole: vc });
  const w = dom.window;
  w.setInterval = () => 0;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.CSS = { escape: (s) => String(s) };
  w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
  w.Chart = class { static defaults = { font: {} }; constructor(c, f) { this.data = f.data; } update() {} destroy() {} };
  w.HTMLElement.prototype.scrollIntoView = () => {};
  const base = { bucketMinutes: 5, tariffPerKwh: 100, currency: 'FCFA', siteName: 'Essai', occupancy: { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] } };
  const routes = (route) => (route === 'config' ? base : route === 'auth/me' ? { user: me } : route === 'access' ? { terminals: [], counts: { today: 0, refusedToday: 0, users: 1, active: 1 } }
    : route === 'access/events' ? [] : route === 'access/attendance-today' ? { date: aujourdhui, holiday: '', totals } : route === 'access/attendance' ? jour : route === 'access/attendance/month' ? mois
      : route === 'video' ? { installed: false } : route === 'energy/today' ? { wh: 0, offWh: 0, hours: [] } : route === 'savings/summary' ? { label: 'décembre 2026', savedWh: 0, savedCost: null, cuts: 0 }
        : route.endsWith('/history') || ['devices', 'cameras', 'alarms', 'sensors', 'meters', 'alerts', 'events'].includes(route) ? [] : undefined);
  w.fetch = async (url) => {
    const route = String(url).replace(/^\/api\/?/, '').split('?')[0];
    demandes.push(String(url));
    const r = routes(route);
    return r === undefined ? { status: 404, ok: false, json: async () => ({ error: 'Introuvable' }) } : { status: 200, ok: true, json: async () => structuredClone(r) };
  };
  w.eval(lire('../pages/theme.js'));
  w.eval(lire('../dist-essai/supervision.js'));
  await attendre(500);
  return { w, d: w.document, demandes, erreurs };
}

let p = await supervision(null);
check('sans session : plus de « Derniers passages » dans la page', !/Derniers passages/.test(txt(p.d, '#page-access')), txt(p.d, '#page-access'));
check('sans session : chiffres du jour (présents, retards, absents)', /Présents7/.test(txt(p.d, '#acc-pointage-sup')) && /En retard2/.test(txt(p.d, '#acc-pointage-sup')) && /Absents3/.test(txt(p.d, '#acc-pointage-sup')), txt(p.d, '#acc-pointage-sup'));
check('sans session : aucun nom ni tableau nominatif', !/Awa Diop|M-014/.test(txt(p.d, '#page-access')) && !p.d.querySelector('#ptf-jour') && !p.d.querySelector('#ptf-date'));
check('sans session : seule la route de chiffres est appelée', p.demandes.some((u) => u.includes('access/attendance-today')) && !p.demandes.some((u) => /access\/attendance(\?|\/month)/.test(u)), p.demandes.filter((u) => u.includes('attendance')).join(' '));
p.w.close();
p = await supervision({ username: 'gest', role: 'manager', can: { operate: true, manage: true, admin: false } });
check('gestionnaire : tableau nominatif du jour', /Awa Diop/.test(txt(p.d, '#ptf-jour')) && /08:12/.test(txt(p.d, '#ptf-jour')) && /En retard/.test(txt(p.d, '#ptf-jour')), txt(p.d, '#acc-pointage-sup'));
check('gestionnaire : lecture seule (ni correction, ni export, ni horaires)', !/Corriger|Exporter|Horaires de pointage/.test(txt(p.d, '#acc-pointage-sup')) && /back-office/.test(txt(p.d, '#acc-pointage-sup')));
p.d.querySelector('#acc-pointage-sup .seg button:last-child').click();
await attendre(300);
check('gestionnaire : bilan du mois', /Awa Diop/.test(txt(p.d, '#ptf-bilan')) && /9 sur 10/.test(txt(p.d, '#ptf-bilan')), txt(p.d, '#acc-pointage-sup'));
p.w.close();
p = await supervision({ username: 'oper', role: 'operator', can: { operate: true, manage: false, admin: false } });
check('opérateur : chiffres seulement, aucun nom', /Présents7/.test(txt(p.d, '#acc-pointage-sup')) && !/Awa Diop/.test(txt(p.d, '#page-access')));
check('aucune erreur de script', !p.erreurs.length, p.erreurs.join(' | '));
p.w.close();
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

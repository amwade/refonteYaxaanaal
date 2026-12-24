// Cas de l'affichage mural : réponses de la passerelle (fausse) et ce qu'on relève à l'écran. Les mêmes cas ont été joués sur l'ancien
// affichage (mural-attendu.json) : le nouveau doit montrer les mêmes valeurs.
import { JSDOM } from 'jsdom';

// Une heure plus tôt, sans remonter à la veille : l'écran dirait « depuis hier » aux essais lancés juste après minuit
const t = Math.max(Date.now() - 3600000, new Date().setHours(0, 0, 0, 0));
const equipement = (id, name, apower, extra = {}) => ({ id, name, online: true, todayWh: 1234, offHoursNow: false, status: { output: true, apower }, ...extra });
const heures = (f) => Array.from({ length: 24 }, (_, h) => ({ h, ...f(h) }));
const base = {
  config: { siteName: 'EPT <essai> & "site"', tariffPerKwh: 120, currency: 'FCFA', calendar: { weekText: 'lun. à ven. 8 h à 18 h' }, today: { text: 'Jour férié : Noël' } },
  devices: [],
  'energy/today': { wh: 0, offWh: 0, hours: heures(() => ({ wh: 0, offWh: 0, measured: false })) },
  'savings/summary': { label: 'décembre 2026', savedWh: 5400, savedCost: 650, currency: 'FCFA' }
};
export const CAS = {
  'site vide': base,
  'en marche normale': { ...base, devices: [equipement('a', 'Lampe', 9)] },
  'six hors horaires': { ...base, devices: [1, 2, 3, 4, 5, 6].map((i) => equipement(`d${i}`, `Climatiseur ${i}`, 500 + i, { offHoursNow: true, offHoursSince: t })) },
  'deux hors horaires et un hors ligne': { ...base, devices: [equipement('a', 'A', 40, { offHoursNow: true, stateSince: t }), equipement('b', 'B', 2, { offHoursNow: true }), equipement('c', 'C', 800, { online: false })] },
  'profil du jour': { ...base, devices: [equipement('a', 'Lampe', 9)], 'energy/today': { wh: 14000, offWh: 2000, hours: heures((h) => ({ wh: h < 3 ? h * 1000 : 0, offWh: h === 1 ? 500 : 0, measured: h !== 2 })) } },
  'économies en kWh, sans tarif': { ...base, config: { siteName: '' }, 'savings/summary': { label: 'décembre 2026', savedWh: 5400, savedCost: null, currency: null } },
  'passerelle injoignable': { ...base, devices: null },
  'site choisi': { ...base, __url: '?site=maison', config: { ...base.config, sites: [{ id: 'principal', name: 'EPT' }, { id: 'maison', name: 'Ma maison', tariffPerKwh: 90, calendar: { weekText: 'tous les jours' }, today: { text: '' } }] }, devices: [equipement('a', 'Lampe EPT', 9, { offHoursNow: true, offHoursSince: t }), equipement('b', 'Lampe maison', 12, { site: 'maison', offHoursNow: true, offHoursSince: t })] },
  'site inconnu': { ...base, __url: '?site=absent', devices: [equipement('a', 'Lampe', 9)] }
};

const visible = (e) => { for (let x = e; x; x = x.parentElement) if (x.hidden) return false; return Boolean(e); };
const net = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/\d\d:\d\d/g, 'HH:MM');
// bars(doc) : état de chaque heure, « nm » (pas de mesure), « z » (rien consommé), « m » (mesuré), « m+o » (dont hors horaires)
export async function jouer(html, js, reponses, { bars, url = 'mural' } = {}) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: `http://127.0.0.1/${url}${reponses.__url || ''}`, pretendToBeVisual: true });
  const w = dom.window, appels = [];
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.fetch = async (u) => {
    appels.push(String(u));
    const route = String(u).replace('/api/', '').split('?')[0], r = reponses[route];
    return { status: r ? 200 : 500, ok: Boolean(r), json: async () => r };
  };
  w.setInterval = () => 0;
  w.eval(js);
  for (let i = 0; i < 20; i += 1) await new Promise((ok) => setTimeout(ok, 2));
  const d = w.document, txt = (s) => { const e = d.querySelector(s); return visible(e) ? net(e.textContent) : null; };
  const r = {
    site: txt('#w-site'), power: txt('#w-power'), today: txt('#w-today'), todayCost: txt('#w-today-s') || '', saveLabel: txt('#w-save-l'), save: txt('#w-save'), saveUnit: txt('#w-save-u'),
    off: [...d.querySelectorAll('#w-off-l li')].map((li) => net(li.textContent)), offNote: txt('#w-off-n'), offWarn: Boolean(d.querySelector('#w-off')?.classList.contains('is-warn') || d.querySelector('#w-off [data-warn]')),
    down: txt('#w-down'), unknown: txt('#w-unknown'), hours: txt('#w-hours'), max: txt('#w-max') || '', profil: net(d.querySelector('#w-prof')?.getAttribute('aria-label')),
    bars: bars(d), stale: d.documentElement.classList.contains('is-stale'), requetes: [...new Set(appels.map((u) => u.replace(/[?&]vue=supervision/, '')))].sort()
  };
  w.close();
  return r;
}

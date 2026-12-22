// L'ancien mural (pages/mural.js) et le mural Vue doivent afficher la même chose avec les mêmes réponses de l'API.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const ancienHtml = lire('../pages/mural.html').replace(/<script[\s\S]*?<\/script>/g, '');
const ancienJs = lire('../pages/mural.js');
const vueJs = lire('../dist-essai/mural.js');

const t = Date.now() - 3600000;
const equipement = (id, name, apower, extra = {}) => ({ id, name, online: true, todayWh: 1234, offHoursNow: false, status: { output: true, apower }, ...extra });
const heures = (f) => Array.from({ length: 24 }, (_, h) => ({ h, ...f(h) }));
const base = {
  config: { siteName: 'EPT <essai> & "site"', tariffPerKwh: 120, currency: 'FCFA', calendar: { weekText: 'lun. à ven. 8 h à 18 h' }, today: { text: 'Jour férié : Noël' } },
  devices: [],
  'energy/today': { wh: 0, offWh: 0, hours: heures(() => ({ wh: 0, offWh: 0, measured: false })) },
  'savings/summary': { label: 'décembre 2026', savedWh: 5400, savedCost: 650, currency: 'FCFA' },
};
const cas = {
  'site vide': base,
  'en marche normale': { ...base, devices: [equipement('a', 'Lampe', 9)] },
  'six hors horaires': { ...base, devices: [1, 2, 3, 4, 5, 6].map((i) => equipement(`d${i}`, `Climatiseur ${i}`, 500 + i, { offHoursNow: true, offHoursSince: t })) },
  'deux hors horaires et un hors ligne': { ...base, devices: [equipement('a', 'A', 40, { offHoursNow: true, stateSince: t }), equipement('b', 'B', 2, { offHoursNow: true }), equipement('c', 'C', 800, { online: false })] },
  'profil du jour': { ...base, devices: [equipement('a', 'Lampe', 9)], 'energy/today': { wh: 14000, offWh: 2000, hours: heures((h) => ({ wh: h < 3 ? h * 1000 : 0, offWh: h === 1 ? 500 : 0, measured: h !== 2 })) } },
  'économies en kWh, sans tarif': { ...base, config: { siteName: '' }, 'savings/summary': { label: 'décembre 2026', savedWh: 5400, savedCost: null, currency: null } },
  'passerelle injoignable': { ...base, devices: null },
  // Adresse /mural?site=<id> : seuls les équipements et les réglages de ce site.
  'site choisi': { ...base, __url: '?site=maison', config: { ...base.config, sites: [{ id: 'principal', name: 'EPT' }, { id: 'maison', name: 'Ma maison', tariffPerKwh: 90, calendar: { weekText: 'tous les jours' }, today: { text: '' } }] }, devices: [equipement('a', 'Lampe EPT', 9, { offHoursNow: true, offHoursSince: t }), equipement('b', 'Lampe maison', 12, { site: 'maison', offHoursNow: true, offHoursSince: t })] },
  'site inconnu': { ...base, __url: '?site=absent', devices: [equipement('a', 'Lampe', 9)] },
};

async function afficher(html, js, reponses) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: `http://127.0.0.1/mural${reponses.__url || ''}` });
  const w = dom.window;
  w.fetch = async (url) => {
    const route = String(url).replace('/api/', '').split('?')[0], r = reponses[route];
    return { status: r ? 200 : 500, ok: Boolean(r), json: async () => r };
  };
  w.setInterval = () => 0;
  w.eval(js);
  for (let i = 0; i < 20; i += 1) await new Promise((ok) => setTimeout(ok, 2));
  const main = w.document.querySelector('main').cloneNode(true);
  // Seule différence voulue : Vue laisse des commentaires et des blancs de mise en forme.
  const walk = (n) => [...n.childNodes].forEach((c) => {
    if (c.nodeType === 8 || (c.nodeType === 3 && !c.textContent.trim())) c.remove();
    else if (c.nodeType === 3) c.textContent = c.textContent.replace(/\s+/g, ' ');
    else walk(c);
  });
  walk(main); main.normalize();
  main.querySelectorAll('[class=""]').forEach((e) => e.removeAttribute('class'));
  main.querySelectorAll('[style]').forEach((e) => e.setAttribute('style', e.style.cssText));
  const sortie = { html: main.outerHTML.replace(/></g, '>\n<'), stale: w.document.documentElement.classList.contains('is-stale') };
  w.close();
  return sortie;
}

let echecs = 0;
for (const [nom, reponses] of Object.entries(cas)) {
  const a = await afficher(ancienHtml, ancienJs, reponses);
  const b = await afficher('<!DOCTYPE html><html data-app="mural"><body><div id="app"></div></body></html>', vueJs, reponses);
  const ok = a.html === b.html && a.stale === b.stale;
  if (!ok) {
    echecs += 1;
    const x = a.html.split('\n'), y = b.html.split('\n'), i = x.findIndex((l, k) => l !== y[k]);
    console.log(`ÉCHEC ${nom}\n  ancien : ${x[i]}\n  Vue    : ${y[i]}\n  grisé : ${a.stale} / ${b.stale}`);
  } else console.log(`OK    ${nom}`);
  // Le filtre doit agir, pas seulement être le même dans les deux pages.
  const attendu = { 'site choisi': [['Lampe maison', true], ['Lampe EPT', false], ['Ma maison', true]], 'site inconnu': [['Site inconnu', true]] }[nom];
  for (const [texte, present] of attendu || []) {
    if (b.html.includes(texte) !== present) { echecs += 1; console.log(`ÉCHEC ${nom} : « ${texte} » ${present ? 'absent' : 'présent'}`); }
  }
}
console.log(`\n${Object.keys(cas).length - echecs} identiques, ${echecs} différent(s)`);
process.exit(echecs ? 1 : 0);

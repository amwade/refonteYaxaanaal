// Yaxaanaal : front de supervision (piste 4 : menu replié, équipements par bâtiment), consultation : aucun ajout ni réglage ici.
// Les ajouts, réglages et commandes se font dans le back-office (/admin/, après connexion). Seule exception : quand le poste
// a une session du back-office ouverte, les interrupteurs des relais apparaissent (CAN_CONTROL, voir common.js).
// Utilitaires communs ($, esc, nf, api, ic…) : public/common.js, chargé avant ce fichier.
'use strict';

const S = {
  cfg: { bucketMinutes: 5, tariffPerKwh: null, currency: 'FCFA', occupancy: { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] }, siteName: 'Site principal' },
  devices: [], cameras: [], alerts: [], events: [], hist: {}, histHours: 0, sensors: [], senRange: {}, senHist: {},
  all: { devices: [], sensors: [], cameras: [], alarms: [] }, // tous les sites ; devices, sensors… = site affiché
  range: 24, series: 'total', devRange: {}, devMetric: {}, openBld: new Set(), energy: null, ohKey: '',
  charts: {}, key: '', camKey: '', search: '', dismissed: new Set(), view: null,
  video: { installed: false, running: false, error: null }, liveReady: false, alarms: [], alarmKey: null,
  camMode: localStorage.getItem('yax.camMode') === 'snap' ? 'snap' : 'live',
  acc: { st: null, events: [], filter: 'all', terminal: '', keys: {} }
};

const step = () => S.cfg.bucketMinutes * 60000;
const BACK = '/admin/';

// Sites de cette passerelle (lib/sites-locaux.js) : le tableau de bord suit un site à la fois, choisi dans la pastille
// (S.place.site) ; chaque site a ses horaires et son tarif. Un seul site : rien ne change à l'écran.
const siteList = () => (S.cfg.sites?.length ? S.cfg.sites
  : [{ id: 'principal', name: S.cfg.siteName, main: true, calendar: S.cfg.calendar, tariffPerKwh: S.cfg.tariffPerKwh }]);
const multiSite = () => siteList().length > 1;
const curSite = () => siteList().find((x) => x.id === S.place?.site) || siteList()[0];
const siteOf = (x) => (siteList().some((st) => st.id === x?.site) ? x.site : siteList()[0].id);
const onSite = (x) => !multiSite() || siteOf(x) === curSite().id;
const siteCal = () => (curSite().main ? S.cfg.calendar : curSite().calendar);
const siteTariff = () => (curSite().main ? S.cfg.tariffPerKwh : curSite().tariffPerKwh) ?? null;
const siteQ = (path) => (multiSite() ? `${path}${path.includes('?') ? '&' : '?'}site=${encodeURIComponent(curSite().id)}` : path);

// Hors horaires : calendrier du site affiché (semaine type, jours fériés, périodes particulières), sinon l'ancienne forme
function isOffHours(ts) {
  const c = calOff(ts, siteCal());
  if (c !== null) return c;
  const d = new Date(ts), o = S.cfg.occupancy;
  if (!o.days.includes(d.getDay())) return true;
  const m = d.getHours() * 60 + d.getMinutes();
  return m < hm(o.start) || m >= hm(o.end);
}
// ---------- Navigation ----------
const PAGES = {
  dashboard: 'Tableau de bord', devices: 'Domotique et énergie', cameras: 'Vidéosurveillance', alarm: 'Alarme', access: "Contrôle d'accès"
};
function go(page) {
  if (!PAGES[page] || (HOSTED && ['cameras', 'alarm', 'access'].includes(page))) page = 'dashboard';
  S.page = page;
  $$('.side > a').forEach((a) => (a.dataset.page === page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $$('.page').forEach((p) => (p.hidden = p.id !== `page-${page}`));
  $('#title').textContent = PAGES[page];
  document.title = `${PAGES[page]} · Yaxaanaal`;
  $('#search').placeholder = page === 'access' ? 'Rechercher un terminal' : 'Rechercher un équipement';
  $('#search').previousElementSibling.textContent = $('#search').placeholder;
  renderSitePill();
  if (page === 'access' || page === 'dashboard') accLoad(true);
  if (page === 'devices') { drawMainChart(); S.devices.forEach((d) => drawDeviceChart(d.id)); S.sensors.forEach((s) => drawSenChart(s.id)); }
  snapTick();
}
window.addEventListener('hashchange', () => go(location.hash.slice(1)));

// Menu replié (colonne d'icônes, libellé au survol) ou déplié : choix du poste gardé par theme.js (yax.menu)
function paintMenu() {
  const open = window.yaxMenu?.current() === 'open', b = $('#side-toggle'), label = open ? 'Replier le menu' : 'Déplier le menu';
  b.innerHTML = `${ic(open ? 'railClose' : 'railOpen')}<span class="nav-l">${label}</span>`;
  b.dataset.tip = label;
}
$('#side-toggle').addEventListener('click', () => { window.yaxMenu?.toggle(); paintMenu(); });
document.addEventListener('yax-menu', paintMenu);
paintMenu();
// Téléphone : la barre du bas n'a de place que pour les pages ; l'en-tête garde le logo, le titre et la cloche
// (ou le lien de connexion). Le pied du menu descend donc en bas de la page, avec les mêmes boutons.
const narrow = matchMedia('(max-width: 860px)');
function placeSideFoot() {
  const foot = $('.side-foot'), dest = narrow.matches ? $('#m-foot') : $('#side');
  if (foot.parentElement !== dest) dest.appendChild(foot);
  $('#m-foot').hidden = !narrow.matches;
}
narrow.addEventListener('change', placeSideFoot);
placeSideFoot();

// ---------- Graphiques ----------
// Couleurs des graphiques : lues dans les variables CSS du thème (sombre ou clair), graphiques redessinés au changement
const cv = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const alpha = (hex, a) => { const n = parseInt(hex.replace('#', ''), 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; };
Chart.defaults.color = cv('--faint');
document.addEventListener('yax-theme', () => {
  Chart.defaults.color = cv('--faint');
  drawMainChart();
  if (!$('#page-devices').hidden) { S.devices.forEach((d) => drawDeviceChart(d.id)); S.sensors.forEach((s) => drawSenChart(s.id)); }
});
Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
Chart.defaults.font.size = 11;

const offBands = {
  id: 'offBands',
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea: a, scales: { x } } = chart;
    const labels = chart.data.labels;
    if (!labels.length) return;
    ctx.save();
    ctx.fillStyle = cv('--chart-band');
    let start = null;
    const half = (x.getPixelForValue(1) - x.getPixelForValue(0)) / 2 || 0;
    labels.forEach((t, i) => {
      const off = isOffHours(Number(t) + step() / 2);
      if (off && start === null) start = i;
      if ((!off || i === labels.length - 1) && start !== null) {
        const end = off ? i : i - 1;
        const x0 = Math.max(a.left, x.getPixelForValue(start) - half), x1 = Math.min(a.right, x.getPixelForValue(end) + half);
        ctx.fillRect(x0, a.top, x1 - x0, a.bottom - a.top);
        start = null;
      }
    });
    ctx.restore();
  }
};

function timeline(hours) {
  const st = step(), end = Math.floor(Date.now() / st) * st;
  const start = end - Math.ceil((hours * 3600000) / st) * st + st;
  const out = [];
  for (let t = start; t <= end; t += st) out.push(t);
  return out;
}

function makeChart(canvas, { unit, decimals, hours, tooltipExtra, warnSegments }) {
  const ctx = canvas.getContext('2d');
  const h = canvas.parentElement.clientHeight || 260;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  const accent = cv('--accent'), warn = cv('--warn');
  g.addColorStop(0, alpha(accent, 0.22)); g.addColorStop(1, alpha(accent, 0));
  const val = (p) => p?.parsed?.y;
  return new Chart(ctx, {
    type: 'line',
    data: { labels: [], datasets: [{ data: [], borderColor: accent, backgroundColor: g, fill: true, borderWidth: 2,
      pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: accent, pointHoverBorderColor: cv('--card'), pointHoverBorderWidth: 3,
      tension: 0.25, spanGaps: false,
      segment: warnSegments ? {
        borderColor: (c) => (isOffHours(Number(c.chart.data.labels[c.p1DataIndex]) + step() / 2) && val(c.p1) >= 3 ? warn : undefined),
        borderWidth: (c) => (isOffHours(Number(c.chart.data.labels[c.p1DataIndex]) + step() / 2) && val(c.p1) >= 3 ? 3 : undefined)
      } : undefined }] },
    plugins: [offBands],
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, normalized: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: cv('--card-2'), borderColor: cv('--line-3'), borderWidth: 1, titleColor: cv('--muted'), bodyColor: cv('--text'),
          titleFont: { weight: '500' }, bodyFont: { size: 14, weight: '600' }, padding: 12, displayColors: false, caretPadding: 8,
          callbacks: {
            title: (it) => {
              const t = Number(it[0].label);
              const day = new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
              return `${day} · ${hhmm(t)} – ${hhmm(t + step())}${isOffHours(t + step() / 2) ? ' · hors horaires' : ''}`;
            },
            label: (it) => (it.raw == null ? 'Pas de mesure' : `${nf(it.raw, decimals)} ${unit}`),
            afterBody: tooltipExtra ? (it) => tooltipExtra(Number(it[0].label)) : undefined
          }
        }
      },
      scales: {
        x: { grid: { display: false }, border: { color: cv('--chart-axis') },
          ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8, color: cv('--time'),
            callback(v) {
              const t = Number(this.getLabelForValue(v));
              return hours > 24 ? new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }) : hhmm(t);
            } } },
        y: { beginAtZero: true, grid: { color: cv('--chart-grid') }, border: { display: false },
          ticks: { maxTicksLimit: 5, color: cv('--time'), callback: (v) => `${nf(v)} ${unit}` } }
      }
    }
  });
}

async function loadHistory() {
  const hours = Math.max(S.range, 24, ...Object.values(S.devRange));
  const res = await Promise.all(S.devices.map((d) => api(`/devices/${d.id}/history?hours=${hours}`).catch(() => [])));
  S.hist = {}; S.devices.forEach((d, i) => { S.hist[d.id] = new Map(res[i].map((r) => [r.ts, r])); });
  S.histHours = hours;
  drawMainChart(); renderKpis();
  if (!$('#page-devices').hidden) S.devices.forEach((d) => drawDeviceChart(d.id));
}

function drawMainChart() {
  const canvas = $('#chart'); if (!canvas || $('#page-devices').hidden) return;
  const labels = timeline(S.range);
  const ids = S.series === 'total' ? S.devices.map((d) => d.id) : [S.series];
  let count = 0;
  const values = labels.map((t) => {
    let sum = null;
    ids.forEach((id) => { const r = S.hist[id]?.get(t); if (r) { sum = (sum || 0) + (r.avgPower || 0); } });
    if (sum != null) count++;
    return sum == null ? null : Math.round(sum * 10) / 10;
  });
  const breakdown = (t) => (S.series === 'total' && S.devices.length > 1
    ? S.devices.map((d) => { const r = S.hist[d.id]?.get(t); return r ? `${d.name} : ${nf(r.avgPower, 1)} W` : null; }).filter(Boolean) : []);
  if (S.charts.main) S.charts.main.destroy();
  S.charts.main = makeChart(canvas, { unit: 'W', decimals: 1, hours: S.range, tooltipExtra: breakdown, warnSegments: true });
  S.charts.main.data.labels = labels;
  S.charts.main.data.datasets[0].data = values;
  S.charts.main.update();
  $('#chart-empty').hidden = count > 1;
  const name = S.series === 'total' ? 'total des équipements' : S.devices.find((d) => d.id === S.series)?.name;
  $('#chart-sub').textContent = `Puissance moyenne par tranche de ${S.cfg.bucketMinutes} min · ${name || ''}`;
}

// ---------- Tableau de bord ----------
const midnight = () => { const m = new Date(); m.setHours(0, 0, 0, 0); return m.getTime(); };
function renderHeader() {
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const last = Math.max(0, ...S.devices.map((d) => d.lastSeen || 0));
  $('#subtitle').textContent = [cap1(date), last ? `relevé à ${hhmm(last)}` : '', calTodayText(siteCal())].filter(Boolean).join(' · ');
  $('#bell').hidden = !CAN_CONTROL;
  const n = S.alerts.filter((a) => !S.dismissed.has(a.title)).length;
  $('#bell').classList.toggle('has-alerts', n > 0);
  $('#bell-n').hidden = !n; $('#bell-n').textContent = n;
  $('#bell').setAttribute('aria-label', n ? `À traiter : ${n} ${plural(n, 'alerte')}` : 'À traiter : aucune alerte');
}

// Équipements par bâtiment, « Sans bâtiment » en dernier ; un seul groupe « Équipements » si aucun bâtiment n'est renseigné
function buildingGroups(list) {
  const m = new Map();
  for (const d of list) { const b = bOf(d); if (!m.has(b)) m.set(b, []); m.get(b).push(d); }
  const named = [...m.keys()].some(Boolean);
  return [...m.entries()].sort(([a], [z]) => (!a - !z) || a.localeCompare(z, 'fr', { numeric: true }))
    .map(([b, items]) => ({ b, items, label: b || (named ? 'Sans bâtiment' : 'Équipements') }));
}
// Énergie du jour consommée hors horaires : valeur de la passerelle (offHoursTodayWh), sinon calculée sur l'historique chargé
function offTodayWh(d) {
  if (d.offHoursTodayWh != null) return d.offHoursTodayWh;
  const mid = midnight(), thr = d.onThresholdW ?? 3;
  let wh = 0;
  for (const [ts, r] of S.hist[d.id] || []) if (ts >= mid && (r.avgPower || 0) >= thr && isOffHours(ts + step() / 2)) wh += r.energyWh || 0;
  return wh;
}
// Barre de l'énergie du jour : un segment par bâtiment (un sur deux plus clair), sa part hors horaires en orange
// Un chiffre coupé ne se lit pas : si un libellé dépasse son segment, les libellés passent en liste avec un repère de couleur.
function fitEbarLabels() {
  const box = $('#ebar-l');
  box.classList.remove('is-list');
  box.classList.toggle('is-list', [...box.children].some((x) => x.scrollWidth > x.clientWidth + 1));
}
new ResizeObserver(() => fitEbarLabels()).observe($('#ebar'));

function renderEnergyBar(total) {
  const gs = buildingGroups(S.devices).map((g) => {
    const wh = g.items.reduce((a, d) => a + (d.todayWh || 0), 0);
    return { ...g, wh, off: Math.min(wh, g.items.reduce((a, d) => a + offTodayWh(d), 0)) };
  }).filter((g) => g.wh > 0);
  const off = gs.reduce((a, g) => a + g.off, 0), note = $('#k-off-s');
  if (!(total > 0)) {
    $('#ebar').innerHTML = ''; $('#ebar-l').innerHTML = '';
    note.className = 'ebar-off muted'; note.textContent = S.devices.length ? "Pas encore de consommation mesurée aujourd'hui." : '';
    return;
  }
  $('#ebar').innerHTML = gs.map((g, i) => `<span class="${i % 2 ? 'alt' : ''}" style="flex-grow: ${g.wh - g.off}"></span>`
    + (g.off > 0 ? `<span class="off${i % 2 ? ' alt' : ''}" style="flex-grow: ${g.off}"></span>` : '')).join('');
  // libellés sous leur segment ; un bâtiment qui pèse peu garde au moins un cinquième de la largeur pour rester lisible
  const named = gs.some((g) => g.b);
  $('#ebar-l').innerHTML = named ? gs.map((g, i) => {
    const t = `${g.label} : ${kwh(g.wh)} kWh`;
    return `<span class="${i % 2 ? 'alt' : ''}" style="flex-grow: ${Math.max(g.wh, total / 5)}">${esc(t)}</span>`;
  }).join('') : '';
  fitEbarLabels();
  const warn = off >= 5;
  note.className = `ebar-off${warn ? ' warn' : ' muted'}`;
  note.textContent = warn ? `${kwh(off)} kWh consommés hors horaires aujourd'hui` : "Rien consommé hors horaires aujourd'hui.";
}

function renderKpis() {
  const online = S.devices.filter((d) => d.online);
  const power = online.reduce((a, d) => a + (d.status?.apower || 0), 0);
  const today = S.devices.reduce((a, d) => a + (d.todayWh || 0), 0);
  $('#k-power').textContent = S.devices.length ? nf(power, power < 100 && power > 0 ? 1 : 0) : '–';
  $('#k-today').textContent = `${kwh(today)} kWh`;
  $('#k-today-s').textContent = siteTariff() ? `≈ ${nf((today / 1000) * siteTariff())} ${S.cfg.currency}` : '';
  renderEnergyBar(today);
  const g = $('#gw');
  g.querySelector('.gw-t').innerHTML = `<span class="dot ok"></span><span>Passerelle en ligne</span>`;
  const last = Math.max(0, ...S.devices.map((d) => d.lastSeen || 0));
  const camsOn = S.cameras.filter((c) => c.online).length;
  const cams = S.cameras.length ? ` · ${camsOn}/${S.cameras.length} ${plural(S.cameras.length, 'caméra')}` : '';
  g.querySelector('.gw-s').textContent = `${online.length}/${S.devices.length} ${plural(S.devices.length, 'équipement')}${cams} · relevé ${last ? `il y a ${Math.max(0, Math.round((Date.now() - last) / 1000))} s` : '–'}`;
}

// Profil du jour (/api/energy/today, relu chaque minute) : pointe sur 5 min, comparaison avec le même jour de la semaine
// précédente à la même heure, énergie heure par heure (hors horaires en orange). Rien d'affiché sans donnée.
async function loadEnergy() {
  try { S.energy = await api(siteQ('/energy/today')); } catch { return; }
  renderProfile();
}
function renderProfile() {
  const v = S.energy, box = $('#prof'), day = DAYS[new Date().getDay()];
  $('#k-peak').textContent = v?.peak ? `Pointe sur 5 min : ${nf(v.peak.w)} W à ${hhmm(v.peak.ts)}` : '';
  const c = v?.compare;
  $('#k-cmp').textContent = !c ? '' : Math.abs(c.pct) < 1 ? `Autant que ${day} dernier à la même heure`
    : `${nf(Math.abs(c.pct))} % de ${c.pct < 0 ? 'moins' : 'plus'} que ${day} dernier à la même heure`;
  if (!(v?.wh > 0)) { box.hidden = true; return; }
  box.hidden = false;
  const nowH = new Date().getHours(), max = Math.max(...v.hours.map((x) => x.wh));
  const top = v.hours.reduce((a, x) => (x.wh > a.wh ? x : a));
  $('#prof-m').textContent = `${kwh(max)} kWh`;
  $('#prof-b').innerHTML = v.hours.map((x) => {
    const lab = `${x.h} h à ${x.h + 1} h`;
    if (x.h > nowH || !x.measured) return `<span class="nm" title="${lab} : ${x.h > nowH ? 'à venir' : 'pas de mesure'}"></span>`;
    if (!(x.wh > 0)) return `<span class="z" title="${lab} : 0 kWh"></span>`;
    const on = x.wh - x.offWh;
    return `<span style="height: ${Math.max(4, (x.wh / max) * 100)}%" title="${lab} : ${kwh(x.wh)} kWh${x.offWh > 0 ? `, dont ${kwh(x.offWh)} hors horaires` : ''}">`
      + (x.offWh > 0 ? `<i class="o" style="flex-grow: ${x.offWh}"></i>` : '') + (on > 0 ? `<i style="flex-grow: ${on}"></i>` : '') + '</span>';
  }).join('');
  const gaps = v.hours.filter((x) => x.h < nowH && !x.measured).length;
  box.setAttribute('aria-label', `Énergie heure par heure depuis minuit : ${kwh(v.wh)} kWh, dont ${kwh(v.offWh)} kWh hors horaires. `
    + `Heure la plus chargée : ${top.h} h à ${top.h + 1} h, ${kwh(top.wh)} kWh.${gaps ? ` Pas de mesure pendant ${gaps} ${plural(gaps, 'heure')}.` : ''}`);
}

// Économisé ce mois : coupures faites par la plateforme (scénarios, arrêt programmé, minuterie, coupure à distance hors horaires)
async function loadSavings() {
  try { S.savings = await api(siteQ('/savings/summary')); } catch { return; }
  const v = S.savings, money = v.savedCost != null;
  $('#k-save').textContent = money ? nf(v.savedCost) : kwh(v.savedWh);
  $('#k-save-u').textContent = money ? v.currency : 'kWh';
  $('#k-save-l').textContent = `Économisé en ${v.label.replace(/\s\d{4}$/, '')}`;
  $('#k-save-s').textContent = v.cuts
    ? `${money ? `${kwh(v.savedWh)} kWh évités · ` : ''}${v.cuts} ${plural(v.cuts, 'coupure')}`
    : `Aucune coupure comptée pour l'instant${money ? '' : ', tarif non renseigné'}`;
  // consommé hors horaires depuis le 1er : même chiffre que le bilan du mois
  const mo = $('#k-moff'); mo.hidden = v.offWh == null;
  if (v.offWh == null) return;
  $('#k-moff-l').textContent = `Consommé hors horaires en ${v.label.replace(/\s\d{4}$/, '')}`;
  const val = $('#k-moff-v');
  val.classList.toggle('warn', v.offWh >= 5);
  val.innerHTML = `${kwh(v.offWh)} kWh${v.offCost != null ? ` <small>≈ ${nf(v.offCost)} ${esc(v.currency)}</small>` : ''}`;
}

// ---------- À traiter : fenêtre au premier plan, ouverte par la cloche ----------
// Sous la cloche, alignée sur son bord droit, sans jamais sortir de l'écran (la cloche change de place sur téléphone)
function placePop() {
  const b = $('#bell').getBoundingClientRect(), pop = $('#alerts-pop'), w = pop.offsetWidth, vw = document.documentElement.clientWidth;
  pop.style.top = `${Math.round(b.bottom + 8)}px`;
  pop.style.left = `${Math.round(Math.max(12, Math.min(b.right - w, vw - w - 12)))}px`;
}
function openAlerts(on = $('#alerts-pop').hidden) {
  const pop = $('#alerts-pop');
  if (on && !CAN_CONTROL) return;
  pop.hidden = !on;
  $('#bell').setAttribute('aria-expanded', String(on));
  if (on) { renderAlerts(); placePop(); $('[data-pop-close]', pop).focus(); } else if (pop.contains(document.activeElement)) $('#bell').focus();
}
window.addEventListener('resize', () => { if (!$('#alerts-pop').hidden) placePop(); });
// Nouvelle alerte (orange ou rouge) depuis l'ouverture de la page : un message en bas de l'écran ; la liste reste dans la cloche
function announceAlerts() {
  const cur = S.alerts.filter((a) => a.level !== 'info').map((a) => a.title);
  if (S.seenAlerts) {
    const fresh = cur.filter((t) => !S.seenAlerts.has(t));
    if (fresh.length && $('#alerts-pop').hidden) toast(fresh.length > 1 ? `${fresh.length} nouvelles alertes à traiter : ouvrez la cloche en haut de l'écran` : `Nouvelle alerte : ${fresh[0]}`);
  }
  S.seenAlerts = new Set(cur);
}
function renderAlerts() {
  const list = S.alerts.filter((a) => !S.dismissed.has(a.title));
  $('#alerts-n').textContent = list.length ? `${list.length} alerte${list.length > 1 ? 's' : ''}` : '';
  const box = $('#alerts');
  if (!list.length) { box.innerHTML = `<div class="all-good">${ic('ok')}Tout est normal. Les alertes apparaîtront ici et sur la cloche.</div>`; return; }
  const ANCHOR = { off: 'devices', schedule: 'devices', open: 'devices', alarm: 'alarm', access: 'access' };
  box.innerHTML = list.map((a) => {
    const to = a.action ? `${BACK}#${ANCHOR[a.action] || 'overview'}` : null;
    const actions = [to ? `<a class="btn-ghost sm" href="${to}">${ic('lock')}Traiter dans le back-office</a>` : '',
      a.level === 'info' ? `<button type="button" class="btn-ghost sm" data-dismiss="${esc(a.title)}">Masquer</button>` : ''].join('');
    return `<div class="alert ${a.level}">${ic(a.level === 'info' ? 'info' : 'warn')}<div class="grow"><b>${esc(a.title)}</b><p>${esc(a.text)}</p>${actions ? `<div class="alert-a">${actions}</div>` : ''}</div></div>`;
  }).join('');
}

// Fil de la journée (postes connectés) : journal de la passerelle et passages du contrôle d'accès depuis minuit, sans nom
const FEED_CLS = { offline: 'bad', error: 'bad', power: 'warn', tamper: 'warn', battery: 'warn' };
function renderEvents() {
  if (!CAN_CONTROL) return;
  const mid = midnight();
  const pass = (S.acc.recent || []).filter((e) => e.ts >= mid).map((e) => {
    const [cls, txt] = accResult(e);
    const what = e.kind === 'door' || e.kind === 'remote' ? txt : e.granted ? 'Passage autorisé' : 'Passage refusé';
    return { ts: e.ts, text: `${what}, ${e.terminalName}`, detail: [e.methodLabel, e.reason].filter(Boolean).join(' · '), cls: cls === 'no' ? 'bad' : cls === 'warn' ? 'warn' : '' };
  });
  // le détail du journal n'est pas repris : il peut contenir l'adresse d'un module (rien de technique sur la supervision)
  const list = [...S.events.filter((e) => e.ts >= mid && !S.otherIds?.has(e.deviceId)).map((e) => ({ ts: e.ts, text: e.text, cls: FEED_CLS[e.kind] || '' })), ...pass]
    .sort((a, b) => b.ts - a.ts).slice(0, 8);
  $('#events').innerHTML = list.length ? list.map((e) => `<li class="${e.cls}"><time class="num" datetime="${new Date(e.ts).toISOString()}">${hhmm(e.ts)}</time>`
    + `<span>${esc(e.text)}${e.detail ? `<small>${esc(e.detail)}</small>` : ''}</span></li>`).join('')
    : "<li class=\"muted\">Rien depuis minuit. Les allumages, arrêts, coupures et passages s'afficheront ici.</li>";
}

// ---------- Bâtiments et pièces ----------
// Choix gardé sur ce poste (localStorage) : bâtiment, pièce, regroupement des équipements (aucun, par bâtiment, par pièce).
const PLACE_KEY = 'yax.place', NO_PLACE = '__sans__';
S.place = (() => {
  const d = { site: '', building: '', room: '', group: 'none' };
  try { const v = JSON.parse(localStorage.getItem(PLACE_KEY)); return v && typeof v === 'object' ? { ...d, ...v } : d; } catch { return d; }
})();
const savePlace = () => { try { localStorage.setItem(PLACE_KEY, JSON.stringify(S.place)); } catch { /* navigation privée */ } };
const bOf = (d) => String(d.building || '').trim(), rOf = (d) => String(d.room || '').trim();
const same = (v, x) => (v === NO_PLACE ? !x : x === v);
const inBuilding = (d) => !S.place.building || same(S.place.building, bOf(d));
const placeOk = (d) => inBuilding(d) && (!S.place.room || same(S.place.room, rOf(d)));
const places = () => [...S.devices, ...S.sensors]; // équipements et capteurs
const uniqSorted = (xs) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
const matches = (d) => placeOk(d) && (!S.search || `${d.name} ${bOf(d)} ${rOf(d)} ${d.typeLabel}`.toLowerCase().includes(S.search));

// Groupes affichés : par bâtiment (« Sans bâtiment » en dernier) ou par pièce (« Bâtiment › Pièce », « Sans pièce » en dernier)
function placeGroups(list) {
  const g = S.place.group;
  if (g !== 'building' && g !== 'room') return null;
  const m = new Map();
  for (const d of list) {
    const b = bOf(d), r = g === 'room' ? rOf(d) : '', k = JSON.stringify([b, r]);
    if (!m.has(k)) m.set(k, { b, r, items: [] });
    m.get(k).items.push(d);
  }
  const cmp = (x, y) => (!x - !y) || x.localeCompare(y, 'fr', { numeric: true }); // lieu sans nom en dernier
  return [...m.values()].sort((a, z) => cmp(a.b, z.b) || cmp(a.r, z.r)).map((x) => ({
    ...x, label: g === 'building' ? x.b || 'Sans bâtiment' : [x.b, x.r || 'Sans pièce'].filter(Boolean).join(' › ')
  }));
}
// Contenu d'une liste d'équipements, regroupée ou non ; `wrap` = classe du conteneur des cartes
function placeSections(list, card, wrap, empty) {
  if (!list.length) return empty;
  const gs = placeGroups(list);
  if (!gs) return `<div class="${wrap}">${list.map(card).join('')}</div>`;
  const icon = S.place.group === 'building' ? 'building' : 'pin';
  return gs.map((g) => `<section class="place-group" data-ids="${esc(g.items.map((d) => d.id).join(' '))}">
      <div class="place-h"><h3>${ic(icon)}<span>${esc(g.label)}</span></h3><span class="muted small num" data-g-sum></span></div>
      <div class="${wrap}">${g.items.map(card).join('')}</div>
    </section>`).join('');
}
// Totaux d'un ensemble d'équipements : en marche, puissance, énergie du jour
function placeSum(list) {
  const on = list.filter((d) => d.online && d.status?.output).length;
  const w = list.reduce((a, d) => a + (d.online ? d.status?.apower || 0 : 0), 0);
  const wh = list.reduce((a, d) => a + (d.todayWh || 0), 0);
  return `${on} en marche sur ${list.length} · ${nf(w, w < 100 ? 1 : 0)} W · ${kwh(wh)} kWh aujourd'hui`;
}
function updateGroups() {
  $$('.place-group, .bld[data-ids]').forEach((g) => {
    const ids = new Set(g.dataset.ids.split(' '));
    const list = S.devices.filter((d) => ids.has(d.id) && matches(d));
    const sids = new Set((g.dataset.sids || '').split(' ').filter(Boolean)), sens = S.sensors.filter((s) => sids.has(s.id) && matches(s));
    g.hidden = !list.length && !sens.length;
    const sum = $('[data-g-sum]', g); if (sum) sum.textContent = list.length ? placeSum(list) : '';
    const n = $('[data-g-n]', g);
    if (n) n.textContent = [list.length && `${list.length} ${plural(list.length, 'équipement')}`, sens.length && `${sens.length} ${plural(sens.length, 'capteur')}`].filter(Boolean).join(' · ');
    // aucun équipement joignable (hors ligne, en attente de raccordement) : pas de « 0 W », rien n'est mesuré
    const w = $('[data-g-w]', g); if (w) w.textContent = list.some((d) => d.online) ? watts(list.reduce((a, d) => a + (d.online ? d.status?.apower || 0 : 0), 0)) : '';
  });
  const shown = S.devices.filter(matches), shownSen = S.sensors.filter(matches);
  $$('[data-place-sum]').forEach((x) => (x.textContent = S.devices.length ? `${shown.length} équipement${shown.length > 1 ? 's' : ''} · ${placeSum(shown).replace(/^\d+ en marche sur \d+ · /, '')}` : ''));
  const none = (S.devices.length || S.sensors.length) && !shown.length && !shownSen.length;
  $$('[data-place-none]').forEach((x) => (x.hidden = !none));
  foldBuildings();
}
// Bâtiment dont les équipements (3 au moins) sont tous éteints : réduit à une ligne pour que la page reste lisible sur un
// grand site. « Afficher » le déplie (gardé jusqu'au rechargement) ; dès qu'un équipement s'allume ou pose problème, il se
// déplie seul.
function foldBuildings() {
  $$('#dev-grid .bld[data-key]').forEach((g) => {
    const rows = $$('.dev-row', g).filter((r) => !r.hidden);
    const foldable = rows.length >= 3 && rows.every((r) => r.dataset.st === 'off') && $$('.sen-row', g).every((r) => r.hidden || !['warn', 'bad'].includes(r.dataset.st));
    const folded = foldable && !S.openBld.has(g.dataset.key);
    g.classList.toggle('is-folded', folded);
    const b = $('[data-fold]', g);
    b.hidden = !foldable;
    b.setAttribute('aria-expanded', String(!folded));
    b.firstElementChild.textContent = folded ? 'Afficher' : 'Masquer';
    b.setAttribute('aria-label', `${folded ? 'Afficher' : 'Masquer'} les équipements : ${g.dataset.key}`);
    if (foldable) $('[data-g-n]', g).textContent = `${rows.length} équipements, tous éteints`;
  });
}

// Bandeau orange : équipements en marche hors horaires sur le bâtiment affiché et coût d'une heure de plus ; pour un poste
// connecté, « Éteindre » (fenêtre de confirmation) et le lien vers les plannings du back-office (gestionnaire de site)
function renderOffBand() {
  const band = $('#oh-band');
  const list = S.devices.filter((d) => placeOk(d) && devState(d)[0] === 'warn');
  if (!list.length) { band.hidden = true; band.innerHTML = ''; S.ohKey = ''; return; }
  const k = CAN_CONTROL ? list.filter((d) => d.relay).length : 0;
  const key = [CAN_CONTROL, can('manage'), ...list.map((d) => `${d.id}:${d.relay}`)].join('|');
  if (key !== S.ohKey) {
    S.ohKey = key;
    band.innerHTML = `${ic('clock')}<div class="oh-t"><b>${list.length} ${plural(list.length, 'équipement')} en marche hors horaires</b><span class="num" data-oh-w></span></div>`
      + (CAN_CONTROL && can('manage') ? `<a class="btn-ghost" href="${BACK}#devices">Programmer l'arrêt</a>` : '')
      + (k ? `<button type="button" class="btn-primary" data-oh-off>${k === 1 ? "Éteindre l'équipement" : `Éteindre les ${k}`}</button>` : '');
  }
  band.hidden = false;
  const w = list.reduce((a, d) => a + (d.status?.apower || 0), 0), t = siteTariff(), noRelay = list.filter((d) => !d.relay).length;
  $('[data-oh-w]', band).textContent = `${watts(w)} en ce moment${t ? `, soit ≈ ${nf((w / 1000) * t)} ${S.cfg.currency} par heure` : ''}.`
    + (noRelay ? ` ${noRelay} sans relais, à éteindre sur place.` : '');
}
function openOffModal() {
  const list = S.devices.filter((d) => placeOk(d) && d.relay && devState(d)[0] === 'warn');
  if (!list.length) { closeModal(); return; }
  const since = (d) => (d.stateSince ? `en marche depuis ${when(d.stateSince)}` : d.offHoursSince ? `hors horaires depuis ${when(d.offHoursSince)}` : 'en marche hors horaires');
  $('#m-off-t').textContent = list.length === 1 ? `Éteindre ${list[0].name} ?` : `Éteindre ${list.length} équipements ?`;
  $('#m-off-l').innerHTML = '<legend class="sr">Équipements à éteindre</legend>' + list.map((d) => `<label class="off-it">
      <input type="checkbox" name="off" value="${esc(d.id)}" checked>
      <span class="grow"><b>${esc(d.name)}</b><small>${esc([bOf(d), since(d)].filter(Boolean).join(' · '))}</small></span>
      <span class="num">${watts(d.status?.apower || 0)}</span></label>`).join('');
  $('.form-err', $('#m-off')).hidden = true;
  offCount();
  openModal('off');
}
function offCount() {
  const n = $$('#m-off-l input:checked').length, ok = $('#m-off-ok');
  ok.disabled = !n;
  ok.textContent = n ? `Éteindre ${n} ${plural(n, 'équipement')}` : 'Aucun équipement coché';
}
document.addEventListener('change', (e) => { if (e.target.closest('#m-off-l')) offCount(); });
// Un équipement à la fois, par la même route que les interrupteurs (session et rôle vérifiés par le serveur)
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'm-off') return;
  e.preventDefault();
  const f = e.target, btn = $('#m-off-ok'), ids = $$('#m-off-l input:checked').map((x) => x.value);
  if (!ids.length) return;
  btn.disabled = true; btn.textContent = 'Arrêt en cours…'; $('.form-err', f).hidden = true;
  const failed = [];
  for (const id of ids) {
    try { await post(`/devices/${encodeURIComponent(id)}/switch`, { on: false }); }
    catch (err) {
      if (err.status === 401) { closeModal(); relayLost(); toast('Session du back-office expirée : reconnectez-vous pour commander.'); return; }
      failed.push(`${S.devices.find((d) => d.id === id)?.name || id} : ${err.message}`);
    }
  }
  const done = ids.length - failed.length;
  await refresh(true);
  loadEnergy();
  if (done) toast(`${done} ${plural(done, 'équipement')} ${plural(done, 'éteint')}`);
  if (!failed.length) { closeModal(); return; }
  openOffModal();
  const er = $('.form-err', f); er.textContent = `Non éteint : ${failed.join(' ; ')}`; er.hidden = false;
});
// Pastille du site en haut de page : choix du bâtiment sur le tableau de bord et Domotique et énergie, simple nom ailleurs
function renderSitePill() {
  const page = S.page || 'dashboard', bs = uniqSorted(places().map(bOf)), noB = places().some((d) => !bOf(d));
  const opt = (v, l) => `<option value="${esc(v)}"${v === S.place.building ? ' selected' : ''}>${esc(l)}</option>`;
  const full = page === 'dashboard' || page === 'devices';
  const html = multiSite() ? sitePillMulti(full) : bs.length && full
    ? `<label class="site-pill">${ic('building')}<span class="sr">Bâtiment affiché</span><select data-place="building">
        ${opt('', `${S.cfg.siteName}, tous les bâtiments`)}${bs.map((b) => opt(b, b)).join('')}${noB ? opt(NO_PLACE, 'Sans bâtiment') : ''}
      </select>${ic('chev', 'pill-chev')}</label>`
    : `<span class="site-pill">${ic('building')}<span>${esc(S.cfg.siteName)}</span></span>`;
  const box = $('#site-pill');
  if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
}
// Plusieurs sites : un groupe par site (tous ses bâtiments, puis chacun) ; ailleurs que sur le tableau de bord et Domotique
// et énergie, les sites seulement. Valeur : [site, bâtiment] en JSON.
function sitePillMulti(full) {
  const cur = curSite().id, items = [...S.all.devices, ...S.all.sensors];
  const groups = siteList().map((st) => {
    const mine = items.filter((d) => siteOf(d) === st.id);
    const bs = full ? uniqSorted(mine.map(bOf)) : [], noB = mine.some((d) => !bOf(d));
    const o = (b, l) => `<option value="${esc(JSON.stringify([st.id, b]))}"${st.id === cur && b === (full ? S.place.building : '') ? ' selected' : ''}>${esc(l)}</option>`;
    if (!bs.length) return o('', st.name);
    return `<optgroup label="${esc(st.name)}">${o('', `${st.name}, tous les bâtiments`)}${bs.map((b) => o(b, b)).join('')}${noB ? o(NO_PLACE, 'Sans bâtiment') : ''}</optgroup>`;
  });
  return `<label class="site-pill">${ic('building')}<span class="sr">${full ? 'Site et bâtiment affichés' : 'Site affiché'}</span><select data-place="site">${groups.join('')}</select>${ic('chev', 'pill-chev')}</label>`;
}
// Autre site choisi : tout le tableau de bord le suit (équipements, énergie du jour, économies, courant, sécurité)
function siteChanged() {
  savePlace();
  PW.site = multiSite() ? curSite().id : null;
  S.energy = null; S.acc.keys = {};
  renderSettings();
  refresh(true).then(() => { loadEnergy(); loadSavings(); accLoad(true); });
}
// Barre « Pièce · Regrouper » de Domotique et énergie : affichée dès qu'il y a au moins deux lieux
function renderPlaceBar() {
  const bs = uniqSorted(places().map(bOf)), noB = places().some((d) => !bOf(d));
  if (S.place.building && S.place.building !== NO_PLACE && !bs.includes(S.place.building)) S.place.building = '';
  if (S.place.building === NO_PLACE && !(noB && bs.length)) S.place.building = '';
  const inB = places().filter(inBuilding);
  const rs = uniqSorted(inB.map(rOf)), noR = inB.some((d) => !rOf(d));
  if (S.place.room && S.place.room !== NO_PLACE && !rs.includes(S.place.room)) S.place.room = '';
  if (S.place.room === NO_PLACE && !(noR && rs.length)) S.place.room = '';
  if (S.place.group === 'building' && !bs.length) S.place.group = 'none';
  const allRooms = uniqSorted(places().map(rOf));
  const show = bs.length > 0 || allRooms.length + (places().some((d) => !rOf(d)) ? 1 : 0) > 1;
  const nB = (f) => inB.filter(f).length;
  const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
  const html = !show ? '' : `
    <label class="place-sel">${ic('pin')}<span class="sr">Pièce</span><select data-place="room">
      ${opt('', `Toutes les pièces (${inB.length})`, S.place.room)}
      ${rs.map((r) => opt(r, `${r} (${nB((d) => rOf(d) === r)})`, S.place.room)).join('')}
      ${noR && rs.length ? opt(NO_PLACE, `Sans pièce (${nB((d) => !rOf(d))})`, S.place.room) : ''}</select></label>
    <div class="seg" role="group" aria-label="Regrouper les équipements">
      ${[['none', 'Sans regroupement'], ...(bs.length ? [['building', 'Par bâtiment']] : []), ['room', 'Par pièce']]
        .map(([v, l]) => `<button type="button" data-place-group="${v}" aria-pressed="${S.place.group === v}">${l}</button>`).join('')}
    </div>
    <span class="muted small num place-sum" data-place-sum></span>`;
  $$('[data-place-bar]').forEach((bar) => { bar.hidden = !show; if (bar.dataset.html !== html) { bar.innerHTML = html; bar.dataset.html = html; } });
  if (!show && (S.place.building || S.place.room || S.place.group !== 'none')) Object.assign(S.place, { building: '', room: '', group: 'none' });
  renderSitePill();
}
// Changement de lieu : simple filtre ; changement de regroupement : les cartes sont refaites
function placeChanged(rebuild) {
  savePlace();
  renderPlaceBar();
  if (rebuild) { buildCards(); buildDetail(); if (!$('#page-devices').hidden) S.devices.forEach((d) => drawDeviceChart(d.id)); }
  updateCards(); updateDetail();
}

// Module injoignable : sans détail technique (adresse, code d'erreur) sur la supervision ; tous à la fois : coupure ou Wi-Fi
const offText = () => (PW.v?.state === 'dark' ? `Injoignable : ${PW.v.darkWhy || 'coupure de courant ou panne du Wi-Fi'}` : 'Injoignable');
// Module raccordé par Internet qui ne s'est encore jamais connecté : pas une panne
const linkWaiting = (d) => !d.online && d.link?.state === 'waiting';
function cardNote(d) {
  const s = d.status || {};
  if (linkWaiting(d)) return `<div class="dev-note">${ic('info')}En attente de raccordement</div>`;
  if (!d.online) return `<div class="dev-note bad">${ic('warn')}${offText()}</div>`;
  if (s.overtemp) return `<div class="dev-note bad">${ic('warn')}Surchauffe du module : relais coupé</div>`;
  if (s.timerEndsAt && s.timerEndsAt > Date.now()) return `<div class="dev-note">${ic('clock')}Arrêt dans ${dur((s.timerEndsAt - Date.now()) / 60000)} (à ${hhmm(s.timerEndsAt)})</div>`;
  if (d.offHoursNow && s.output && s.apower >= 3) return `<div class="dev-note warn">${ic('warn')}En marche hors horaires</div>`;
  if (d.offHours24hWh >= 50) return `<div class="dev-note warn">${ic('warn')}${dur(d.offHours24hMin)} de marche hors horaires sur 24 h</div>`;
  if (d.nextAction) return `<div class="dev-note">${ic('cal')}${d.nextAction.on ? 'Allumage' : 'Arrêt'} programmé ${esc(calWhen(d.nextAction.ts))}</div>`;
  if (d.autoOffAt) return `<div class="dev-note">${ic('clock')}Arrêt automatique chaque jour à ${esc(d.autoOffAt)}</div>`;
  return '';
}

const NO_DEV = `<div class="card muted">Aucun équipement mesuré. Les équipements s'ajoutent dans le <a href="${BACK}#devices">back-office</a>.</div>`;
const NO_MATCH = '<div class="card muted small" data-place-none hidden>Aucun équipement à cet endroit. Choisissez un autre bâtiment ou une autre pièce, ou effacez la recherche.</div>';
const NO_DEV_DASH = `<section class="card bld">
    <h2>Équipements</h2>
    <p class="empty-t">Aucun équipement sur ce site.</p>
    <p class="muted">Chaque relais d'un module devient un équipement. Les modules s'ajoutent dans le back-office, page Domotique et énergie, où la passerelle les cherche sur le réseau.</p>
    <a class="btn-primary" href="${BACK}#devices">Ajouter un module</a>
  </section>`;

// État d'un équipement en toutes lettres, accordé avec « équipement » (allumé, éteint, arrêté), et sa couleur
function devState(d) {
  const s = d.status || {}, on = Boolean(s.output), light = d.type === 'light';
  const since = (ts) => (ts ? ` depuis ${when(ts)}` : ''); // heure du changement d'état, absente si la passerelle ne la connaît pas
  if (linkWaiting(d)) return ['off', 'En attente de raccordement'];
  if (!d.online) return ['bad', `Hors ligne${since(d.lastSeen)}, ${PW.v?.state === 'dark' ? PW.v.darkWhy || 'coupure de courant ou panne du Wi-Fi' : d.internet ? 'liaison par Internet coupée' : 'module injoignable'}`];
  if (s.overtemp) return ['bad', 'Surchauffe du module, relais coupé'];
  const extra = [];
  if (s.timerEndsAt > Date.now()) extra.push(`arrêt à ${hhmm(s.timerEndsAt)}`);
  else if (d.nextAction && d.nextAction.on !== on) extra.push(`${d.nextAction.on ? 'allumage' : 'arrêt'} programmé ${calWhen(d.nextAction.ts)}`);
  else if (on && d.autoOffAt) extra.push(`arrêt automatique à ${d.autoOffAt}`);
  if (on && d.offHoursNow && (s.apower || 0) >= (d.onThresholdW ?? 3)) return ['warn', [`En marche hors horaires${since(d.offHoursSince ?? d.stateSince)}`, ...extra].join(', ')];
  if (!on && d.offHours24hWh >= 50) extra.push(`${dur(d.offHours24hMin)} de marche hors horaires sur 24 h`);
  return [on ? 'on' : 'off', [(on ? (light ? 'Allumé' : 'En marche') : (light ? 'Éteint' : 'Arrêté')) + since(d.stateSince), ...extra].join(', ')];
}
// « 18:30 » aujourd'hui, « hier 18:30 », sinon « le 7 déc. »
function when(ts) {
  if (ts >= midnight()) return hhmm(ts);
  if (ts >= midnight() - 86400000) return `hier ${hhmm(ts)}`;
  return `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`;
}
const watts = (w) => (w == null ? '–' : `${nf(w, w < 100 && w > 0 ? 1 : 0)} W`);

// Une ligne par équipement : icône du type (couleur de l'état), nom, état, puissance, interrupteur pour un poste connecté
function devRow(d, i) {
  return `<div class="dev-row" id="card-${esc(d.id)}" data-i="${i}">
      <span class="dev-ri">${ic(d.type)}</span>
      <span class="dev-rt"><span class="dev-rn">${esc(d.name)}</span><span class="dev-rs" data-f="st"></span></span>
      <span class="dev-rw num" data-f="p"></span>
      ${CAN_CONTROL && d.relay ? relaySwitch('dev', d.id, '', d.status?.output, d.name, { disabled: !d.online }) : ''}
    </div>`;
}
// Une ligne par capteur, sous les équipements du bâtiment : « 26,2 °C · 37 % », « Mouvement il y a 1 min » et « 96 lx »
function senRow(s) {
  return `<div class="sen-row" id="srow-${esc(s.id)}" data-st="off">
      <span class="dev-ri">${ic(senIcon(s))}</span>
      <span class="dev-rt"><span class="dev-rn">${esc(s.name)}</span><span class="dev-rs" data-f="st"></span></span>
      <span class="dev-rw num" data-f="v"></span>
    </div>`;
}
function senRowState(s) {
  const issue = senIssue(s);
  if (issue) return issue;
  if (s.kind === 'motion') return [s.motion ? 'on' : 'off', senMotion(s)];
  return ['on', s.heardAt ? `Dernière mesure ${senWhen(s.heardAt)}` : 'En ligne'];
}
const senShort = (s) => {
  const v = s.values || {};
  if (s.kind === 'motion') return v.illuminance != null ? `${nf(v.illuminance)} lx` : '–';
  return [v.temperature != null && senDeg(v.temperature), v.humidity != null && `${nf(v.humidity)} %`].filter(Boolean).join(' · ') || '–';
};
function updateSenRows() {
  S.sensors.forEach((s) => {
    const el = $(`#srow-${CSS.escape(s.id)}`); if (!el) return;
    el.hidden = !matches(s);
    const [cls, txt] = senRowState(s);
    el.dataset.st = cls;
    $('[data-f=st]', el).textContent = txt;
    const p = $('[data-f=v]', el); p.textContent = senShort(s); p.classList.toggle('zero', s.state !== 'ok');
  });
}
function buildCards() {
  const all = places();
  $('#dev-grid').innerHTML = !all.length ? NO_DEV_DASH : buildingGroups(all).map((g) => {
    const devs = g.items.filter((x) => !x.sensor), sens = g.items.filter((x) => x.sensor);
    return `
    <section class="card bld" data-ids="${esc(devs.map((d) => d.id).join(' '))}" data-sids="${esc(sens.map((s) => s.id).join(' '))}" data-key="${esc(g.label)}">
      <div class="bld-h"><h2>${esc(g.label)}</h2><span class="muted" data-g-n></span><span class="bld-w num" data-g-w></span>
        <button type="button" class="btn-ghost sm bld-fold" data-fold aria-expanded="true" hidden><span>Masquer</span>${ic('chev')}</button></div>
      ${devs.map((d, i) => devRow(d, i)).join('')}
      ${sens.length ? `<div class="sen-rows">${sens.map(senRow).join('')}</div>` : ''}
    </section>`;
  }).join('') + NO_MATCH;
}

function updateCards() {
  updateSenRows();
  S.devices.forEach((d) => {
    const el = $(`#card-${CSS.escape(d.id)}`); if (!el) return;
    el.hidden = !matches(d);
    const s = d.status || {}, [cls, txt] = devState(d), w = d.online ? s.apower || 0 : null;
    const sw = $('[data-relay]', el);
    if (sw && !sw.dataset.busy) { sw.setAttribute('aria-checked', String(Boolean(s.output))); sw.disabled = !d.online; }
    el.dataset.st = cls;
    $('[data-f=st]', el).textContent = txt;
    const p = $('[data-f=p]', el); p.textContent = watts(w); p.classList.toggle('zero', !w);
  });
  sortRows();
  updateGroups();
  renderOffBand();
}

// Dans chaque bâtiment, ce qui demande attention d'abord : hors ligne, hors horaires, en marche, éteint ; à état égal,
// l'ordre des noms. Les lignes ne bougent que si l'ordre change ; le focus clavier suit la ligne déplacée.
const ST_RANK = { bad: 0, warn: 1, on: 2, off: 3 };
function sortRows() {
  $$('#dev-grid .bld').forEach((g) => {
    const rows = $$('.dev-row', g);
    const want = [...rows].sort((a, b) => (ST_RANK[a.dataset.st] ?? 4) - (ST_RANK[b.dataset.st] ?? 4) || a.dataset.i - b.dataset.i);
    if (want.every((el, i) => el === rows[i])) return;
    const f = g.contains(document.activeElement) ? document.activeElement : null;
    const sen = $('.sen-rows', g);
    want.forEach((el) => g.insertBefore(el, sen));
    if (f && document.activeElement !== f) f.focus({ preventScroll: true });
  });
}

// ---------- Page Domotique et énergie ----------
const METRICS = { power: ['Puissance', 'W', 'avgPower', 1], energy: ['Énergie', 'Wh', 'energyWh', 2], voltage: ['Tension', 'V', 'voltage', 1] };

function buildDetail() {
  $('#dev-detail').innerHTML = placeSections(S.devices, (d) => {
    const h = S.devRange[d.id] ?? 24, m = S.devMetric[d.id] ?? 'power';
    return `
    <article class="card stack-lg" id="det-${esc(d.id)}">
      <div class="dev-h">
        <span class="dev-ic">${ic(d.type)}</span>
        <div class="grow"><h2>${esc(d.name)}</h2><div class="dev-m num" data-f="meta"></div></div>
        <span class="state" data-f="st"></span>
      </div>
      <div data-f="err"></div>
      <div class="detail-grid num" data-f="metrics"></div>
      <div class="tools">
        <div class="seg" role="group" aria-label="Mesure" data-metric-for="${esc(d.id)}">${Object.entries(METRICS).map(([k, v]) => `<button type="button" data-m="${k}" aria-pressed="${k === m}">${v[0]}</button>`).join('')}</div>
        <div class="seg" role="group" aria-label="Période" data-range-for="${esc(d.id)}">${[[6, '6 h'], [24, '24 h'], [168, '7 jours'], [720, '30 jours']].map(([v, l]) => `<button type="button" data-h="${v}" aria-pressed="${v === h}">${l}</button>`).join('')}</div>
      </div>
      <div><p class="muted small" data-f="ct"></p><div class="chart-wrap sm"><canvas></canvas></div></div>
    </article>`;
  }, 'stack-lg', NO_DEV) + NO_MATCH;
}

function updateDetail() {
  S.devices.forEach((d) => {
    const el = $(`#det-${CSS.escape(d.id)}`); if (!el) return;
    el.hidden = !matches(d);
    const s = d.status || {};
    $('[data-f=meta]', el).textContent = [d.typeLabel, [bOf(d), rOf(d)].filter(Boolean).join(' › '), d.modelLabel, d.firmware && `firmware ${d.firmware}`].filter(Boolean).join(' · ');
    const st = $('[data-f=st]', el), light = d.type === 'light';
    st.className = `state ${linkWaiting(d) ? 'off' : !d.online ? 'bad' : s.output ? 'on' : 'off'}`;
    st.textContent = linkWaiting(d) ? 'En attente de raccordement' : !d.online ? 'Hors ligne' : s.output ? (light ? 'Allumé' : 'En marche') : (light ? 'Éteint' : 'Arrêté');
    $('[data-f=err]', el).innerHTML = !d.online && !linkWaiting(d) ? `<div class="err-line">${offText()}</div>` : cardNote(d);
    const cost = siteTariff() ? ` · ≈ ${nf((d.todayWh / 1000) * siteTariff())} ${S.cfg.currency}` : '';
    const M = [
      ['Puissance', nf(s.apower, 1), 'W'], ['Tension', nf(s.voltage, 1), 'V'], ['Courant', nf(s.current, 3), 'A'],
      ['Fréquence', nf(s.freq, 1), 'Hz'], ['Facteur de puissance', nf(s.pf, 2), ''], ['Température du module', nf(s.tempC, 1), '°C'],
      ["Énergie aujourd'hui", kwh(d.todayWh), 'kWh' + cost], [`Hier à ${hhmm(Date.now())}`, kwh(d.yesterdaySameTimeWh), 'kWh'],
      ['Hors horaires, 24 h', kwh(d.offHours24hWh), 'kWh'], ['Temps de marche', dur(d.onMinutesToday), "aujourd'hui"],
      ['Module en marche depuis', uptime(s.uptime), '']
    ];
    $('[data-f=metrics]', el).innerHTML = M.map(([l, v, u]) => `<div class="metric"><span>${l}</span><b>${v}<small>${u}</small></b></div>`).join('');
  });
  updateSenDetail();
}

// ---------- Capteurs (page Domotique et énergie) : valeurs et courbes, 24 h en tranches de 5 min, au-delà par heure ----------
const SEN_RANGES = [[24, '24 h'], [168, '7 jours'], [720, '30 jours']];
function buildSenDetail() {
  $('#sen-sec').hidden = !S.sensors.length;
  $('#sen-detail').innerHTML = S.sensors.map((s) => {
    const h = S.senRange[s.id] ?? 24;
    return `
    <article class="card stack-lg" id="sdet-${esc(s.id)}">
      <div class="dev-h">
        <span class="dev-ic">${ic(senIcon(s))}</span>
        <div class="grow"><h2>${esc(s.name)}</h2><div class="dev-m" data-f="meta"></div></div>
        <span class="state" data-f="st"></span>
      </div>
      <div class="detail-grid num" data-f="metrics"></div>
      <div class="tools"><div class="seg" role="group" aria-label="Période" data-sen-range="${esc(s.id)}">${SEN_RANGES.map(([v, l]) => `<button type="button" data-h="${v}" aria-pressed="${v === h}">${l}</button>`).join('')}</div></div>
      <div><p class="muted small" data-f="ct"></p><div class="chart-wrap sm"><canvas role="img" aria-label="Courbe de ${esc(s.name)}"></canvas></div>
        <p class="empty muted small" data-f="empty" hidden>Pas encore de mesure sur cette période : l'historique se remplit à chaque relevé du capteur.</p></div>
    </article>`;
  }).join('');
}
function updateSenDetail() {
  S.sensors.forEach((s) => {
    const el = $(`#sdet-${CSS.escape(s.id)}`); if (!el) return;
    el.hidden = !matches(s);
    const v = s.values || {};
    $('[data-f=meta]', el).textContent = [s.kindLabel, [bOf(s), rOf(s)].filter(Boolean).join(' › ')].filter(Boolean).join(' · ');
    const [cls, txt] = senPill(s), st = $('[data-f=st]', el);
    st.className = `state ${cls}`; st.textContent = txt;
    const lim = s.tempMin == null && s.tempMax == null ? ['aucun', ''] : [[s.tempMin, s.tempMax].map((x) => (x == null ? '–' : nf(x, Number.isInteger(x) ? 0 : 1))).join(' à '), '°C'];
    const M = s.kind === 'motion'
      ? [['Mouvement', s.motion == null ? '–' : s.motion ? 'En cours' : 'Aucun', ''], ['Dernier mouvement', s.motionAt ? when(s.motionAt) : '–', ''],
        ['Luminosité', nf(v.illuminance), 'lx'], ['Pile', nf(v.battery), '%'], ['Dernière mesure', s.heardAt ? when(s.heardAt) : '–', '']]
      : [['Température', nf(v.temperature, 1), '°C'], ['Humidité', nf(v.humidity), '%'], ['Pile', nf(v.battery), '%'],
        ['Dernière mesure', s.heardAt ? when(s.heardAt) : '–', ''], ["Seuils d'alerte", lim[0], lim[1]]];
    paintBox($('[data-f=metrics]', el), M.map(([l, x, u]) => `<div class="metric"><span>${l}</span><b>${x}<small>${u}</small></b></div>`).join(''));
  });
}
async function drawSenChart(id) {
  const s = S.sensors.find((x) => x.id === id);
  let el = $(`#sdet-${CSS.escape(id)}`);
  if (!el || !s || $('#page-devices').hidden) return;
  const h = S.senRange[id] ?? 24;
  let hist = S.senHist[id];
  if (!hist || hist.hours < h || Date.now() - hist.at > 60000) {
    const list = await api(`/sensors/${encodeURIComponent(id)}/history?hours=${h}`).catch(() => null);
    hist = S.senHist[id] = { hours: h, at: Date.now(), list: list || hist?.list || [] };
    el = $(`#sdet-${CSS.escape(id)}`); if (!el) return; // cartes refaites pendant le chargement
  }
  // Tranches affichées : celles de la passerelle sur 24 h, une par heure au-delà (moyennes ; mouvement en minutes cumulées)
  const st = h > 24 ? 3600000 : step(), end = Math.floor(Date.now() / st) * st, start = end - Math.ceil((h * 3600000) / st) * st + st;
  const acc = new Map();
  for (const b of hist.list) {
    if (b.ts < start) continue;
    const k = Math.floor(b.ts / st) * st;
    if (!acc.has(k)) acc.set(k, { t: [], h: [], lx: [], mv: null });
    const a = acc.get(k);
    if (b.t != null) a.t.push(b.t);
    if (b.h != null) a.h.push(b.h);
    if (b.lx != null) a.lx.push(b.lx);
    if (b.mv != null) a.mv = (a.mv || 0) + b.mv;
  }
  const avg = (xs, d) => (xs?.length ? Math.round((xs.reduce((x, y) => x + y, 0) / xs.length) * 10 ** d) / 10 ** d : null);
  const labels = [];
  for (let t = start; t <= end; t += st) labels.push(t);
  const col = (k, d) => labels.map((t) => (k === 'mv' ? acc.get(t)?.mv ?? null : avg(acc.get(t)?.[k], d)));
  const accent = cv('--accent'), muted = cv('--muted'), warn = cv('--warn');
  const line = (label, data, color, axis, unit, dec, extra = {}) => ({ type: 'line', label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0,
    pointHoverRadius: 4, tension: 0.25, spanGaps: false, yAxisID: axis, unit, dec, ...extra });
  const limit = (label, x) => line(label, labels.map(() => x), warn, 'y', '°C', 1, { borderWidth: 1, borderDash: [4, 4], pointHoverRadius: 0, isLimit: true });
  let sets, yUnit, y1Unit, what;
  if (s.kind === 'motion') {
    sets = [{ type: 'bar', label: 'Mouvement', data: col('mv', 1), backgroundColor: alpha(accent, 0.7), borderWidth: 0, yAxisID: 'y', unit: 'min', dec: 1, barPercentage: 1, categoryPercentage: 0.9 },
      line('Luminosité', col('lx', 0), muted, 'y1', 'lx', 0, { borderDash: [5, 4] })];
    yUnit = 'min'; y1Unit = 'lx'; what = 'Minutes de mouvement et luminosité moyenne';
  } else {
    sets = [line('Température', col('t', 1), accent, 'y', '°C', 1), line('Humidité', col('h', 0), muted, 'y1', '%', 0, { borderDash: [5, 4] })];
    if (s.tempMax != null) sets.push(limit("Seuil d'alerte haut", s.tempMax));
    if (s.tempMin != null) sets.push(limit("Seuil d'alerte bas", s.tempMin));
    yUnit = '°C'; y1Unit = '%'; what = 'Température et humidité moyennes';
  }
  const n = labels.filter((t) => acc.has(t)).length;
  $('[data-f=ct]', el).textContent = `${what} par tranche de ${h > 24 ? '1 h' : `${S.cfg.bucketMinutes} min`} · ${nf(n)} ${plural(n, 'tranche mesurée', 'tranches mesurées')} sur la période`;
  $('[data-f=empty]', el).hidden = n > 0;
  const key = `sen:${id}`;
  if (S.charts[key]) S.charts[key].destroy();
  const ax = (unit, pos, grid) => ({ position: pos, beginAtZero: unit === 'min' || unit === 'lx' || unit === '%', grid: grid ? { color: cv('--chart-grid') } : { display: false }, border: { display: false },
    ...(unit === '%' ? { max: 100 } : {}), ticks: { maxTicksLimit: 5, color: cv('--time'), callback: (v) => `${nf(v)} ${unit}` } });
  S.charts[key] = new Chart($('canvas', el).getContext('2d'), {
    data: { labels, datasets: sets },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, normalized: true, interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: true, position: 'bottom', labels: { color: muted, boxWidth: 16, boxHeight: 2, padding: 16 } },
        tooltip: {
          backgroundColor: cv('--card-2'), borderColor: cv('--line-3'), borderWidth: 1, titleColor: muted, bodyColor: cv('--text'),
          titleFont: { weight: '500' }, bodyFont: { size: 14, weight: '600' }, padding: 12, displayColors: false, caretPadding: 8,
          filter: (it) => !it.dataset.isLimit && it.raw != null,
          callbacks: {
            title: (it) => { const t = Number(it[0].label); return `${new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} · ${hhmm(t)} – ${hhmm(t + st)}`; },
            label: (it) => `${it.dataset.label} : ${nf(it.raw, it.dataset.dec)} ${it.dataset.unit}`
          }
        }
      },
      scales: {
        x: { grid: { display: false }, border: { color: cv('--chart-axis') }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8, color: cv('--time'),
          callback(v) { const t = Number(this.getLabelForValue(v)); return h > 24 ? new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }) : hhmm(t); } } },
        y: ax(yUnit, 'left', true), y1: ax(y1Unit, 'right', false)
      }
    }
  });
}

async function drawDeviceChart(id) {
  const el = $(`#det-${CSS.escape(id)}`); if (!el || $('#page-devices').hidden) return;
  const h = S.devRange[id] ?? 24, [label, unit, key, dec] = METRICS[S.devMetric[id] ?? 'power'];
  if (h > S.histHours) { await loadHistory(); return; }
  const labels = timeline(h);
  const values = labels.map((t) => S.hist[id]?.get(t)?.[key] ?? null);
  if (S.charts[id]) S.charts[id].destroy();
  S.charts[id] = makeChart($('canvas', el), { unit, decimals: dec, hours: h, warnSegments: key !== 'voltage' });
  S.charts[id].data.labels = labels;
  S.charts[id].data.datasets[0].data = values;
  S.charts[id].update();
  $('[data-f=ct]', el).textContent = `${label} (${unit}) par tranche de ${S.cfg.bucketMinutes} min · ${values.filter((v) => v != null).length} tranches mesurées sur la période`;
}

// ---------- Vidéosurveillance ----------
// Les images passent par la passerelle (/api/cameras/:id/snapshot) : le navigateur ne parle jamais à la caméra
// et le mot de passe reste sur la passerelle.
const SNAP = { url: new Map(), ts: new Map(), err: new Map(), at: new Map(), busy: new Set() };
const camMatches = (c) => !S.search || `${c.name} ${c.room} ${c.manufacturer || ''} ${c.model || ''}`.toLowerCase().includes(S.search);
const camLabel = (c) => [c.manufacturer, c.model].filter(Boolean).join(' ') || (c.brandHint ? `chemin RTSP ${c.brandHint}` : '');

// Vidéo en direct possible pour cette caméra ? (go2rtc en marche, lecteur chargé, au moins un flux,
// pas de pause après un mot de passe refusé : l'image fixe affiche alors le message de pause)
const camPaused = (c) => c.snapshotPausedUntil > Date.now();
const canLive = (c) => S.video.running && S.liveReady && c.live && !camPaused(c);
const liveTiles = (c) => canLive(c) && S.camMode === 'live';

// live : null (image fixe), 'sub' (vignette, flux secondaire) ou 'main' (vue agrandie, flux principal)
function camTile(c, { zoomable = true, live = null } = {}) {
  const tag = zoomable && (c.hasSnapshot || live) ? 'button' : 'div';
  const a = tag === 'button' ? ` type="button" data-view="${esc(c.id)}" aria-label="Agrandir ${live ? 'la vidéo' : "l'image"} de ${esc(c.name)}"` : '';
  const body = live
    ? `<yax-video src="/api/cameras/${encodeURIComponent(c.id)}/live?stream=${live}"${zoomable ? '' : ' controls'} aria-label="Vidéo en direct de ${esc(c.name)}"></yax-video>
      <span class="cam-t num" data-live-t hidden></span>`
    : `<img data-snap-img="${esc(c.id)}" alt="Image de la caméra ${esc(c.name)}" hidden>
      <span class="cam-msg" data-snap-msg="${esc(c.id)}">${c.hasSnapshot ? 'Chargement de l’image…' : 'Pas d’image fixe pour cette caméra'}</span>
      <span class="cam-t num" data-snap-t="${esc(c.id)}" hidden></span>`;
  return `<${tag} class="cam${live ? ' is-live' : ''}"${a}>${body}<span class="cam-n">${esc(c.name)}</span></${tag}>`;
}

// Le lecteur de go2rtc est chargé à la demande, une fois go2rtc démarré sur la passerelle
let liveLoading = null;
function loadLive() {
  if (S.liveReady || liveLoading || !S.video.running) return;
  liveLoading = (async () => {
    try {
      const [{ VideoRTC }, { defineYaxVideo }] = await Promise.all([import(`/go2rtc/video-rtc.js?v=${Date.now()}`), import('./live.js')]);
      defineYaxVideo(VideoRTC);
      S.liveReady = true;
      buildCams();
    } catch (e) { console.warn('Lecteur vidéo indisponible', e); }
    finally { liveLoading = null; }
  })();
}

function renderCamTools() {
  const v = S.video, has = S.cameras.length > 0;
  $('#cam-mode').hidden = !has || !v.running;
  $$('#cam-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.camMode === S.camMode)));
  let note;
  if (!v.installed) note = "Vidéo en continu indisponible : go2rtc n'est pas installé sur la passerelle (voir README, § 9). Image fixe de chaque caméra, actualisée toutes les 2 secondes.";
  else if (!has) note = "Vidéo en direct sur le réseau local dès la première caméra ajoutée (WebRTC, sinon MSE).";
  else if (!v.running) note =`Vidéo en continu indisponible${v.error ? ` : ${v.error}` : ' pour le moment'}. Image fixe de chaque caméra, actualisée toutes les 2 secondes.`;
  else if (S.camMode === 'live' && v.running) note = "Vidéo en direct sur le réseau local (WebRTC, sinon MSE). Les vidéos hors de l'écran sont mises en pause. Cliquez sur une vidéo pour l'agrandir.";
  else note = "Image fixe de chaque caméra, actualisée toutes les 2 secondes. Cliquez sur une image pour l'agrandir.";
  $('#cam-note').textContent = note;
}

function camInfo(c) {
  const how = c.method === 'onvif' ? `ONVIF, port ${c.onvifPort}` : `RTSP, port ${c.rtspPort}`;
  const fmt = (s) => [s.width && s.height ? `${s.width}×${s.height}` : null, s.encoding].filter(Boolean).join(' ') || s.name;
  return [how, c.streams.length ? `${c.streams.length} flux : ${c.streams.map(fmt).join(', ')}` : 'aucun flux', c.firmware && `firmware ${c.firmware}`]
    .filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
}

function buildCams() {
  $('#cam-grid').innerHTML = S.cameras.map((c) => `
    <article class="card cam-card" id="camc-${esc(c.id)}">
      ${camTile(c, { live: liveTiles(c) ? (c.hasSubStream ? 'sub' : 'main') : null })}
      <div class="dev-h">
        <span class="dev-ic">${ic('cam')}</span>
        <div class="grow"><div class="dev-n">${esc(c.name)}</div><div class="dev-m num">${esc([c.room, camLabel(c)].filter(Boolean).join(' · '))}</div></div>
        <span class="state" data-f="st"></span>
      </div>
      <div class="cam-info num">${camInfo(c)}</div>
      <div class="stack-sm" data-f="note"></div>
      <div data-f="relays"></div>
    </article>`).join('') || `<div class="card muted">Aucune caméra. Les caméras s'ajoutent dans le <a href="${BACK}#cameras">back-office</a>.</div>`;
  if (S.view && !S.cameras.some((c) => c.id === S.view)) closeModal();
  S.cameras.forEach((c) => paintSnap(c.id));
  renderCamTools();
}

function updateCams() {
  S.cameras.forEach((c) => {
    const el = $(`#camc-${CSS.escape(c.id)}`); if (!el) return;
    el.hidden = !camMatches(c);
    const st = $('[data-f=st]', el);
    st.className = `state ${c.online === false ? 'bad' : c.online ? 'ok' : 'off'}`;
    st.textContent = c.online === false ? 'Hors ligne' : c.online ? 'En ligne' : 'Vérification en cours';
    const notes = c.online === false ? [`<div class="dev-note bad">${ic('warn')}${esc(c.lastError || 'Injoignable')}</div>`]
      : (c.notes || []).map((n) => `<div class="dev-note">${ic('info')}<span>${esc(n)}</span></div>`);
    $('[data-f=note]', el).innerHTML = notes.join('');
    paintBox($('[data-f=relays]', el), camRelays(c));
  });
  if (S.view) {
    const c = S.cameras.find((x) => x.id === S.view);
    if (c) $('#m-view-sub').textContent = [c.room, camLabel(c), c.online === false ? 'hors ligne' : null].filter(Boolean).join(' · ');
  }
}

// Fréquence d'actualisation : 1 s en grand, 2 s sur la page Vidéosurveillance
function snapEvery(id) {
  const c = S.cameras.find((x) => x.id === id);
  if (S.view === id && !$('#modal-bg').hidden) return $('#m-view-cam yax-video') ? 0 : 1000;
  if (!$('#page-cameras').hidden) return c && $(`#camc-${CSS.escape(id)} yax-video`) ? 0 : 2000;
  return 0;
}
function snapTick() {
  if (document.hidden) return;
  for (const c of S.cameras) {
    if (camPaused(c)) { // mot de passe refusé : la passerelle ne réessaiera qu'après la pause
      const msg = `Mot de passe refusé : aperçu suspendu jusqu'à ${hhmm(c.snapshotPausedUntil)} pour ne pas bloquer le compte`;
      if (SNAP.err.get(c.id) !== msg) { SNAP.err.set(c.id, msg); paintSnap(c.id); }
      continue;
    }
    const every = c.hasSnapshot ? snapEvery(c.id) : 0;
    if (!every || SNAP.busy.has(c.id) || Date.now() - (SNAP.at.get(c.id) || 0) < every) continue;
    loadSnap(c.id);
  }
}
async function loadSnap(id) {
  SNAP.busy.add(id); SNAP.at.set(id, Date.now());
  try {
    const res = await fetch(`${API}/cameras/${encodeURIComponent(id)}/snapshot`, { cache: 'no-store' });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
    const url = URL.createObjectURL(await res.blob());
    const old = SNAP.url.get(id);
    SNAP.url.set(id, url); SNAP.ts.set(id, Date.now()); SNAP.err.delete(id);
    paintSnap(id);
    if (old) setTimeout(() => URL.revokeObjectURL(old), 2000);
  } catch (e) { SNAP.err.set(id, e.message); paintSnap(id); }
  finally { SNAP.busy.delete(id); SNAP.at.set(id, Date.now()); }
}
function paintSnap(id) {
  const url = SNAP.url.get(id), ts = SNAP.ts.get(id), err = SNAP.err.get(id), sel = CSS.escape(id);
  $$(`[data-snap-img="${sel}"]`).forEach((img) => { if (url && img.src !== url) img.src = url; img.hidden = !url; });
  $$(`[data-snap-msg="${sel}"]`).forEach((m) => {
    m.hidden = Boolean(url) && !err;
    if (err) m.textContent = `Image indisponible : ${err}`;
    m.classList.toggle('bad', Boolean(err));
  });
  $$(`[data-snap-t="${sel}"]`).forEach((t) => { t.hidden = !ts; t.textContent = ts ? `Image de ${hhmmss(ts)}` : ''; });
}

function openView(id) {
  const c = S.cameras.find((x) => x.id === id); if (!c) return;
  S.view = id;
  $('#m-view-t').textContent = c.name;
  $('#m-view-cam').innerHTML = camTile(c, { zoomable: false, live: canLive(c) ? 'main' : null });
  updateCams(); paintSnap(id);
  openModal('view');
  SNAP.at.set(id, 0); snapTick();
}

// ---------- Rafraîchissement ----------
function renderSeriesChips() {
  const opts = [['total', 'Total'], ...S.devices.map((d) => [d.id, d.name])];
  if (!opts.some(([v]) => v === S.series)) S.series = 'total';
  $('#series').innerHTML = opts.map(([v, l]) => `<button type="button" data-series="${esc(v)}" aria-pressed="${v === S.series}">${v === S.series ? '<span class="ln"></span>' : ''}${esc(l)}</button>`).join('');
}

async function refresh(force = false) {
  try {
    // À traiter et Activité : réservés aux postes connectés (401 sans session : retour à la consultation seule)
    let lost = false;
    const mine = (path) => (CAN_CONTROL ? api(path).catch((e) => { if (e.status === 401) { lost = true; return []; } throw e; }) : []);
    const [devs, cams, alerts, events, vid, alarms, sens] = await Promise.all([api('/devices'), api('/cameras'), mine('/alerts'), mine('/events'), api('/video'), api('/alarms'),
      api('/sensors').catch(() => null)]);
    S.alerts = alerts; S.events = events; S.video = vid; // À traiter : tous les sites, le nom du site est devant le titre
    S.all.devices = devs; S.all.cameras = cams; S.all.alarms = alarms;
    if (sens) S.all.sensors = sens.map((s) => ({ ...s, sensor: true, typeLabel: s.kindLabel }));
    S.devices = devs.filter(onSite); S.cameras = cams.filter(onSite); S.sensors = S.all.sensors.filter(onSite);
    S.otherIds = new Set([...devs, ...S.all.sensors, ...cams, ...alarms].filter((x) => !onSite(x)).map((x) => x.id));
    if (lost) { relayLost(); return; }
    gwUp();
    $('#day-card').hidden = !CAN_CONTROL;
    if (!CAN_CONTROL) { openAlerts(false); S.seenAlerts = null; } else announceAlerts();
    $('#chart-dl').hidden = !(CAN_CONTROL && can('manage')); // export des mesures : back-office, gestionnaire de site
    setAlarms(alarms.filter(onSite), force);
    if (vid.running) loadLive();
    const camKey = `${vid.running}|` + cams.map((c) => `${c.id}:${c.name}:${c.room}:${c.hasSnapshot}:${c.live}:${camPaused(c)}`).join('|');
    if (force || camKey !== S.camKey) { S.camKey = camKey; buildCams(); }
    const key = `${CAN_CONTROL}|${S.place.group}|${curSite().id}|` + S.devices.map((d) => `${d.id}:${d.name}:${d.type}:${d.relay}:${bOf(d)}:${rOf(d)}`).join('|')
      + '|' + S.sensors.map((s) => `${s.id}:${s.name}:${s.kind}:${bOf(s)}:${rOf(s)}:${s.tempMin}:${s.tempMax}`).join('|');
    if (force || key !== S.key) {
      S.key = key;
      renderPlaceBar(); buildCards(); buildDetail(); buildSenDetail(); renderSeriesChips();
      await loadHistory();
      if (!$('#page-devices').hidden) S.sensors.forEach((s) => drawSenChart(s.id));
    }
    renderHeader(); renderKpis(); renderAlerts(); renderEvents(); updateCards(); updateDetail(); updateCams(); renderDashCams();
    loadPower(); // courant électrique (courant.js)
  } catch (e) {
    if (!(e instanceof TypeError) && !e.status) console.error(e);
    gwDown();
  }
}
// Passerelle injoignable : bandeau, dernières valeurs gardées mais grisées, interrupteurs désactivés
function gwDown() {
  const at = S.lastOk ? hhmm(S.lastOk) : null;
  $('#gw .gw-t').innerHTML = '<span class="dot bad"></span><span>Passerelle injoignable</span>';
  $('#gw .gw-s').textContent = at ? `Dernières valeurs à ${at}` : 'Aucune valeur reçue';
  $('#gw-down-t').textContent = at ? `Valeurs reçues à ${at}, elles ont pu changer. Nouvel essai toutes les 5 s.` : "Aucune valeur reçue pour l'instant. Nouvel essai toutes les 5 s.";
  $('#gw-down').hidden = false;
  document.documentElement.classList.add('is-stale');
  $$('#dev-grid [data-relay]').forEach((b) => (b.disabled = true));
  const wait = $('#dev-grid [aria-busy] [role=status]'); if (wait) wait.textContent = 'Pas de réponse de la passerelle';
}
function gwUp() {
  S.lastOk = Date.now();
  $('#gw-down').hidden = true;
  document.documentElement.classList.remove('is-stale');
}
$('#gw-retry').addEventListener('click', () => refresh(true));

// ---------- Navigation et fenêtres ----------
function openModal(name) {
  $('#modal-bg').hidden = false;
  $$('.modal').forEach((m) => (m.hidden = m.id !== `m-${name}`));
  setTimeout(() => $('[data-close]', $(`#m-${name}`))?.focus(), 30);
}
function closeModal() {
  $('#modal-bg').hidden = true; S.view = null;
  $('#m-view-cam').innerHTML = ''; // coupe la vidéo agrandie
}

document.addEventListener('click', async (e) => {
  const t = e.target;
  // clic en dehors de la fenêtre À traiter (menu, autre page…) : elle se ferme ; un lien « Traiter dans le back-office » suit son cours
  if (!$('#alerts-pop').hidden && !t.closest('#alerts-pop') && !t.closest('#bell')) openAlerts(false);
  const nav = t.closest('[data-page-link]'); if (nav) { e.preventDefault(); location.hash = nav.dataset.pageLink; return; }
  const vw = t.closest('[data-view]'); if (vw) { openView(vw.dataset.view); return; }
  if (t.closest('[data-oh-off]')) { openOffModal(); return; }
  const fold = t.closest('[data-fold]');
  if (fold) { const k = fold.closest('.bld').dataset.key; if (S.openBld.has(k)) S.openBld.delete(k); else S.openBld.add(k); foldBuildings(); return; }
  const cm = t.closest('[data-cam-mode]');
  if (cm) { S.camMode = cm.dataset.camMode; localStorage.setItem('yax.camMode', S.camMode); buildCams(); snapTick(); return; }
  if (t.closest('[data-close]') || t.id === 'modal-bg') { closeModal(); return; }
  const dis = t.closest('[data-dismiss]'); if (dis) { S.dismissed.add(dis.dataset.dismiss); renderAlerts(); renderHeader(); return; }
  const ser = t.closest('[data-series]'); if (ser) { S.series = ser.dataset.series; renderSeriesChips(); drawMainChart(); return; }
  const rg = t.closest('#range button');
  if (rg) { S.range = Number(rg.dataset.h); $$('#range button').forEach((b) => b.setAttribute('aria-pressed', String(b === rg))); if (S.range > S.histHours) await loadHistory(); else drawMainChart(); return; }
  const seg = t.closest('[data-range-for] button, [data-metric-for] button');
  if (seg) {
    const w = seg.parentElement, id = w.dataset.rangeFor || w.dataset.metricFor;
    if (w.dataset.rangeFor) S.devRange[id] = Number(seg.dataset.h); else S.devMetric[id] = seg.dataset.m;
    $$('button', w).forEach((b) => b.setAttribute('aria-pressed', String(b === seg)));
    updateDetail(); drawDeviceChart(id); return;
  }
  const sr = t.closest('[data-sen-range] button');
  if (sr) {
    const w = sr.parentElement;
    S.senRange[w.dataset.senRange] = Number(sr.dataset.h);
    $$('button', w).forEach((b) => b.setAttribute('aria-pressed', String(b === sr)));
    drawSenChart(w.dataset.senRange); return;
  }
  const pg = t.closest('[data-place-group]');
  if (pg) { if (S.place.group !== pg.dataset.placeGroup) { S.place.group = pg.dataset.placeGroup; placeChanged(true); } return; }
  const af = t.closest('[data-acc-ev]');
  if (af) { S.acc.filter = af.dataset.accEv; S.acc.events = []; S.acc.keys.events = null; accRenderEvents(); accLoad(true); return; }
  if (t.closest('#bell')) { openAlerts(); return; }
  if (t.closest('[data-pop-close]')) { openAlerts(false); return; }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#modal-bg').hidden) closeModal(); else if (!$('#alerts-pop').hidden) openAlerts(false);
});
// État des lecteurs vidéo : étiquette « En direct » sur la vignette pendant la lecture
document.addEventListener('yax-live', (e) => {
  const tag = e.target.closest('.cam')?.querySelector('[data-live-t]');
  if (!tag) return;
  tag.hidden = e.detail.state !== 'playing';
  tag.innerHTML = `<span class="dot-live"></span>En direct · ${esc(e.detail.mode)}`;
});
$('#search').addEventListener('input', (e) => {
  S.search = e.target.value.trim().toLowerCase(); updateCards(); updateDetail(); updateCams(); filterAlarmZones();
  S.acc.keys = {}; if (S.acc.st) accRender();
});
document.addEventListener('change', (e) => {
  const sel = e.target.closest('select[data-place]'); if (!sel) return;
  if (sel.dataset.place === 'site') {
    let v; try { v = JSON.parse(sel.value); } catch { return; }
    const [site, building] = v, other = site !== curSite().id;
    Object.assign(S.place, { site, building, room: '' });
    if (other) { siteChanged(); return; }
    placeChanged(false); return;
  }
  S.place[sel.dataset.place] = sel.value;
  if (sel.dataset.place === 'building') S.place.room = '';
  placeChanged(false);
});
$('#acc-ev-term').addEventListener('change', (e) => { S.acc.terminal = e.target.value; S.acc.events = []; S.acc.keys.events = null; accRenderEvents(); accLoad(true); });

// ---------- Alarme (centrales Hikvision AX PRO) ----------
function setAlarms(list, force = false) {
  S.alarms = list;
  const key = JSON.stringify(list.map(({ lastSeen, ...a }) => a));
  if (!force && key === S.alarmKey) return;
  S.alarmKey = key;
  renderAlarms(); renderDashAlarm();
}

// Carte Sécurité : caméras en ligne, et celles qui ne répondent pas (trois au plus, nommées)
function renderDashCams() {
  const cams = S.cameras, box = $('#dash-cams');
  $('#dash-cams-a').hidden = !cams.length;
  if (!cams.length) { box.innerHTML = `<li class="m">${ic('cam')}<span class="grow">Aucune caméra</span></li>`; return; }
  const off = cams.filter((c) => c.online === false), on = cams.length - off.length;
  box.innerHTML = `<li>${ic('cam')}<span class="grow">Vidéosurveillance</span><b class="${off.length ? 'bad' : 'ok'}">`
    + (off.length ? `${on} ${plural(on, 'caméra')} sur ${cams.length} en ligne` : `${cams.length} ${plural(cams.length, 'caméra')} en ligne`) + '</b></li>'
    + off.slice(0, 3).map((c) => `<li class="sec-sub"><span class="grow">${esc(c.name)}</span><b class="bad">Hors ligne${c.lastSeen ? ` depuis ${when(c.lastSeen)}` : ''}</b></li>`).join('')
    + (off.length > 3 ? `<li class="sec-sub m">et ${off.length - 3} ${plural(off.length - 3, 'autre')} hors ligne</li>` : '');
}

function renderDashAlarm() {
  const box = $('#dash-sensors');
  if (!S.alarms.length) { box.innerHTML = `<li class="m">${ic('shield')}<span class="grow">Aucune centrale d'alarme</span></li>`; return; }
  const multi = S.alarms.length > 1;
  box.innerHTML = S.alarms.flatMap((a) => a.subsystems.map((s) => `<li>${ic('shield')}<span class="grow">${esc(multi ? `${a.name} · ${s.name}` : s.name)}</span>`
    + `<b class="${s.alarm ? 'warn' : s.arming === 'disarm' ? '' : 'on'}">${s.alarm ? 'Alarme en cours' : esc(cap1(s.label))}</b></li>`)).join('') +
    S.alarms.filter((a) => a.online === false || a.pausedUntil).map((a) => `<li>${ic('shield')}<span class="grow">${esc(a.name)}</span><b class="bad">${a.pausedUntil ? 'Mot de passe refusé' : 'Hors ligne'}</b></li>`).join('');
}

function renderAlarms() {
  $('#alarm-list').innerHTML = S.alarms.map((a) => alarmCard(a)).join('') ||
    `<div class="card muted">Aucune centrale d'alarme. Les centrales s'ajoutent dans le <a href="${BACK}#alarm">back-office</a>.</div>`;
}

// Suivi rapproché de l'alarme (toutes les 2 s) quand la page Alarme ou le tableau de bord est affiché
async function alarmTick() {
  if (document.hidden || ($('#page-alarm').hidden && $('#page-dashboard').hidden)) return;
  try { setAlarms((await api('/alarms')).filter(onSite)); renderKpis(); } catch { /* passerelle momentanément injoignable */ }
}

function renderSettings() {
  const o = S.cfg.occupancy, c = siteCal();
  const always = c?.week?.length === 7 && c.week.every((d) => d.length === 1 && d[0][0] === '00:00' && d[0][1] === '24:00') && !c.periods?.length;
  $('#occ').textContent = always ? (c.holidays?.length ? 'les jours fériés seulement, le site est occupé jour et nuit' : 'aucun, le site est occupé jour et nuit') : c?.week ? `en dehors de ${calDescribe(c.week)}${c.holidays?.length ? ', les jours fériés' : ''}${c.periods?.length ? ' et selon les horaires des périodes particulières (ex. ramadan)' : ''}`
    : `avant ${o.start}, après ${o.end}, et les jours non ouvrés`;
  renderSitePill();
}

// ---------- Contrôle d'accès (consultation : état des terminaux et passages, sans aucun nom) ----------
async function accLoad(force = false) {
  const onPage = !$('#page-access').hidden, onDash = !$('#page-dashboard').hidden;
  if (S.acc.loading || (!force && document.hidden) || (!onPage && !onDash)) return;
  S.acc.loading = true;
  try {
    const q = new URLSearchParams({ limit: '200' });
    if (S.acc.terminal) q.set('terminal', S.acc.terminal);
    if (S.acc.filter === 'refused') q.set('refused', '1');
    const [st, events, recent] = await Promise.all([api('/access'), onPage ? api(`/access/events?${q}`) : null, onDash ? api(`/access/events?limit=${multiSite() ? 30 : 5}`) : null]);
    const terms = st.terminals.filter(onSite), here = new Set(terms.map((t) => t.id)), mine = (e) => !multiSite() || here.has(e.terminal);
    S.acc.st = { ...st, terminals: terms };
    if (events) S.acc.events = events.filter(mine);
    if (recent) S.acc.recent = recent.filter(mine).slice(0, 5);
    accRender();
  } catch { /* passerelle momentanément injoignable : déjà indiqué dans le menu */ }
  finally { S.acc.loading = false; }
}
// Ne redessine un bloc que si ses données ont changé
function accChanged(name, data) {
  const k = JSON.stringify(data);
  if (S.acc.keys[name] === k) return false;
  S.acc.keys[name] = k; return true;
}
function accRender() { accRenderDash(); accRenderStats(); accRenderTerms(); accRenderEvents(); }
const accTermMatches = (t) => !S.search || [t.name, t.location, t.brandLabel, t.model].join(' ').toLowerCase().includes(S.search);

function accRenderDash() {
  const terms = S.acc.st.terminals, recent = S.acc.recent || [];
  if (!accChanged('dash', [CAN_CONTROL, terms.map((t) => [t.id, t.name, t.online, t.pausedUntil, t.problem]), recent.map((e) => [e.ts, e.terminal, e.kind, e.granted, e.code])])) return;
  $('#dash-doors').innerHTML = !terms.length ? `<li class="m">${ic('key')}<span class="grow">Aucun terminal d'accès</span></li>`
    : terms.map((t) => { const [cls, txt] = accTermState(t); return `<li>${ic('key')}<span class="grow">${esc(t.name)}</span><b class="${cls}">${txt}</b></li>`; }).join('');
  $('#dash-pass').hidden = CAN_CONTROL || !terms.length;
  $('#dash-pass-l').innerHTML = recent.length ? recent.slice(0, 3).map((e) => {
    const [cls, txt] = accResult(e);
    return `<li><time datetime="${new Date(e.ts).toISOString()}">${dayLabel(e.ts)}</time><span class="grow">${esc(e.terminalName)}</span><b class="${cls}">${esc(txt.split(' · ')[0])}</b></li>`;
  }).join('') : "<li class=\"m\">Aucun passage enregistré pour l'instant.</li>";
  renderEvents();
}

function accRenderStats() {
  const { terminals: terms, counts: c } = S.acc.st, on = terms.filter((t) => t.online).length;
  if (!c) return; // compte limité à certains sites : pas de totaux
  if (!accChanged('stats', [c, on, terms.length])) return;
  $('#acc-stats').innerHTML = `
    <div><dt>Passages aujourd'hui</dt><dd>${nf(c.today)}<small>autorisés ou refusés</small></dd></div>
    <div><dt>Refus aujourd'hui</dt><dd${c.refusedToday ? ' class="warn"' : ''}>${nf(c.refusedToday)}<small>${c.today ? `${nf(Math.round((c.refusedToday / c.today) * 100))} % des passages` : '–'}</small></dd></div>
    <div><dt>Terminaux en ligne</dt><dd>${nf(on)}<small>sur ${nf(terms.length)}</small></dd></div>
    <div><dt>Personnes enregistrées</dt><dd>${nf(c.users)}<small>${nf(c.active)} ${plural(c.active, 'active')}</small></dd></div>`;
}

function accTermCard(t) {
  const [scls, stxt] = accTermState(t), last = t.lastEvent;
  const [rcls, rtxt] = last ? accResult(last) : ['', ''];
  return `<article class="card acc-term" data-term="${esc(t.id)}"${accTermMatches(t) ? '' : ' hidden'}>
    <div class="dev-h">
      <span class="dev-ic">${ic('reader')}</span>
      <div class="grow"><div class="dev-n">${esc(t.name)}</div><div class="dev-m num">${esc([t.location, [t.brandLabel, t.model].filter(Boolean).join(' '), t.doors > 1 ? `${t.doors} portes` : null].filter(Boolean).join(' · '))}</div></div>
      <span class="state ${scls}">${stxt}</span>
    </div>
    <p class="muted small">${last ? `Dernier passage : ${accWhen(last.ts)} · <span class="acc-res ${rcls}">${esc(rtxt)}</span>` : 'Aucun passage enregistré.'}</p>
    ${doorHolds(t)}
  </article>`;
}
function accRenderTerms() {
  const terms = S.acc.st.terminals;
  if (!accChanged('terms', [terms, S.search, CAN_CONTROL])) return;
  $('#acc-term-grid').innerHTML = terms.map(accTermCard).join('') ||
    `<div class="card muted">Aucun terminal d'accès. Les terminaux s'ajoutent dans le <a href="${BACK}#access">back-office</a>.</div>`;
}

function accRenderEvents() {
  const sel = $('#acc-ev-term'), terms = S.acc.st?.terminals || [];
  if (accChanged('evterms', terms.map((t) => [t.id, t.name]))) {
    if (S.acc.terminal && !terms.some((t) => t.id === S.acc.terminal)) S.acc.terminal = '';
    sel.innerHTML = '<option value="">Tous les terminaux</option>' + terms.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
    sel.value = S.acc.terminal;
  }
  $$('[data-acc-ev]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.accEv === S.acc.filter)));
  const list = S.acc.events.filter((e) => !S.search || String(e.terminalName).toLowerCase().includes(S.search));
  if (!accChanged('events', [list, S.search])) return;
  const empty = $('#acc-ev-empty');
  empty.hidden = !!list.length;
  empty.textContent = !terms.length ? 'Aucun terminal d’accès pour l’instant.' : S.search ? 'Aucun passage ne correspond à la recherche.'
    : S.acc.filter === 'refused' ? 'Aucun refus ni alarme de porte.' : 'Aucun passage enregistré pour l’instant.';
  $('#acc-ev-body').innerHTML = list.map((e) => {
    const [cls, txt] = accResult(e), t = terms.find((x) => x.id === e.terminal);
    return `<tr class="${cls === 'warn' ? 'is-alarm' : ''}">
      <td class="num" title="${esc(new Date(e.ts).toLocaleString('fr-FR'))}">${accWhen(e.ts)}</td>
      <td>${esc(e.terminalName)}${t && t.doors > 1 ? ` <span class="muted">· porte ${nf(e.door)}</span>` : ''}</td>
      <td>${esc(e.methodLabel || '–')}</td>
      <td><span class="acc-res ${cls}">${esc(txt.split(' · ')[0])}</span>${e.reason ? `<small>${esc(e.reason)}</small>` : ''}</td>
    </tr>`;
  }).join('');
}

// ---------- Commandes depuis la supervision : seulement si le poste a une session du back-office ouverte ----------
function renderMeLink() {
  const me = S.me, a = $('#me-link'), top = $('#top-acc');
  a.classList.toggle('is-on', Boolean(me));
  $('#me-ic').innerHTML = ic(me ? 'lock' : 'login');
  $('#me-link-t').textContent = me ? me.name : 'Back-office';
  $('#me-link-s').textContent = me ? 'Connecté, ouvrir le back-office' : 'Se connecter pour commander';
  a.dataset.tip = me ? 'Back-office' : 'Se connecter pour commander';
  top.classList.toggle('is-on', Boolean(me));
  $('#top-acc-ic').innerHTML = ic(me ? 'lock' : 'login');
  $('#top-acc-l').textContent = me ? 'Back-office' : 'Se connecter pour commander';
  $('#front-logout').hidden = !me;
}
function setControl(me) {
  const was = CAN_CONTROL;
  S.me = me || null; CAN_CONTROL = Boolean(me); setRole(me);
  renderMeLink();
  if (was === CAN_CONTROL) return;
  S.key = ''; S.acc.keys = {};
  refresh(true); if (S.acc.st) accRender();
}
async function checkSession() {
  try { setControl((await api('/auth/me')).user); } catch { /* passerelle momentanément injoignable */ }
}
// Commande refusée faute de session (expirée ou fermée ailleurs) : retour à la consultation seule
function relayLost() { setControl(null); }
$('#front-logout').addEventListener('click', async () => {
  await post('/auth/logout').catch(() => {});
  setControl(null);
  toast('Déconnecté : la supervision est de nouveau en consultation seule sur ce poste (sans alertes ni activité).');
});

// ---------- Démarrage ----------
(async () => {
  S.cfg = { ...S.cfg, ...(await api('/config').catch(() => ({}))) };
  PW.site = multiSite() ? curSite().id : null;
  renderSettings();
  await checkSession();
  go(location.hash.slice(1) || 'dashboard');
  await refresh(true);
  loadSavings(); loadEnergy();
  setInterval(loadSavings, 60000);
  setInterval(loadEnergy, 60000);
  setInterval(checkSession, 60000);
  setInterval(refresh, 5000);
  setInterval(loadHistory, 60000);
  setInterval(() => { if (!$('#page-devices').hidden) S.sensors.forEach((s) => drawSenChart(s.id)); }, 60000);
  setInterval(snapTick, 500);
  setInterval(alarmTick, 2000);
  setInterval(accLoad, 3000);
  // calendrier du site modifié dans le back-office : relu toutes les 5 min
  setInterval(async () => {
    const c = await api('/config').catch(() => null); if (!c) return;
    const was = curSite().id; S.cfg = { ...S.cfg, ...c };
    if (curSite().id !== was) siteChanged(); else { PW.site = multiSite() ? curSite().id : null; renderSettings(); }
  }, 300000);
})();

// Courbes (Chart.js embarqué, window.Chart) : reprises de pages/app.js. Couleurs lues dans les variables du thème.
import { hhmm, nf, plural } from '../commun/outils.js';
import { api } from '../commun/session.js';
import { S, isOffHours, loadHistory, step } from './etat.js';

const Chart = () => window.Chart;
const charts = {};
const $ = (s, el = document) => el.querySelector(s);
const cv = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const alpha = (hex, a) => { const n = parseInt(hex.replace('#', ''), 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; };

export function preparerGraphiques() {
  Chart().defaults.color = cv('--faint');
  Chart().defaults.font.family = 'Inter, system-ui, sans-serif';
  Chart().defaults.font.size = 11;
  document.addEventListener('yax-theme', () => {
    Chart().defaults.color = cv('--faint');
    dessinerPrincipale();
    if (S.page === 'devices') { S.devices.forEach((d) => dessinerAppareil(d.id)); S.sensors.forEach((s) => dessinerCapteur(s.id)); }
  });
}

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
  return new (Chart())(ctx, {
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

export function dessinerPrincipale() {
  const canvas = $('#chart'); if (!canvas || S.page !== 'devices') return;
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
  charts.main?.destroy();
  charts.main = makeChart(canvas, { unit: 'W', decimals: 1, hours: S.range, tooltipExtra: breakdown, warnSegments: true });
  charts.main.data.labels = labels;
  charts.main.data.datasets[0].data = values;
  charts.main.update();
  S.chartVide = count <= 1;
  const name = S.series === 'total' ? 'total des équipements' : S.devices.find((d) => d.id === S.series)?.name;
  S.chartSub = `Puissance moyenne par tranche de ${S.cfg.bucketMinutes} min · ${name || ''}`;
}

export const METRICS = { power: ['Puissance', 'W', 'avgPower', 1], energy: ['Énergie', 'Wh', 'energyWh', 2], voltage: ['Tension', 'V', 'voltage', 1] };

export async function dessinerAppareil(id) {
  const el = $(`#det-${CSS.escape(id)}`); if (!el || S.page !== 'devices') return;
  const h = S.devRange[id] ?? 24, [label, unit, key, dec] = METRICS[S.devMetric[id] ?? 'power'];
  if (h > S.histHours) { await loadHistory(); return; }
  const labels = timeline(h);
  const values = labels.map((t) => S.hist[id]?.get(t)?.[key] ?? null);
  charts[id]?.destroy();
  charts[id] = makeChart($('canvas', el), { unit, decimals: dec, hours: h, warnSegments: key !== 'voltage' });
  charts[id].data.labels = labels;
  charts[id].data.datasets[0].data = values;
  charts[id].update();
  S.ct[id] = `${label} (${unit}) par tranche de ${S.cfg.bucketMinutes} min · ${values.filter((v) => v != null).length} tranches mesurées sur la période`;
}

// Capteurs : valeurs et courbes, 24 h en tranches de 5 min, au-delà par heure
export async function dessinerCapteur(id) {
  const s = S.sensors.find((x) => x.id === id);
  let el = $(`#sdet-${CSS.escape(id)}`);
  if (!el || !s || S.page !== 'devices') return;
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
  S.senCt[id] = `${what} par tranche de ${h > 24 ? '1 h' : `${S.cfg.bucketMinutes} min`} · ${nf(n)} ${plural(n, 'tranche mesurée', 'tranches mesurées')} sur la période`;
  S.senVide[id] = !(n > 0);
  const key = `sen:${id}`;
  charts[key]?.destroy();
  const ax = (unit, pos, grid) => ({ position: pos, beginAtZero: unit === 'min' || unit === 'lx' || unit === '%', grid: grid ? { color: cv('--chart-grid') } : { display: false }, border: { display: false },
    ...(unit === '%' ? { max: 100 } : {}), ticks: { maxTicksLimit: 5, color: cv('--time'), callback: (v) => `${nf(v)} ${unit}` } });
  charts[key] = new (Chart())($('canvas', el).getContext('2d'), {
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

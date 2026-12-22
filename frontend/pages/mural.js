// Yaxaanaal : affichage mural (hall, poste de garde), page /mural.
// Mêmes données et même accès que la supervision (vue réduite : ni nom de personne, ni adresse), aucune commande.
// Équipements relus toutes les 10 s, profil du jour et économies chaque minute, réglages du site toutes les 5 min.
// Échelle propre à cet écran, lu à 3 m (validée le 9 déc. 2026) : 24, 32, 48 et 64 px.
'use strict';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (n, d = 0) => (n == null || !Number.isFinite(Number(n)) ? '–' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const kwh = (wh) => nf((wh || 0) / 1000, (wh || 0) < 10000 ? 2 : 1);
const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const plural = (n, s, p = `${s}s`) => (n > 1 ? p : s);
const cap1 = (t) => String(t).charAt(0).toUpperCase() + String(t).slice(1);
const midnight = () => { const m = new Date(); m.setHours(0, 0, 0, 0); return m.getTime(); };
const when = (ts) => (ts >= midnight() ? hhmm(ts) : ts >= midnight() - 86400000 ? `hier ${hhmm(ts)}` : `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`);

const W = { cfg: {}, devices: [], energy: null, savings: null, downSince: null };
// /mural?site=<identifiant> : un seul site de la passerelle (sans paramètre, comme avant)
const SITE = new URLSearchParams(location.search).get('site') || '';
const SQ = SITE ? `?site=${encodeURIComponent(SITE)}` : '';

async function get(path) {
  const r = await fetch(`/api/${path}${path.includes('?') ? '&' : '?'}vue=supervision`, { credentials: 'same-origin' });
  if (r.status === 401) { location.href = '/connexion?retour=supervision'; throw new Error('Connexion requise'); }
  if (!r.ok) throw new Error(`Erreur ${r.status}`);
  return r.json();
}

function clock() {
  const d = new Date();
  $('#w-date').textContent = cap1(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
  $('#w-time').textContent = hhmm(d);
}

// Même règle que la supervision (devState de app.js) : en marche, hors horaires, au-dessus du seuil de marche
const isWarn = (d) => d.online && d.status?.output && d.offHoursNow && (d.status.apower || 0) >= (d.onThresholdW ?? 3);

function renderDevices() {
  const devs = W.devices, online = devs.filter((d) => d.online);
  const power = online.reduce((a, d) => a + (d.status?.apower || 0), 0), today = devs.reduce((a, d) => a + (d.todayWh || 0), 0);
  $('#w-power').textContent = devs.length ? nf(power) : '–';
  $('#w-today').textContent = kwh(today);
  const t = W.cfg.tariffPerKwh;
  $('#w-today-s').textContent = t ? `≈ ${nf((today / 1000) * t)} ${W.cfg.currency || 'FCFA'}` : '';

  const warn = devs.filter(isWarn).sort((a, b) => (b.status.apower || 0) - (a.status.apower || 0));
  const box = $('#w-off'), shown = warn.slice(0, 4);
  box.classList.toggle('is-warn', warn.length > 0);
  $('#w-off-l').innerHTML = shown.map((d) => {
    const since = d.offHoursSince ?? d.stateSince;
    return `<li><b>${esc(d.name)}</b><span class="num">${nf(d.status.apower)} W${since ? ` depuis ${when(since)}` : ''}</span></li>`;
  }).join('');
  const n = $('#w-off-n');
  n.hidden = warn.length === shown.length && warn.length > 0;
  n.textContent = !warn.length ? (devs.length ? 'Aucun équipement en marche hors horaires.' : 'Aucun équipement sur ce site.')
    : `et ${warn.length - shown.length} ${plural(warn.length - shown.length, 'autre')}`;
}

function renderEnergy() {
  const v = W.energy, prof = $('#w-prof');
  if (!(v?.wh > 0)) {
    $('#w-bars').innerHTML = ''; $('#w-max').textContent = '';
    prof.setAttribute('aria-label', "Énergie heure par heure : pas encore de consommation mesurée aujourd'hui");
    return;
  }
  const nowH = new Date().getHours(), max = Math.max(...v.hours.map((x) => x.wh));
  $('#w-max').textContent = `${kwh(max)} kWh`;
  $('#w-bars').innerHTML = v.hours.map((x) => {
    if (x.h > nowH || !x.measured) return '<span class="nm"></span>';
    if (!(x.wh > 0)) return '<span class="z"></span>';
    const on = x.wh - x.offWh;
    return `<span style="height: ${Math.max(4, (x.wh / max) * 100)}%">${x.offWh > 0 ? `<i class="o" style="flex-grow: ${x.offWh}"></i>` : ''}${on > 0 ? `<i style="flex-grow: ${on}"></i>` : ''}</span>`;
  }).join('');
  const top = v.hours.reduce((a, x) => (x.wh > a.wh ? x : a));
  prof.setAttribute('aria-label', `Énergie heure par heure depuis minuit : ${kwh(v.wh)} kWh, dont ${kwh(v.offWh)} kWh hors horaires. Heure la plus chargée : ${top.h} h à ${top.h + 1} h, ${kwh(top.wh)} kWh.`);
}

function renderSavings() {
  const v = W.savings; if (!v) return;
  const money = v.savedCost != null;
  $('#w-save-l').textContent = `Économisé en ${v.label.replace(/\s\d{4}$/, '')}`;
  $('#w-save').textContent = money ? nf(v.savedCost) : kwh(v.savedWh);
  $('#w-save-u').textContent = money ? v.currency : 'kWh';
}

function renderSite() {
  const c = W.cfg;
  $('#w-site').textContent = c.siteName || 'Yaxaanaal';
  const week = c.calendar?.weekText, today = c.today?.text;
  $('#w-hours').textContent = [week && `Horaires : ${week}`, today].filter(Boolean).join(' · ');
}

// Passerelle muette : bandeau, dernières valeurs en gris, nouvel essai au prochain passage (10 s)
function down() {
  W.downSince ||= Date.now();
  document.documentElement.classList.add('is-stale');
  const d = $('#w-down'); d.hidden = false;
  d.textContent = `Passerelle injoignable depuis ${hhmm(W.downSince)} : dernières valeurs affichées.`;
}
function up() { W.downSince = null; document.documentElement.classList.remove('is-stale'); $('#w-down').hidden = true; }

async function loadDevices() {
  try { W.devices = await get('devices'); if (SITE) W.devices = W.devices.filter((d) => (d.site || 'principal') === SITE); up(); renderDevices(); } catch { down(); }
}
async function loadSlow() {
  const [e, s] = await Promise.all([get(`energy/today${SQ}`).catch(() => null), get(`savings/summary${SQ}`).catch(() => null)]);
  if (e) { W.energy = e; renderEnergy(); }
  if (s) { W.savings = s; renderSavings(); }
}
async function loadSite() {
  try {
    W.cfg = await get('config');
    const s = SITE && (W.cfg.sites || []).find((x) => x.id === SITE);
    if (s) W.cfg = { ...W.cfg, siteName: s.name, tariffPerKwh: s.tariffPerKwh, calendar: s.calendar, today: s.today };
    $('#w-unknown').hidden = !(SITE && W.cfg.sites && !s);
    renderSite(); renderDevices(); } catch { /* gardé : dernier réglage connu */ }
}

(async () => {
  clock();
  await loadSite();
  await loadDevices();
  loadSlow();
  setInterval(clock, 5000);
  setInterval(loadDevices, 10000);
  setInterval(loadSlow, 60000);
  setInterval(loadSite, 300000);
})();

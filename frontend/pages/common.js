// Yaxaanaal — outils communs au front de supervision (app.js) et au back-office (admin/admin.js, admin/access.js)
'use strict';

const API = '/api';
const IS_ADMIN = document.documentElement.dataset.app === 'admin';
// Serveur en ligne (config.hosted, <html data-hosted> posé par le serveur) : domotique et énergie seulement
const HOSTED = document.documentElement.hasAttribute('data-hosted');
// Commandes des relais : toujours dans le back-office ; sur la supervision, seulement quand le poste a une session ouverte
let CAN_CONTROL = IS_ADMIN;
// Rôle de la session (/api/auth/me) : <html data-role="admin|manager|operator"> masque ce qui est réservé (style.css) ;
// can('operate'|'manage'|'admin') pour le reste. Le serveur refuse de toute façon (403).
let ME_CAN = {};
const can = (cap) => Boolean(ME_CAN[cap]);
function setRole(user) {
  ME_CAN = user?.can || {};
  if (user?.role) document.documentElement.dataset.role = user.role; else delete document.documentElement.dataset.role;
}
// Application installable : page de secours hors ligne (seulement en HTTPS ou sur le PC de la passerelle)
// Pas de page hors ligne pour l'outil de raccordement (servi par tools/raccordement.js, sans sw.js)
if ('serviceWorker' in navigator && window.isSecureContext && document.documentElement.dataset.app !== 'raccordement') window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

// ---------- Utilitaires ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (n, d = 0) => (n == null || !Number.isFinite(Number(n)) ? '–' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const hhmmss = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dur = (min) => (min == null ? '–' : min >= 60 ? `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}` : `${Math.round(min)} min`);
const kwh = (wh) => nf((wh || 0) / 1000, (wh || 0) < 10000 ? 2 : 1);
const hm = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const plural = (n, s, p = `${s}s`) => (n > 1 ? p : s);
const cap1 = (t) => { t = String(t ?? ''); return t.charAt(0).toUpperCase() + t.slice(1); };

// ---------- Calendrier du site (même règle que lib/calendrier.js) ----------
// cal = S.cfg.calendar { week (index 0 = dimanche), holidays [{ date, name, estimated }], periods [{ name, from, to, week }] }
const CAL_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const CAL_ORDER = [1, 2, 3, 4, 5, 6, 0]; // lundi d'abord
const calKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const CAL_MEMO = new WeakMap();
function calDay(ts, cal) {
  if (!cal?.week) return null;
  const key = calKey(ts);
  let memo = CAL_MEMO.get(cal); if (!memo) CAL_MEMO.set(cal, (memo = new Map()));
  if (memo.has(key)) return memo.get(key);
  const holiday = (cal.holidays || []).find((h) => h.date === key) || null;
  const period = (cal.periods || []).filter((p) => p.from <= key && key <= p.to).sort((a, b) => b.from.localeCompare(a.from))[0] || null;
  const v = { key, ranges: holiday ? [] : (period ? period.week : cal.week)[new Date(ts).getDay()] || [], holiday, period };
  memo.set(key, v);
  return v;
}
// Hors horaires d'occupation (null : calendrier inconnu)
function calOff(ts, cal) {
  const d = calDay(ts, cal); if (!d) return null;
  const m = new Date(ts).getHours() * 60 + new Date(ts).getMinutes();
  return !d.ranges.some(([s, e]) => m >= hm(s) && m < hm(e));
}
const calRanges = (r) => (r.length ? r.map(([s, e]) => `${s}–${e}${hm(e) <= hm(s) ? ' (lendemain)' : ''}`).join(', ') : 'fermé');
// « lun.–jeu. 08:00–17:30 · ven. 08:00–13:00, 15:00–17:30 · sam., dim. fermé »
function calDescribe(week) {
  const groups = [];
  for (const d of CAL_ORDER) {
    const t = calRanges(week[d] || []), g = groups[groups.length - 1];
    if (g && g.t === t) g.days.push(d); else groups.push({ t, days: [d] });
  }
  return groups.map((g) => `${g.days.length > 2 ? `${CAL_SHORT[g.days[0]]}–${CAL_SHORT[g.days[g.days.length - 1]]}` : g.days.map((d) => CAL_SHORT[d]).join(', ')} ${g.t}`).join(' · ');
}
// Jour férié ou période particulière aujourd'hui (bandeau), sinon ''
function calTodayText(cal, ts = Date.now()) {
  const d = calDay(ts, cal); if (!d) return '';
  return d.holiday ? `Jour férié : ${d.holiday.name}` : d.period ? `${d.period.name} : ${calRanges(d.ranges)}` : '';
}
// « aujourd'hui à 17:40 », « demain à 07:45 », « lun. 14 déc. à 07:45 »
function calWhen(ts) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(ts).setHours(0, 0, 0, 0) - d0.getTime()) / 86400000);
  const day = days === 0 ? "aujourd'hui" : days === 1 ? 'demain' : new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} à ${hhmm(ts)}`;
}
// Date d'un jour « AAAA-MM-JJ » : « jeu. 25 déc. 2026 »
const calDate = (key, year = true) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) }); };
function uptime(s) {
  if (s == null) return '–';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} j ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}
// Date courte : heure aujourd'hui, « Hier », sinon jour/mois
function dayLabel(ts) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return ts >= today.getTime() ? hhmm(ts) : ts >= today.getTime() - 86400000 ? 'Hier' : new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 4000);
}

// ---------- Échanges avec la passerelle ----------
// Back-office : une session expirée (401) renvoie vers la page de connexion
function sessionLost() {
  if (!IS_ADMIN || sessionLost.done) return;
  sessionLost.done = true;
  location.href = '/connexion?expire=1';
}
async function api(path, opts = {}) {
  // La supervision demande toujours sa vue réduite (ni nom, ni auteur), même quand le poste a une session ouverte
  if (!IS_ADMIN && (!opts.method || opts.method === 'GET')) path += `${path.includes('?') ? '&' : '?'}vue=supervision`;
  const res = await fetch(API + path, { headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', ...opts });
  if (res.status === 401) sessionLost();
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || `Erreur ${res.status}`), { status: res.status, reason: body.reason });
  return body;
}
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
const del = (path, body) => api(path, { method: 'DELETE', body: body === undefined ? undefined : JSON.stringify(body) });

// Une action de l'utilisateur (clic, frappe) prolonge la session du back-office, au plus une fois par minute ;
// le rafraîchissement automatique, lui, ne la prolonge pas
let lastTouch = Date.now();
['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => {
  if (!CAN_CONTROL || Date.now() - lastTouch < 60000) return;
  lastTouch = Date.now();
  post('/auth/touch').catch(() => {});
}, { capture: true, passive: true }));

// ---------- Relais : interrupteurs des Shelly, sorties des centrales et des caméras, portes maintenues ouvertes ----------
// kind : dev (relais d'un Shelly) · alarm (sortie d'une centrale, code demandé) · cam (sortie d'une caméra) · door (porte)
function relaySwitch(kind, id, sub, on, label, { disabled = false } = {}) {
  return `<button type="button" class="switch" role="switch" aria-checked="${on === true}" data-relay="${kind}" data-id="${esc(id)}" data-sub="${esc(sub ?? '')}" data-name="${esc(label)}" aria-label="${esc(label)} : ${kind === 'door' ? 'maintenir la porte ouverte' : 'activer ou désactiver'}"${disabled ? ' disabled' : ''}></button>`;
}
// Ligne d'une sortie : nom, état, interrupteur (ou simple témoin sans session)
// label : nom complet pour l'annonce vocale, la confirmation et le message (ex. « Hall · Sortie 1 »)
function relayRow(kind, id, sub, name, on, { state, disabled = false, label = name } = {}) {
  const st = state || (on === null || on === undefined ? 'état inconnu' : on ? 'activée' : 'désactivée');
  return `<div class="relay"><div class="grow"><b>${esc(name)}</b><small>${esc(st)}</small></div>${CAN_CONTROL
    ? relaySwitch(kind, id, sub, on, label, { disabled }) : `<span class="onoff${on ? ' on' : ''}" aria-hidden="true"></span>`}</div>`;
}
const relaysBox = (title, rows) => (rows ? `<div class="relays"><div class="relays-h">${ic('power')}${esc(title)}</div>${rows}</div>` : '');
// Met à jour un bloc seulement s'il a changé (un interrupteur en cours de commande n'est pas redessiné pour rien)
function paintBox(el, html) { if (el && el._html !== html) { el._html = html; el.innerHTML = html; } }

// Sorties relais d'une caméra (ONVIF) : l'état n'est connu que par la dernière commande
function camRelays(c) {
  const off = c.online === false || c.snapshotPausedUntil > Date.now();
  return relaysBox('Sorties relais de la caméra', (c.relays || []).map((r) => relayRow('cam', c.id, r.token, r.name, r.active, {
    disabled: off, label: `${c.name} · ${r.name}`, state: r.mode === 'Monostable' ? `impulsion de ${nf(r.delay || 1, 0)} s${r.active ? ' en cours' : ''}`
      : r.active === null ? 'état inconnu : pas encore commandée depuis la plateforme' : r.active ? 'activée' : 'désactivée'
  })).join(''));
}
// Portes d'un terminal : maintenue ouverte ou fonctionnement normal
function doorHolds(t) {
  if (!t.canHold) return '';
  const rows = Array.from({ length: t.doors || 1 }, (_, i) => {
    const door = i + 1, h = (t.holdOpen || []).find((x) => x.door === door);
    return relayRow('door', t.id, door, t.doors > 1 ? `Porte ${door} maintenue ouverte` : 'Porte maintenue ouverte', Boolean(h), {
      disabled: t.online === false, label: t.doors > 1 ? `${t.name} · porte ${door}` : t.name, state: h ? `déverrouillée depuis ${hhmm(h.since)}` : 'fonctionnement normal (verrouillée)' });
  }).join('');
  return relaysBox('Relais de porte', rows);
}

const relayCall = (kind, id, sub, on, code) => {
  const e = encodeURIComponent;
  if (kind === 'dev') return post(`/devices/${e(id)}/switch`, { on });
  if (kind === 'alarm') return post(`/alarms/${e(id)}/command`, { action: 'output', output: Number(sub), on, code });
  if (kind === 'cam') return post(`/cameras/${e(id)}/relays/${e(sub)}`, { active: on });
  return post(`/access/terminals/${e(id)}/hold`, { door: Number(sub) || 1, on });
};
const RELAY_DONE = {
  dev: (n, on) => `${n} ${on ? 'allumé' : 'éteint'}`, alarm: (n, on) => `Sortie ${n} ${on ? 'activée' : 'désactivée'}`,
  cam: (n, on) => `${n} ${on ? 'activée' : 'désactivée'}`, door: (n, on) => `${n} : ${on ? 'porte maintenue ouverte' : 'porte remise en fonctionnement normal'}`
};
// Fenêtre de confirmation (et code de la centrale pour une sortie d'alarme)
let relayRun = null;
function askRelay({ title, text, code = false, ok }, run) {
  relayRun = run;
  const f = $('#m-relay'); f.reset();
  $('#m-relay-t').textContent = title; $('#m-relay-d').textContent = text; $('#m-relay-ok').textContent = ok;
  $('#m-relay-code').hidden = !code; f.code.required = code;
  $('.form-err', f).hidden = true;
  openModal('relay');
  setTimeout(() => (code ? f.code : $('#m-relay-ok')).focus(), 60);
}
async function onRelay(btn) {
  const { relay: kind, id, sub, name } = btn.dataset, on = btn.getAttribute('aria-checked') !== 'true';
  const run = async (code) => {
    btn.dataset.busy = '1'; btn.disabled = true; btn.setAttribute('aria-checked', String(on));
    try { await relayCall(kind, id, sub, on, code); toast(RELAY_DONE[kind](name, on)); }
    catch (e) {
      btn.setAttribute('aria-checked', String(!on));
      if (e.status === 401 && !IS_ADMIN) { relayLost(); throw new Error('Session du back-office expirée : reconnectez-vous pour commander.'); }
      throw e;
    } finally { delete btn.dataset.busy; btn.disabled = false; }
    await (kind === 'door' ? accLoad(true) : refresh(true));
  };
  if (kind === 'alarm') {
    return askRelay({ title: `${on ? 'Activer' : 'Désactiver'} la sortie · ${name}`, code: true, ok: on ? 'Activer' : 'Désactiver',
      text: 'Comme pour armer ou désarmer, entrez le code de commande de cette centrale.' }, run);
  }
  if (kind === 'door' && on) {
    return askRelay({ title: `Maintenir la porte ouverte · ${name}`, ok: 'Maintenir ouverte',
      text: "La gâche reste déverrouillée : n'importe qui peut entrer jusqu'au retour au fonctionnement normal. Une alerte le rappelle tant que la porte est maintenue ouverte." }, run);
  }
  try { await run(); } catch (e) { toast(e.message); }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-relay]');
  if (b && !b.disabled && !b.dataset.busy) onRelay(b);
});
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'm-relay') return;
  e.preventDefault();
  const f = e.target, btn = $('#m-relay-ok'), er = $('.form-err', f), label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Envoi…'; er.hidden = true;
  try { await relayRun(f.code.value); closeModal(); f.reset(); }
  catch (err) { er.textContent = err.message; er.hidden = false; if (!f.code.closest('[hidden]')) f.code.select(); }
  finally { btn.disabled = false; btn.textContent = label; }
});

// ---------- Capteurs Bluetooth relayés par un module : mêmes mots sur la supervision et dans le back-office ----------
// « à l'instant », « il y a 12 min », « à 14:05 », « hier à 14:05 », « le 7 déc. à 14:05 »
function senWhen(ts, now = Date.now()) {
  const m = Math.floor((now - ts) / 60000), today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (ts >= today.getTime()) return `à ${hhmm(ts)}`;
  if (ts >= today.getTime() - 86400000) return `hier à ${hhmm(ts)}`;
  return `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${hhmm(ts)}`;
}
const senDeg = (x) => `${nf(x, 1)} °C`;
const senLim = (x) => `${nf(x, Number.isInteger(x) ? 0 : 1)} °C`; // seuil réglé : « 24 °C », « 28,5 °C »
const senIcon = (s) => (s.kind === 'motion' ? 'motion' : 'thermo');
// Heure du mouvement : vue par la passerelle (jamais inventée au premier relevé)
function senMotion(s) {
  if (s.motion == null) return 'Mouvement inconnu';
  if (s.motion) return s.motionAt ? `Mouvement ${senWhen(s.motionAt)}` : 'Mouvement en cours';
  return s.motionAt ? `Dernier mouvement ${senWhen(s.motionAt)}` : 'Aucun mouvement';
}
// Valeurs en une ligne : « 26,2 °C · 37 % » ; « Mouvement il y a 1 min · 96 lx »
function senValues(s) {
  const v = s.values || {}, out = [];
  if (s.kind === 'motion') out.push(senMotion(s));
  if (v.temperature != null) out.push(senDeg(v.temperature));
  if (v.humidity != null) out.push(`${nf(v.humidity)} %`);
  if (v.illuminance != null) out.push(`${nf(v.illuminance)} lx`);
  return out.join(' · ') || 'Aucune mesure';
}
// Ce qui demande attention, le plus grave d'abord : [classe, texte] ; null si tout va bien
const SEN_STATE = { removed: ['warn', 'Module relais retiré'], missing: ['warn', 'Plus associé au module'], module: ['bad', 'Module relais injoignable'],
  error: ['bad', 'Lecture impossible'], wait: ['off', 'Première lecture en cours'] };
function senIssue(s) {
  if (s.state === 'silent') return ['warn', s.heardAt ? `Aucune nouvelle, dernière mesure ${senWhen(s.heardAt)}` : 'Aucune mesure reçue'];
  if (SEN_STATE[s.state]) return SEN_STATE[s.state];
  if (s.tempState === 'high') return ['warn', `Au-dessus de ${senLim(s.tempMax)}`];
  if (s.tempState === 'low') return ['warn', `En dessous de ${senLim(s.tempMin)}`];
  if (s.values?.battery != null && s.values.battery < 20) return ['warn', `Pile faible (${nf(s.values.battery)} %)`];
  return null;
}
// Pastille d'état d'un capteur : ce qui demande attention, sinon le mouvement ou « En ligne »
const senPill = (s) => senIssue(s) || (s.kind === 'motion' ? [s.motion ? 'on' : 'off', s.motion ? 'Mouvement' : 'Aucun mouvement'] : ['on', 'En ligne']);

// ---------- Icônes (SVG au trait) ----------
const ICON = {
  ac: '<path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9 4l3 2 3-2M9 20l3-2 3 2"/>',
  light: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z"/>',
  outlet: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M10 9v3M14 9v3M10 16h4"/>',
  heater: '<path d="M8 21h8M7 3h10v14H7zM10 7c1 1 1 2 0 3s-1 2 0 3M14 7c1 1 1 2 0 3s-1 2 0 3"/>',
  pump: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  other: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16v.5"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  down: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  cam: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  shield: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  face: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="11" r="3"/><path d="M8 17a5 5 0 0 1 8 0"/>',
  finger: '<path d="M12 11v3a8 8 0 0 1-1.5 4.7M8.5 7.5A5 5 0 0 1 17 11v2.5a12 12 0 0 1-.8 4.3M5.6 9.5A7 7 0 0 1 12 4a7 7 0 0 1 6.9 6M7 12v1a12 12 0 0 1-1.3 5.4M14.5 15.5a14 14 0 0 1-1.6 5"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  door: '<path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18"/><path d="M15 12v.5"/>',
  reader: '<rect x="6" y="2" width="12" height="20" rx="2"/><circle cx="12" cy="9" r="3"/><path d="M10 17h4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  screen: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  flow: '<rect x="3" y="3" width="7" height="6" rx="1.5"/><rect x="14" y="15" width="7" height="6" rx="1.5"/><path d="M6.5 9v4a2 2 0 0 0 2 2H14"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  power: '<path d="M12 3v9M6.3 7.3a8 8 0 1 0 11.4 0"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  building: '<path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M2 21h20M8 8h2M8 12h2M8 16h2M17 13v.5M17 17v.5"/>',
  pin: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  site: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
  railOpen: '<path d="M4 5v14M10 12h10M16 8l4 4-4 4"/>',
  railClose: '<path d="M20 5v14M14 12H4M8 8l-4 4 4 4"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  thermo: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/><path d="M12 9v7"/>',
  motion: '<circle cx="12" cy="12" r="2"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>'
};
const ic = (name, cls = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${cls}">${ICON[name] || ICON.other}</svg>`;

// Bouton du thème (soleil en thème sombre, lune en thème clair) : public/theme.js garde le choix de ce poste
// data-theme-label : bouton du menu de la supervision (libellé visible quand le menu est déplié, info-bulle quand il est replié)
function paintThemeToggles() {
  const light = window.yaxTheme?.current() === 'light', label = light ? 'Passer au thème sombre' : 'Passer au thème clair';
  document.querySelectorAll('[data-theme-toggle]').forEach((b) => {
    b.setAttribute('aria-label', label);
    if (b.hasAttribute('data-theme-label')) { b.innerHTML = `${ic(light ? 'moon' : 'sun')}<span class="nav-l">${label}</span>`; b.dataset.tip = label; return; }
    b.innerHTML = ic(light ? 'moon' : 'sun'); b.title = label;
  });
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-theme-toggle]')) window.yaxTheme?.toggle(); });
document.addEventListener('yax-theme', paintThemeToggles);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintThemeToggles); else paintThemeToggles();

// ---------- Alarme : état des partitions et des zones ----------
const inPart = (z, s) => z.subsystem === s.id || (z.linked || []).includes(s.id);
function partState(s) {
  if (s.alarm) return ['alarm', 'Alarme en cours'];
  return [{ disarm: 'off', arming: 'pending' }[s.arming] || 'on', cap1(s.label || s.arming)];
}
function zoneState(z) {
  if (z.alarm) return ['alarm', 'Alarme'];
  if (z.fault) return ['bad', z.fault[0].toUpperCase() + z.fault.slice(1)];
  if (z.tamper) return ['warn', 'Autoprotection'];
  if (z.status === 'trigger' || z.open) return ['act', z.contact ? 'Ouverte' : 'Détection'];
  return ['', z.contact ? 'Fermée' : 'Au repos'];
}

// ---------- Contrôle d'accès : résultat d'un passage ----------
function accResult(e) {
  if (e.kind === 'door') return e.code === 'button' ? ['m', 'Bouton de sortie'] : ['warn', e.text || 'Alarme de porte'];
  if (e.kind === 'remote') return ['acc', 'Ouverture à distance'];
  if (e.granted) return ['ok', `Autorisé${e.methodLabel ? ` · ${e.methodLabel}` : ''}`];
  return ['no', `Refusé${e.methodLabel ? ` · ${e.methodLabel}` : ''}`];
}
function accWhen(ts) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return ts >= today.getTime() ? hhmmss(ts) : `${new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${hhmm(ts)}`;
}
function accTermState(t) {
  if (t.pausedUntil || t.problem) return ['bad', 'Mot de passe refusé'];
  if (t.online === false) return ['bad', 'Hors ligne'];
  if (t.online) return ['ok', 'En ligne'];
  return ['off', t.brand === 'zkteco' ? 'En attente du terminal' : 'Vérification en cours'];
}

// ---------- Alarme : carte d'une centrale (front : consultation ; back-office : commandes) ----------
const alarmMatches = (a, z) => !S.search || [a.name, z.name, z.subsystemName, z.detectorLabel].join(' ').toLowerCase().includes(S.search);
// admin : commandes (armer, désarmer, contourner) et retrait, pour le back-office ; sinon consultation seule
function alarmCard(a, admin = false) {
  const id = esc(a.id), now = Date.now();
  const st = a.pausedUntil ? ['bad', 'Mot de passe refusé'] : a.online === false ? ['bad', 'Hors ligne'] : a.online ? ['ok', 'En ligne'] : ['off', 'Vérification en cours'];
  const notes = [];
  if (a.pausedUntil) notes.push(['bad', `Mot de passe refusé : la passerelle ne réessaiera qu'à ${hhmm(a.pausedUntil)} pour ne pas bloquer le compte.${admin ? " S'il a été changé dans la centrale, retirez-la puis ajoutez-la de nouveau." : ''}`]);
  else if (a.online === false) notes.push(['bad', a.lastError || 'Centrale injoignable']);
  if (a.controlsLockedUntil > now) notes.push(['warn', `Trop de codes erronés : commandes bloquées jusqu'à ${hhmm(a.controlsLockedUntil)}.`]);
  const parts = a.subsystems.map((s) => {
    const [cls, txt] = partState(s), zs = a.zones.filter((z) => inPart(z, s));
    const open = zs.filter((z) => z.status === 'trigger' || z.open).length, byp = zs.filter((z) => z.bypassed).length;
    const btn = (cmd, label, pressed) => `<button type="button" data-alarm-cmd="${cmd}" data-al="${id}" data-sub="${s.id}" aria-pressed="${pressed}">${label}</button>`;
    return `<div class="part ${cls}">
        <div class="part-h"><span class="part-n">${esc(s.name)}</span><span class="part-s">${esc(txt)}</span></div>
        <div class="part-m num">${zs.length} ${plural(zs.length, 'zone')}${open ? ` · ${open} ${plural(open, 'ouverte')} ou en détection` : ''}${byp ? ` · ${byp} ${plural(byp, 'contournée')}` : ''}</div>
        ${admin && s.alarm ? `<button type="button" class="btn-warn" data-alarm-cmd="disarm" data-al="${id}" data-sub="${s.id}">Arrêter l'alarme (désarmer)</button>` : ''}
        ${admin ? `<div class="seg" role="group" aria-label="Commande de la partition ${esc(s.name)}">${btn('disarm', 'Désarmer', s.arming === 'disarm')}${btn('stay', 'Armer partiel', s.arming === 'stay')}${btn('away', 'Armer total', s.arming === 'away')}</div>` : ''}
      </div>`;
  }).join('');
  const rows = a.zones.map((z) => {
    const [cls, txt] = zoneState(z);
    return `<tr class="${z.alarm ? 'is-alarm' : ''}" data-zrow="${id}:${z.id}"${alarmMatches(a, z) ? '' : ' hidden'}>
        <td><b>${esc(z.name)}</b>${z.bypassed ? '<span class="tag">contournée</span>' : ''}${z.stayAway ? '<span class="tag">ignorée en partiel</span>' : ''}</td>
        <td>${esc(z.subsystemName || '–')}</td><td>${esc(z.detectorLabel)}</td><td>${esc(z.zoneTypeLabel)}</td>
        <td><span class="zst ${cls}">${esc(txt)}</span></td>
        <td class="r num${z.lowBattery ? ' low' : ''}">${z.battery != null ? `${nf(z.battery)} %` : '–'}</td>
        ${admin ? `<td class="r"><button type="button" class="btn-ghost sm" data-alarm-bypass="${z.id}" data-al="${id}" data-on="${!z.bypassed}">${z.bypassed ? 'Rétablir' : 'Contourner'}</button></td>` : ''}
      </tr>`;
  }).join('');
  const outs = (a.outputs || []).map((o) => relayRow('alarm', a.id, o.id, o.name, o.on, {
    disabled: !a.online || a.controlsLockedUntil > now || o.fault, state: o.fault ? 'module hors ligne' : o.on ? 'activée' : 'désactivée' })).join('');
  const devs = a.devices.map((d) => `<span class="chip${d.fault || d.tamper || d.lowBattery ? ' warn' : ''}">${esc(d.kind)} · ${esc(d.name)}${d.battery != null ? ` · pile ${nf(d.battery)} %` : ''}${d.fault ? ` · ${esc(d.fault)}` : ''}${d.tamper ? ' · autoprotection' : ''}</span>`).join('');
  return `<article class="card alarm-panel" id="alc-${id}">
      <div class="dev-h">
        <span class="dev-ic">${ic('shield')}</span>
        <div class="grow"><div class="dev-n">${esc(a.name)}</div><div class="dev-m num">${esc([a.room, [a.manufacturer, a.model].filter(Boolean).join(' '), a.host && `${a.host}${a.port ? `:${a.port}` : ''}`, a.firmware && `firmware ${a.firmware}`].filter(Boolean).join(' · '))}</div></div>
        <span class="state ${st[0]}">${st[1]}</span>
      </div>
      ${notes.map(([c, t]) => `<div class="dev-note ${c}">${ic('warn')}<span>${esc(t)}</span></div>`).join('')}
      <div class="parts">${parts || '<p class="muted small">Aucune partition active.</p>'}</div>
      ${a.zones.length ? `<div class="zone-wrap"><table class="zones">
        <thead><tr><th scope="col">Zone</th><th scope="col">Partition</th><th scope="col">Détecteur</th><th scope="col">Type</th><th scope="col">État</th><th scope="col" class="r">Pile</th>${admin ? '<th scope="col"><span class="sr">Action</span></th>' : ''}</tr></thead>
        <tbody>${rows}</tbody></table></div>` : ''}
      ${devs ? `<div class="periph">${devs}</div>` : ''}
      ${relaysBox(`Sorties relais${CAN_CONTROL ? ' · code de la centrale demandé' : ''}`, outs)}
      ${admin ? `<div class="tools">
        ${a.subsystems.length > 1 ? `<button type="button" class="btn-ghost sm" data-alarm-cmd="away" data-al="${id}" data-sub="all">Armer tout</button><button type="button" class="btn-ghost sm" data-alarm-cmd="disarm" data-al="${id}" data-sub="all">Désarmer tout</button>` : ''}
        <a class="btn-ghost sm" data-need="admin" href="${esc(a.webUrl)}" target="_blank" rel="noopener">${ic('ext')}Interface de la centrale</a>
        <span class="grow"></span>
        <button type="button" class="btn-ghost sm btn-danger" data-alarm-remove="${id}">Retirer</button>
      </div>` : ''}
    </article>`;
}

function filterAlarmZones() {
  $$('[data-zrow]').forEach((tr) => {
    const i = tr.dataset.zrow.lastIndexOf(':'), aid = tr.dataset.zrow.slice(0, i), zid = tr.dataset.zrow.slice(i + 1);
    const a = S.alarms.find((x) => x.id === aid), z = a && a.zones.find((x) => String(x.id) === zid);
    tr.hidden = !(a && z && alarmMatches(a, z));
  });
}

// Fenêtre plus haute que l'écran : .has-more tant qu'il reste du contenu sous ses boutons (trait au-dessus d'eux, style.css).
// Le contenu change après l'ouverture (résultats de la recherche sur le réseau) : on suit la taille de chaque bloc.
(function watchModal() {
  const bg = document.getElementById('modal-bg');
  if (!bg || !window.ResizeObserver) return;
  const more = (m) => m.classList.toggle('has-more', m.scrollHeight - m.scrollTop - m.clientHeight > 1);
  const ro = new ResizeObserver((es) => new Set(es.map((e) => e.target.closest('.modal'))).forEach((m) => m && more(m)));
  for (const m of bg.querySelectorAll('.modal')) {
    ro.observe(m); [...m.children].forEach((c) => ro.observe(c));
    m.addEventListener('scroll', () => more(m), { passive: true });
    new MutationObserver((ms) => ms.forEach((x) => x.addedNodes.forEach((n) => n.nodeType === 1 && ro.observe(n)))).observe(m, { childList: true });
  }
})();

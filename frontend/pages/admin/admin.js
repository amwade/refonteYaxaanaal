// Yaxaanaal — back-office : ajouts, réglages, commandes, base des personnes et comptes.
// Servi uniquement à une session ouverte (cookie) ; toute requête refusée en 401 renvoie vers /connexion (common.js).
// Chargé après common.js et admin/access.js.
'use strict';

const S = {
  cfg: { bucketMinutes: 5, pollIntervalSeconds: 10, retentionDays: 30, tariffPerKwh: null, currency: 'FCFA',
    occupancy: { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] }, siteName: 'Site principal' },
  me: null, devices: [], cameras: [], alarms: [], alerts: [], events: [], video: {}, accounts: [],
  search: '', key: '', camKey: '', alarmKey: '', ovKey: '', accKey: '', dismissed: new Set(),
  timerFor: null, devFor: null, resetFor: null
};
const enc = encodeURIComponent;
const PAGES = {
  overview: "Vue d'ensemble", sites: 'Sites', devices: 'Domotique et énergie', cameras: 'Vidéosurveillance', alarm: 'Alarme', access: "Contrôle d'accès", scenarios: 'Scénarios',
  reports: 'Rapports et exports', settings: 'Paramètres du site', notifications: 'Envoi des alertes', accounts: 'Comptes', backup: 'Sauvegarde'
};
// Pages réservées (rôle de la session) ; les autres sont ouvertes à tout compte
const NEED = { scenarios: 'manage', reports: 'manage', settings: 'manage', notifications: 'admin', accounts: 'admin', backup: 'admin' };
const ADD = { scenarios: ['scen', 'Ajouter un scénario'], notifications: ['notif', 'Ajouter un destinataire'], devices: ['add', 'Ajouter un module'], cameras: ['cam', 'Ajouter une caméra'], alarm: ['alarm', 'Ajouter une centrale'], accounts: ['account', 'Ajouter un compte'] };
const SEARCH = { devices: 'Rechercher un équipement', cameras: 'Rechercher une caméra', alarm: 'Rechercher une zone', access: 'Rechercher une personne' };
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // lundi d'abord

// ---------- Navigation ----------
const HOSTED_OFF = ['cameras', 'alarm', 'access']; // pages masquées sur un serveur en ligne (boîtier exigé sur le site)
function go(page) {
  if (!PAGES[page] || (NEED[page] && !can(NEED[page])) || (HOSTED && HOSTED_OFF.includes(page))) page = 'overview';
  if (stRemoteOnly()) page = 'sites'; // compte limité à d'autres sites : seulement la page Sites
  $('#site-menu').hidden = true; $('#site-pick').setAttribute('aria-expanded', 'false');
  if (page !== 'sites' && !$('#modal-bg').hidden && !$('#m-site').hidden) closeModal();
  $$('.side > a[data-page]').forEach((a) => (a.dataset.page === page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $$('[data-mm]').forEach((a) => (a.dataset.mm === page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  closeSheet(false); closeMePop(false);
  $$('.page').forEach((p) => (p.hidden = p.id !== `page-${page}`));
  $('#title').textContent = PAGES[page];
  document.title = `${PAGES[page]} · Back-office · Yaxaanaal`;
  const add = $('#top-add'), a = page === 'access' ? accAddButton() : ADD[page];
  add.hidden = !a;
  if (a) { add.dataset.open = a[0]; add.lastChild.textContent = a[1]; }
  $('#search-box').hidden = !SEARCH[page];
  $('#search').placeholder = SEARCH[page] || '';
  $('#search').previousElementSibling.textContent = SEARCH[page] || 'Rechercher';
  if (page === 'access' || page === 'overview') accLoad();
  if (page === 'accounts') loadAccounts();
  if (page === 'settings') { fillSettings(); lsLoad(); if (can('admin')) loadHttps(); }
  if (page === 'notifications') loadNotif(true);
  if (page === 'backup') loadBk();
  if (page === 'sites') { ST.key = ''; loadSites(); }
  if (page === 'scenarios') loadScn(true);
  if (page === 'reports') { renderReports(); loadSav(true); }
  if (page === 'devices') loadPower(true);
  if (page === 'overview') { S.ovKey = ''; renderOverview(); }
}
window.addEventListener('hashchange', () => go(location.hash.slice(1)));

// ---------- Menu : déplié (256 px), replié (colonne d'icônes) ou téléphone (barre du bas et bouton « Menu ») ----------
// Replié ou déplié : même choix que la supervision (yax.menu de theme.js), gardé par poste. Le site, le lien vers la
// supervision, l'état de la passerelle, le compte et le thème n'existent qu'une fois : placeChrome() range chacun dans la
// case (.slot) qui convient à l'écran, pour que les écouteurs et les identifiants restent les mêmes.
const narrow = matchMedia('(max-width: 860px)');
const isRail = () => !narrow.matches && window.yaxMenu?.current() !== 'open';
// [bloc, menu déplié, menu replié, téléphone]
const CHROME = [['site-w', 's-site', 't-site', 'mm-site'], ['to-front', 's-front', 't-front', 'mm-front'], ['gw', 's-gw', 's-gw', 'mm-gw'],
  ['me-w', 's-me', 'p-me', 'mm-me'], ['side-theme', 's-theme', 's-theme', 'mm-theme']];
function placeChrome() {
  const k = narrow.matches ? 3 : isRail() ? 2 : 1;
  for (const row of CHROME) {
    const el = document.getElementById(row[0]), dest = document.getElementById(row[k]);
    if (el && dest && el.parentElement !== dest) dest.appendChild(el);
  }
  if (!narrow.matches) closeSheet(false);
  if (!isRail()) closeMePop(false);
  hideTip(); paintMenu(); renderSite();
}
function paintMenu() {
  const open = window.yaxMenu?.current() === 'open', b = $('#side-toggle'), label = open ? 'Replier le menu' : 'Déplier le menu';
  b.innerHTML = `${ic(open ? 'railClose' : 'railOpen')}<span class="nav-l">${label}</span>`;
  b.dataset.tip = label;
}
$('#side-toggle').addEventListener('click', () => { window.yaxMenu?.toggle(); placeChrome(); });
document.addEventListener('yax-menu', placeChrome);
narrow.addEventListener('change', placeChrome);

// Info-bulle du menu replié : placée en position fixe, car la colonne défile sur un écran bas (768 px)
const railTip = Object.assign(document.createElement('div'), { className: 'rail-tip', hidden: true });
railTip.setAttribute('aria-hidden', 'true');
document.body.append(railTip);
function showTip(el) {
  if (!isRail() || !el?.dataset.tip || (el.id === 'me-btn' && !$('#me-pop').hidden)) { hideTip(); return; }
  const r = el.getBoundingClientRect();
  railTip.textContent = el.dataset.tip; railTip.hidden = false;
  railTip.style.top = `${Math.round(r.top + r.height / 2)}px`; railTip.style.left = `${Math.round(r.right + 12)}px`;
}
function hideTip() { railTip.hidden = true; }
$('#side').addEventListener('mouseover', (e) => showTip(e.target.closest('[data-tip]')));
$('#side').addEventListener('mouseleave', hideTip);
$('#side').addEventListener('focusin', (e) => { const el = e.target.closest('[data-tip]'); if (el?.matches(':focus-visible')) showTip(el); });
$('#side').addEventListener('focusout', hideTip);
$('#side').addEventListener('scroll', hideTip, { passive: true });

// Compte, menu replié : petite fenêtre à droite du bouton (nom, rôle, Mon mot de passe, Se déconnecter)
function openMePop() {
  const p = $('#me-pop'), b = $('#me-btn'), r = b.getBoundingClientRect();
  hideTip();
  p.hidden = false; b.setAttribute('aria-expanded', 'true');
  p.style.left = `${Math.round(r.right + 12)}px`; p.style.bottom = `${Math.max(12, Math.round(innerHeight - r.bottom))}px`;
  $('button', p)?.focus();
}
function closeMePop(focus = true) {
  const p = $('#me-pop'); if (p.hidden) return;
  p.hidden = true; $('#me-btn').setAttribute('aria-expanded', 'false');
  if (focus) $('#me-btn').focus();
}
$('#me-btn').addEventListener('click', () => ($('#me-pop').hidden ? openMePop() : closeMePop()));
$('#me-pop').addEventListener('click', (e) => { if (e.target.closest('[data-adm]')) closeMePop(false); });
document.addEventListener('click', (e) => { if (!$('#me-pop').hidden && !e.target.closest('#me-pop, #me-btn')) closeMePop(false); });

// Téléphone : la barre du bas garde la vue d'ensemble et les quatre modules ; le reste est dans « Menu »
function openSheet() {
  $('#mm').hidden = false; $('#mm-open').setAttribute('aria-expanded', 'true');
  document.documentElement.classList.add('mm-on');
  $('#mm-close').focus();
}
function closeSheet(focus = true) {
  if ($('#mm').hidden) return;
  $('#mm').hidden = true; $('#mm-open').setAttribute('aria-expanded', 'false');
  document.documentElement.classList.remove('mm-on');
  if (!$('#site-menu').hidden) toggleSitePick(false);
  if (focus) $('#mm-open').focus();
}
$('#mm-open').addEventListener('click', openSheet);
$('#mm-close').addEventListener('click', () => closeSheet());
$('#mm').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) { closeSheet(); return; } // clic sur le voile
  if (e.target.closest('[data-page-link], [data-adm], #to-front, [data-site-go]')) closeSheet(false);
});
// Focus gardé dans le menu ouvert
$('#mm').addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const f = $$('a[href], button:not([disabled])', $('#mm')).filter((x) => x.offsetParent);
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
});
// Échap : la liste des sites ouverte se ferme d'abord (sites.js), puis le menu, puis la fenêtre du compte
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !$('#site-menu').hidden) return;
  if (!$('#mm').hidden) closeSheet();
  else if (!$('#me-pop').hidden) closeMePop();
}, true);
placeChrome();

function openModal(name) {
  $('#modal-bg').hidden = false;
  $$('.modal').forEach((m) => (m.hidden = m.id !== `m-${name}`));
  const f = $(`#m-${name}`), er = $('.form-err', f);
  if (er) er.hidden = true;
  lsPrepare(f); // champ « Site » (sites-locaux.js)
  setTimeout(() => ($('input:not([type=radio]):not([type=hidden]):not([readonly]):not([data-nofocus]), select', f) || $('[data-close]', f))?.focus(), 30);
}
function closeModal() {
  $('#modal-bg').hidden = true; S.timerFor = null; S.devFor = null; S.resetFor = null; S.camFor = null;
}
// Erreur affichée dans la fenêtre ; bouton occupé pendant l'envoi
async function submitIn(f, busy, run) {
  const btn = $('.btn-primary', f), er = $('.form-err', f), label = btn.textContent;
  btn.disabled = true; btn.textContent = busy; er.hidden = true;
  try { await run(); }
  catch (err) { er.textContent = err.message; er.hidden = false; }
  finally { btn.disabled = false; btn.textContent = label; }
}
// Téléchargement d'un export (cookie de session envoyé, erreurs affichées)
async function download(url) {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (res.status === 401) { sessionLost(); return; }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'yaxaanaal-export';
  const href = URL.createObjectURL(await res.blob()), a = document.createElement('a');
  a.href = href; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
  toast(`Fichier téléchargé : ${name}`);
}

// ---------- Session ----------
function renderMe() {
  const u = S.me.user, ini = u.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  $('#me-av').textContent = ini || '?';
  $('#me-name').textContent = u.name;
  $('#me-sub').textContent = `${u.roleLabel || 'Compte'} · ${u.username}`;
  const me = `Mon compte : ${u.name}, ${(u.roleLabel || 'compte').toLowerCase()}`;
  $('#me-btn').dataset.tip = me; $('#me-btn .nav-l').textContent = me;
}
async function logout() {
  await post('/auth/logout').catch(() => {});
  sessionLost.done = true;
  location.href = '/connexion?sortie=1';
}

// ---------- Rafraîchissement ----------
function renderSite() {
  $('#site-name').textContent = lsLabel();
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const special = calTodayText(S.cfg.calendar);
  const site = isRail() ? '' : ` · ${lsLabel()}`;
  $('#subtitle').textContent = `${date.charAt(0).toUpperCase() + date.slice(1)}${site}${special ? ` · ${special}` : ''}`;
}
function renderGw(ok = true) {
  const g = $('#gw');
  if (!ok) {
    g.querySelector('.gw-t').innerHTML = '<span class="dot bad"></span><span>Passerelle injoignable</span>';
    g.querySelector('.gw-s').textContent = 'Vérifiez que node server.js tourne';
    $('#top-gw').innerHTML = '<span class="dot bad"></span><span>Passerelle injoignable</span>'; return;
  }
  g.querySelector('.gw-t').innerHTML = '<span class="dot ok"></span><span>Passerelle en ligne</span>';
  const n = S.alerts.length;
  g.querySelector('.gw-s').textContent = n ? `${n} ${plural(n, 'alerte')} à traiter` : 'Aucune alerte';
  $('#top-gw').innerHTML = `<span class="dot ok"></span><span>Passerelle en ligne · ${n ? `${n} ${plural(n, 'alerte')} à traiter` : 'aucune alerte'}</span>`;
}
async function refresh(force = false) {
  try {
    const [devs, cams, alerts, events, alarms, vid] = await Promise.all([api('/devices'), api('/cameras'), api('/alerts'), api('/events?limit=100'), api('/alarms'), api('/video')]);
    S.devices = devs; S.cameras = cams; S.alerts = alerts; S.events = events; S.video = vid;
    setAlarms(alarms, force);
    const key = devs.map((d) => `${d.id}:${d.name}:${d.type}:${d.site}:${d.building || ''}:${d.room}:${d.host}:${d.relay}:${d.channelCount}:${(d.missingChannels || []).join(',')}`).join('|')
      + lsSites().map((x) => x.id + x.name).join('|');
    if (force || key !== S.key) { S.key = key; buildDevs(); renderReports(); fillPlaceLists(); }
    const camKey = cams.map((c) => `${c.id}:${c.name}:${c.room}:${c.rtspUrl}:${c.streams.length}:${(c.relays || []).length}`).join('|');
    if (force || camKey !== S.camKey) { S.camKey = camKey; buildCams(); }
    updateDevs(); updateCams(); renderOverview(); renderGw();
    senRefresh(force); // capteurs Bluetooth (capteurs.js)
    loadPower().then(renderOverview); // courant électrique (courant.js)
  } catch (e) { if (e.status !== 401) renderGw(false); }
}

// ---------- Vue d'ensemble ----------
const onl = (list) => list.filter((x) => x.online).length;
function renderOverview() {
  if ($('#page-overview').hidden) return;
  const st = ACC.st, terms = st ? st.terminals : [];
  const stats = [
    ['Équipements en ligne', `${nf(onl(S.devices))}`, `sur ${nf(S.devices.length)}`, 'devices'],
    ['Caméras en ligne', nf(onl(S.cameras)), `sur ${nf(S.cameras.length)}`, 'cameras'],
    ["Centrales d'alarme", nf(onl(S.alarms)), `en ligne sur ${nf(S.alarms.length)}`, 'alarm'],
    ["Terminaux d'accès", st ? nf(onl(terms)) : '–', st ? `en ligne sur ${nf(terms.length)}` : '', 'access'],
    ['Personnes', st?.counts ? nf(st.counts.users) : '–', st?.counts ? `${nf(st.counts.active)} ${plural(st.counts.active, 'active')}` : '', 'access'],
    ['Économisé ce mois', SAV.sum ? nf(SAV.sum.savedCost ?? SAV.sum.savedWh / 1000, SAV.sum.savedCost != null ? 0 : 1) : '–',
      SAV.sum ? `${SAV.sum.savedCost != null ? SAV.sum.currency : 'kWh'} · ${SAV.sum.cuts} ${plural(SAV.sum.cuts, 'coupure')}` : '', 'reports'],
    ['Coupures de courant', PW.v ? nf(PW.v.month.cuts) : '–', PW.v ? (PW.v.month.cuts ? `ce mois · ${pwDur(PW.v.month.cutMs)}` : 'ce mois') : '', 'devices']
  ].filter((x) => !HOSTED || !HOSTED_OFF.includes(x[3]));
  const alerts = S.alerts.filter((a) => !S.dismissed.has(a.title));
  const key = JSON.stringify([stats, alerts, S.events.map((e) => e.ts), S.cfg.occupancy.end]);
  if (key === S.ovKey) return;
  S.ovKey = key;
  $('#ov-stats').innerHTML = stats.map(([l, v, sub, page]) => `<div><dt><a href="#${page}" data-page-link="${page}">${esc(l)}</a></dt><dd>${v}<small>${esc(sub)}</small></dd></div>`).join('');
  $('#alerts-n').textContent = alerts.length || '';
  $('#alerts').innerHTML = alerts.length ? alerts.map((a) => {
    const d = S.devices.find((x) => x.id === a.deviceId);
    let actions = '';
    if (a.action === 'off') actions = `<button type="button" class="btn-warn" data-act="off" data-id="${esc(a.deviceId)}">Éteindre maintenant</button><button type="button" class="btn-ghost sm" data-timer="${esc(a.deviceId)}">Programmer l'arrêt</button>`;
    if (a.action === 'schedule') actions = `<button type="button" class="btn-warn" data-act="site-plan" data-id="${esc(a.deviceId)}">Éteindre à chaque fermeture du site</button><button type="button" class="btn-ghost sm" data-plan="${esc(a.deviceId)}">Planning…</button><button type="button" class="btn-ghost sm" data-dismiss="${esc(a.title)}">Plus tard</button>`;
    if (a.action === 'alarm') actions = `<a class="btn-ghost sm" href="#alarm" data-page-link="alarm">Ouvrir l'alarme</a>`;
    if (a.action === 'access') actions = `<a class="btn-ghost sm" href="#access" data-page-link="access">Ouvrir le contrôle d'accès</a>`;
    if (a.action === 'open' && d && !d.internet) actions = `<a class="btn-ghost sm" data-need="admin" href="http://${esc(d.host)}" target="_blank" rel="noopener noreferrer">Ouvrir le module</a><button type="button" class="btn-ghost sm" data-dismiss="${esc(a.title)}">Masquer</button>`;
    return `<div class="alert ${a.level}">${ic(a.level === 'info' ? 'info' : 'warn')}<div class="grow"><b>${esc(a.title)}</b><p>${esc(a.text)}</p>${actions ? `<div class="alert-a">${actions}</div>` : ''}</div></div>`;
  }).join('') : `<div class="all-good">${ic('ok')}Tout est normal. Les alertes apparaîtront ici.</div>`;
  $('#journal').innerHTML = S.events.length ? S.events.map((e) => {
    const sub = [e.detail, e.by && `par ${e.by}`].filter(Boolean).join(' · ');
    return `<li><time class="num" datetime="${new Date(e.ts).toISOString()}" title="${new Date(e.ts).toLocaleString('fr-FR')}">${dayLabel(e.ts)}</time><div>${esc(e.text)}${sub ? `<small>${esc(sub)}</small>` : ''}</div></li>`;
  }).join('') : '<li class="muted small">Le journal se remplit au fil des événements.</li>';
}

// ---------- Domotique et énergie ----------
const devMatches = (d) => !S.search || `${d.name} ${d.building || ''} ${d.room} ${d.internet ? 'par internet' : d.host} ${d.typeLabel}`.toLowerCase().includes(S.search);
// Suggestions des champs Bâtiment et Pièce : noms déjà employés (évite « Bat A » et « Bâtiment A » pour le même lieu)
function fillPlaceLists() {
  const uniq = (xs) => [...new Set(xs.map((x) => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  $('#dl-buildings').innerHTML = uniq([...S.devices.map((d) => d.building), ...SEN.list.map((s) => s.building)]).map((x) => `<option value="${esc(x)}">`).join('');
  $('#dl-rooms').innerHTML = uniq([...S.devices.map((d) => d.room), ...S.cameras.map((c) => c.room), ...SEN.list.map((s) => s.room)]).map((x) => `<option value="${esc(x)}">`).join('');
}
// Raccordement par Internet pas encore fait : pas une panne
const linkWaiting = (d) => !d.online && d.link?.state === 'waiting';
function cardNote(d) {
  const s = d.status || {};
  if (linkWaiting(d)) return `<div class="dev-note">${ic('info')}Raccordez le module avec l'outil de raccordement et le code donné à la création : l'équipement passera en ligne dès sa connexion.</div>`;
  if (!d.online) return `<div class="dev-note bad">${ic('warn')}${esc(d.lastError || 'Injoignable')}</div>`;
  if (s.overtemp) return `<div class="dev-note bad">${ic('warn')}Surchauffe du module : relais coupé</div>`;
  if (s.timerEndsAt && s.timerEndsAt > Date.now()) return `<div class="dev-note">${ic('clock')}Arrêt dans ${dur((s.timerEndsAt - Date.now()) / 60000)} (à ${hhmm(s.timerEndsAt)})</div>`;
  if (d.offHoursNow && s.output && s.apower >= 3) return `<div class="dev-note warn">${ic('warn')}En marche hors horaires</div>`;
  if (d.offHours24hWh >= 50) return `<div class="dev-note warn">${ic('warn')}${dur(d.offHours24hMin)} de marche hors horaires sur 24 h</div>`;
  return '';
}
// Modules rangés par bâtiment puis par pièce, « Sans bâtiment » et « Sans pièce » en dernier, noms dans l'ordre alphabétique.
// Sans aucun lieu renseigné : liste simple ; un bâtiment dont aucun module n'a de pièce n'a pas de sous-titre.
const placeCmp = (a, z) => (!a - !z) || a.localeCompare(z, 'fr', { numeric: true });
const trimmed = (x) => String(x || '').trim();
function devPlaces(list) {
  const tree = new Map();
  for (const d of list) {
    const b = trimmed(d.building), r = trimmed(d.room);
    if (!tree.has(b)) tree.set(b, new Map());
    const rooms = tree.get(b);
    if (!rooms.has(r)) rooms.set(r, []);
    rooms.get(r).push(d);
  }
  return [...tree.entries()].sort(([a], [z]) => placeCmp(a, z)).map(([b, rooms]) => ({
    b, rooms: [...rooms.entries()].sort(([a], [z]) => placeCmp(a, z))
      .map(([r, items]) => ({ r, items: items.sort((x, y) => x.name.localeCompare(y.name, 'fr', { numeric: true })) }))
  }));
}
function buildDevs() {
  const add = `<button type="button" class="add-card" data-open="add">
      <span class="dev-ic">${ic('plus')}</span><b>Ajouter un module</b>
      <span class="t">Gen2, Gen3 ou Gen4, sur le réseau de la passerelle ou par Internet.</span>
    </button>`;
  // plusieurs sites (sites-locaux.js) : un groupe par site, puis bâtiment et pièce ; un titre de moins sinon
  const multi = lsMulti(), hB = multi ? 'h3' : 'h2', hR = multi ? 'h4' : 'h3';
  if (!multi && !S.devices.some((d) => trimmed(d.building) || trimmed(d.room))) { $('#dev-grid').innerHTML = `<div class="dev-grid">${S.devices.map(devCard).join('')}${add}</div>`; return; }
  const ids = (list) => esc(list.map((d) => d.id).join(' '));
  const grid = (items) => `<div class="dev-grid">${items.map(devCard).join('')}</div>`;
  const room = (x) => `<section class="dev-room" style="--n: ${x.items.length}" data-ids="${ids(x.items)}" aria-label="${esc(x.r || 'Sans pièce')}">
      <${hR} class="dev-room-h">${ic('pin')}<span>${esc(x.r || 'Sans pièce')}</span><span class="muted small num" data-g-n></span></${hR}>${grid(x.items)}</section>`;
  const places = (list) => {
    const tree = devPlaces(list), anyB = tree.some((g) => g.b);
    return tree.map((g) => {
      const rooms = g.rooms.length === 1 && !g.rooms[0].r ? grid(g.rooms[0].items) : `<div class="dev-rooms">${g.rooms.map(room).join('')}</div>`;
      if (!anyB) return rooms;
      const name = g.b || 'Sans bâtiment';
      return `<section class="dev-bld" data-ids="${ids(g.rooms.flatMap((x) => x.items))}" aria-label="${esc(name)}">
      <div class="place-h"><${hB}>${ic('building')}<span>${esc(name)}</span></${hB}><span class="muted small num" data-g-sum></span></div>${rooms}</section>`;
    }).join('');
  };
  const body = !multi ? places(S.devices) : lsSites().map((st) => {
    const list = S.devices.filter((d) => lsOf(d) === st.id);
    return list.length ? `<section class="dev-site" data-ids="${ids(list)}" aria-label="${esc(st.name)}">
      <div class="place-h"><h2>${ic('site')}<span>${esc(st.name)}</span></h2><span class="muted small num" data-g-sum></span></div>${places(list)}</section>` : '';
  }).join('');
  $('#dev-grid').innerHTML = `${body}<div class="dev-grid">${add}</div>`;
}
// Sous-titres : nombre de modules affichés (recherche) ; bâtiment : en marche, hors ligne, puissance
function updateDevGroups() {
  $$('#dev-grid [data-ids]').forEach((g) => {
    const ids = new Set(g.dataset.ids.split(' '));
    const list = S.devices.filter((d) => ids.has(d.id) && devMatches(d));
    g.hidden = !list.length;
    const n = $('[data-g-n]', g);
    if (n) n.textContent = list.length > 1 ? `${list.length} équipements` : '';
    const sum = $(':scope > .place-h [data-g-sum]', g);
    if (sum) {
      const on = list.filter((d) => d.online && d.status?.output).length, wait = list.filter(linkWaiting).length;
      const down = list.filter((d) => !d.online).length - wait;
      const w = list.reduce((a, d) => a + (d.online ? d.status?.apower || 0 : 0), 0);
      // tout hors ligne : ni « 0 en marche » ni « 0 W », rien n'est mesuré
      const up = list.length - down - wait;
      sum.textContent = [`${list.length} ${plural(list.length, 'équipement')}`, up && `${on} en marche`, down && `${down} hors ligne`, wait && `${wait} en attente de raccordement`, up && `${nf(w, w < 100 ? 1 : 0)} W`].filter(Boolean).join(' · ');
    }
  });
}
function devCard(d) {
  return `
    <article class="card dev" id="card-${esc(d.id)}">
      <div class="dev-h">
        <span class="dev-ic">${ic(d.type)}</span>
        <div class="grow"><div class="dev-n">${esc(d.name)}</div><div class="dev-m num">${esc([d.typeLabel, d.internet ? 'Par Internet' : d.host, d.channelCount > 1 && `relais ${d.channel + 1} sur ${d.channelCount}`].filter(Boolean).join(' · '))}</div></div>
        ${d.relay ? relaySwitch('dev', d.id, '', d.status?.output, d.name, { disabled: !d.online }) : '<span class="tag">mesure seule</span>'}
      </div>
      <div class="dev-p"><div class="big num" data-f="p"></div><span class="state" data-f="st"></span></div>
      <div class="cam-info num" data-f="info"></div>
      <div data-f="note"></div>
      <div data-f="plan"></div>
      ${d.missingChannels?.length ? `<div class="dev-note">${ic('info')}<span>Ce module a ${d.channelCount} relais : ${d.missingChannels.length > 1 ? `les relais ${d.missingChannels.map((n) => n + 1).join(', ')} ne sont` : `le relais ${d.missingChannels[0] + 1} n'est`} pas encore sur la plateforme.</span></div>` : ''}
      <div class="tools">
        ${d.missingChannels?.length ? `<button type="button" class="btn-ghost sm" data-dev-chan="${esc(d.id)}">${ic('plus')}Ajouter ${d.missingChannels.length > 1 ? 'les autres relais' : `le relais ${d.missingChannels[0] + 1}`}</button>` : ''}
        ${d.relay ? `<button type="button" class="btn-ghost sm" data-timer="${esc(d.id)}">${ic('clock')}Programmer l'arrêt</button><button type="button" class="btn-ghost sm" data-plan="${esc(d.id)}">${ic('cal')}Planning</button>` : ''}
        <button type="button" class="btn-ghost sm" data-dev-edit="${esc(d.id)}">${ic('edit')}Modifier</button>
        ${d.internet ? '' : `<a class="btn-ghost sm dev-web" data-need="admin" href="http://${esc(d.host)}" target="_blank" rel="noopener noreferrer">${ic('ext')}Interface du module</a>`}
        <span class="grow"></span>
        <button type="button" class="btn-ghost sm btn-danger" data-dev-del="${esc(d.id)}" data-confirm="Confirmer le retrait">Retirer</button>
      </div>
    </article>`;
}
function updateDevs() {
  S.devices.forEach((d) => {
    const el = $(`#card-${CSS.escape(d.id)}`); if (!el) return;
    el.hidden = !devMatches(d);
    const s = d.status || {};
    const sw = $('[data-relay]', el);
    if (sw && !sw.dataset.busy) { sw.setAttribute('aria-checked', String(Boolean(s.output))); sw.disabled = !d.online; }
    $('[data-f=p]', el).innerHTML = `${d.online ? nf(s.apower, s.apower < 100 ? 1 : 0) : '–'}<small>W</small>`;
    const st = $('[data-f=st]', el);
    st.className = `state ${linkWaiting(d) ? 'off' : !d.online ? 'bad' : s.output ? 'on' : 'off'}`;
    st.textContent = linkWaiting(d) ? 'En attente de raccordement' : !d.online ? 'Hors ligne' : s.output ? (d.type === 'light' ? 'Allumé' : 'En marche') : (d.type === 'light' ? 'Éteint' : 'Arrêté');
    $('[data-f=info]', el).innerHTML = [d.modelLabel || d.app || d.model, d.firmware && `firmware ${d.firmware}`, d.internet ? linkText(d) : d.protected ? 'protégé par mot de passe' : 'sans mot de passe',
      !d.relay ? 'mesure seule, sans relais' : d.autoOffAt ? `arrêt chaque jour à ${d.autoOffAt}` : 'pas d’arrêt quotidien', d.onThresholdW != null ? `seuil de marche ${nf(d.onThresholdW, 1)} W` : null]
      .filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
    $('[data-f=note]', el).innerHTML = cardNote(d);
    const pl = planLine(d), pe = $('[data-f=plan]', el);
    if (pe.innerHTML !== pl) pe.innerHTML = pl;
  });
  updateDevGroups();
}
function openDevEdit(id) {
  const d = S.devices.find((x) => x.id === id); if (!d) return;
  S.devFor = id;
  const f = $('#m-dev'); f.reset();
  f.name.value = d.name; f.type.value = d.type; f.room.value = d.room || ''; f.building.value = d.building || '';
  f.site.dataset.value = lsOf(d);
  f.onThresholdW.value = d.onThresholdW ?? '';
  f.restartAfterCut.checked = Boolean(d.restartAfterCut);
  $('#m-dev-restart').hidden = !d.relay;
  $('#m-dev-sub').textContent = [d.internet ? 'Par Internet' : d.host, d.modelLabel || d.model].filter(Boolean).join(' · ');
  $('#m-dev-web').href = d.internet ? '#' : `http://${d.host}`;
  $('#m-dev-web').hidden = Boolean(d.internet);
  $('#m-dev-link').hidden = !d.internet;
  if (d.internet) $('#m-dev-link-st').textContent = cap1(linkState(d));
  disarm($('#m-dev-link-new'));
  const rm = $('#m-dev-del'); rm.dataset.devDel = d.id;
  if (rm.dataset.armed) { delete rm.dataset.armed; rm.innerHTML = rm.dataset.label; rm.classList.remove('armed'); }
  openModal('dev');
}

// ---------- Vidéosurveillance ----------
const camMatches = (c) => !S.search || `${c.name} ${c.room} ${c.host} ${c.manufacturer || ''} ${c.model || ''}`.toLowerCase().includes(S.search);
const camLabel = (c) => [c.manufacturer, c.model].filter(Boolean).join(' ') || (c.brandHint ? `chemin RTSP ${c.brandHint}` : '');
function camInfo(c) {
  const how = c.method === 'onvif' ? `ONVIF, port ${c.onvifPort}` : `RTSP, port ${c.rtspPort}`;
  const fmt = (s) => [s.width && s.height ? `${s.width}×${s.height}` : null, s.encoding].filter(Boolean).join(' ') || s.name;
  return [how, c.streams.length ? `${c.streams.length} flux : ${c.streams.map(fmt).join(', ')}` : 'aucun flux', c.firmware && `firmware ${c.firmware}`,
    `identifiant ${c.username}`, c.live ? 'vidéo en direct disponible' : null]
    .filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
}
function buildCams() {
  $('#cam-grid').innerHTML = S.cameras.map((c) => `
    <article class="card cam-card" id="camc-${esc(c.id)}">
      <div class="dev-h">
        <span class="dev-ic">${ic('cam')}</span>
        <div class="grow"><div class="dev-n">${esc(c.name)}</div><div class="dev-m num">${esc([c.room, c.host, camLabel(c)].filter(Boolean).join(' · '))}</div></div>
        <span class="state" data-f="st"></span>
      </div>
      <div class="cam-info num">${camInfo(c)}</div>
      <div class="stack-sm" data-f="note"></div>
      <div data-f="relays"></div>
      ${c.rtspUrl ? `<div class="rtsp"><span>Lien du flux (VLC, enregistreur)</span><code data-f="rtsp">${esc(c.rtspUrl)}</code></div>` : ''}
      <div class="tools">
        ${c.rtspUrl ? `<button type="button" class="btn-ghost sm" data-copy="${esc(c.id)}">${ic('copy')}Copier le lien</button>` : ''}
        <a class="btn-ghost sm" data-need="admin" href="${esc(c.webUrl)}" target="_blank" rel="noopener noreferrer">${ic('ext')}Interface de la caméra</a>
        <a class="btn-ghost sm" href="/#cameras" target="_blank" rel="noopener">${ic('screen')}Voir en direct</a>
        ${c.method === 'onvif' && !(c.relays || []).length ? `<button type="button" class="btn-ghost sm" data-cam-relays="${esc(c.id)}">${ic('power')}Rechercher les sorties relais</button>` : ''}
        <button type="button" class="btn-ghost sm" data-cam-edit="${esc(c.id)}">${ic('edit')}Modifier</button>
        <span class="grow"></span>
        <button type="button" class="btn-ghost sm btn-danger" data-cam-del="${esc(c.id)}" data-confirm="Confirmer le retrait">Retirer</button>
      </div>
    </article>`).join('') + `
    <button type="button" class="add-card" data-open="cam">
      <span class="dev-ic">${ic('plus')}</span><b>Ajouter une caméra</b>
      <span class="t">Toutes marques. Les caméras du réseau sont recherchées automatiquement : cochez-en une ou plusieurs, saisissez le mot de passe, elles sont reconnues (ONVIF, sinon RTSP).</span>
    </button>`;
}
function updateCams() {
  S.cameras.forEach((c) => {
    const el = $(`#camc-${CSS.escape(c.id)}`); if (!el) return;
    el.hidden = !camMatches(c);
    const st = $('[data-f=st]', el);
    st.className = `state ${c.online === false ? 'bad' : c.online ? 'ok' : 'off'}`;
    st.textContent = c.online === false ? 'Hors ligne' : c.online ? 'En ligne' : 'Vérification en cours';
    const notes = c.online === false ? [`<div class="dev-note bad">${ic('warn')}${esc(c.lastError || 'Injoignable')}</div>`]
      : c.snapshotPausedUntil > Date.now() ? [`<div class="dev-note warn">${ic('warn')}<span>Mot de passe refusé : image et vidéo suspendues jusqu'à ${hhmm(c.snapshotPausedUntil)}. S'il a été changé dans la caméra, retirez-la puis ajoutez-la de nouveau.</span></div>`]
        : (c.notes || []).map((n) => `<div class="dev-note">${ic('info')}<span>${esc(n)}</span></div>`);
    $('[data-f=note]', el).innerHTML = notes.join('');
    paintBox($('[data-f=relays]', el), camRelays(c));
  });
}
async function copyRtsp(id) {
  const c = S.cameras.find((x) => x.id === id); if (!c?.rtspUrl) return;
  try {
    await navigator.clipboard.writeText(c.rtspUrl);
    toast('Lien copié. Le lecteur vidéo demandera le mot de passe de la caméra.');
  } catch {
    // navigator.clipboard n'existe qu'en https ou sur localhost : on sélectionne le lien à la place
    const code = $(`#camc-${CSS.escape(id)} [data-f=rtsp]`), r = document.createRange();
    r.selectNodeContents(code); getSelection().removeAllRanges(); getSelection().addRange(r);
    toast('Lien sélectionné : copiez-le avec Ctrl+C (Cmd+C sur Mac).');
  }
}

// ---------- Alarme ----------
function setAlarms(list, force = false) {
  S.alarms = list;
  const key = JSON.stringify(list.map(({ lastSeen, ...a }) => a));
  if (!force && key === S.alarmKey) return;
  S.alarmKey = key;
  renderAlarms();
}
function renderAlarms() {
  $('#alarm-list').innerHTML = S.alarms.map((a) => alarmCard(a, true)).join('') + `
    <button type="button" class="add-card" data-open="alarm">
      <span class="dev-ic">${ic('plus')}</span><b>Ajouter une centrale d'alarme</b>
      <span class="t">Hikvision AX PRO ou AX Hybrid PRO : adresse IP, identifiant et mot de passe de la centrale, puis un code de commande.</span>
    </button>`;
}
async function alarmTick() {
  if (document.hidden || $('#page-alarm').hidden) return;
  try { setAlarms(await api('/alarms')); } catch { /* passerelle momentanément injoignable */ }
}

// ---------- Rapports ----------
// ---------- Export des mesures : équipements, période, pas, plage horaire ----------
const EXP = { info: null, preset: '7d', stepTouched: false, devKey: '' };
const STEP_MIN = { day: 1440, week: 10080, month: 43200 };
const pad2 = (n) => String(n).padStart(2, '0');
const toLocalInput = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fromLocalInput = (v) => (v ? new Date(v).getTime() : NaN);
const dayStart = (ts, add = 0) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + add); return d.getTime(); };
const fmtWhen = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function renderReports() {
  if (!can('manage')) return; // rapports et exports : gestionnaire de site
  const box = $('#exp-devs'), key = S.devices.map((d) => `${d.id}:${d.name}:${d.room}`).join('|');
  if (key !== EXP.devKey) {
    const off = new Set($$('input', box).filter((i) => !i.checked).map((i) => i.value));
    EXP.devKey = key;
    box.innerHTML = S.devices.map((d) => `<label class="check"><input type="checkbox" name="dev" value="${esc(d.id)}"${$('#exp-all').checked || !off.has(d.id) ? ' checked' : ''}>${esc(d.name)}${d.room ? `<span class="muted small">${esc(d.room)}</span>` : ''}</label>`).join('')
      || '<p class="hint">Aucun équipement pour l\'instant.</p>';
  }
  if (!$('#exp-days').children.length) {
    $('#exp-days').innerHTML = WEEK.map((d) => `<label class="check"><input type="checkbox" name="day" value="${d}"${S.cfg.occupancy.days.includes(d) ? ' checked' : ''}>${DAYS[d][0].toUpperCase()}${DAYS[d].slice(1)}</label>`).join('');
  }
  const f = $('#export-form');
  if (!f.from.value) applyPreset(EXP.preset);
  $('#exp-slot').options[1].textContent = "Heures d'occupation (calendrier du site)";
  api('/export/info').then((i) => {
    EXP.info = i;
    [...$('#exp-step').options].forEach((op) => (op.hidden = op.disabled = !i.steps.includes(op.value)));
    expSummary();
  }).catch(() => {});
  expSummary();
}
function applyPreset(p) {
  const now = Date.now(), f = $('#export-form');
  const d = new Date(), mon = dayStart(now, -((d.getDay() + 6) % 7));
  const first = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), prev = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
  const R = { today: [dayStart(now), now, '60'], yesterday: [dayStart(now, -1), dayStart(now), '60'], '7d': [now - 7 * 86400000, now, '60'],
    week: [mon, now, 'day'], month: [first, now, 'day'], lastmonth: [prev, first, 'day'], '30d': [now - 30 * 86400000, now, 'day'] }[p];
  if (!R) return;
  EXP.preset = p;
  f.from.value = toLocalInput(R[0]); f.to.value = toLocalInput(R[1]);
  if (!EXP.stepTouched) f.step.value = R[2];
  $$('#exp-presets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === p)));
  expSummary();
}
// Paramètres de l'export lus dans le formulaire (et contrôlés ici avant l'envoi)
function expParams() {
  const f = $('#export-form'), from = fromLocalInput(f.from.value), to = Math.min(fromLocalInput(f.to.value), Date.now());
  const devs = $$('#exp-devs input:checked').map((i) => i.value);
  const all = devs.length === S.devices.length;
  const days = $$('#exp-days input:checked').map((i) => i.value);
  let error = null;
  if (!devs.length) error = 'Choisissez au moins un équipement.';
  else if (!Number.isFinite(from) || !Number.isFinite(to)) error = 'Indiquez le début et la fin de la période.';
  else if (from >= to) error = 'La fin de la période doit être après son début (et pas dans le futur).';
  else if (f.slot.value === 'custom' && (!f.slotStart.value || !f.slotEnd.value || f.slotStart.value === f.slotEnd.value)) error = 'Plage personnalisée : indiquez deux heures différentes.';
  else if (f.slot.value === 'custom' && !days.length) error = 'Plage personnalisée : cochez au moins un jour.';
  const q = new URLSearchParams({ from: String(from), to: String(to), step: f.step.value, slot: f.slot.value });
  if (!all) q.set('devices', devs.join(','));
  if (f.slot.value === 'custom') { q.set('slotStart', f.slotStart.value); q.set('slotEnd', f.slotEnd.value); q.set('days', days.join(',')); }
  return { q, from, to, devs, error };
}
// Nombre de lignes par équipement, compté comme le serveur (groupes calés sur l'heure locale)
function expLines(from, to, step) {
  const gs = (ts) => {
    const d = new Date(ts);
    if (!STEP_MIN[step]) { const m = Number(step), min = d.getHours() * 60 + d.getMinutes(); d.setHours(0, Math.floor(min / m) * m, 0, 0); return d.getTime(); }
    d.setHours(0, 0, 0, 0);
    if (step === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    if (step === 'month') d.setDate(1);
    return d.getTime();
  };
  if (!STEP_MIN[step]) return Math.ceil((to - gs(from)) / (Number(step) * 60000));
  let n = 0;
  for (let t = gs(from); t < to && n < 1e6; n++) {
    const d = new Date(t);
    if (step === 'day') d.setDate(d.getDate() + 1); else if (step === 'week') d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1);
    t = d.getTime();
  }
  return n;
}
function slotText(f) {
  if (f.slot.value !== 'custom') { const t = f.slot.selectedOptions[0].textContent; return t.charAt(0).toLowerCase() + t.slice(1); }
  const days = $$('#exp-days input:checked').map((i) => Number(i.value));
  const wk = [1, 2, 3, 4, 5].every((d) => days.includes(d)) && days.length === 5 ? 'du lundi au vendredi'
    : days.length === 7 ? 'tous les jours' : days.map((d) => DAYS[d].slice(0, 3) + '.').join(' ');
  return `${f.slotStart.value} – ${f.slotEnd.value}${f.slotEnd.value < f.slotStart.value ? ' (jusqu\'au lendemain)' : ''}, ${wk}`;
}
function expSummary() {
  const f = $('#export-form'), p = expParams(), el = $('#exp-sum'), i = EXP.info;
  $('#exp-custom').hidden = f.slot.value !== 'custom';
  $('#exp-avail').textContent = i?.first ? `Mesures conservées ${nf(i.retentionDays)} jours : disponibles depuis le ${fmtWhen(i.first)}.`
    : i ? 'Aucune mesure enregistrée pour l\'instant.' : '';
  if (p.error) { el.textContent = p.error; el.classList.add('warn'); return; }
  const lines = Math.max(1, expLines(p.from, p.to, f.step.value));
  const unit = { 5: '5 min', 15: '15 min', 30: '30 min', 60: 'heure', day: 'jour', week: 'semaine', month: 'mois' }[f.step.value];
  const parts = [`${p.devs.length} équipement${p.devs.length > 1 ? 's' : ''}`, `du ${fmtWhen(p.from)} au ${fmtWhen(p.to)}`,
    `une ligne par ${unit}`, `plage : ${slotText(f)}`];
  const total = lines * p.devs.length;
  let warn = '', bad = false;
  if (i && total > i.maxRows) { warn = ` Trop de lignes (≈ ${nf(total)}) : choisissez un pas plus grand ou une période plus courte.`; bad = true; }
  else if (i?.first && p.from < i.first) warn = ` Pas de mesure avant le ${fmtWhen(i.first)} : le fichier commencera à cette date.`;
  el.textContent = `${parts.join(' · ')}. Au plus ${nf(lines)} ligne${lines > 1 ? 's' : ''} par équipement.${warn}`;
  el.classList.toggle('warn', bad);
}

// ---------- Paramètres du site ----------
function fillSettings() {
  const f = $('#settings-form'), c = S.cfg, st = lsSite(LS.site), multi = lsMulti();
  f.siteName.value = st.name;
  f.tariffPerKwh.value = st.tariffPerKwh ?? ''; f.currency.value = c.currency;
  $('#set-title').textContent = multi ? `Paramètres du site ${st.name}` : 'Paramètres du site';
  $('#set-sub').hidden = !multi;
  $('#set-sub').textContent = 'Nom, horaires et tarif propres à ce site. La monnaie et les réglages du courant électrique valent pour tous les sites.';
  $('#set-tariff-hint').textContent = multi ? 'Sans tarif, le coût de ce site n\'est pas affiché, ni celui de l\'ensemble des sites.' : 'Sans tarif, le coût n\'est pas affiché.';
  const pw = c.power || { lowV: 207, highV: 253, restartDelaySec: 180, restartStepSec: 30 };
  f.lowV.value = pw.lowV; f.highV.value = pw.highV; f.restartDelayMin.value = Math.round((pw.restartDelaySec / 60) * 100) / 100; f.restartStepSec.value = pw.restartStepSec;
  plnFillSettings(); // semaine type, jours fériés, périodes (plannings.js)
  $('.form-err', f).hidden = true;
  $('#settings-kv').innerHTML = [
    ['Lecture des modules', `toutes les ${nf(c.pollIntervalSeconds)} s`], ['Agrégation', `tranches de ${nf(c.bucketMinutes)} min`],
    ['Conservation des mesures', `${nf(c.retentionDays)} jours`]
  ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
}

// ---------- Comptes ----------
async function loadAccounts() {
  try { const r = await api('/auth/accounts'); S.accounts = r.accounts; S.roles = r.roles; S.siteNames = r.sites || []; S.policy = r.policy; S.mailReady = r.mail; renderAccounts(); } catch (e) { if (e.status !== 401) toast(e.message); }
}
// Choix du rôle (fenêtres « Ajouter un compte » et « Changer le rôle »)
function roleRadios(box, current) {
  $$('label', box).forEach((l) => l.remove());
  box.insertAdjacentHTML('beforeend', (S.roles || []).map((r) => `<label><input type="radio" name="role" value="${esc(r.id)}"${r.id === current ? ' checked' : ''}><span><b>${esc(r.label)}</b><small>${esc(r.text)}</small></span></label>`).join(''));
}
function renderAccounts() {
  renderSecurity(); // comptes.js : double authentification exigée, accès support
  const key = JSON.stringify(S.accounts);
  if (key === S.accKey) return;
  S.accKey = key;
  const day = (ts) => (ts ? new Date(ts).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais');
  $('#roles-kv').innerHTML = (S.roles || []).map((r) => `<dt>${esc(r.label)}</dt><dd class="muted">${esc(r.text)}</dd>`).join('');
  // L'accès support a sa propre ligne dans la carte « Sécurité des comptes » (comptes.js)
  $('#accounts-body').innerHTML = S.accounts.filter((a) => !a.support).map((a) => {
    const me = a.username === S.me.user.username;
    return `<tr>
      <td><b>${esc(a.name)}</b>${me ? '<span class="tag">vous</span>' : ''}${a.email ? `<small>${esc(a.email)}</small>` : ''}</td>
      <td class="num">${esc(a.username)}</td>
      <td><span class="role-tag ${a.role === 'admin' ? 'admin' : ''}">${esc(a.roleLabel)}</span>${stAccSites(a)}</td>
      <td>${a.totp ? `Activée${a.backupLeft <= 3 ? `<small>${nf(a.backupLeft)} ${plural(a.backupLeft, 'code de secours restant', 'codes de secours restants')}</small>` : ''}` : '<span class="muted">Non activée</span>'}</td>
      <td class="num">${day(a.createdAt)}${a.createdBy ? `<small>par ${esc(a.createdBy)}</small>` : ''}</td>
      <td class="num">${day(a.lastLogin)}</td>
      <td class="num">${nf(a.sessions)}</td>
      <td class="r"><div class="tools tools-r">${me ? '<button type="button" class="btn-ghost sm" data-adm="me">Mon compte</button>'
        : `<button type="button" class="btn-ghost sm" data-acc-edit="${esc(a.username)}">Modifier</button>`}</div></td>
    </tr>`;
  }).join('');
}

// ---------- Actions ----------
async function onClick(e) {
  const t = e.target;
  if (await onSiteClick(t, e)) return;
  const nav = t.closest('[data-page-link]'); if (nav) { e.preventDefault(); location.hash = nav.dataset.pageLink; return; }
  const adm = t.closest('[data-adm]');
  if (adm) { if (adm.dataset.adm === 'logout') logout(); else if (adm.dataset.adm === 'me') openMe(); else { $('#m-password').reset(); openModal('password'); } return; }
  const ch = t.closest('[data-dev-chan]');
  if (ch) {
    ch.disabled = true;
    try {
      const r = await post(`/devices/${enc(ch.dataset.devChan)}/channels`);
      toast(`${r.added.length > 1 ? `${r.added.length} relais ajoutés` : `${r.added[0].name} ajouté`} : renommez-les avec « Modifier »`);
      await refresh(true);
    } catch (err) { toast(err.message); ch.disabled = false; }
    return;
  }
  const cr = t.closest('[data-cam-relays]');
  if (cr) {
    cr.disabled = true; cr.textContent = 'Recherche…';
    try {
      const c = await post(`/cameras/${enc(cr.dataset.camRelays)}/relays`);
      toast(c.relays.length ? `${c.relays.length} ${plural(c.relays.length, 'sortie relais trouvée', 'sorties relais trouvées')}` : 'Cette caméra ne déclare aucune sortie relais');
      await refresh(true);
    } catch (err) { toast(err.message); await refresh(true); }
    return;
  }
  const tm = t.closest('[data-timer]'); if (tm) { openTimer(tm.dataset.timer); return; }
  const de = t.closest('[data-dev-edit]'); if (de) { openDevEdit(de.dataset.devEdit); return; }
  const ce = t.closest('[data-cam-edit]'); if (ce) { openCamEdit(ce.dataset.camEdit); return; }
  if (await onNotifClick(t)) return;
  if (await onScnClick(t)) return;
  if (await onSavClick(t)) return;
  if (await onBkClick(t)) return;
  if (await onPlnClick(t)) return;
  if (await onLsClick(t)) return;
  if (await onSenClick(t)) return;
  if (await onCptClick(t)) return;
  const pa = t.closest('#pw-rs-all');
  if (pa) {
    if (!accArmed(pa)) return;
    pa.disabled = true;
    try {
      const r = await post('/power/restart', { ids: pa.dataset.ids.split(',').filter(Boolean), on: true });
      PW.v = r.power; renderPower(true);
      if (r.done.length) toast(`Redémarrage échelonné activé : ${r.done.join(', ')}`);
      if (r.failed.length) toast(`Non réglé${r.failed.length > 1 ? 's' : ''} : ${r.failed.map((x) => `${x.name} (${x.error})`).join(', ')}`);
      await refresh(true);
    } catch (err) { toast(err.message); } finally { pa.disabled = false; }
    return;
  }
  const av = t.closest('[data-add-via]'); if (av) { addVia(av.dataset.addVia); return; }
  if (t.closest('#m-link-copy')) { await copyText($('#m-link-copy'), $('#m-link-url').value, 'Adresse copiée'); return; }
  if (t.closest('#m-link-code-copy')) { await copyText($('#m-link-code-copy'), $('#m-link-code').value, 'Code copié'); return; }
  const ln = t.closest('#m-dev-link-new');
  if (ln) {
    const d = S.devices.find((x) => x.id === S.devFor); if (!d || !accArmed(ln)) return;
    ln.disabled = true;
    try { const r = await post(`/devices/${enc(d.id)}/link`, {}); showLinkUrl(d.name, r); await refresh(true); }
    catch (err) { toast(err.message); }
    finally { ln.disabled = false; disarm(ln); }
    return;
  }
  const dd = t.closest('[data-dev-del]');
  if (dd) {
    const d = S.devices.find((x) => x.id === dd.dataset.devDel); if (!d || !accArmed(dd)) return;
    try {
      const r = await del(`/devices/${enc(d.id)}`);
      if (S.devFor === d.id && !$('#modal-bg').hidden) closeModal();
      // arrêts copiés dans un module injoignable : ils y restent (le dire, sinon le module continuerait d'éteindre seul)
      toast(r?.offsLeft ? `${d.name} retiré. Module injoignable : ${r.offsLeft} arrêt${r.offsLeft > 1 ? 's restent' : ' reste'} dans le module, à retirer depuis l'application du fabricant.`
        : `${d.name} retiré. L'historique reste sur le disque de la passerelle.`); await refresh(true);
    } catch (err) { toast(err.message); }
    return;
  }
  const cp = t.closest('[data-copy]'); if (cp) { await copyRtsp(cp.dataset.copy); return; }
  const cd = t.closest('[data-cam-del]');
  if (cd) {
    const c = S.cameras.find((x) => x.id === cd.dataset.camDel); if (!c || !accArmed(cd)) return;
    try { await del(`/cameras/${enc(c.id)}`); toast(`Caméra ${c.name} retirée. Rien n'est modifié dans la caméra elle-même.`); await refresh(true); } catch (err) { toast(err.message); }
    return;
  }
  const ac = t.closest('[data-alarm-cmd]'); if (ac) { onAlarmCommand(ac); return; }
  const ab = t.closest('[data-alarm-bypass]'); if (ab) { onAlarmBypass(ab); return; }
  const ar = t.closest('[data-alarm-remove]'); if (ar) { onAlarmRemove(ar); return; }
  const ro = t.closest('[data-account-role]');
  if (ro) {
    const a = S.accounts.find((x) => x.username === ro.dataset.accountRole); if (!a) return;
    $('#m-role').reset(); $('#m-role-sub').textContent = `${a.name} (${a.username}) · actuellement ${a.roleLabel.toLowerCase()}`;
    roleRadios($('#m-role-list'), a.role);
    openModal('role'); S.roleFor = a.username;
    return;
  }
  const rs = t.closest('[data-account-reset]');
  if (rs) {
    const a = S.accounts.find((x) => x.username === rs.dataset.accountReset); if (!a) return;
    S.resetFor = a.username; $('#m-reset').reset();
    $('#m-reset-sub').textContent = `${a.name} (${a.username})`;
    openModal('reset'); S.resetFor = a.username;
    return;
  }
  const ad = t.closest('[data-account-del]');
  if (ad) {
    const a = S.accounts.find((x) => x.username === ad.dataset.accountDel); if (!a || !accArmed(ad)) return;
    try { await del(`/auth/accounts/${enc(a.username)}`); closeModal(); toast(`Compte de ${a.name} supprimé`); S.accKey = ''; await loadAccounts(); } catch (err) { toast(err.message); }
    return;
  }
  const op = t.closest('[data-open]');
  if (op) {
    const n = op.dataset.open;
    if (n.startsWith('acc-')) accOpen(n);
    else { const f = $(`#m-${n}`); if (f && f.tagName === 'FORM') f.reset(); openModal(n); if (n === 'notif') { openNotif(null); return; } if (n === 'scen') { openScn(null); return; } if (n === 'account') roleRadios($('#m-account-roles'), 'operator'); if (n === 'cam') { SCAN.sel.clear(); CAMB.items.clear(); SCAN.netsDirty = false; $('#cam-prog').hidden = true; $('#m-cam').name.placeholder = 'ex. Entrée principale'; runScan(); } if (n === 'add') addVia(HOSTED ? 'internet' : 'lan'); if ((n === 'add' && !HOSTED) || n === 'alarm') dscOpen(n); }
    return;
  }
  // Ajout groupé de caméras en cours : « Arrêter » finit les caméras en cours puis s'arrête ; la fenêtre reste ouverte
  if (CAMB.running && (t.closest('#cam-cancel') || t.id === 'modal-bg')) { if (t.closest('#cam-cancel')) { CAMB.stop = true; paintCamForm(); } return; }
  if (t.closest('[data-close]') || t.id === 'modal-bg') { closeModal(); return; }
  const act = t.closest('[data-act]');
  if (act) {
    act.disabled = true;
    try {
      if (act.dataset.act === 'off') { await post(`/devices/${enc(act.dataset.id)}/switch`, { on: false }); toast('Équipement éteint'); }
      if (act.dataset.act === 'site-plan') {
        const d = await post(`/devices/${enc(act.dataset.id)}/planning`, { planning: { mode: 'site', offAfter: 0, on: false } });
        toast(`${d.name} : arrêt à chaque fermeture du site${d.nextAction ? `, prochain ${calWhen(d.nextAction.ts)}` : ''}`);
      }
      await refresh();
    } catch (err) { toast(err.message); act.disabled = false; }
    return;
  }
  const dis = t.closest('[data-dismiss]'); if (dis) { S.dismissed.add(dis.dataset.dismiss); renderOverview(); }
}
document.addEventListener('click', onClick);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal-bg').hidden && !CAMB.running) closeModal(); });
$('#search').addEventListener('input', (e) => {
  S.search = e.target.value.trim().toLowerCase(); updateDevs(); senUpdate(); updateCams(); filterAlarmZones();
  if (ACC.st) { accRenderEvents(); accRenderUsers(); }
});

// ---------- Formulaires ----------
$('#m-dev').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, id = S.devFor;
  submitIn(f, 'Enregistrement…', async () => {
    const thr = f.onThresholdW.value.trim();
    const was = S.devices.find((x) => x.id === id), rs = was?.relay ? { restartAfterCut: f.restartAfterCut.checked } : {};
    const d = await post(`/devices/${enc(id)}/settings`, { name: f.name.value.trim(), type: f.type.value, room: f.room.value.trim(), building: f.building.value.trim(), onThresholdW: thr === '' ? null : Number(thr), ...rs, ...lsBody(f) });
    const changed = was?.relay && Boolean(was.restartAfterCut) !== Boolean(d.restartAfterCut);
    closeModal(); toast(changed ? `${d.name} : redémarrage échelonné ${d.restartAfterCut ? 'activé' : 'désactivé'}` : `${d.name} : fiche enregistrée`);
    await refresh(true); loadPower(true);
  });
});
$('#export-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, fmt = e.submitter?.value || 'xlsx', btn = e.submitter, er = $('.form-err', f), p = expParams();
  er.hidden = true;
  if (p.error) { er.textContent = p.error; er.hidden = false; return; }
  const label = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.textContent = 'Préparation du fichier…'; }
  try { await download(`${API}/export.${fmt}?${p.q}`); }
  catch (err) { er.textContent = err.message; er.hidden = false; }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = label; } }
});
$('#export-form').addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'exp-all') $$('#exp-devs input').forEach((i) => (i.checked = t.checked));
  else if (t.name === 'dev') $('#exp-all').checked = $$('#exp-devs input').every((i) => i.checked);
  if (t.name === 'from' || t.name === 'to') { EXP.preset = ''; $$('#exp-presets button').forEach((b) => b.setAttribute('aria-pressed', 'false')); }
  if (t.name === 'step') EXP.stepTouched = true;
  expSummary();
});
$('#exp-presets').addEventListener('click', (e) => { const b = e.target.closest('[data-preset]'); if (b) applyPreset(b.dataset.preset); });
$('#settings-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Enregistrement…', async () => {
    const week = wkValue($('#set-week'));
    if (!week.some((r) => r.length)) throw new Error('Ouvrez au moins un jour de la semaine');
    const tariff = f.tariffPerKwh.value.trim();
    S.cfg = await post('/settings', { site: LS.site, siteName: f.siteName.value.trim(), currency: f.currency.value.trim(),
      tariffPerKwh: tariff === '' ? null : Number(tariff), week,
      power: { lowV: Number(f.lowV.value), highV: Number(f.highV.value), restartDelaySec: Math.round(Number(f.restartDelayMin.value) * 60), restartStepSec: Number(f.restartStepSec.value) } });
    loadPower(true);
    renderSite(); fillSettings(); lsRender(); S.ovKey = '';
    toast('Paramètres du site enregistrés');
  });
});
$('#m-account').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Création…', async () => {
    if (f.password.value !== f.password2.value) throw new Error('Les deux mots de passe ne sont pas identiques');
    if (!f.role.value) throw new Error('Choisissez son rôle');
    const a = await post('/auth/accounts', { name: f.name.value.trim(), username: f.username.value.trim().toLowerCase(), password: f.password.value, role: f.role.value, email: f.email.value.trim() });
    closeModal(); f.reset(); toast(`Compte de ${a.name} créé (identifiant ${a.username}, ${a.roleLabel.toLowerCase()})`);
    S.accKey = ''; await loadAccounts();
  });
});
$('#m-role').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, u = S.roleFor;
  submitIn(f, 'Enregistrement…', async () => {
    if (!f.role.value) throw new Error('Choisissez un rôle');
    const a = await post(`/auth/accounts/${enc(u)}/role`, { role: f.role.value });
    closeModal(); toast(`${a.name} : ${a.roleLabel.toLowerCase()}. Ses sessions ouvertes sont fermées.`);
    S.accKey = ''; await loadAccounts();
  });
});
$('#m-reset').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, u = S.resetFor;
  submitIn(f, 'Enregistrement…', async () => {
    if (f.password.value !== f.password2.value) throw new Error('Les deux mots de passe ne sont pas identiques');
    await post(`/auth/accounts/${enc(u)}/password`, { password: f.password.value });
    closeModal(); f.reset(); toast('Mot de passe réinitialisé. Ses sessions ouvertes sont fermées.');
    S.accKey = ''; await loadAccounts();
  });
});
$('#m-password').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Enregistrement…', async () => {
    if (f.password.value !== f.password2.value) throw new Error('Les deux nouveaux mots de passe ne sont pas identiques');
    await post('/auth/password', { current: f.current.value, password: f.password.value });
    closeModal(); f.reset(); toast('Mot de passe changé. Vos autres sessions sont fermées.');
    if (!$('#page-accounts').hidden) { S.accKey = ''; loadAccounts(); }
  });
});

// ---------- Ajout d'un Shelly, d'une caméra ; arrêt programmé (repris du tableau de bord d'origine) ----------
// Recherche des caméras du réseau (ONVIF, Hikvision, Dahua, XMeye) : lancée à l'ouverture de « Ajouter une caméra ».
// Caméras cochées : une seule → son adresse remplit le champ ; plusieurs → ajout groupé (runCamBatch).
const SCAN = { busy: false, res: null, sel: new Set(), netsDirty: false };
// Ajout groupé : état de chaque adresse { state: wait|run|ok|fail|skip, text }
const CAMB = { running: false, stop: false, items: new Map() };
const camTitle = (c) => [c.brand, c.model].filter(Boolean).join(' ') || 'Caméra';
const scanUsable = (c) => c.onLan && !c.known && c.activated !== false;
const BATCH_NOTE = { run: 'info', wait: 'info', skip: 'info', ok: 'ok', fail: 'warn' };
function scanItem(c, i) {
  const usable = scanUsable(c), sel = SCAN.sel.has(c.address), b = CAMB.items.get(c.address);
  const facts = [c.address, c.mac && `MAC ${c.mac}`, `trouvée par ${c.via.join(', ')}`].filter(Boolean);
  const notes = [];
  if (b) notes.push([BATCH_NOTE[b.state], b.state === 'run' ? 'Ajout en cours…' : b.state === 'wait' ? 'En attente' : b.text]);
  else if (c.known) notes.push(['ok', `Déjà ajoutée : ${c.known.name}`]);
  else if (!c.onLan) notes.push(['warn', `${c.hint}${c.mask ? ` Réglage actuel : masque ${c.mask}, passerelle ${c.gateway || 'aucune'}${c.dhcp ? ', DHCP' : ''}.` : ''}`]);
  if (c.activated === false) notes.push(['warn', "Caméra non activée : créez d'abord son mot de passe sur sa page web (ou avec l'outil du fabricant), puis recherchez de nouveau."]);
  if (usable && c.refusedAt && !b) {
    const at = new Date(c.refusedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    notes.push(['warn', `Mot de passe refusé à ${at} : dans un ajout groupé, cette caméra est essayée en dernier. Après plusieurs refus, beaucoup de caméras bloquent l'accès (30 min sur Hikvision).`]);
  }
  if (usable && !c.onvif && !b) notes.push(['info', "Pas de réponse ONVIF à la recherche : à l'ajout, la passerelle essaiera ONVIF, puis le flux RTSP."]);
  return `<div class="scan-it${usable ? '' : ' off'}${sel ? ' sel' : ''}${b?.state === 'run' ? ' run' : ''}">
    <span class="dev-ic">${ic('cam')}</span>
    <div class="grow">
      <div class="dev-n">${esc(camTitle(c))}</div>
      <div class="dev-m num">${esc(facts.join(' · '))}</div>
      ${notes.map(([k, t]) => `<div class="dev-note ${k === 'info' ? '' : k}">${ic(k === 'ok' ? 'ok' : k === 'warn' ? 'warn' : 'info')}<span>${esc(t)}</span></div>`).join('')}
    </div>
    ${usable ? `<label class="scan-ck"><input type="checkbox" data-scan-sel="${i}"${sel ? ' checked' : ''}${CAMB.running ? ' disabled' : ''}><span class="sr">Sélectionner ${esc(camTitle(c))} ${esc(c.address)}</span></label>`
      : c.activated === false && c.onLan ? `<a class="btn-ghost sm" href="${esc(c.webUrl)}" target="_blank" rel="noopener noreferrer">${ic('ext')}Activer</a>` : ''}
  </div>`;
}
function paintScan() {
  const st = $('#scan-st'), list = $('#scan-list'), btn = $('#scan-btn');
  btn.disabled = SCAN.busy || CAMB.running;
  btn.textContent = SCAN.busy ? 'Recherche…' : 'Rechercher de nouveau';
  paintCamForm();
  if (SCAN.busy) {
    const nets = $('#scan-nets').value.trim();
    st.textContent = nets ? `Recherche des caméras sur le réseau de la passerelle et dans ${nets}… (jusqu'à une quinzaine de secondes)` : 'Recherche des caméras sur le réseau (environ 4 secondes)…';
    list.innerHTML = ''; return;
  }
  const r = SCAN.res;
  if (!r) { st.textContent = ''; list.innerHTML = ''; return; }
  if (r.error) { st.textContent = r.error; list.innerHTML = ''; return; }
  const n = r.cameras.length, net = (r.networks.length ? ` · réseau de la passerelle : ${r.networks.join(' ; ')}` : '') +
    (r.swept?.length ? ` · ${r.swept.map((x) => x.text).join(', ')} : ${nf(r.scanned)} adresse${r.scanned > 1 ? 's' : ''} analysée${r.scanned > 1 ? 's' : ''}` : '');
  st.textContent = n ? `${nf(n)} caméra${n > 1 ? 's' : ''} trouvée${n > 1 ? 's' : ''}${net}` : `Aucune caméra n'a répondu${net}.`;
  const focused = document.activeElement?.dataset?.scanSel; // garder le focus clavier sur la case après le rendu
  list.innerHTML = n ? r.cameras.map(scanItem).join('')
    : `<p class="hint">Une caméra peut ne pas répondre si elle est éteinte, si son réseau n'est pas relié à celui de la passerelle, ou si ONVIF est désactivé et qu'elle est dans un autre réseau non indiqué ci-dessus. Saisissez alors son adresse IP ci-dessous.</p>`;
  if (focused !== undefined) $(`[data-scan-sel="${focused}"]`, list)?.focus();
}
// Une caméra cochée : champ « Adresse IP » rempli ; plusieurs : ajout groupé (ni adresse ni nom à saisir)
function paintCamForm() {
  const f = $('#m-cam'), n = SCAN.sel.size, multi = n > 1, usable = SCAN.res?.cameras?.filter(scanUsable) || [];
  $('#scan-bar').hidden = SCAN.busy || !SCAN.res?.cameras || usable.length < 2;
  const all = usable.length > 0 && usable.every((c) => SCAN.sel.has(c.address));
  $('#scan-all').textContent = all ? 'Tout désélectionner' : `Tout sélectionner (${nf(usable.length)})`;
  $('#scan-all').disabled = CAMB.running;
  $('#scan-count').textContent = n ? `${nf(n)} cochée${n > 1 ? 's' : ''}` : '';
  if (n === 1) f.host.value = [...SCAN.sel][0];
  $('#cam-host-l').hidden = multi; f.host.required = !multi;
  $('#cam-name-l').hidden = multi;
  $('#cam-batch').hidden = !multi;
  $('#cam-batch-n').textContent = `${nf(n)} caméras cochées`;
  const btn = $('.btn-primary', f);
  if (!CAMB.running && !btn.dataset.busy) btn.textContent = multi ? `Ajouter les ${nf(n)} caméras` : 'Détecter et ajouter';
  btn.disabled = CAMB.running || Boolean(btn.dataset.busy);
  $('#cam-cancel').textContent = CAMB.running ? (CAMB.stop ? 'Arrêt après les caméras en cours…' : 'Arrêter') : CAMB.items.size ? 'Fermer' : 'Annuler';
  $('#cam-cancel').disabled = CAMB.running && CAMB.stop;
}
function toggleScan(i, on) {
  const c = SCAN.res?.cameras?.[i], f = $('#m-cam');
  if (!c || !scanUsable(c) || CAMB.running) return;
  if (on) SCAN.sel.add(c.address); else SCAN.sel.delete(c.address);
  if (SCAN.sel.size === 1) {
    const only = SCAN.res.cameras.find((x) => x.address === [...SCAN.sel][0]);
    f.name.placeholder = only?.model ? `ex. ${camTitle(only)}` : 'ex. Entrée principale';
  } else if (!SCAN.sel.size && f.host.value.trim() === c.address) f.host.value = '';
  paintScan();
}
async function runScan() {
  if (SCAN.busy || CAMB.running) return;
  SCAN.busy = true; SCAN.res = null; CAMB.items.clear(); paintScan();
  try {
    SCAN.res = await post('/cameras/discover', SCAN.netsDirty ? { networks: $('#scan-nets').value.trim() } : {});
    SCAN.netsDirty = false;
    $('#scan-nets').value = SCAN.res.savedNetworks || '';
    // D'abord les caméras qu'on peut ajouter, puis celles à régler (autre réseau, non activée), enfin celles déjà ajoutées
    const rank = (c) => (c.known ? 2 : c.onLan && c.activated !== false ? 0 : 1);
    SCAN.res.cameras.sort((x, y) => rank(x) - rank(y));
    const still = new Set(SCAN.res.cameras.filter(scanUsable).map((c) => c.address));
    for (const a of [...SCAN.sel]) if (!still.has(a)) SCAN.sel.delete(a);
  } catch (err) { SCAN.res = { error: err.message }; }
  finally { SCAN.busy = false; paintScan(); }
}
$('#scan-btn').addEventListener('click', runScan);
$('#scan-nets').addEventListener('input', () => { SCAN.netsDirty = true; });
// Entrée dans ce champ lance la recherche (et non l'ajout de la caméra)
$('#scan-nets').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runScan(); } });
$('#scan-all').addEventListener('click', () => {
  const usable = SCAN.res?.cameras?.filter(scanUsable) || [];
  const all = usable.every((c) => SCAN.sel.has(c.address));
  SCAN.sel = new Set(all ? [] : usable.map((c) => c.address));
  if (all) $('#m-cam').host.value = '';
  paintScan();
});
$('#scan-list').addEventListener('change', (e) => { const ck = e.target.closest('[data-scan-sel]'); if (ck) toggleScan(Number(ck.dataset.scanSel), ck.checked); });
// Un clic n'importe où sur la ligne coche ou décoche la caméra
$('#scan-list').addEventListener('click', (e) => {
  if (e.target.closest('a, .scan-ck')) return;
  const box = $('[data-scan-sel]', e.target.closest('.scan-it') || document.createElement('div'));
  if (box && !box.disabled) { box.checked = !box.checked; toggleScan(Number(box.dataset.scanSel), box.checked); }
});
$('#m-cam').host.addEventListener('input', (e) => { if (SCAN.sel.size === 1 && e.target.value.trim() !== [...SCAN.sel][0]) { SCAN.sel.clear(); paintScan(); } });

// Ajout groupé. Pour ne bloquer aucun compte (Hikvision : 30 min après quelques mots de passe erronés), les identifiants
// sont d'abord essayés sur une seule caméra à la fois ; au premier refus, rien d'autre n'est essayé. Une fois acceptés
// par une caméra, les suivantes sont ajoutées trois à la fois (au plus un refus par caméra, comme un ajout seul).
async function runCamBatch(f) {
  // Celles qui ont refusé le mot de passe depuis peu passent en dernier : le premier essai se fait sur une autre
  const cams = SCAN.res.cameras.filter((c) => SCAN.sel.has(c.address) && scanUsable(c))
    .sort((x, y) => Number(Boolean(x.refusedAt)) - Number(Boolean(y.refusedAt)));
  if (!cams.length) return;
  const common = { username: f.username.value.trim() || 'admin', password: f.password.value, room: f.room.value.trim(), batch: true, ...lsBody(f) };
  const taken = new Set(S.cameras.map((c) => c.name));
  const nameFor = (c) => {
    const p = String(c.ip || c.address).split(':')[0].split('.');
    let n = p.length === 4 ? `Caméra ${p[3]}` : 'Caméra';
    if (taken.has(n) && p.length === 4) n = `Caméra ${p[2]}.${p[3]}`;
    for (let k = 2, base = n; taken.has(n); k++) n = `${base} (${k})`;
    taken.add(n); return n;
  };
  CAMB.running = true; CAMB.stop = false;
  CAMB.items = new Map(cams.map((c) => [c.address, { state: 'wait' }]));
  $('.form-err', f).hidden = true;
  const set = (c, state, text) => { CAMB.items.set(c.address, { state, text }); paintScan(); paintCamProg(cams.length); };
  let confirmed = false, refusedBy = null;
  const addOne = async (c) => {
    set(c, 'run');
    const name = nameFor(c);
    try {
      const cam = await post('/cameras', { ...common, host: c.address, name });
      confirmed = true; c.known = { id: cam.id, name: cam.name }; SCAN.sel.delete(c.address);
      set(c, 'ok', `Ajoutée : ${cam.name} · ${cam.method === 'onvif' ? 'ONVIF' : 'RTSP'} · ${cam.streams.length} flux`);
      return 'ok';
    } catch (err) {
      taken.delete(name); // nom rendu disponible pour la caméra suivante
      if (err.status === 401) CAMB.stop = true; // session expirée : la page part vers la connexion
      if (err.reason === 'duplicate') { c.known = { name: '' }; SCAN.sel.delete(c.address); set(c, 'skip', err.message); return 'dup'; }
      if (err.reason === 'auth') c.refusedAt = Date.now();
      set(c, 'fail', err.message);
      return err.reason === 'auth' ? 'auth' : 'fail';
    }
  };
  const queue = [...cams];
  while (queue.length && !confirmed && !CAMB.stop) {
    const c = queue.shift();
    if ((await addOne(c)) === 'auth') { refusedBy = c; break; }
  }
  if (confirmed) await Promise.all([0, 1, 2].map(async () => { while (queue.length && !CAMB.stop) await addOne(queue.shift()); }));
  for (const c of queue) {
    CAMB.items.set(c.address, { state: 'skip', text: refusedBy ? `Non essayée : identifiants refusés par ${refusedBy.address}, aucune autre caméra contactée` : 'Non essayée : ajout arrêté' });
  }
  CAMB.running = false; CAMB.stop = false;
  const count = (s) => [...CAMB.items.values()].filter((x) => x.state === s).length;
  const ok = count('ok'), fail = count('fail'), skip = [...CAMB.items.values()].filter((x) => x.state === 'skip' && !/déjà/i.test(x.text)).length;
  paintScan(); paintCamProg(cams.length, true);
  if (ok) await refresh(true);
  if (ok && !fail && !skip) {
    closeModal(); f.reset(); SCAN.res = null; CAMB.items.clear();
    toast(`${nf(ok)} caméra${ok > 1 ? 's' : ''} ajoutée${ok > 1 ? 's' : ''}. Renommez-les avec « Modifier ».`);
    location.hash = 'cameras';
  } else if (ok) toast(`${nf(ok)} caméra${ok > 1 ? 's' : ''} ajoutée${ok > 1 ? 's' : ''} sur ${nf(cams.length)}`);
}
function paintCamProg(total, done = false) {
  const p = $('#cam-prog'), v = [...CAMB.items.values()], c = (s) => v.filter((x) => x.state === s).length;
  const ok = c('ok'), fail = c('fail'), skip = c('skip'), dupl = v.filter((x) => x.state === 'skip' && /déjà/i.test(x.text || '')).length;
  const parts = [`${nf(ok)} ajoutée${ok > 1 ? 's' : ''}`, fail && `${nf(fail)} en échec`, skip - dupl && `${nf(skip - dupl)} non essayée${skip - dupl > 1 ? 's' : ''}`, dupl && `${nf(dupl)} déjà enregistrée${dupl > 1 ? 's' : ''}`].filter(Boolean);
  p.hidden = false;
  p.classList.toggle('warn', done && (fail > 0 || skip - dupl > 0));
  p.textContent = done
    ? `${parts.join(' · ')}.${fail || skip - dupl ? ' Les caméras non ajoutées restent cochées : corrigez le mot de passe ou la caméra, puis relancez.' : ''}`
    : `Ajout en cours : ${nf(ok + fail + skip)} sur ${nf(total)} · ${parts.join(' · ')}`;
}

$('#m-cam').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, btn = $('.btn-primary', f), er = $('.form-err', f);
  if (CAMB.running) return;
  if (SCAN.sel.size > 1) { await runCamBatch(f); return; }
  btn.disabled = true; btn.dataset.busy = '1'; btn.textContent = 'Recherche de la caméra…'; er.hidden = true;
  try {
    const c = await post('/cameras', Object.fromEntries(new FormData(f)));
    closeModal(); f.reset(); SCAN.res = null; SCAN.sel.clear(); CAMB.items.clear();
    toast(`Caméra ${c.name} ajoutée · ${c.method === 'onvif' ? 'ONVIF' : 'RTSP'} · ${c.streams.length} flux`);
    await refresh(true);
    location.hash = 'cameras';
  } catch (err) { er.textContent = err.message; er.hidden = false; }
  finally { delete btn.dataset.busy; paintCamForm(); }
});
// Renommer une caméra, changer son emplacement
function openCamEdit(id) {
  const c = S.cameras.find((x) => x.id === id); if (!c) return;
  const f = $('#m-camedit'); f.reset();
  f.name.value = c.name; f.room.value = c.room || '';
  f.site.dataset.value = lsOf(c);
  $('#m-camedit-sub').textContent = [c.host, camLabel(c)].filter(Boolean).join(' · ');
  openModal('camedit'); S.camFor = id;
}
$('#m-camedit').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, id = S.camFor;
  submitIn(f, 'Enregistrement…', async () => {
    const c = await post(`/cameras/${enc(id)}/settings`, { name: f.name.value.trim(), room: f.room.value.trim(), ...lsBody(f) });
    closeModal(); toast(`${c.name} : fiche enregistrée`); await refresh(true);
  });
});

// État de la liaison d'un module raccordé par Internet, en toutes lettres
function linkState(d) {
  const l = d.link || {}, at = l.since ? hhmm(l.since) : '';
  if (l.state === 'connected') return `connecté${at ? ` depuis ${at}` : ''}`;
  if (l.state === 'disconnected') return `liaison coupée${at ? ` depuis ${at}` : ''}`;
  return 'en attente de raccordement';
}
const linkText = (d) => `par Internet, ${linkState(d)}`;
// Bouton à double clic (data-confirm) remis dans son état de départ
function disarm(btn) {
  if (!btn.dataset.armed) return;
  btn.removeAttribute('data-armed'); btn.innerHTML = btn.dataset.label; btn.classList.remove('armed');
}
// Fenêtre « Ajouter un module » : sur le réseau de la passerelle (recherche, adresse IP) ou par Internet
function addVia(via) {
  const f = $('#m-add'), net = via === 'internet';
  f.dataset.via = via;
  $$('[data-add-via]', f).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.addVia === via)));
  $$('[data-via]', f).forEach((el) => { el.hidden = el.dataset.via !== via; });
  const scan = $(':scope > .scan', f); if (scan) scan.hidden = net;
  f.host.required = !net;
  $('#add-go').textContent = net ? "Créer l'équipement" : 'Tester et ajouter';
}
// Code et adresse de raccordement, montrés une seule fois (création ou nouvelle adresse) ; r : { linkCode, linkUrl, linkCa }
function showLinkUrl(name, r) {
  $('#m-link-sub').textContent = name;
  $('#m-link-code').value = r.linkCode || '';
  $('#m-link-url').value = r.linkUrl || '';
  $('#m-link-copy').textContent = "Copier l'adresse";
  $('#m-link-code-copy').textContent = 'Copier le code';
  $('#m-link-ca').hidden = !r.linkCa;
  $('#m-link-local').hidden = !r.linkLocal;
  $('#m-link-how').textContent = r.linkCa
    ? "Dans l'interface web du module : déposez l'autorité de la passerelle (fichier ci-dessous), puis, au réglage du WebSocket sortant, activez-le, écrivez cette adresse et choisissez la vérification par l'autorité déposée (user_ca.pem)."
    : "Dans l'interface web du module, au réglage du WebSocket sortant : activez-le, écrivez cette adresse et choisissez la vérification par les autorités intégrées au module (ca.pem).";
  $('details', $('#m-link')).open = false;
  openModal('link');
}
$('#m-add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, btn = $('.btn-primary', f), er = $('.form-err', f), net = f.dataset.via === 'internet', label = btn.textContent;
  btn.disabled = true; btn.textContent = net ? 'Création…' : 'Connexion au module…'; er.hidden = true;
  try {
    const fd = Object.fromEntries(new FormData(f));
    const body = net ? { name: fd.name, type: fd.type, building: fd.building, room: fd.room, site: fd.site, internet: true } : fd;
    const d = await post('/devices', body);
    if (net) { f.reset(); addVia(HOSTED ? 'internet' : 'lan'); showLinkUrl(d.name, d); await refresh(true); return; }
    const n = d.added?.length || 1;
    closeModal(); f.reset();
    toast(n > 1 ? `${d.modelLabel || 'Module'} : ${n} relais ajoutés, un équipement par relais. Renommez-les avec « Modifier ».`
      : `${d.name} ajouté (${d.modelLabel || 'module'}${d.relay === false ? ', mesure seule' : ''})`);
    await refresh(true);
  } catch (err) { er.textContent = err.message; er.hidden = false; }
  finally { btn.disabled = false; if (btn.textContent === 'Création…' || btn.textContent === 'Connexion au module…') btn.textContent = label; }
});

$('#m-timer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, id = S.timerFor, er = $('.form-err', f);
  const when = f.when.value;
  try {
    if (when === 'daily') {
      await post(`/devices/${enc(id)}/settings`, { autoOffAt: f.at.value });
      toast(`Arrêt quotidien programmé à ${f.at.value}`);
    } else {
      await post(`/devices/${enc(id)}/timer`, { minutes: Number(when) });
      toast(`Arrêt programmé dans ${dur(Number(when))}`);
    }
    closeModal(); await refresh();
  } catch (err) { er.textContent = err.message === "L'équipement est déjà éteint" ? "L'équipement est éteint : allumez-le d'abord, ou choisissez un arrêt quotidien." : err.message; er.hidden = false; }
});
$('#m-timer-clear').addEventListener('click', async () => {
  const id = S.timerFor, d = S.devices.find((x) => x.id === id);
  try {
    if (d.status?.timerEndsAt > Date.now() && d.status?.output) await post(`/devices/${enc(id)}/timer`, { minutes: 0 });
    if (d.autoOffAt && can('manage')) await post(`/devices/${enc(id)}/settings`, { autoOffAt: null });
    toast('Arrêts programmés supprimés'); closeModal(); await refresh();
  } catch (err) { toast(err.message); }
});


function openTimer(id) {
  const d = S.devices.find((x) => x.id === id); if (!d) return;
  S.timerFor = id;
  const f = $('#m-timer'); f.reset();
  f.at.value = d.autoOffAt || S.cfg.occupancy.end;
  $('#m-timer-sub').textContent = `${d.name} · ${d.status?.output ? 'en marche' : 'arrêté'}`;
  const cur = [];
  if (d.status?.timerEndsAt > Date.now()) cur.push(`arrêt prévu à ${hhmm(d.status.timerEndsAt)}`);
  if (d.autoOffAt) cur.push(`arrêt quotidien à ${d.autoOffAt}`);
  $('#m-timer-current').textContent = cur.length ? `En place : ${cur.join(' et ')}.` : "Aucun arrêt programmé pour l'instant.";
  $('#m-timer-clear').hidden = !(d.status?.timerEndsAt > Date.now() || (d.autoOffAt && can('manage')));
  openModal('timer');
}


// ---------- Commandes de l'alarme (code de la centrale) ----------
let codeRun = null;
function askCode(title, desc, ok, run) {
  codeRun = run;
  const f = $('#m-code'); f.reset();
  $('#m-code-t').textContent = title; $('#m-code-d').textContent = desc; $('#m-code-ok').textContent = ok;
  openModal('code');
}
const alarmCmd = (id, body) => post(`/alarms/${enc(id)}/command`, body);

function onAlarmCommand(b) {
  const a = S.alarms.find((x) => x.id === b.dataset.al); if (!a) return;
  const cmd = b.dataset.alarmCmd, all = b.dataset.sub === 'all';
  const s = all ? null : a.subsystems.find((x) => String(x.id) === b.dataset.sub);
  if (!all && !s) return;
  const target = all ? 'toutes les partitions' : s.name, subsystem = all ? 'all' : s.id;
  if (cmd === 'disarm') {
    askCode(`Désarmer · ${target}`, `${a.name}. ${s && s.alarm ? "L'alarme et la sirène s'arrêteront. " : ''}Entrez le code de commande de cette centrale.`, 'Désarmer',
      async (code) => { await alarmCmd(a.id, { action: 'disarm', subsystem, code }); toast(`${a.name} · ${target} : désarmée`); });
    return;
  }
  const mode = cmd === 'stay' ? 'stay' : 'away';
  const zs = a.zones.filter((z) => (all || inPart(z, s)) && !z.bypassed && (z.status === 'trigger' || z.open || z.fault) && !(mode === 'stay' && z.stayAway));
  const warn = zs.length ? ` Attention : ${zs.length} ${plural(zs.length, 'zone')} ouverte${zs.length > 1 ? 's' : ''} ou en défaut (${zs.map((z) => z.name).join(', ')}) : la centrale peut refuser l'armement. Fermez-les ou contournez-les.` : '';
  const desc = mode === 'stay'
    ? `${a.name}. Armement partiel (présence sur place) : les zones « ignorée en partiel » restent désactivées.${warn}`
    : `${a.name}. La temporisation de sortie démarre dès la validation.${warn}`;
  askCode(`Armer ${mode === 'stay' ? 'partiellement' : 'totalement'} · ${target}`, desc, 'Armer', async (code) => {
    try { await alarmCmd(a.id, { action: 'arm', subsystem, mode, code }); }
    catch (e) { throw new Error(/refusé l'armement/.test(e.message) ? `${e.message}. Une zone ouverte ou en défaut peut empêcher l'armement : fermez-la ou contournez-la.` : e.message); }
    toast(`${a.name} · ${target} : armement en cours (temporisation de sortie)`);
  });
}

function onAlarmBypass(b) {
  const a = S.alarms.find((x) => x.id === b.dataset.al); if (!a) return;
  const z = a.zones.find((x) => String(x.id) === b.dataset.alarmBypass); if (!z) return;
  const on = b.dataset.on === 'true';
  askCode(`${on ? 'Contourner' : 'Rétablir'} la zone · ${z.name}`,
    on ? `${a.name}. La zone sera ignorée par l'alarme jusqu'à son rétablissement (détecteur en panne, fenêtre laissée ouverte…).` : `${a.name}. La zone sera de nouveau surveillée.`,
    on ? 'Contourner' : 'Rétablir',
    async (code) => { await alarmCmd(a.id, { action: 'bypass', zone: z.id, bypass: on, code }); toast(`Zone ${z.name} ${on ? 'contournée' : 'rétablie'}`); });
}

function onAlarmRemove(b) {
  const a = S.alarms.find((x) => x.id === b.dataset.alarmRemove); if (!a) return;
  askCode(`Retirer la centrale · ${a.name}`, 'La centrale continue de fonctionner normalement : la plateforme cesse seulement de la suivre et de la commander.', 'Retirer',
    async (code) => { await api(`/alarms/${enc(a.id)}`, { method: 'DELETE', body: JSON.stringify({ code }) }); toast(`Centrale ${a.name} retirée`); });
}

$('#m-code').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, btn = $('.btn-primary', f), er = $('.form-err', f), label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Envoi à la centrale…'; er.hidden = true;
  try {
    await codeRun(f.code.value);
    closeModal(); f.reset();
    await refresh(true);
  } catch (err) { er.textContent = err.message; er.hidden = false; f.code.select(); }
  finally { btn.disabled = false; btn.textContent = label; }
});

$('#m-alarm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, btn = $('.btn-primary', f), er = $('.form-err', f);
  const data = Object.fromEntries(new FormData(f));
  if (data.code !== data.code2) { er.textContent = 'Les deux codes ne sont pas identiques'; er.hidden = false; return; }
  delete data.code2;
  btn.disabled = true; btn.textContent = 'Connexion à la centrale…'; er.hidden = true;
  try {
    const a = await post('/alarms', data);
    closeModal(); f.reset();
    const zn = a.zones.length;
    toast(`Centrale ${a.name} ajoutée · ${a.subsystems.length} ${plural(a.subsystems.length, 'partition')}, ${zn} ${plural(zn, 'zone')}`);
    await refresh(true);
    location.hash = 'alarm';
  } catch (err) { er.textContent = err.message; er.hidden = false; }
  finally { btn.disabled = false; btn.textContent = 'Connecter et ajouter'; }
});


// ---------- Envoi des alertes (Telegram, e-mail) ----------
const NTF = { v: null, key: '', chats: null, chatsBusy: false, chatsErr: '', edit: null, pick: null };
const NTF_LEVEL = { critical: 'urgentes seulement', warning: 'urgentes et avertissements', info: 'toutes les alertes' };
const ntfWhen = (ts) => {
  const d = new Date(ts), t = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `aujourd'hui à ${t}` : `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${t}`;
};
async function loadNotif(fillForms = false) {
  try { NTF.v = await api('/notifications'); } catch (err) { if (fillForms) toast(err.message); return; }
  renderNotif(fillForms);
}
function ntfRow(r) {
  const mods = r.modules.length ? r.modules.map((m) => NTF.v.modules[m]).join(', ') : 'tous les modules';
  const how = r.channel === 'telegram' ? 'Telegram' : `E-mail · ${r.to}`;
  const st = r.lastError && (!r.lastOk || r.lastErrorAt > r.lastOk)
    ? ['warn', `Échec ${ntfWhen(r.lastErrorAt)} : ${r.lastError}${r.queued ? ` · ${r.queued} ${plural(r.queued, 'message')} en attente, nouvel essai automatique` : ''}`]
    : r.lastOk ? ['ok', `Dernier envoi réussi ${ntfWhen(r.lastOk)}`] : ['info', "Aucun envoi pour l'instant : faites un essai."];
  return `<div class="ntf-it${r.enabled ? '' : ' off'}">
    <span class="dev-ic">${ic(r.channel === 'telegram' ? 'send' : 'mail')}</span>
    <div class="grow">
      <div class="dev-n">${esc(r.name)}${r.enabled ? '' : '<span class="tag">suspendu</span>'}</div>
      <div class="dev-m">${esc(how)} · ${esc(NTF_LEVEL[r.level])} · ${esc(mods)}${r.report ? ' · bilan mensuel' : ''}${r.backup ? ' · sauvegardes' : ''}${r.sites ? ' · autres sites' : ''}${r.localSites?.length ? ` · ${esc(r.localSites.map((x) => lsSite(x).name).join(', '))}` : ''}</div>
      <div class="dev-note ${st[0] === 'info' ? '' : st[0]}">${ic(st[0])}<span>${esc(st[1])}</span></div>
    </div>
    <div class="ntf-a">
      <button type="button" class="btn-ghost sm" data-ntf-test="${esc(r.id)}">Essai</button>
      <button type="button" class="btn-ghost sm" data-ntf-edit="${esc(r.id)}">${ic('edit')}Modifier</button>
      <button type="button" class="btn-ghost sm" data-ntf-toggle="${esc(r.id)}">${r.enabled ? 'Suspendre' : 'Reprendre'}</button>
      <button type="button" class="btn-ghost sm btn-danger" data-ntf-del="${esc(r.id)}" data-confirm="Confirmer le retrait">Retirer</button>
    </div>
  </div>`;
}
function renderNotif(fillForms = false) {
  const v = NTF.v; if (!v) return;
  $('#ntf-enabled').setAttribute('aria-checked', String(v.enabled));
  $('#ntf-tg-state').innerHTML = v.telegram.configured
    ? `<span class="ok-t">${ic('ok')}Bot connecté : <b>${esc(v.telegram.botName || '')}</b> ${esc(v.telegram.bot || '')}</span>` : 'Aucun bot connecté.';
  $('#ntf-tg-remove').hidden = !v.telegram.configured;
  $('#ntf-telegram .btn-primary').textContent = v.telegram.configured ? 'Changer de bot' : 'Connecter le bot';
  $('#ntf-mail-state').innerHTML = v.email.configured
    ? `<span class="ok-t">${ic('ok')}Envoi par <b>${esc(v.email.host)}</b>, expéditeur ${esc(v.email.fromAddress)}</span>` : "Aucun serveur d'envoi renseigné.";
  $('#ntf-mail-remove').hidden = !v.email.configured;
  if (fillForms) {
    const f = $('#ntf-email'), m = v.email;
    f.host.value = m.host; f.secure.value = m.secure; f.port.value = m.port || ''; f.username.value = m.username;
    f.password.value = ''; f.password.placeholder = m.hasPassword ? '•••••••• (inchangé si vide)' : '';
    f.fromAddress.value = m.fromAddress; f.fromName.value = m.fromName === 'Yaxaanaal' ? '' : m.fromName;
    f.port.placeholder = { tls: '465', starttls: '587', none: '25' }[f.secure.value];
  }
  const key = JSON.stringify(v.recipients);
  if (key === NTF.key && !fillForms) return; // pas de nouveau rendu : les boutons « Confirmer le retrait » restent armés
  NTF.key = key;
  $('#ntf-list').innerHTML = v.recipients.length ? v.recipients.map(ntfRow).join('')
    : `<p class="muted small">Aucun destinataire. ${v.telegram.configured || v.email.configured ? 'Ajoutez-en un avec « Ajouter un destinataire ».' : 'Connectez d\'abord un bot Telegram ou un serveur d\'e-mail ci-dessous, puis ajoutez un destinataire.'}</p>`;
}
// Fenêtre « Ajouter un destinataire » / « Modifier le destinataire »
function openNotif(id) {
  const v = NTF.v; if (!v) return;
  const r = id ? v.recipients.find((x) => x.id === id) : null;
  const f = $('#m-notif'); f.reset();
  NTF.edit = r ? r.id : null; NTF.pick = null;
  $('#m-notif-t').textContent = r ? 'Modifier le destinataire' : 'Ajouter un destinataire';
  $('.btn-primary', f).textContent = r ? 'Enregistrer' : 'Ajouter';
  const ch = r ? r.channel : v.telegram.configured || !v.email.configured ? 'telegram' : 'email';
  f.channel.value = ch;
  $$('input[name=channel]', f).forEach((x) => (x.disabled = Boolean(r)));
  f.name.value = r ? r.name : '';
  f.level.value = r ? r.level : 'warning';
  f.report.checked = Boolean(r?.report);
  f.backup.checked = Boolean(r?.backup);
  f.sites.checked = Boolean(r?.sites);
  $('#ntf-sites-l').hidden = !(ST.v?.mode === 'console' || r?.sites);
  f.to.value = r && r.channel === 'email' ? r.to : '';
  f.to.readOnly = Boolean(r);
  $('#notif-mods').innerHTML = '<legend>Modules</legend>' + Object.entries(v.modules).map(([k, label]) =>
    `<label><input type="checkbox" name="mod" value="${k}"${!r || !r.modules.length || r.modules.includes(k) ? ' checked' : ''}> ${esc(label)}</label>`).join('');
  paintNotifChannel();
  openModal('notif');
  if (!r && ch === 'telegram' && v.telegram.configured) loadChats();
}
function paintNotifChannel() {
  const f = $('#m-notif'), tg = f.channel.value === 'telegram', editing = Boolean(NTF.edit);
  $('#notif-tg').hidden = !tg || editing;
  $('#notif-mail').hidden = tg;
  f.to.required = !tg && !editing;
  if (tg && !editing) paintChats();
}
async function loadChats() {
  if (NTF.chatsBusy) return;
  NTF.chatsBusy = true; NTF.chatsErr = ''; paintChats();
  try { NTF.chats = (await post('/notifications/telegram/chats')).chats; } catch (err) { NTF.chats = null; NTF.chatsErr = err.message; }
  finally { NTF.chatsBusy = false; paintChats(); }
}
function paintChats() {
  const st = $('#notif-chats-st'), list = $('#notif-chats'), btn = $('#notif-chats-btn'), v = NTF.v;
  btn.disabled = NTF.chatsBusy || !v.telegram.configured;
  if (!v.telegram.configured) { st.textContent = "Aucun bot connecté : connectez-le d'abord dans la partie Telegram de cette page."; list.innerHTML = ''; return; }
  if (NTF.chatsBusy) { st.textContent = 'Recherche des conversations du bot…'; list.innerHTML = ''; return; }
  if (NTF.chatsErr) { st.textContent = NTF.chatsErr; list.innerHTML = ''; return; }
  const chats = NTF.chats || [];
  st.textContent = chats.length
    ? `Choisissez la personne ou le groupe. Absent de la liste ? Écrivez /start à ${v.telegram.bot || 'au bot'} (ou ajoutez-le au groupe), puis « Rechercher de nouveau ».`
    : `Personne n'a encore écrit au bot. Dans Telegram, écrivez /start à ${v.telegram.bot || 'au bot'}, ou ajoutez-le à un groupe, puis « Rechercher de nouveau ».`;
  const taken = new Set(v.recipients.filter((r) => r.channel === 'telegram').map((r) => r.to));
  list.innerHTML = chats.map((c, i) => {
    const used = taken.has(c.id), sel = NTF.pick?.id === c.id;
    return `<label class="scan-it${used ? ' off' : ''}${sel ? ' sel' : ''}">
      <span class="dev-ic">${ic(c.type === 'personne' ? 'user' : 'users')}</span>
      <span class="grow"><span class="dev-n">${esc(c.name)}</span><span class="dev-m">${esc(c.type)}${c.username ? ` · @${esc(c.username)}` : ''}${used ? ' · déjà destinataire' : ''}</span></span>
      <span class="scan-ck"><input type="radio" name="chat" value="${i}"${sel ? ' checked' : ''}${used ? ' disabled' : ''} aria-label="${esc(c.name)}"></span>
    </label>`;
  }).join('');
}
$('#notif-chats-btn').addEventListener('click', loadChats);
$('#notif-chats').addEventListener('change', (e) => {
  const c = NTF.chats?.[Number(e.target.value)]; if (!c) return;
  NTF.pick = c;
  const f = $('#m-notif');
  if (!f.name.value.trim() || f.name.dataset.auto === '1') { f.name.value = c.name; f.name.dataset.auto = '1'; }
  paintChats();
});
$('#m-notif').name.addEventListener('input', (e) => { e.target.dataset.auto = ''; });
$('#notif-ch').addEventListener('change', () => { paintNotifChannel(); if ($('#m-notif').channel.value === 'telegram' && !NTF.chats && NTF.v.telegram.configured) loadChats(); });
$('#m-notif').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Enregistrement…', async () => {
    const modules = $$('input[name=mod]:checked', f).map((x) => x.value);
    if (!modules.length) throw new Error('Cochez au moins un module');
    const body = { name: f.name.value.trim(), level: f.level.value, modules, report: f.report.checked, backup: f.backup.checked, sites: f.sites.checked };
    if (NTF.edit) {
      NTF.v = await post(`/notifications/recipients/${enc(NTF.edit)}`, body);
    } else {
      body.channel = f.channel.value;
      if (body.channel === 'telegram') {
        if (!NTF.pick) throw new Error("Choisissez une conversation dans la liste (elle apparaît après un message au bot)");
        body.to = NTF.pick.id; body.name = body.name || NTF.pick.name;
      } else body.to = f.to.value.trim();
      NTF.v = await post('/notifications/recipients', body);
    }
    closeModal(); NTF.key = ''; renderNotif();
    toast(NTF.edit ? 'Destinataire enregistré' : 'Destinataire ajouté : envoyez-lui un essai pour vérifier.');
  });
});
$('#ntf-enabled').addEventListener('click', async (e) => {
  const sw = e.currentTarget, on = sw.getAttribute('aria-checked') !== 'true';
  sw.disabled = true;
  try { NTF.v = await post('/notifications', { enabled: on }); renderNotif(); toast(on ? 'Envoi des alertes activé' : 'Envoi des alertes désactivé : aucune alerte ne part plus'); }
  catch (err) { toast(err.message); } finally { sw.disabled = false; }
});
$('#ntf-telegram').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Connexion à Telegram…', async () => {
    const token = f.token.value.trim();
    if (!token) throw new Error('Collez le jeton donné par @BotFather');
    NTF.v = await post('/notifications/telegram', { token });
    f.reset(); NTF.chats = null; renderNotif();
    toast(`Bot connecté : ${NTF.v.telegram.bot || NTF.v.telegram.botName}`);
  });
});
$('#ntf-email').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Enregistrement…', async () => {
    const body = { host: f.host.value.trim(), secure: f.secure.value, port: f.port.value.trim(), username: f.username.value.trim(),
      fromAddress: f.fromAddress.value.trim(), fromName: f.fromName.value.trim() };
    if (!body.host) throw new Error("Nom du serveur d'envoi requis (ex. smtp.gmail.com)");
    if (f.password.value) body.password = f.password.value;
    NTF.v = await post('/notifications/email', body);
    renderNotif(true);
    toast("Serveur d'envoi enregistré : ajoutez un destinataire e-mail et envoyez-lui un essai.");
  });
});
$('#ntf-email').secure.addEventListener('change', (e) => { $('#ntf-email').port.placeholder = { tls: '465', starttls: '587', none: '25' }[e.target.value]; });
async function onNotifClick(t) {
  const te = t.closest('[data-ntf-test]');
  if (te) {
    te.disabled = true; te.textContent = 'Envoi…';
    try { NTF.v = await post(`/notifications/recipients/${enc(te.dataset.ntfTest)}/test`); toast('Message d\'essai envoyé : vérifiez sa réception.'); }
    catch (err) { toast(err.message); await loadNotif(); }
    NTF.key = ''; renderNotif();
    return true;
  }
  const ed = t.closest('[data-ntf-edit]'); if (ed) { openNotif(ed.dataset.ntfEdit); return true; }
  const tg = t.closest('[data-ntf-toggle]');
  if (tg) {
    const r = NTF.v?.recipients.find((x) => x.id === tg.dataset.ntfToggle); if (!r) return true;
    tg.disabled = true;
    try { NTF.v = await post(`/notifications/recipients/${enc(r.id)}`, { enabled: !r.enabled }); NTF.key = ''; renderNotif(); toast(r.enabled ? `${r.name} : envoi suspendu` : `${r.name} : envoi repris`); }
    catch (err) { toast(err.message); tg.disabled = false; }
    return true;
  }
  const de = t.closest('[data-ntf-del]');
  if (de) {
    const r = NTF.v?.recipients.find((x) => x.id === de.dataset.ntfDel); if (!r || !accArmed(de)) return true;
    try { NTF.v = await del(`/notifications/recipients/${enc(r.id)}`); NTF.key = ''; renderNotif(); toast(`${r.name} ne recevra plus les alertes`); } catch (err) { toast(err.message); }
    return true;
  }
  const rm = t.closest('#ntf-tg-remove, #ntf-mail-remove');
  if (rm) {
    if (!accArmed(rm)) return true;
    try {
      NTF.v = rm.id === 'ntf-tg-remove' ? await post('/notifications/telegram', { token: '' }) : await post('/notifications/email', { host: '' });
      NTF.key = ''; renderNotif(true); toast(rm.id === 'ntf-tg-remove' ? 'Bot Telegram retiré' : "Serveur d'envoi retiré");
    } catch (err) { toast(err.message); }
    return true;
  }
  return false;
}

// ---------- Accès à distance et HTTPS (administrateur, Paramètres du site) ----------
async function loadHttps() {
  try { renderHttps(await api('/https')); } catch (e) { if (e.status !== 401) $('#https-sub').textContent = e.message; }
}
function renderHttps(v) {
  S.https = v;
  const day = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  $('#https-sub').textContent = !v.enabled ? `HTTPS désactivé${v.error ? ` : ${v.error}` : ''}. La passerelle ne répond qu'en HTTP : à réserver au réseau local.`
    : !v.listening ? `HTTPS indisponible : ${v.error || 'port occupé'}.`
    : v.mode === 'custom' ? `HTTPS en service sur le port ${v.port}, avec le certificat fourni.`
    : `HTTPS en service sur le port ${v.port}. Chaque téléphone ou PC doit installer une fois le certificat de l'autorité locale de la passerelle, sinon le navigateur affiche une alerte de sécurité.`;
  $('#https-kv').innerHTML = !v.enabled ? '' : [
    ['Certificat valable jusqu\'au', day(v.validTo)],
    ...(v.ca ? [['Autorité locale', v.ca.name], ['Empreinte (SHA-256)', v.ca.fingerprint.split(':').slice(0, 8).join(':') + '…']] : []),
    ['Ce poste', v.secure ? 'connecté en HTTPS' : 'connecté en HTTP']
  ].map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('');
  $('#https-addr').innerHTML = (v.addresses || []).map((a) => `<li><code>${esc(a)}</code><button type="button" class="btn-link" data-copy-text="${esc(a)}">Copier</button></li>`).join('');
  $('#https-force').checked = Boolean(v.force); $('#https-force').disabled = !v.listening;
  $('#https-front').checked = Boolean(v.frontLogin);
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy-text]'); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copyText); toast('Adresse copiée'); } catch { toast(b.dataset.copyText); }
});
for (const [id, key] of [['#https-force', 'force'], ['#https-front', 'frontLogin']]) {
  $(id).addEventListener('change', async (e) => {
    const on = e.target.checked, er = $('#https-err');
    er.hidden = true; e.target.disabled = true;
    try {
      renderHttps(await post('/https', { [key]: on }));
      toast(key === 'force' ? (on ? 'HTTPS obligatoire sur le réseau local' : 'HTTP de nouveau permis sur le réseau local')
        : (on ? 'Connexion exigée pour la supervision' : 'Supervision libre sur le réseau local (connexion toujours exigée depuis l\'extérieur)'));
    } catch (err) { e.target.checked = !on; er.textContent = err.message; er.hidden = false; }
    finally { e.target.disabled = key === 'force' && !S.https?.listening; }
  });
}

// ---------- Démarrage ----------
(async () => {
  try { S.me = await api('/auth/me'); } catch { /* passerelle injoignable */ }
  if (!S.me?.user) { sessionLost(); return; }
  setRole(S.me.user);
  renderMe();
  S.cfg = { ...S.cfg, ...(await api('/config').catch(() => ({}))) };
  renderSite();
  if (stRemoteOnly()) { // compte limité à d'autres sites : rien de ce site-ci n'est chargé
    document.documentElement.dataset.scope = 'remote';
    go('sites');
    setInterval(() => { if (!document.hidden) loadSites(); }, 15000);
    return;
  }
  loadSites();
  setInterval(() => { if (!document.hidden && (!$('#page-sites').hidden || (ST.tick = (ST.tick || 0) + 1) % 2 === 0)) loadSites(); }, 15000);
  accInit();
  go(location.hash.slice(1) || 'overview');
  await refresh(true);
  setInterval(refresh, 5000);
  setInterval(alarmTick, 2000);
  setInterval(() => { if (!$('#page-accounts').hidden && !document.hidden) loadAccounts(); }, 15000);
  setInterval(() => { if (!$('#page-notifications').hidden && !document.hidden) loadNotif(); }, 15000);
  setInterval(() => { if (!$('#page-scenarios').hidden && !document.hidden) loadScn(); }, 15000);
  setInterval(() => { if (!$('#page-backup').hidden && !document.hidden) loadBk(); }, 30000);
  loadSavSummary();
  setInterval(() => { if (!document.hidden) { loadSavSummary(); if (!$('#page-reports').hidden) loadSav(); } }, 60000);
})();

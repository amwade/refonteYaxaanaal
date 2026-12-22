// Données et échanges de la supervision (repris de pages/app.js) : les composants ne font qu'afficher.
import { computed, nextTick, reactive, shallowReactive } from 'vue';
import { calDay, calOff, hhmm, kwh, nf, plural, hm, accResult } from '../commun/outils.js';
import { api, can, post, session, setRole, toast } from '../commun/session.js';
import { closeModal, openModal, fenetre } from '../commun/fenetres.js';
import { brancher } from '../commun/relais.js';
import { SNAP, camPaused, chargerImage } from '../commun/cameras.js';
import { dessinerPrincipale, dessinerAppareil, dessinerCapteur } from './graphiques.js';

export const BACK = '/admin/';
const stocke = (cle) => { try { return localStorage.getItem(cle); } catch { return null; } };
const stocker = (cle, v) => { try { localStorage.setItem(cle, v); } catch { /* navigation privée */ } };

// Valeurs remplacées en bloc (réponses de l'API) : réactivité de surface ; les choix modifiés en place sont réactifs
export const S = shallowReactive({
  cfg: { bucketMinutes: 5, tariffPerKwh: null, currency: 'FCFA', occupancy: { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] }, siteName: 'Site principal' },
  cfgLu: false, page: undefined, lu: false, built: false, gw: 'init', lastOk: null,
  devices: [], cameras: [], alerts: [], events: [], sensors: [], alarms: [], alarmesLues: false, meters: [], generator: null,
  all: { devices: [], sensors: [], cameras: [], alarms: [] },
  hist: {}, histHours: 0, senHist: {}, senRange: reactive({}), devRange: reactive({}), devMetric: reactive({}), openBld: reactive(new Set()),
  range: 24, series: 'total', energy: null, savings: null, credit: null, month: null, search: '', dismissed: reactive(new Set()), view: null, otherIds: new Set(),
  video: { installed: false, running: false, error: null }, videoLue: false, liveReady: false,
  camMode: stocke('yax.camMode') === 'snap' ? 'snap' : 'live',
  alertesOuvertes: false, seenAlerts: null, anomalies: 0,
  chartSub: 'Puissance moyenne par tranche de 5 min', chartVide: false, ct: reactive({}), senCt: reactive({}), senVide: reactive({})
});
export const acc = shallowReactive({ st: null, events: [], recent: undefined, filter: 'all', terminal: '', loading: false, rendu: false });
export const PW = shallowReactive({ v: null, site: null });

export const step = () => S.cfg.bucketMinutes * 60000;

// ---------- Sites de cette passerelle ----------
export const siteList = () => (S.cfg.sites?.length ? S.cfg.sites
  : [{ id: 'principal', name: S.cfg.siteName, main: true, calendar: S.cfg.calendar, tariffPerKwh: S.cfg.tariffPerKwh }]);
export const multiSite = () => siteList().length > 1;
export const curSite = () => siteList().find((x) => x.id === place.site) || siteList()[0];
export const siteOf = (x) => (siteList().some((st) => st.id === x?.site) ? x.site : siteList()[0].id);
export const onSite = (x) => !multiSite() || siteOf(x) === curSite().id;
export const siteCal = () => (curSite().main ? S.cfg.calendar : curSite().calendar);
export const siteTariff = () => (curSite().main ? S.cfg.tariffPerKwh : curSite().tariffPerKwh) ?? null;
export const siteQ = (path) => (multiSite() ? `${path}${path.includes('?') ? '&' : '?'}site=${encodeURIComponent(curSite().id)}` : path);

export function isOffHours(ts) {
  const c = calOff(ts, siteCal());
  if (c !== null) return c;
  const d = new Date(ts), o = S.cfg.occupancy;
  if (!o.days.includes(d.getDay())) return true;
  const m = d.getHours() * 60 + d.getMinutes();
  return m < hm(o.start) || m >= hm(o.end);
}
export { calDay };

// ---------- Bâtiments et pièces (choix gardé sur ce poste) ----------
const PLACE_KEY = 'yax.place';
export const NO_PLACE = '__sans__';
export const place = reactive((() => {
  const d = { site: '', building: '', room: '', group: 'none' };
  try { const v = JSON.parse(stocke(PLACE_KEY)); return v && typeof v === 'object' ? { ...d, ...v } : d; } catch { return d; }
})());
const savePlace = () => stocker(PLACE_KEY, JSON.stringify(place));
export const bOf = (d) => String(d.building || '').trim(), rOf = (d) => String(d.room || '').trim();
const same = (v, x) => (v === NO_PLACE ? !x : x === v);
export const inBuilding = (d) => !place.building || same(place.building, bOf(d));
export const placeOk = (d) => inBuilding(d) && (!place.room || same(place.room, rOf(d)));
export const places = () => [...S.devices, ...S.sensors]; // équipements et capteurs
export const uniqSorted = (xs) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
export const matches = (d) => placeOk(d) && (!S.search || `${d.name} ${bOf(d)} ${rOf(d)} ${d.typeLabel}`.toLowerCase().includes(S.search));

// Lieux choisis qui n'existent plus : retour à « tous »
export function assainirLieux() {
  const bs = uniqSorted(places().map(bOf)), noB = places().some((d) => !bOf(d));
  if (place.building && place.building !== NO_PLACE && !bs.includes(place.building)) place.building = '';
  if (place.building === NO_PLACE && !(noB && bs.length)) place.building = '';
  const inB = places().filter(inBuilding);
  const rs = uniqSorted(inB.map(rOf)), noR = inB.some((d) => !rOf(d));
  if (place.room && place.room !== NO_PLACE && !rs.includes(place.room)) place.room = '';
  if (place.room === NO_PLACE && !(noR && rs.length)) place.room = '';
  if (place.group === 'building' && !bs.length) place.group = 'none';
  if (!barreUtile() && (place.building || place.room || place.group !== 'none')) Object.assign(place, { building: '', room: '', group: 'none' });
}
export const barreUtile = () => uniqSorted(places().map(bOf)).length > 0 || uniqSorted(places().map(rOf)).length + (places().some((d) => !rOf(d)) ? 1 : 0) > 1;

export function placeChanged(rebuild) {
  savePlace();
  assainirLieux();
  if (rebuild) nextTick(() => { if (S.page === 'devices') S.devices.forEach((d) => dessinerAppareil(d.id)); });
}

export function siteChanged() {
  savePlace();
  PW.site = multiSite() ? curSite().id : null;
  S.energy = null; S.month = null;
  S.credit = null;
  refresh(true).then(() => { loadEnergy(); loadMonth(); loadSavings(); loadCredit(); accLoad(true); });
}

export function choisirSite(valeur) {
  let v; try { v = JSON.parse(valeur); } catch { return; }
  const [site, building] = v, other = site !== curSite().id;
  Object.assign(place, { site, building, room: '' });
  if (other) { siteChanged(); return; }
  placeChanged(false);
}

// ---------- Navigation ----------
export const PAGES = {
  dashboard: 'Tableau de bord', devices: 'Domotique et énergie', cameras: 'Vidéosurveillance', alarm: 'Alarme', access: "Contrôle d'accès"
};
export function go(page) {
  if (!PAGES[page] ) page = 'dashboard';
  S.page = page;
  document.title = `${PAGES[page]} · Yaxaanaal`;
  if (page === 'access' || page === 'dashboard') accLoad(true);
  nextTick(() => {
    if (page === 'devices') { dessinerPrincipale(); S.devices.forEach((d) => dessinerAppareil(d.id)); S.sensors.forEach((s) => dessinerCapteur(s.id)); }
    snapTick();
  });
}

// ---------- Mesures ----------
export async function loadHistory() {
  const hours = Math.max(S.range, 24, ...Object.values(S.devRange));
  const res = await Promise.all(S.devices.map((d) => api(`/devices/${d.id}/history?hours=${hours}`).catch(() => [])));
  const hist = {}; S.devices.forEach((d, i) => { hist[d.id] = new Map(res[i].map((r) => [r.ts, r])); });
  S.hist = hist;
  S.histHours = hours;
  await nextTick();
  dessinerPrincipale();
  if (S.page === 'devices') S.devices.forEach((d) => dessinerAppareil(d.id));
}

export async function loadEnergy() {
  try { S.energy = await api(siteQ('/energy/today')); } catch { /* passerelle momentanément injoignable */ }
}
export async function loadMonth() {
  try { S.month = await api(siteQ('/energy/history?period=month')); } catch { /* passerelle momentanément injoignable */ }
}
export async function loadSavings() {
  try { S.savings = await api(siteQ('/savings/summary')); } catch { /* passerelle momentanément injoignable */ }
}
export async function loadCredit() {
  try { S.credit = await api(siteQ('/recharges/summary')); } catch { /* passerelle momentanément injoignable : dernier résumé gardé */ }
}
export async function loadPower() {
  try { PW.v = await api(PW.site ? `/power?site=${encodeURIComponent(PW.site)}` : '/power'); } catch { /* passerelle momentanément injoignable */ }
}

// ---------- Alertes ----------
// Une alerte en sommeil ne remonte pas dans la cloche (elle reste dans la vue d'ensemble du back-office)
export const alertesVisibles = computed(() => S.alerts.filter((a) => !S.dismissed.has(a.title) && !(a.ack?.kind === 'snooze' && a.ack.until > Date.now())));
export function placePop() {
  const bell = document.getElementById('bell'), pop = document.getElementById('alerts-pop');
  const b = bell.getBoundingClientRect(), w = pop.offsetWidth, vw = document.documentElement.clientWidth;
  pop.style.top = `${Math.round(b.bottom + 8)}px`;
  pop.style.left = `${Math.round(Math.max(12, Math.min(b.right - w, vw - w - 12)))}px`;
}
export function openAlerts(on = !S.alertesOuvertes) {
  if (on && !session.control) return;
  const pop = document.getElementById('alerts-pop'), focusDedans = pop.contains(document.activeElement);
  S.alertesOuvertes = on;
  nextTick(() => {
    if (on) { placePop(); pop.querySelector('[data-pop-close]').focus(); } else if (focusDedans) document.getElementById('bell').focus();
  });
}
function announceAlerts() {
  const cur = S.alerts.filter((a) => a.level !== 'info').map((a) => a.title);
  if (S.seenAlerts) {
    const fresh = cur.filter((t) => !S.seenAlerts.has(t));
    if (fresh.length && !S.alertesOuvertes) toast(fresh.length > 1 ? `${fresh.length} nouvelles alertes à traiter : ouvrez la cloche en haut de l'écran` : `Nouvelle alerte : ${fresh[0]}`);
  }
  S.seenAlerts = new Set(cur);
}

// ---------- État d'un équipement ----------
export const offText = () => (PW.v?.state === 'dark' ? `Injoignable : ${PW.v.darkWhy || 'coupure de courant ou panne du Wi-Fi'}` : 'Injoignable');
export const linkWaiting = (d) => !d.online && d.link?.state === 'waiting';
const midnight = () => { const m = new Date(); m.setHours(0, 0, 0, 0); return m.getTime(); };
export { midnight };
export function when(ts) {
  if (ts >= midnight()) return hhmm(ts);
  if (ts >= midnight() - 86400000) return `hier ${hhmm(ts)}`;
  return `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`;
}
export const watts = (w) => (w == null ? '–' : `${nf(w, w < 100 && w > 0 ? 1 : 0)} W`);

// ---------- Arrêt groupé : hors horaires (bandeau), pièce ou bâtiment (titres) ----------
// lieu : null pour le hors horaires, sinon { label, ids } de la pièce ou du bâtiment choisi
export const eteindre = shallowReactive({ liste: [], coches: reactive(new Set()), lieu: null, erreur: '', envoi: false });
export const enMarche = (list) => list.filter((d) => placeOk(d) && d.relay && d.online && d.status?.output);
export function openOffModal(devState) {
  const list = S.devices.filter((d) => placeOk(d) && d.relay && devState(d)[0] === 'warn');
  if (!list.length) { closeModal(); return; }
  eteindre.coches.clear(); list.forEach((d) => eteindre.coches.add(d.id));
  montrerArret(list, null);
}
function montrerArret(list, lieu) {
  eteindre.liste = list; eteindre.lieu = lieu;
  eteindre.erreur = ''; eteindre.envoi = false;
  openModal('off');
}
// Seuls les éclairages et les climatiseurs sont cochés d'office : « autre » peut être un réfrigérateur ou un serveur.
// Après un échec (coches gardées), les équipements restés allumés gardent leur case.
export function openPlaceOff(label, ids, garder = false) {
  const list = enMarche(S.devices.filter((d) => ids.includes(d.id)));
  if (!list.length) { closeModal(); return; }
  const coches = list.filter((d) => (garder ? eteindre.coches.has(d.id) : d.type === 'light' || d.type === 'ac'));
  eteindre.coches.clear(); coches.forEach((d) => eteindre.coches.add(d.id));
  montrerArret(list, { label, ids });
}
// Un équipement à la fois, par la même route que les interrupteurs (session et rôle vérifiés par le serveur)
export async function eteindreCoches(devState) {
  const ids = eteindre.liste.map((d) => d.id).filter((id) => eteindre.coches.has(id));
  if (!ids.length) return;
  eteindre.envoi = true; eteindre.erreur = '';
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
  if (eteindre.lieu) openPlaceOff(eteindre.lieu.label, eteindre.lieu.ids, true);
  else openOffModal(devState);
  eteindre.erreur = `Non éteint : ${failed.join(' ; ')}`;
}

// ---------- Caméras ----------
export { SNAP, camPaused };
export const canLive = (c) => S.video.running && S.liveReady && c.live && !camPaused(c);
export const camLabel = (c) => [c.manufacturer, c.model].filter(Boolean).join(' ') || (c.brandHint ? `chemin RTSP ${c.brandHint}` : '');
export const camMatches = (c) => !S.search || `${c.name} ${c.room} ${c.manufacturer || ''} ${c.model || ''}`.toLowerCase().includes(S.search);

let liveLoading = null;
function loadLive() {
  if (S.liveReady || liveLoading || !S.video.running) return;
  liveLoading = (async () => {
    try {
      const [{ VideoRTC }, { defineYaxVideo }] = await Promise.all([import(/* @vite-ignore */ `/go2rtc/video-rtc.js?v=${Date.now()}`), import('../commun/live.js')]);
      defineYaxVideo(VideoRTC);
      S.liveReady = true;
    } catch (e) { console.warn('Lecteur vidéo indisponible', e); }
    finally { liveLoading = null; }
  })();
}
// Petites images de la carte Sécurité : les quatre premières caméras
export const camApercu = () => S.cameras.slice(0, 4);
// Fréquence d'actualisation : 1 s en grand, 2 s sur la page Vidéosurveillance, 10 s sur le tableau de bord
function snapEvery(id) {
  if (S.view === id && fenetre.nom) return document.querySelector('#m-view-cam yax-video') ? 0 : 1000;
  if (S.page === 'cameras') return document.querySelector(`#camc-${CSS.escape(id)} yax-video`) ? 0 : 2000;
  if ((S.page || 'dashboard') === 'dashboard') return camApercu().some((c) => c.id === id && c.online !== false) ? 10000 : 0;
  return 0;
}
export function snapTick() {
  if (document.hidden) return;
  for (const c of S.cameras) {
    if (camPaused(c)) { // mot de passe refusé : la passerelle ne réessaiera qu'après la pause
      SNAP.err.set(c.id, `Mot de passe refusé : aperçu suspendu jusqu'à ${hhmm(c.snapshotPausedUntil)} pour ne pas bloquer le compte`);
      continue;
    }
    const every = c.hasSnapshot ? snapEvery(c.id) : 0;
    if (!every || SNAP.busy.has(c.id) || Date.now() - (SNAP.at.get(c.id) || 0) < every) continue;
    chargerImage(c.id);
  }
}
export function openView(id) {
  if (!S.cameras.some((x) => x.id === id)) return;
  S.view = id;
  openModal('view');
  SNAP.at.set(id, 0);
  nextTick(snapTick);
}

// ---------- Rafraîchissement ----------
let key = '', alarmKey = null;
function setAlarms(list, force = false) {
  const k = JSON.stringify(list.map(({ lastSeen, ...a }) => a));
  if (!force && k === alarmKey) return;
  alarmKey = k;
  S.alarms = list; S.alarmesLues = true;
}

export async function refresh(force = false) {
  try {
    // À traiter et Activité : réservés aux postes connectés (401 sans session : retour à la consultation seule)
    let lost = false;
    const mine = (path) => (session.control ? api(path).catch((e) => { if (e.status === 401) { lost = true; return []; } throw e; }) : []);
    if (session.control) api('/anomalies/count').then((v) => { S.anomalies = v.count || 0; }).catch(() => { /* valeur précédente gardée */ });
    else S.anomalies = 0;
    api('/meters').then((v) => { S.meters = v; }).catch(() => { /* valeurs précédentes gardées */ });
    api('/generator').then((v) => { S.generator = v; }).catch(() => { /* valeur précédente gardée */ });
    const [devs, cams, alerts, events, vid, alarms, sens] = await Promise.all([api('/devices'), api('/cameras'), mine('/alerts'), mine('/events'), api('/video'), api('/alarms'),
      api('/sensors').catch(() => null)]);
    S.alerts = alerts; S.events = events; S.video = vid; S.videoLue = true; // À traiter : tous les sites, le nom du site est devant le titre
    S.all = { devices: devs, cameras: cams, alarms, sensors: sens ? sens.map((s) => ({ ...s, sensor: true, typeLabel: s.kindLabel })) : S.all.sensors };
    S.devices = devs.filter(onSite); S.cameras = cams.filter(onSite); S.sensors = S.all.sensors.filter(onSite);
    S.otherIds = new Set([...devs, ...S.all.sensors, ...cams, ...alarms].filter((x) => !onSite(x)).map((x) => x.id));
    if (lost) { relayLost(); return; }
    gwUp();
    if (!session.control) { openAlerts(false); S.seenAlerts = null; } else announceAlerts();
    setAlarms(alarms.filter(onSite), force);
    if (vid.running) loadLive();
    if (S.view && !S.cameras.some((c) => c.id === S.view)) closeModal();
    const k = `${session.control}|${place.group}|${curSite().id}|` + S.devices.map((d) => `${d.id}:${d.name}:${d.type}:${d.relay}:${bOf(d)}:${rOf(d)}`).join('|')
      + '|' + S.sensors.map((s) => `${s.id}:${s.name}:${s.kind}:${bOf(s)}:${rOf(s)}:${s.tempMin}:${s.tempMax}`).join('|');
    if (force || k !== key) {
      key = k;
      assainirLieux();
      if (S.series !== 'total' && !S.devices.some((d) => d.id === S.series)) S.series = 'total';
      S.built = true;
      await loadHistory();
      if (S.page === 'devices') S.sensors.forEach((s) => dessinerCapteur(s.id));
    }
    S.lu = true;
    loadPower(); // courant électrique
  } catch (e) {
    if (!(e instanceof TypeError) && !e.status) console.error(e);
    gwDown();
  }
}
// Passerelle injoignable : bandeau, dernières valeurs gardées mais grisées, interrupteurs désactivés
function gwDown() {
  S.gw = 'down';
  document.documentElement.classList.add('is-stale');
}
function gwUp() {
  S.lastOk = Date.now();
  S.gw = 'up';
  document.documentElement.classList.remove('is-stale');
}

// Suivi rapproché de l'alarme (toutes les 2 s) quand la page Alarme ou le tableau de bord est affiché
async function alarmTick() {
  if (document.hidden || !['alarm', 'dashboard'].includes(S.page)) return;
  try { setAlarms((await api('/alarms')).filter(onSite)); } catch { /* passerelle momentanément injoignable */ }
}

// ---------- Contrôle d'accès (consultation : état des terminaux et passages, sans aucun nom) ----------
export async function accLoad(force = false) {
  const onPage = S.page === 'access', onDash = S.page === 'dashboard';
  if (acc.loading || (!force && document.hidden) || (!onPage && !onDash)) return;
  acc.loading = true;
  try {
    const q = new URLSearchParams({ limit: '200' });
    if (acc.terminal) q.set('terminal', acc.terminal);
    if (acc.filter === 'refused') q.set('refused', '1');
    const [st, events, recent] = await Promise.all([api('/access'), onPage ? api(`/access/events?${q}`) : null, onDash ? api(`/access/events?limit=${multiSite() ? 30 : 5}`) : null]);
    const terms = st.terminals.filter(onSite), here = new Set(terms.map((t) => t.id)), mine = (e) => !multiSite() || here.has(e.terminal);
    acc.st = { ...st, terminals: terms };
    if (events) acc.events = events.filter(mine);
    if (recent) acc.recent = recent.filter(mine).slice(0, 5);
    if (acc.terminal && !terms.some((t) => t.id === acc.terminal)) acc.terminal = '';
    acc.rendu = true;
  } catch { /* passerelle momentanément injoignable : déjà indiqué dans le menu */ }
  finally { acc.loading = false; }
}
export function filtrerPassages(champ, valeur) {
  acc[champ] = valeur; acc.events = []; acc.rendu = true; accLoad(true);
}

// Passages du jour vus par le fil de la journée (postes connectés), sans nom
export const fil = computed(() => {
  const mid = midnight();
  const pass = (acc.recent || []).filter((e) => e.ts >= mid).map((e) => {
    const [cls, txt] = accResult(e);
    const what = e.kind === 'door' || e.kind === 'remote' ? txt : e.granted ? 'Passage autorisé' : 'Passage refusé';
    return { ts: e.ts, text: `${what}, ${e.terminalName}`, detail: [e.methodLabel, e.reason].filter(Boolean).join(' · '), cls: cls === 'no' ? 'bad' : cls === 'warn' ? 'warn' : '' };
  });
  const CLS = { offline: 'bad', error: 'bad', power: 'warn', tamper: 'warn', battery: 'warn' };
  // le détail du journal n'est pas repris : il peut contenir l'adresse d'un module (rien de technique sur la supervision)
  return [...S.events.filter((e) => e.ts >= mid && !S.otherIds?.has(e.deviceId)).map((e) => ({ ts: e.ts, text: e.text, cls: CLS[e.kind] || '' })), ...pass]
    .sort((a, b) => b.ts - a.ts).slice(0, 8);
});

// ---------- Commandes depuis la supervision : seulement avec une session du back-office ----------
export function setControl(me) {
  const was = session.control;
  session.me = me || null; session.control = Boolean(me); session.known = true; setRole(me);
  if (was !== session.control) refresh(true);
}
async function checkSession() {
  try { setControl((await api('/auth/me')).user); } catch { /* passerelle momentanément injoignable */ }
}
export function relayLost() { setControl(null); }
export async function seDeconnecter() {
  await post('/auth/logout').catch(() => {});
  setControl(null);
  toast('Déconnecté : la supervision est de nouveau en consultation seule sur ce poste (sans alertes ni activité).');
}
brancher({ rafraichir: (kind) => (kind === 'door' ? accLoad(true) : refresh(true)), perdu: relayLost });

// ---------- Démarrage ----------
export async function demarrer() {
  S.cfg = { ...S.cfg, ...(await api('/config').catch(() => ({}))) };
  S.cfgLu = true;
  PW.site = multiSite() ? curSite().id : null;
  await checkSession();
  go(location.hash.slice(1) || 'dashboard');
  await refresh(true);
  loadSavings(); loadEnergy(); loadMonth(); loadCredit();
  setInterval(loadSavings, 60000);
  setInterval(loadCredit, 60000);
  setInterval(loadEnergy, 60000);
  setInterval(loadMonth, 60000);
  setInterval(checkSession, 60000);
  setInterval(() => refresh(), 5000);
  setInterval(loadHistory, 60000);
  setInterval(() => { if (S.page === 'devices') S.sensors.forEach((s) => dessinerCapteur(s.id)); }, 60000);
  setInterval(snapTick, 500);
  setInterval(alarmTick, 2000);
  setInterval(accLoad, 3000);
  // calendrier du site modifié dans le back-office : relu toutes les 5 min
  setInterval(async () => {
    const c = await api('/config').catch(() => null); if (!c) return;
    const was = curSite().id; S.cfg = { ...S.cfg, ...c };
    if (curSite().id !== was) siteChanged(); else PW.site = multiSite() ? curSite().id : null;
  }, 300000);
}
export { can, hhmm, kwh };

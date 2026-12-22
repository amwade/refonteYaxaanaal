// Contrôle d'accès : terminaux biométriques, base des personnes, journal. Relu toutes les 3 s quand il est affiché.
import { reactive } from 'vue';
import { nf } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { enc, saveFile, sessionLost } from '../api.js';
import { S, can } from '../etat.js';
import { fenetre, openModal } from '../ui.js';

const ONGLETS = ['passages', 'pointage', 'users', 'terminals'];
export const ACC = reactive({
  st: null, users: [], events: [],
  tab: ONGLETS.includes(localStorage.getItem('yax.accTab')) ? localStorage.getItem('yax.accTab') : 'passages',
  evFilter: 'all', evTerminal: '', userFilter: 'all', waiting: null
});
export const DOIGTS = ['Pouce droit', 'Index droit', 'Majeur droit', 'Annulaire droit', 'Auriculaire droit',
  'Pouce gauche', 'Index gauche', 'Majeur gauche', 'Annulaire gauche', 'Auriculaire gauche'];
export const accPlural = (n, s, p = `${s}s`) => `${nf(n)} ${n > 1 ? p : s}`;
export const accDay = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const accDate = (d) => (d ? d.split('-').reverse().join('/') : '');
export const accInitials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
export const accTerm = (id) => (ACC.st?.terminals || []).find((t) => t.id === id);
export const accUser = (id) => ACC.users.find((u) => u.id === id);
// Personne d'un passage
export const accWho = (e) => e.name || (e.kind === 'access' ? (e.card ? `Badge inconnu ${e.card}` : 'Personne inconnue') : e.kind === 'remote' ? 'Back-office' : '');

export async function accApi(path, { method = 'GET', body, raw = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api/access${path}`, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  if (res.status === 401) sessionLost();
  if (!res.ok) {
    const b = await res.json().catch(() => ({}));
    throw Object.assign(new Error(b.error || `Erreur ${res.status}`), { status: res.status });
  }
  return raw ? res : res.json();
}
export const accPost = (path, body = {}) => accApi(path, { method: 'POST', body });
export const accDel = (path) => accApi(path, { method: 'DELETE' });

// Photos : servies seulement au back-office, gardées en URL d'objet par version
export const vignettes = reactive(new Map());
export function accThumb(u) {
  if (!u.face) return;
  const c = vignettes.get(u.id);
  if (c && c.at === u.face.at) return;
  if (c?.url) URL.revokeObjectURL(c.url);
  vignettes.set(u.id, { at: u.face.at, url: null });
  accApi(`/users/${enc(u.id)}/face`, { raw: true }).then((r) => r.blob()).then((b) => {
    if (vignettes.get(u.id)?.at !== u.face.at) return;
    vignettes.set(u.id, { at: u.face.at, url: URL.createObjectURL(b) });
  }).catch(() => { /* on ne réessaie qu'à la prochaine version de la photo */ });
}

// Enrôlement ZKTeco : le terminal renvoie l'empreinte ou la photo quelques secondes plus tard
export const cleAttente = (u, w) => JSON.stringify(w.kind === 'finger' ? u.fingers.filter((x) => x.finger === w.finger) : u.face);
function accCheckWaiting(users) {
  const w = ACC.waiting; if (!w) return;
  const u = users.find((x) => x.id === w.id);
  if (!u) { ACC.waiting = null; return; }
  if (cleAttente(u, w) !== w.base) { toast(w.kind === 'finger' ? `Empreinte reçue de ${w.terminal} : ${DOIGTS[w.finger].toLowerCase()}` : `Photo reçue de ${w.terminal}`); ACC.waiting = null; }
  else if (!w.late && Date.now() > w.since + 120000) ACC.waiting = { ...w, late: true };
}

let enCours = false;
export async function accLoad() {
  const onPage = S.page === 'access', onOverview = S.page === 'overview', editing = fenetre.nom === 'acc-user' || fenetre.nom === 'acc-term';
  if (enCours || (ACC.st && (document.hidden || (!onPage && !onOverview && !editing)))) return;
  enCours = true;
  try {
    const q = new URLSearchParams({ limit: '200' });
    if (ACC.evTerminal) q.set('terminal', ACC.evTerminal);
    if (ACC.evFilter === 'refused') q.set('refused', '1');
    const [st, events, users] = await Promise.all([
      accApi(''),
      onPage ? accApi(`/events?${q}`) : null,
      (onPage || editing || !ACC.st) && can('manage') ? accApi('/users').catch(() => null) : null
    ]);
    ACC.st = st;
    if (ACC.evTerminal && !accTerm(ACC.evTerminal)) ACC.evTerminal = '';
    if (events) ACC.events = events;
    if (users) { accCheckWaiting(users); ACC.users = users; users.forEach(accThumb); }
  } catch { /* passerelle momentanément injoignable : déjà indiqué dans le menu */ }
  finally { enCours = false; }
}
export const accRelire = () => accLoad();
export function accPutUser(u) {
  const liste = ACC.users.filter((x) => x.id !== u.id);
  liste.push(u);
  ACC.users = liste.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  accThumb(u);
}
export function filtrerPassages(o) { Object.assign(ACC, o); ACC.events = []; accLoad(); }

export function accSetTab(tab) {
  if ((tab === 'users' || tab === 'pointage') && !can('manage')) tab = 'passages';
  ACC.tab = tab; localStorage.setItem('yax.accTab', tab);
}
// Bouton d'ajout de l'en-tête sur la page Contrôle d'accès
export const accAddButton = () => (ACC.tab === 'terminals' ? ['acc-term', 'Ajouter un terminal'] : ['acc-user', 'Ajouter une personne']);
export const accOpen = (nom) => openModal(nom, {});

export async function accExporter(btn) {
  const days = Number(document.getElementById('acc-exp-days').value) || 30;
  btn.disabled = true;
  try {
    const res = await accApi('/export.xlsx', { method: 'POST', body: { days }, raw: true });
    toast(`Journal exporté : ${await saveFile(res, 'yaxaanaal-acces.xlsx')}`);
  } catch (err) { toast(err.message); }
  finally { btn.disabled = false; }
}
// Rapport chiffré de la période (sans nom ni donnée biométrique)
export async function accExporterPdf(btn) {
  const days = Number(document.getElementById('acc-exp-days').value) || 30;
  btn.disabled = true;
  try {
    const res = await accApi('/export.pdf', { method: 'POST', body: { days }, raw: true });
    toast(`Rapport exporté : ${await saveFile(res, 'yaxaanaal-acces.pdf')}`);
  } catch (err) { toast(err.message); }
  finally { btn.disabled = false; }
}
export function accInit() {
  if ((ACC.tab === 'users' || ACC.tab === 'pointage') && !can('manage')) ACC.tab = 'passages';
  accLoad();
  setInterval(accLoad, 3000);
}

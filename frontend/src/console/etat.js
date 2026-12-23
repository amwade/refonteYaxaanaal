// État de l'écran : page affichée, recherche, fenêtre ouverte, dernières données reçues. Rien n'est gardé dans le navigateur.
import { reactive } from 'vue';
import { api } from './api.js';

export const SECTIONS = [['Vue globale', 'grid'], ['Clients', 'building'], ['Offres et quotas', 'devices'], ['Abonnements', 'clock'], ['Facturation', 'activity'], ['Paiements', 'check'], ['Infrastructure', 'server'], ['Support', 'bell'], ['Journal d’audit', 'shield']];
const ANCRES = ['vue', 'clients', 'offres', 'abonnements', 'facturation', 'paiements', 'infrastructure', 'support', 'journal'];
const AUDIT = 8, RELIRE_MS = 30000, MESSAGE_MS = 2600, ACTIVITE_MS = 5 * 60000;

export const etat = reactive({ page: 0, recherche: '', filtre: '', menu: false, donnees: null, erreur: '', panne: false, moi: null, fenetre: null, message: '', messageVu: false, audit: null });

export const clientDe = (id) => etat.donnees.clients.find((c) => c.id === id);
export const formuleDe = (id) => etat.donnees.plans.find((p) => p.id === id);
export const factureDe = (ref) => etat.donnees.invoices.find((f) => f.ref === ref);
export const correspond = (nom, statut) => nom.toLowerCase().includes(etat.recherche.trim().toLowerCase()) && (!etat.filtre || etat.filtre === statut);

// ---------- Lecture ----------
let demande = 0;
export async function charger() {
  const n = ++demande;
  try {
    const [donnees, audit] = await Promise.all([api('GET', '/etat'), etat.page === AUDIT ? api('GET', '/audit') : null]);
    if (n !== demande) return; // une demande plus récente est partie
    Object.assign(etat, { donnees, erreur: '', panne: false });
    if (audit) garderAudit(audit);
  } catch (e) {
    if (n !== demande) return;
    etat.panne = Boolean(etat.donnees);
    etat.erreur = e.message;
  }
}
// Les lignes plus anciennes déjà affichées restent : le journal ne fait que s'allonger
function garderAudit({ entries, more }) {
  const premiere = entries.at(-1)?.id ?? 0, anciennes = (etat.audit?.entries || []).filter((l) => l.id < premiere);
  etat.audit = { entries: [...entries, ...anciennes], more: anciennes.length ? etat.audit.more : more };
}
export async function auditSuite() {
  const { entries, more } = await api('GET', `/audit?avant=${etat.audit.entries.at(-1).id}`);
  etat.audit = { entries: [...etat.audit.entries, ...entries], more };
}
export const chargerMoi = async () => { etat.moi = (await api('GET', '/auth/me')).user; };

// ---------- Navigation ----------
export function aller(i) {
  Object.assign(etat, { page: i, recherche: '', filtre: '', menu: false });
  if (location.hash !== `#${ANCRES[i]}`) history.pushState(null, '', `#${ANCRES[i]}`);
  scrollTo(0, 0);
  if (i === AUDIT) charger();
}
const lirePage = () => Math.max(0, ANCRES.indexOf(location.hash.slice(1)));

// ---------- Fenêtres et actions ----------
export const ouvrir = (nom, options = {}) => { etat.fenetre = { nom, n: (etat.fenetre?.n || 0) + 1, ...options }; };
export const fermer = () => { etat.fenetre = null; };
let minuterie;
export function annoncer(message) {
  Object.assign(etat, { message, messageVu: true });
  clearTimeout(minuterie);
  minuterie = setTimeout(() => { etat.messageVu = false; }, MESSAGE_MS);
}
// Action enregistrée : écran relu, fenêtre fermée, recherche vidée, message en bas d'écran
export async function agir(methode, chemin, corps) {
  const r = await api(methode, chemin, corps);
  await charger();
  Object.assign(etat, { recherche: '', filtre: '' });
  fermer();
  if (r.message) annoncer(r.message);
  return r;
}
// Action sans fenêtre (tickets) : un refus se lit au même endroit
export const agirDirect = (...a) => agir(...a).catch((e) => { annoncer(e.message); charger(); });

export function demarrer() {
  etat.page = lirePage();
  addEventListener('popstate', () => { fermer(); aller(lirePage()); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !etat.fenetre) etat.menu = false; });
  charger();
  chargerMoi().catch(() => {});
  setInterval(() => { if (!document.hidden) charger(); }, RELIRE_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); });
  // La relecture automatique ne prolonge pas la session : seule une vraie activité le fait
  let vue = Date.now();
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (Date.now() - vue > ACTIVITE_MS) { vue = Date.now(); api('POST', '/auth/touch', {}).catch(() => {}); } }, { passive: true });
}

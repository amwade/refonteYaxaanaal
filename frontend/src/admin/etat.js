// État partagé du back-office : session, réglages, appareils relevés toutes les 5 s, page affichée.
import { shallowReactive } from 'vue';
import { can, session, setRole } from '../commun/session.js';
import { CAL_ORDER, calTodayText, plural } from '../commun/outils.js';
import { api } from './api.js';
import { openModal, closeModal, fenetre } from './ui.js';
import { lsLabel, lsLoad, lsSites } from './parametres/sites-locaux.js';
import { loadHttps } from './parametres/https.js';
import { accLoad, accAddButton } from './acces/acces.js';
import { loadNotif } from './alertes/alertes.js';
import { loadBk } from './sauvegarde/sauvegarde.js';
import { ST, loadSites, stRemoteOnly } from './sites/sites.js';
import { loadScn } from './scenarios/scenarios.js';
import { loadSav } from './rapports/bilan.js';
import { renderReports } from './rapports/export.js';
import { loadAccounts } from './comptes/comptes.js';
import { loadPower, senRefresh } from './energie/releves.js';
import { chargerBoitiers } from './cameras/boitiers.js';

export { can, WEEK };
export const majCfg = (o) => { S.cfg = { ...S.cfg, ...o }; };
const WEEK = CAL_ORDER;
export const HOSTED = document.documentElement.hasAttribute('data-hosted');

export const S = shallowReactive({
  cfg: { bucketMinutes: 5, pollIntervalSeconds: 10, retentionDays: 30, tariffPerKwh: null, currency: 'FCFA',
    occupancy: { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] }, siteName: 'Site principal' },
  me: null, devices: [], cameras: [], alarms: [], alerts: [], events: [], video: {},
  search: '', dismissed: new Set(), page: 'overview', gw: 'init', tic: 0, ouvert: false
});

export const PAGES = {
  overview: "Vue d'ensemble", sites: 'Sites', devices: 'Domotique et énergie', cameras: 'Vidéosurveillance', alarm: 'Alarme', access: "Contrôle d'accès", scenarios: 'Scénarios',
  reports: 'Rapports et exports', settings: 'Paramètres du site', notifications: 'Envoi des alertes', accounts: 'Comptes', backup: 'Sauvegarde'
};
// Pages réservées (rôle de la session) ; les autres sont ouvertes à tout compte
const NEED = { scenarios: 'manage', reports: 'manage', settings: 'manage', notifications: 'admin', accounts: 'admin', backup: 'admin' };
const ADD = { scenarios: ['scen', 'Ajouter un scénario'], notifications: ['notif', 'Ajouter un destinataire'], devices: ['add', 'Ajouter un module'], cameras: ['cam', 'Ajouter une caméra'], alarm: ['alarm', 'Ajouter une centrale'], accounts: ['account', 'Ajouter un compte'] };
export const SEARCH = { devices: 'Rechercher un équipement', cameras: 'Rechercher une caméra', alarm: 'Rechercher une zone', access: 'Rechercher une personne' };
export const boutonAjout = () => (S.page === 'access' ? accAddButton() : ADD[S.page]);

// Chaque affichage des Paramètres du site remet le formulaire à jour
export const reglages = shallowReactive({ n: 0 });
// Fermeture des menus posée par la coquille
export const coquille = { fermer: () => {} };

// #cameras/<id> : lien du mur de caméras vers les réglages d'une caméra
export function go(adresse) {
  let [page, camera] = String(adresse).split('/');
  if (!PAGES[page] || (NEED[page] && !can(NEED[page])) ) page = 'overview';
  if (stRemoteOnly()) page = 'sites'; // compte limité à d'autres sites : seulement la page Sites
  if (page !== 'sites' && fenetre.nom === 'site') closeModal();
  coquille.fermer();
  S.page = page;
  document.title = `${PAGES[page]} · Back-office · Yaxaanaal`;
  if (page === 'access' || page === 'overview') accLoad();
  if (page === 'accounts') loadAccounts();
  if (page === 'settings') { reglages.n += 1; lsLoad(); if (can('admin')) loadHttps(); chargerBoitiers(); }
  if (page === 'notifications') loadNotif(true);
  if (page === 'backup') loadBk();
  if (page === 'sites') loadSites();
  if (page === 'scenarios') loadScn(true);
  if (page === 'reports') { renderReports(); loadSav(true); }
  if (page === 'devices') loadPower();
  if (page === 'cameras' && camera && can('manage')) {
    history.replaceState(null, '', '#cameras');
    openModal('camimg', { id: camera });
  }
}

export function sousTitre(rail) {
  S.tic; // redessiné à chaque relevé (date du jour)
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const special = calTodayText(S.cfg.calendar);
  const site = rail ? '' : ` · ${lsLabel()}`;
  return `${date.charAt(0).toUpperCase() + date.slice(1)}${site}${special ? ` · ${special}` : ''}`;
}
export const alertesTexte = (n) => (n ? `${n} ${plural(n, 'alerte')} à traiter` : 'Aucune alerte');

export async function refresh(force = false) {
  try {
    const [devices, cameras, alerts, events, alarms, video] = await Promise.all([api('/devices'), api('/cameras'), api('/alerts'), api('/events?limit=100'), api('/alarms'), api('/video')]);
    Object.assign(S, { devices, cameras, alerts, events, alarms, video, gw: 'up', tic: S.tic + 1 });
    if (S.page === 'reports') renderReports();
    senRefresh(force);
    loadPower();
  } catch (e) { if (e.status !== 401) S.gw = 'down'; }
}
async function alarmTick() {
  if (document.hidden || S.page !== 'alarm') return;
  try { S.alarms = await api('/alarms'); } catch { /* passerelle momentanément injoignable */ }
}

export async function demarrer({ comptes, acces, economies }) {
  try { S.me = await api('/auth/me'); } catch { /* passerelle injoignable */ }
  if (!S.me?.user) { comptes.sessionLost(); return; }
  session.me = S.me.user; // les droits du compte : lus par can()
  setRole(S.me.user);
  S.cfg = { ...S.cfg, ...(await api('/config').catch(() => ({}))) };
  S.ouvert = true;
  if (stRemoteOnly()) { // compte limité à d'autres sites : rien de ce site-ci n'est chargé
    document.documentElement.dataset.scope = 'remote';
    go('sites');
    setInterval(() => { if (!document.hidden) loadSites(); }, 15000);
    return;
  }
  loadSites();
  setInterval(() => { if (!document.hidden && (S.page === 'sites' || (ST.tick = (ST.tick || 0) + 1) % 2 === 0)) loadSites(); }, 15000);
  acces.accInit();
  go(location.hash.slice(1) || 'overview');
  await refresh(true);
  setInterval(refresh, 5000);
  setInterval(alarmTick, 2000);
  setInterval(() => { if (S.page === 'accounts' && !document.hidden) loadAccounts(); }, 15000);
  setInterval(() => { if (S.page === 'notifications' && !document.hidden) loadNotif(); }, 15000);
  setInterval(() => { if (S.page === 'scenarios' && !document.hidden) loadScn(); }, 15000);
  setInterval(() => { if (S.page === 'backup' && !document.hidden) loadBk(); }, 30000);
  economies.loadSavSummary();
  setInterval(() => { if (!document.hidden) { economies.loadSavSummary(); if (S.page === 'reports') loadSav(); } }, 60000);
}

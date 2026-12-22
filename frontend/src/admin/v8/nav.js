// Navigation de la refonte V8 : menus et sous-menus de Yaxaanaal_V8/reference/index.html (mêmes libellés, même ordre),
// rattachés aux pages et onglets qui existent. [id, libellé, page, onglet (clé du poste et valeur) ou null, rôle exigé]
// Une sous-entrée sans page n'a aucun service derrière elle : marquée « projet », elle n'ouvre rien.
import { reactive } from 'vue';
import { can } from '../../commun/session.js';
import { habillage } from '../../commun/habillage.js';
import { accSetTab } from '../acces/acces.js';

export const MENUS = [
  ['dashboard', 'grid', 'Tableau de bord'], ['rooms', 'building', 'Sites et espaces'], ['devices', 'light', 'Domotique'],
  ['energy', 'zap', 'Énergie'], ['automations', 'activity', 'Automatisations'], ['security', 'shield', 'Sécurité'],
  ['notifications', 'bell', 'Alertes'], ['reports', 'activity', 'Rapports'], ['maintenance', 'server', 'Maintenance'],
  ['settings', 'settings', 'Administration']
];
const O = (cle, k) => ({ cle: `yax.${cle}.onglet`, k });
export const SOUS = {
  dashboard: [['dashboard', 'Tableau de bord', 'overview', null, null]],
  rooms: [['rooms', 'Espaces et pièces', 'devices', O('energie', 'equipements'), null], ['sites', 'Sites et bâtiments', 'sites', null, null]],
  devices: [['devices', 'Équipements', 'devices', O('energie', 'equipements'), null], ['sensors', 'Capteurs', 'devices', O('energie', 'equipements'), null],
    ['schedules', 'Horaires et plannings', 'settings', O('parametres', 'horaires'), 'manage']],
  energy: [['energy', 'Vue d’ensemble', 'devices', O('energie', 'equipements'), null], ['energy-meter', 'Compteur principal', 'devices', O('energie', 'equipements'), null],
    ['energy-consumption', 'Consommations', 'reports', O('rapports', 'mesures'), 'manage'], ['energy-tariffs', 'Senelec et Woyofal', 'settings', O('parametres', 'energie'), 'manage'],
    ['energy-savings', 'Économies d’énergie', 'reports', O('rapports', 'bilan'), 'manage'], ['energy-quality', 'Qualité électrique', 'reports', O('rapports', 'courant'), 'manage'],
    ['energy-load', 'Délestage', 'devices', O('energie', 'equipements'), null], ['energy-generator', 'Groupe électrogène', 'devices', O('energie', 'groupe'), null],
    ['anomalies', 'Anomalies', 'devices', O('energie', 'anomalies'), null], ['factures', 'Factures Senelec', 'reports', O('rapports', 'compteur'), 'manage'],
    ['energy-solar', 'Solaire · projet', null, null, null]],
  automations: [['automations', 'Scénarios et règles', 'scenarios', null, 'manage'], ['automation-history', 'Historique', 'overview', null, null]],
  security: [['security', 'Vue d’ensemble', 'overview', null, null], ['cameras', 'Vidéosurveillance', 'cameras', null, null], ['intrusion', 'Alarme intrusion', 'alarm', null, null],
    ['access', 'Contrôle d’accès', 'access', { acc: 'passages' }, null], ['attendance', 'Pointage', 'access', { acc: 'pointage' }, 'manage']],
  notifications: [['notifications', 'Alertes et événements', 'overview', null, null], ['channels', 'Destinataires', 'notifications', O('alertes', 'dest'), 'admin']],
  reports: [['reports', 'Rapports et exports', 'reports', O('rapports', 'bilan'), 'manage'], ['scheduled-reports', 'Rapports programmés', 'reports', O('rapports', 'programmes'), 'manage']],
  maintenance: [['maintenance', 'Inventaire et diagnostics', 'settings', O('parametres', 'acces'), 'manage'], ['interventions', 'Interventions · projet', null, null, null]],
  settings: [['settings', 'Passerelles et intégrations', 'settings', O('parametres', 'site'), 'manage'], ['users', 'Utilisateurs et rôles', 'accounts', null, 'admin'],
    ['system', 'Système et sauvegardes', 'backup', null, 'admin']]
};
// Pages réservées par le serveur et la coque actuelle (etat.js) : une entrée n'est jamais moins protégée
export const NEED_PAGE = { scenarios: 'manage', reports: 'manage', settings: 'manage', notifications: 'admin', accounts: 'admin', backup: 'admin' };

// Écrans refaits au format de la maquette (titre et actions propres) ; les autres sections montrent encore la page actuelle
export const ECRANS_V8 = new Set(['dashboard', 'rooms', 'sites', 'devices', 'sensors', 'schedules']);

const toutes = () => Object.entries(SOUS).flatMap(([m, xs]) => xs.map((x) => [m, ...x]));
// Section gardée pour l'onglet du navigateur : plusieurs sections partagent une page, le rechargement doit rouvrir la bonne
const CLE_SOUS = 'yax.v8.sous';
let memo = null;
try { memo = sessionStorage.getItem(CLE_SOUS); } catch { /* stockage refusé : section par défaut */ }
export const nav = reactive({ sous: 'dashboard' });
function poser(id) {
  nav.sous = id; memo = id;
  try { sessionStorage.setItem(CLE_SOUS, id); } catch { /* choix non gardé */ }
}
// Filtres de l'écran Équipements : une pièce choisie dans Sites et espaces les pose avant d'ouvrir l'écran
export const filtres = reactive({ recherche: '', piece: '', etat: 'tous' });
export const parent = (sousId) => toutes().find((x) => x[1] === sousId)?.[0] || 'dashboard';
export const libelle = (sousId) => toutes().find((x) => x[1] === sousId)?.[2] || 'Tableau de bord';
const permis = (need, page) => (!need || can(need)) && (!NEED_PAGE[page] || can(NEED_PAGE[page]));
// Connect Home n'a pas d'Administration (maquette : pages du module masquées) ; seuls les paramètres du site restent,
// ouverts par le menu du profil
export const PAGES_HORS_HOME = new Set(['accounts', 'backup']);
const horsHome = (page) => habillage.ui === 'home' && PAGES_HORS_HOME.has(page);
export const sousVisible = ([, , page, , need]) => page === null || (!horsHome(page) && permis(need, page));
export function menuVisible(id, ui) {
  if (ui === 'home' && id === 'settings') return false;
  return SOUS[id].some((x) => x[2] !== null && sousVisible(x));
}
export const premiere = (id) => SOUS[id].find((x) => x[2] !== null && sousVisible(x));

// Ouvre une section : page du back-office, puis onglet de cette page
export function ouvrir(sousId) {
  const x = toutes().find((s) => s[1] === sousId);
  if (!x || x[3] === null || !sousVisible(x.slice(1))) return;
  const [, id, , page, onglet] = x;
  poser(id);
  if (onglet?.cle) {
    try { localStorage.setItem(onglet.cle, onglet.k); } catch { /* choix non gardé */ }
    window.dispatchEvent(new CustomEvent('yax-onglet', { detail: { cle: onglet.cle, k: onglet.k } }));
  }
  if (onglet?.acc) accSetTab(onglet.acc);
  if (location.hash.slice(1) !== page) location.hash = page; else window.dispatchEvent(new HashChangeEvent('hashchange'));
}
// Page ouverte autrement (lien, adresse) : la section qui la montre, en gardant la section choisie si elle y mène déjà
// Section montrée par défaut pour une page partagée par plusieurs sections
const PREFERE = { overview: 'dashboard', devices: 'devices', settings: 'settings', reports: 'reports', access: 'access', notifications: 'channels' };
export function suivre(page) {
  const cur = toutes().find((x) => x[1] === nav.sous);
  if (cur && cur[3] === page) return;
  const garde = toutes().find((s) => s[1] === memo && s[3] === page && sousVisible(s.slice(1)));
  const pref = toutes().find((s) => s[1] === PREFERE[page] && sousVisible(s.slice(1)));
  const x = garde || pref || toutes().find((s) => s[3] === page && sousVisible(s.slice(1)));
  if (x) poser(x[1]);
}
// Pièce choisie (carte d'un espace) : écran Équipements filtré sur elle
export function voirPiece(cle) {
  Object.assign(filtres, { recherche: '', piece: cle, etat: 'tous' });
  ouvrir('devices');
}
// Section puis onglet précis de sa page (ex. Horaires des Paramètres du site)
export function ouvrirOnglet(sousId, cle, k) {
  ouvrir(sousId);
  try { localStorage.setItem(cle, k); } catch { /* choix non gardé */ }
  window.dispatchEvent(new CustomEvent('yax-onglet', { detail: { cle, k } }));
}

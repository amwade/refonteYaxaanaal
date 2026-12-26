// Menus, sous-menus et niveaux d'accès de la maquette (menus, submenus, parcours) : mêmes libellés, même ordre. « Jumeau numérique »
// s'y ajoute dans Domotique, pour la pièce choisie seulement (demande de l'utilisateur, 26 déc. 2026 : pas d'entrée dans le menu).
import { ref, watch } from 'vue';
import { espaceChoisi } from '../etat/equipements.js';
import { compteDistant, compteLimite, droits, niveau, session } from '../etat/session.js';
import { fermer } from '../ui/fenetres.js';
import { ui } from './interface.js';

export const MENUS = [['dashboard', 'grid', 'Tableau de bord'], ['rooms', 'building', 'Sites et espaces'], ['devices', 'light', 'Domotique'], ['energy', 'zap', 'Énergie'],
  ['automations', 'activity', 'Automatisations'], ['security', 'shield', 'Sécurité'], ['notifications', 'bell', 'Alertes'], ['reports', 'activity', 'Rapports'],
  ['maintenance', 'server', 'Maintenance'], ['settings', 'settings', 'Administration']];
export const SOUS_MENUS = {
  rooms: [['rooms', 'Espaces et pièces'], ['sites', 'Sites et bâtiments']],
  devices: [['devices', 'Équipements'], ['sensors', 'Capteurs'], ['twins', 'Jumeau numérique'], ['schedules', 'Horaires et plannings']],
  energy: [['energy', 'Vue d’ensemble'], ['energy-meter', 'Compteur principal'], ['energy-consumption', 'Consommations'], ['energy-tariffs', 'Senelec et Woyofal'], ['energy-savings', 'Économies d’énergie'],
    ['energy-quality', 'Qualité électrique'], ['energy-load', 'Délestage'], ['energy-generator', 'Groupe électrogène'], ['anomalies', 'Anomalies'], ['factures', 'Factures Senelec'], ['energy-solar', 'Solaire · projet']],
  automations: [['automations', 'Scénarios et règles'], ['automation-history', 'Historique']],
  security: [['security', 'Vue d’ensemble'], ['cameras', 'Vidéosurveillance'], ['intrusion', 'Alarme intrusion'], ['access', 'Contrôle d’accès'], ['attendance', 'Pointage']],
  notifications: [['notifications', 'Alertes et événements'], ['channels', 'Destinataires']],
  reports: [['reports', 'Rapports et exports'], ['scheduled-reports', 'Rapports programmés']],
  maintenance: [['maintenance', 'Inventaire et diagnostics'], ['interventions', 'Interventions · projet']],
  settings: [['settings', 'Passerelles et intégrations'], ['users', 'Utilisateurs et rôles'], ['system', 'Système et sauvegardes']]
};
// 0 Supervision, 1 Opérateur, 2 Gestionnaire, 3 Administrateur
const NIVEAU = { dashboard: 0, rooms: 0, sites: 1, devices: 0, sensors: 0, schedules: 2, twins: 1, energy: 0, 'energy-meter': 0, 'energy-consumption': 0, 'energy-tariffs': 2, 'energy-savings': 2, 'energy-quality': 0,
  'energy-load': 2, 'energy-generator': 0, 'energy-solar': 2, anomalies: 1, factures: 2, automations: 2, 'automation-history': 2, security: 0, cameras: 0, intrusion: 0, access: 0, attendance: 2,
  notifications: 1, channels: 3, reports: 2, 'scheduled-reports': 2, maintenance: 3, interventions: 3, settings: 3, users: 3, system: 3 };
// Routes que le serveur ferme à un compte limité à certains sites (modules/comptes/service/acces-sites.js)
const FERMEES = new Set(['anomalies', 'energy-generator', 'automations', 'automation-history', 'scheduled-reports', 'attendance']);
// Adresses de l'ancienne interface : liens gardés dans un favori ou venus du mur de caméras
const ANCIENNES = { overview: 'dashboard', alarm: 'intrusion', scenarios: 'automations', accounts: 'users', backup: 'system' };

export const parent = (p) => Object.keys(SOUS_MENUS).find((k) => SOUS_MENUS[k].some(([id]) => id === p)) || p;
export const titrePage = (p) => SOUS_MENUS[parent(p)]?.find(([id]) => id === p)?.[1] || MENUS.find(([id]) => id === p)?.[2] || 'Tableau de bord';
export function visible(p) {
  if (!(p in NIVEAU)) return false;
  if (compteDistant.value) return p === 'sites'; // compte réservé aux autres passerelles
  if (compteLimite.value && FERMEES.has(p)) return false;
  if (p === 'twins' && !session.me?.interieurs?.length && !droits.gerer) return false; // intérieur des lieux : comptes habilités, ou gestionnaire à qui la page dit quoi demander ; l'onglet, lui, suit la pièce choisie (pages/jumeau/jumeau.js)
  return NIVEAU[p] <= niveau.value && !(ui.value === 'home' && parent(p) === 'settings'); // Connect Home : pas d'Administration
}
// Première section permise d'un menu (« Sites et espaces » d'un compte réservé aux autres passerelles ouvre Sites et bâtiments)
export const entree = (menu) => (visible(menu) ? menu : SOUS_MENUS[menu]?.map(([id]) => id).find(visible) || null);
export const accueil = () => (compteDistant.value ? 'sites' : 'dashboard');

export const page = ref('');
export const parametre = ref(''); // « #cameras/<id> », « #devices/<pièce> » : ce que la page doit montrer en ouvrant
function lireAdresse() {
  const [p, ...reste] = location.hash.slice(1).split('/');
  const voulue = ANCIENNES[p] || p;
  return { p: visible(voulue) ? voulue : accueil(), par: visible(voulue) ? decodeURIComponent(reste.join('/')) : '' };
}
export function suivreAdresse() {
  const { p, par } = lireAdresse();
  if (p !== page.value) fermer();
  if (parent(p) !== 'devices') espaceChoisi.value = '';
  parametre.value = par; page.value = p;
  document.title = `${titrePage(p)} · Yaxaanaal`;
}
export function aller(p, par = '') {
  const h = `#${p}${par ? `/${encodeURIComponent(par)}` : ''}`;
  if (location.hash === h) suivreAdresse(); else location.hash = h;
  window.scrollTo?.({ top: 0, behavior: 'instant' });
}
export function demarrerNavigation() {
  window.addEventListener('hashchange', suivreAdresse);
  suivreAdresse();
  // Droits ou interface changés : une page qui n'est plus permise laisse la place à l'accueil
  watch([niveau, ui, () => session.me?.sites, () => session.me?.interieurs], () => { if (!visible(page.value)) suivreAdresse(); });
}

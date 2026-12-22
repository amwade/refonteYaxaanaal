// Back-office : l'ancienne page (pages/admin/) et la version Vue doivent afficher la même chose et faire les mêmes
// requêtes, avec les mêmes réponses de l'API (relevées sur le banc par admin-releve.mjs) et les mêmes gestes.
import { MAINTENANT, comparateur, lire, sansScripts } from './comparaison.mjs';
import { scenarios } from './admin-scenarios.mjs';

const html = sansScripts('../pages/admin/index.html');
const SCRIPTS = [...lire('../pages/admin/index.html').matchAll(/<script src="\/([^"]+)"/g)].map((m) => m[1]).filter((f) => f !== 'theme.js');
const NOMS = [...new Set([...lire('../pages/admin/index.html').matchAll(/name="([a-zA-Z0-9_]+)"/g)].map((m) => m[1]))];

// Ce qu'un navigateur fournit et que le navigateur simulé n'a pas
function preparer(w) {
  const proto = w.HTMLFormElement.prototype;
  for (const n of [...NOMS, 'objectiveKwh', 'address', 'phone', 'value', 'chat', 'serial', 'type', 'dev', 'cam', 'term', 'door', 'all']) {
    const natif = Object.getOwnPropertyDescriptor(proto, n) || Object.getOwnPropertyDescriptor(w.HTMLElement.prototype, n);
    Object.defineProperty(proto, n, { configurable: true, get() { return this.elements.namedItem(n) || natif?.get?.call(this); } });
  }
  w.URL.createObjectURL = () => 'blob:essai';
  w.URL.revokeObjectURL = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLElement.prototype.scrollTo = () => {};
  w.requestAnimationFrame ||= (f) => setTimeout(f, 0);
}

const { comparer, bilan } = comparateur({
  html, VUE_HTML: sansScripts('../admin/index.html'),
  ancien: SCRIPTS.map((f) => lire(`../pages/${f}`)).join('\n'),
  nouveau: lire('../dist-essai/admin.js'),
  preparer,
  // repères que l'ancien script posait dans le HTML pour lui-même (aucun style ne s'y accroche)
  attributsInternes: ['data-onglet', 'data-ids', 'data-by-type', 'data-key', 'data-from', 'data-to', 'data-label', 'data-nofocus'],
  // l'ancien tableau des personnes écrivait l'état en capitales, contre la règle du projet ; le nom du champ est ajouté
  // onglets (Rapports, Paramètres du site, Envoi des alertes, Sauvegarde) : tout reste lisible, l'ancienne page affiche toutes les sections à la suite
  deballer: '#page-reports [role=tabpanel], #page-notifications [role=tabpanel], #page-backup [role=tabpanel], #page-devices [role=tabpanel]',
  reveler: '#page-settings [data-onglet]',
  exclure: '#ms-parts, #en-p-anomalies, #anom-panel, #gen-panel, #en-p-groupe, #health-card, #ntf-esc, #notif-esc, .ntf-niveau, .alert-ack, #shed-card, #m-dev-shed, .dev-anom, #m-anomignore, #m-anomreglages, .page-tabs, .bandeau, #notif-sites, .ov-credits, .credit-band, #recharges-card, #grille-card, #acc-t-det > legend, .obj-field, .sav-obj, .cam-img-btn, #m-camimg, #m-dev-pass, #m-dev-code, #plan-pauses, #meter-report-card, #invoice-card, #sched-card, #intru-card, #rap-tab-programmes, #rap-p-programmes, #rap-tab-compteur, #rap-p-compteur, .plan-modes label:has(input[value=pauses]), #box-card, #m-boitier, .meter-card, #m-compteur, #m-abonnement, #acc-tab-pointage, #acc-p-pointage, #m-att-fix, #m-att-hours, .acc-photo, .cam-tabs, .cam-ctl-btn, #m-camctl, #cpt-internet, #m-accinternet, [data-account-internet], .site-ident, #sav-dl-pdf, .meter-report, #pw-report-card, .acc-export-pdf, #export-form button[value=pdf]', // photo : choix de l’appareil ; objectif du mois : ajouté depuis l'ancienne page // titre lu à voix haute, que l'ancien script effaçait en remplissant la liste
  pareil: (l) => l.replace(/^(\s*)(ACTIF|SUSPENDU|EXPIRÉ|À VENIR)$/, (_, p, e) => `${p}${e[0]}${e.slice(1).toLowerCase()}`).replace(' name="nets"', ''),
  ignorer: /^GET (export\/info|boxes|meters|internet-access|site-logo|tariff-grid|recharges\/summary|anomalies|health|generator|scheduled-reports|intrusions|meters\/[^ ]+\/invoices) / // boîtiers de site : absents de l'ancienne page · l'ancienne page la relit à chaque relevé, la nouvelle seulement sur la page des rapports
});
const filtre = process.argv[2];
for (const [nom, sc] of Object.entries(scenarios(MAINTENANT))) if (!filtre || nom.includes(filtre)) await comparer(nom, sc);
bilan();

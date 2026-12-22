// Rapports et exports : une section par onglet, premier onglet ouvert d'office, choix gardé sur le poste, clavier,
// et chaque section garde son contenu (navigateur simulé, données du banc d'essai du back-office).
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const attendre = (ms = 80) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };
const donnees = JSON.parse(readFileSync(new URL('./admin-donnees.json', import.meta.url), 'utf8'));

async function ouvrir(stockage = {}) {
  const erreurs = [];
  const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.join(' '))).on('warn', () => {});
  const dom = new JSDOM(sansScripts('../admin/index.html'), { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://127.0.0.1/#reports', virtualConsole: vc });
  const w = dom.window;
  w.setInterval = () => 0;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.CSS = { escape: (s) => String(s) };
  w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
  w.Chart = class { static defaults = { font: {} }; constructor(ctx, cfg) { this.data = cfg.data; } update() {} destroy() {} };
  w.URL.createObjectURL = () => 'blob:essai';
  w.HTMLElement.prototype.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  for (const [k, v] of Object.entries(stockage)) w.localStorage.setItem(k, v);
  w.fetch = async (url, o = {}) => {
    const route = String(url).replace(/^\/api\/?/, '').split('?')[0];
    const r = donnees[`${o.method || 'GET'} ${route}`] ?? donnees[route];
    return r === undefined ? { status: 404, ok: false, json: async () => ({ error: 'Introuvable' }) } : { status: 200, ok: true, json: async () => structuredClone(r) };
  };
  w.eval(lire('../pages/theme.js'));
  w.eval(lire('../dist-essai/admin.js'));
  await attendre(300);
  return { w, d: w.document, erreurs };
}

const etat = (d) => [...d.querySelectorAll('#page-reports [role=tab]')].map((t) => `${t.id.slice(8)}:${t.getAttribute('aria-selected')}`).join(' ');
const visibles = (d) => [...d.querySelectorAll('#page-reports [role=tabpanel]')].filter((p) => p.style.display !== 'none').map((p) => p.id.slice(6)).join(' ');

let { w, d, erreurs } = await ouvrir();
const avant = erreurs.length; // erreurs déjà présentes à l'ouverture (éléments du navigateur absents du navigateur simulé)
const onglets = [...d.querySelectorAll('#page-reports [role=tab]')];
check('six onglets', onglets.length === 6, String(onglets.length));
check('intitulés : un par section', onglets.map((t) => t.textContent.trim()).join(' | ') === "Bilan et économies | Export des mesures | Qualité du courant | Compteur général | Journal du contrôle d'accès | Rapports programmés", onglets.map((t) => t.textContent.trim()).join(' | '));
check('ouvert d’office : Bilan et économies', etat(d) === 'bilan:true mesures:false courant:false compteur:false acces:false programmes:false' && visibles(d) === 'bilan', `${etat(d)} / ${visibles(d)}`);
check('un seul onglet dans l’ordre du clavier', onglets.filter((t) => t.tabIndex === 0).length === 1);
check('chaque onglet pointe son panneau', onglets.every((t) => d.getElementById(t.getAttribute('aria-controls'))?.getAttribute('aria-labelledby') === t.id));
check('le bilan est dans son panneau', Boolean(d.querySelector('#rap-p-bilan #sav-card')));
check('le formulaire d’export est dans son panneau', Boolean(d.querySelector('#rap-p-mesures #export-form')));
check('le rapport du courant est dans son panneau', Boolean(d.querySelector('#rap-p-courant #pw-report-card')));
check('le journal d’accès est dans son panneau', Boolean(d.querySelector('#rap-p-acces #acc-exp-days')));

const bandeau = d.querySelector('#page-reports .bandeau');
check('bandeau de chiffres au-dessus des onglets', Boolean(bandeau) && Boolean(bandeau.compareDocumentPosition(d.querySelector('#page-reports .page-tabs')) & w.Node.DOCUMENT_POSITION_FOLLOWING));
check('bandeau : quatre cellules, libellés du bilan', [...(bandeau?.querySelectorAll('dt') || [])].map((t) => t.textContent.trim()).join(' | ') === 'Économisé | Consommation | Hors horaires | Jours mesurés', [...(bandeau?.querySelectorAll('dt') || [])].map((t) => t.textContent.trim()).join(' | '));
check('bandeau : chaque cellule a une valeur', [...(bandeau?.querySelectorAll('dd') || [])].every((x) => x.textContent.trim().length > 0));
check('bandeau : nom accessible', Boolean(bandeau?.getAttribute('aria-label')));
onglets[2].click(); await attendre();
check('clic : Qualité du courant seul affiché', etat(d) === 'bilan:false mesures:false courant:true compteur:false acces:false programmes:false' && visibles(d) === 'courant', `${etat(d)} / ${visibles(d)}`);
check('choix gardé sur le poste', w.localStorage.getItem('yax.rapports.onglet') === 'courant');
onglets[2].dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await attendre();
check('flèche droite : onglet suivant et focus', visibles(d) === 'compteur' && d.activeElement?.id === 'rap-tab-compteur', `${visibles(d)} ${d.activeElement?.id}`);
d.getElementById('rap-tab-compteur').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await attendre();
d.getElementById('rap-tab-acces').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await attendre();
d.getElementById('rap-tab-programmes').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await attendre();
check('flèche droite au dernier : retour au premier', visibles(d) === 'bilan');
d.getElementById('rap-tab-bilan').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); await attendre();
check('flèche gauche au premier : dernier onglet', visibles(d) === 'programmes');
check('aucune erreur de plus en changeant d’onglet', erreurs.length === avant, erreurs.slice(avant, avant + 2).join(' | '));
w.close();

({ w, d, erreurs } = await ouvrir({ 'yax.rapports.onglet': 'mesures' }));
check('rouverture : dernier onglet retrouvé', visibles(d) === 'mesures' && etat(d).includes('mesures:true'), `${etat(d)} / ${visibles(d)}`);
w.close();
({ w, d } = await ouvrir({ 'yax.rapports.onglet': 'n-importe-quoi' }));
check('ancienne valeur inconnue : retour au bilan', visibles(d) === 'bilan', visibles(d));
w.close();

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

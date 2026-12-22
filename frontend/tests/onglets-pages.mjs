// Onglets de Paramètres du site, Envoi des alertes et Sauvegarde : onglet ouvert d'office, choix gardé sur le poste (une clé par page),
// clavier, contenu de chaque onglet, champ invalide d'un onglet caché ramené à l'écran, aucune erreur de plus (navigateur simulé).
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const attendre = (ms = 80) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };
const donnees = JSON.parse(readFileSync(new URL('./admin-donnees.json', import.meta.url), 'utf8'));

async function ouvrir(hash, stockage = {}) {
  const erreurs = [];
  const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.join(' '))).on('warn', () => {});
  const dom = new JSDOM(sansScripts('../admin/index.html'), { runScripts: 'outside-only', pretendToBeVisual: true, url: `http://127.0.0.1/${hash}`, virtualConsole: vc });
  const w = dom.window;
  w.setInterval = () => 0;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.CSS = { escape: (s) => String(s) };
  w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
  w.Chart = class { static defaults = { font: {} }; constructor(ctx, cfg) { this.data = cfg.data; } update() {} destroy() {} };
  w.URL.createObjectURL = () => 'blob:essai';
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLElement.prototype.scrollTo = () => {};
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

// Un élément est caché s'il l'est lui-même ou par un de ses parents (v-show)
const cache = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) if (e.style.display === 'none' || e.hidden) return true; return false; };
const tabs = (d, page) => [...d.querySelectorAll(`#${page} [role=tab]`)];
const actif = (d, page) => tabs(d, page).filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.id.replace(/^\w+-tab-/, '')).join();
const noms = (d, page) => tabs(d, page).map((t) => t.textContent.trim()).join(' | ');
const clic = async (d, id) => { d.getElementById(id).click(); await attendre(); };
const touche = async (w, el, key) => { el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true })); await attendre(); };

// ---------- Paramètres du site
{
  const { w, d, erreurs } = await ouvrir('#settings');
  const avant = erreurs.length;
  check('paramètres : quatre onglets', noms(d, 'page-settings') === 'Site | Horaires | Énergie | Accès et matériel', noms(d, 'page-settings'));
  check('paramètres : Site ouvert d’office', actif(d, 'page-settings') === 'site');
  const vu = (sel) => { const e = d.querySelector(sel); return Boolean(e) && !cache(e); };
  check('Site : sites de la passerelle, nom, identité du site', vu('#ls-card') && vu('[name=siteName]') && vu('.site-ident') && vu('#settings-form'));
  check('Site : horaires, tarif, courant, calendrier, HTTPS cachés', !vu('#set-week') && !vu('[name=currency]') && !vu('[name=lowV]') && !vu('#cal-card') && !vu('#https-card') && !vu('#settings-kv'));
  await clic(d, 'par-tab-horaires');
  check('Horaires : semaine type et calendrier, bouton Enregistrer du formulaire', vu('#set-week') && vu('#cal-card') && vu('#settings-form .btn-primary') && !vu('[name=siteName]') && !vu('#ls-card'));
  await clic(d, 'par-tab-energie');
  check('Énergie : tarif, monnaie, objectif, courant', vu('[name=currency]') && vu('.obj-field') && vu('[name=lowV]') && vu('[name=restartStepSec]') && !vu('#set-week') && !vu('#cal-card'));
  await clic(d, 'par-tab-acces');
  check('Accès et matériel : HTTPS, réglages techniques, boîtiers ; formulaire caché', vu('#https-card') && vu('#settings-kv') && vu('#box-card') && !vu('#settings-form'));
  check('choix gardé (clé de la page)', w.localStorage.getItem('yax.parametres.onglet') === 'acces');
  await touche(w, d.getElementById('par-tab-acces'), 'ArrowRight');
  check('flèche droite au dernier : retour à Site', actif(d, 'page-settings') === 'site' && d.activeElement?.id === 'par-tab-site', `${actif(d, 'page-settings')} ${d.activeElement?.id}`);
  // champ obligatoire vide dans un onglet caché : son onglet s'ouvre
  const f = d.getElementById('settings-form');
  f.elements.namedItem('lowV').value = '';
  f.requestSubmit(); await attendre();
  check('champ invalide d’un onglet caché : Énergie s’ouvre', actif(d, 'page-settings') === 'energie', actif(d, 'page-settings'));
  check('paramètres : aucune erreur de plus', erreurs.length === avant, erreurs.slice(avant, avant + 2).join(' | '));
  w.close();
}

// ---------- Envoi des alertes
{
  const { w, d, erreurs } = await ouvrir('#notifications');
  const avant = erreurs.length;
  const vu = (sel) => { const e = d.querySelector(sel); return Boolean(e) && !cache(e); };
  check('alertes : trois onglets', noms(d, 'page-notifications') === 'Destinataires | Telegram | E-mail', noms(d, 'page-notifications'));
  check('alertes : Destinataires ouvert d’office, interrupteur général toujours visible', actif(d, 'page-notifications') === 'dest' && vu('#ntf-enabled') && vu('#ntf-list') && !vu('#ntf-telegram') && !vu('#ntf-email'));
  await clic(d, 'ntf-tab-telegram');
  check('Telegram seul affiché, interrupteur visible', vu('#ntf-telegram') && !vu('#ntf-list') && !vu('#ntf-email') && vu('#ntf-enabled'));
  await clic(d, 'ntf-tab-email');
  check('E-mail seul affiché', vu('#ntf-email') && !vu('#ntf-telegram') && !vu('#ntf-list'));
  check('choix gardé (clé de la page)', w.localStorage.getItem('yax.alertes.onglet') === 'email');
  await touche(w, d.getElementById('ntf-tab-email'), 'ArrowLeft');
  check('flèche gauche : onglet précédent et focus', actif(d, 'page-notifications') === 'telegram' && d.activeElement?.id === 'ntf-tab-telegram');
  check('alertes : aucune erreur de plus', erreurs.length === avant, erreurs.slice(avant, avant + 2).join(' | '));
  w.close();
}

// ---------- Sauvegarde
{
  const { w, d, erreurs } = await ouvrir('#backup');
  const avant = erreurs.length;
  const vu = (sel) => { const e = d.querySelector(sel); return Boolean(e) && !cache(e); };
  check('sauvegarde : trois onglets', noms(d, 'page-backup') === 'Sauvegarde chiffrée | Sauvegardes automatiques | Restaurer une sauvegarde', noms(d, 'page-backup'));
  check('sauvegarde : Sauvegarde chiffrée ouverte d’office', actif(d, 'page-backup') === 'cle' && vu('#bk-key-state') && !vu('#bk-auto') && !vu('#bk-restore'));
  await clic(d, 'bk-tab-auto');
  check('Sauvegardes automatiques seules', vu('#bk-auto') && !vu('#bk-key-state') && !vu('#bk-restore'));
  await clic(d, 'bk-tab-restaurer');
  check('Restaurer seule', vu('#bk-restore') && !vu('#bk-auto') && !vu('#bk-key-state'));
  check('choix gardé (clé de la page)', w.localStorage.getItem('yax.sauvegarde.onglet') === 'restaurer');
  check('sauvegarde : aucune erreur de plus', erreurs.length === avant, erreurs.slice(avant, avant + 2).join(' | '));
  w.close();
}

// ---------- Rouverture et valeurs inconnues
{
  const a = await ouvrir('#backup', { 'yax.sauvegarde.onglet': 'auto', 'yax.parametres.onglet': 'n-importe-quoi', 'yax.alertes.onglet': 'telegram' });
  check('sauvegarde : dernier onglet retrouvé', actif(a.d, 'page-backup') === 'auto');
  check('paramètres : valeur inconnue, retour à Site', actif(a.d, 'page-settings') === 'site');
  check('alertes : dernier onglet retrouvé', actif(a.d, 'page-notifications') === 'telegram');
  a.w.close();
}

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

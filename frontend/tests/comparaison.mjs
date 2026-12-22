// Comparaison d'une ancienne page et de sa version Vue dans un navigateur simulé : mêmes réponses de l'API, mêmes gestes,
// puis même écran (éléments visibles, textes, saisies, champ actif, courbes) et mêmes requêtes.
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

export const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
export const sansScripts = (p) => lire(p).replace(/<script[\s\S]*?<\/script>/g, '');
const attendre = (ms = 30) => new Promise((ok) => setTimeout(ok, ms));
export const MAINTENANT = (() => { const d = new Date(); d.setHours(20, 0, 0, 0); return d.getTime(); })(); // hors horaires
const theme = lire('../pages/theme.js');

export function comparateur({ html, ancien, VUE_HTML, nouveau, preparer = () => {}, ignorer = null, attributsInternes = [], pareil = (l) => l, exclure = null, deballer = null, reveler = null }) {

function ouvrir(corps, js, sc) {
  const erreurs = [];
  const console_ = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.join(' '))).on('warn', () => {});
  const dom = new JSDOM(corps, { runScripts: 'outside-only', pretendToBeVisual: Boolean(sc.visible), url: `http://127.0.0.1/${sc.hash || ''}`, virtualConsole: console_ });
  const w = dom.window, journal = [], tics = [], courbes = new Set();
  const Vrai = w.Date;
  w.Date = class extends Vrai { constructor(...a) { super(...(a.length ? a : [MAINTENANT])); } static now() { return MAINTENANT; } };
  w.setInterval = (f, ms) => tics.push({ f, ms });
  // Comme un navigateur (jsdom ne le fait pas) : un champ se lit par son nom sur le formulaire
  Object.defineProperty(w.HTMLFormElement.prototype, 'code', { configurable: true, get() { return this.elements.namedItem('code') || undefined; } });
  w.matchMedia = () => ({ matches: Boolean(sc.telephone), addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.CSS = { escape: (s) => String(s) };
  w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
  w.Chart = class {
    static defaults = { font: {} };
    constructor(ctx, cfg) { this.canvas = ctx.canvas; this.data = cfg.data; courbes.add(this); }
    update() {}
    destroy() { courbes.delete(this); }
  };
  for (const [k, v] of Object.entries(sc.stockage || {})) w.localStorage.setItem(k, v);
  const api = structuredClone(sc.api);
  w.fetch = async (url, o = {}) => {
    const u = String(url).replace(/^\/api\/?/, ''), route = u.split('?')[0];
    journal.push(`${o.method || 'GET'} ${u} ${o.body || ''}`);
    let r = api[`${o.method || 'GET'} ${route}`] ?? api[route];
    if (r === undefined && route.endsWith('/history')) r = api['*history'];
    if (r === 'coupé') throw new w.TypeError('réseau');
    if (r && r.statut) return { status: r.statut, ok: r.statut < 300, json: async () => r.corps };
    if (r === undefined) return { status: 404, ok: false, json: async () => ({ error: 'Introuvable' }) };
    return { status: 200, ok: true, json: async () => structuredClone(r) };
  };
  preparer(w, sc);
  w.eval(theme);
  w.eval(js);
  return { w, journal, tics, courbes, api, erreurs };
}

// Ce qui est à l'écran : éléments visibles, attributs, textes, saisies, champ actif, courbes tracées
function photo({ w, courbes }) {
  const d = w.document, body = d.body.cloneNode(true);
  const originaux = [d.body, ...d.body.querySelectorAll('*')], copies = [body, ...body.querySelectorAll('*')];
  originaux.forEach((o, i) => {
    const c = copies[i];
    if (o.tagName === 'INPUT') c.setAttribute('data-saisie', `${o.value}${o.checked ? ' coché' : ''}`);
    if (o.tagName === 'SELECT') c.setAttribute('data-saisie', o.value);
  });
  body.querySelectorAll('#app').forEach((e) => e.replaceWith(...e.childNodes));
  body.querySelectorAll('script').forEach((e) => e.remove());
  // enveloppes que l'ancienne page n'a pas (panneaux d'onglets) : remplacées par leur contenu
  if (deballer) body.querySelectorAll(deballer).forEach((e) => e.replaceWith(...e.childNodes));
  // blocs cachés par un onglet (sans enveloppe) : l'ancienne page les affiche tous
  if (reveler) body.querySelectorAll(reveler).forEach((e) => e.style.removeProperty('display'));
  if (exclure) body.querySelectorAll(exclure).forEach((e) => e.remove());
  const com = d.createTreeWalker(body, 128), morts = [];
  while (com.nextNode()) morts.push(com.currentNode);
  morts.forEach((n) => n.remove());
  body.normalize();
  const sortie = [];
  const parcourir = (n, p) => {
    if (n.nodeType === 3) { const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t) sortie.push(p + t); return; }
    if (n.nodeType !== 1 || n.hidden) return;
    const att = [...n.attributes].filter((a) => !['checked', 'selected', 'value', 'data-html', ...attributsInternes].includes(a.name) && !(a.name === 'class' && !a.value.trim()) && !(a.name === 'style' && !a.value) && a.name !== 'data-v-app')
      .map((a) => `${a.name}="${a.name === 'class' ? a.value.trim().split(/\s+/).sort().join(' ') : a.name === 'style' ? n.style.cssText : a.value}"`).sort().join(' ');
    sortie.push(`${p}<${n.tagName.toLowerCase()} ${att}>`);
    n.childNodes.forEach((c) => parcourir(c, `${p} `));
  };
  body.childNodes.forEach((c) => parcourir(c, ''));
  const f = d.activeElement;
  sortie.push(`champ actif : ${f && f !== d.body ? `${f.tagName} ${f.id} ${f.textContent.trim().slice(0, 40)}` : 'aucun'}`);
  sortie.push(`page : ${d.title} ${d.documentElement.getAttribute('data-role')} ${d.documentElement.classList.contains('is-stale')} ${d.documentElement.getAttribute('data-theme')} ${d.documentElement.getAttribute('data-menu')}`);
  const lignes = [...courbes].filter((c) => c.canvas.isConnected).map((c) => `courbe ${c.canvas.id || c.canvas.closest('article')?.id} ${c.data.labels.length} ${c.data.datasets.map((s) => `${s.label || ''}:${JSON.stringify(s.data.filter((v) => v != null))}`).join(' ')}`).sort();
  return [...sortie.map(pareil), ...lignes];
}

async function geste(x, [action, a, b]) {
  const d = x.w.document, el = () => { const e = d.querySelector(a); if (!e) throw new Error(`introuvable : ${a}`); return e; };
  if (action === 'cliquer') el().click();
  else if (action === 'saisir') { const e = el(); e.value = b; e.dispatchEvent(new x.w.Event('input', { bubbles: true })); }
  else if (action === 'choisir') { const e = el(); e.value = b; e.dispatchEvent(new x.w.Event('change', { bubbles: true })); }
  else if (action === 'envoyer') el().dispatchEvent(new x.w.Event('submit', { bubbles: true, cancelable: true }));
  else if (action === 'aller') { x.w.location.hash = a; }
  else if (action === 'touche') d.dispatchEvent(new x.w.KeyboardEvent('keydown', { key: a, bubbles: true }));
  else if (action === 'api') x.api[a] = b;
  else if (action === 'tic') x.tics.filter((t) => t.ms === a).forEach((t) => t.f());
  await attendre(action === 'cliquer' && b ? b : a === 'relay' ? 100 : 30);
}

const requetes = (x) => x.journal.filter((l) => !ignorer?.test(l)).sort();

let echecs = 0;
async function comparer(nom, sc) {
  const a = ouvrir(html, ancien, sc), b = ouvrir(VUE_HTML, nouveau, sc);
  const etapes = [['voir'], ...(sc.gestes || [])];
  let ok = true;
  for (const [i, g] of etapes.entries()) {
    try { for (const x of [a, b]) { await geste(x, g); await attendre(100); } } catch (e) { console.log(`ÉCHEC ${nom} · étape ${i} ${g.join(' ')} : ${e.message}`); ok = false; break; }
    // ordre des requêtes d'une même étape indifférent
    if (i < (sc.depuis || 0)) continue; // état passager voulu différent (voir le scénario)
    // g[3] : champ actif volontairement différent à cette étape (voir le scénario)
    const vu = (l) => (g[3] === 'sans champ actif' ? l.filter((x) => !x.startsWith('champ actif')) : l);
    const paires = [['écran', vu(photo(a)), vu(photo(b))], ['requêtes', requetes(a), requetes(b)]];
    for (const [quoi, x, y] of paires) {
      if (x.join('\n') === y.join('\n')) continue;
      const k = [...Array(Math.max(x.length, y.length)).keys()].find((j) => x[j] !== y[j]);
      console.log(`ÉCHEC ${nom} · étape ${i} ${g.slice(0, 2).join(' ')} · ${quoi} (ligne ${k} sur ${x.length}/${y.length})\n  ancien : ${x.slice(k, k + 3).join(' ⏎ ')}\n  Vue    : ${y.slice(k, k + 3).join(' ⏎ ')}`);
      ok = false; break;
    }
    if (!ok) break;
  }
  if (b.erreurs.length > a.erreurs.length) { console.log(`ÉCHEC ${nom} · erreurs : ${b.erreurs.slice(0, 3).join(' | ')}`); ok = false; }
  if (ok) console.log(`OK    ${nom}  (${etapes.length} étapes, ${a.journal.length} requêtes, ${photo(a).length} lignes à l'écran à la fin)`); else echecs += 1;
  a.w.close(); b.w.close();
}

return { comparer, bilan: () => { console.log(`\n${echecs} scénario(s) différent(s)`); process.exit(echecs ? 1 : 0); } };
}

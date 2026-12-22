// Connexion et certificat : l'ancienne page et la page Vue doivent réagir de la même façon aux mêmes gestes.
// Après chaque geste : mêmes éléments visibles, mêmes requêtes, mêmes redirections, même champ actif.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));

function ouvrir(html, js, { search = '', protocol = 'http:', port = '3000', api }) {
  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), { runScripts: 'outside-only', url: 'http://127.0.0.1/page' });
  const w = dom.window, journal = [];
  w.__loc = { search, protocol, port, hostname: '192.168.1.4', replace: (u) => journal.push(`aller ${u}`), reload() {} };
  w.__hist = { replaceState: (a, b, u) => journal.push(`adresse ${u}`) };
  // Comme un navigateur (jsdom ne le fait pas) : un champ se lit par son nom sur le formulaire
  for (const nom of ['username', 'password', 'password2', 'code', 'login', 'file', 'phrase']) {
    Object.defineProperty(w.HTMLFormElement.prototype, nom, { configurable: true, get() { return this.elements.namedItem(nom) || undefined; } });
  }
  const restant = structuredClone(api);
  w.fetch = async (url, o = {}) => {
    const corps = typeof o.body === 'string' ? o.body : o.body ? '(fichier)' : '';
    const entetes = Object.entries(o.headers || {}).map(([k, v]) => `${k}=${v}`).join(';');
    journal.push(`${o.method || 'GET'} ${url} ${entetes} ${corps}`);
    const file = restant[url.replace(/^\//, '')];
    const r = Array.isArray(file) ? (file.length > 1 ? file.shift() : file[0]) : undefined;
    if (!r || r === 'coupé') throw new Error('réseau');
    return { status: r[0], ok: r[0] < 300, json: async () => r[1] };
  };
  w.eval(`(function (location, history) {\n${js}\n})(window.__loc, window.__hist)`);
  return { w, journal };
}

// Éléments visibles seulement, attributs triés, valeurs saisies comprises
function vue(w) {
  const sortie = [];
  const parcourir = (n, p) => {
    if (n.nodeType === 3) { const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t) sortie.push(p + t); return; }
    if (n.nodeType !== 1 || n.hidden || n.tagName === 'SCRIPT') return;
    const att = [...n.attributes].filter((a) => !(a.name === 'class' && !a.value) && a.name !== 'data-v-app').map((a) => `${a.name}="${a.value}"`).sort().join(' ');
    const saisi = n.tagName === 'INPUT' && n.type !== 'file' ? ` «${n.value}»${n.checked ? ' coché' : ''}` : '';
    sortie.push(`${p}<${n.tagName.toLowerCase()} ${att}>${saisi}`);
    n.childNodes.forEach((c) => parcourir(c, `${p} `));
  };
  w.document.body.childNodes.forEach((c) => parcourir(c, ''));
  const f = w.document.activeElement;
  sortie.push(`champ actif : ${f && f !== w.document.body ? `${f.closest('form')?.id || ''} ${f.name || f.id}` : 'aucun'}`);
  return sortie;
}

async function geste(w, [action, ...a]) {
  const d = w.document;
  if (action === 'saisir') for (const [nom, v] of Object.entries(a[1])) d.querySelector(a[0]).elements[nom].value = v;
  else if (action === 'envoyer') d.querySelector(a[0]).dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  else if (action === 'cliquer') d.querySelector(a[0]).click();
  else if (action === 'fichier') {
    const i = d.querySelector(a[0]);
    Object.defineProperty(i, 'files', { value: [new w.File(['x'], 'essai.yaxsave')], configurable: true });
    i.dispatchEvent(new w.Event('change', { bubbles: true }));
  } else if (action === 'attendre') await attendre(a[0]);
}

export async function comparer(nom, ancienne, nouvelle, scenario) {
  const a = ouvrir(ancienne.html, ancienne.js, scenario), b = ouvrir(nouvelle.html, nouvelle.js, scenario);
  const etapes = [['attendre', 80], ...(scenario.gestes || [])];
  for (const [i, g] of etapes.entries()) {
    for (const x of [a, b]) { await geste(x.w, g); await attendre(80); }
    for (const [quoi, x, y] of [['écran', vue(a.w), vue(b.w)], ['journal', a.journal, b.journal]]) {
      if (x.join('\n') === y.join('\n')) continue;
      const k = [...Array(Math.max(x.length, y.length)).keys()].find((j) => x[j] !== y[j]);
      console.log(`ÉCHEC ${nom} · étape ${i} ${g.join(' ')} · ${quoi}\n  ancien : ${x[k]}\n  Vue    : ${y[k]}`);
      a.w.close(); b.w.close();
      return false;
    }
  }
  console.log(`OK    ${nom}  (${etapes.length} étapes, ${a.journal.length} requêtes et redirections)`);
  a.w.close(); b.w.close();
  return true;
}

export const page = (ecran, mainClass) => ({
  ancienne: { html: lire(`../pages/${ecran}.html`), js: lire(`../pages/${ecran}.js`) },
  nouvelle: { html: lire(`../pages/${ecran}.html`).replace(/(<main class="[^"]*">)[\s\S]*?<\/main>/, '$1</main>'), js: lire(`../dist-essai/${ecran}.js`) }
});

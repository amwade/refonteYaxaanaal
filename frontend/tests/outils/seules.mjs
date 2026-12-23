// Pages sans menu (connexion, certificat, mural) : ouverture dans jsdom devant une fausse passerelle, gestes, puis relevé de ce qui compte :
// demandes envoyées, redirections, étape affichée, textes visibles, champ actif.
import { JSDOM } from 'jsdom';

export const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHAMPS = ['username', 'password', 'password2', 'code', 'login', 'file', 'phrase', 'name', 'email'];

export function ouvrirSeule(html, js, { search = '', protocol = 'http:', port = '3000', api = {}, stockage = {} } = {}) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://127.0.0.1/page', pretendToBeVisual: true });
  const w = dom.window, journal = [];
  for (const [k, v] of Object.entries(stockage)) w.localStorage.setItem(k, v);
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.__loc = { search, protocol, port, hostname: '192.168.1.4', href: `${protocol}//192.168.1.4${search}`, replace: (u) => journal.push(`aller ${u}`), reload: () => journal.push('recharger') };
  w.__hist = { replaceState: (a, b, u) => journal.push(`adresse ${u}`) };
  // Comme un navigateur (jsdom ne le fait pas) : un champ se lit par son nom sur le formulaire
  for (const nom of CHAMPS) Object.defineProperty(w.HTMLFormElement.prototype, nom, { configurable: true, get() { return this.elements.namedItem(nom) || undefined; } });
  const restant = structuredClone(api);
  w.fetch = async (url, o = {}) => {
    const corps = typeof o.body === 'string' ? o.body : o.body ? '(fichier)' : '';
    const entetes = Object.entries(o.headers || {}).filter(([k, v]) => !(k === 'Content-Type' && !corps && v)).map(([k, v]) => `${k}=${v}`).join(';');
    const chemin = String(url).replace(/[?&]vue=supervision/, '');
    journal.push(`${o.method || 'GET'} ${chemin}${entetes ? ` ${entetes}` : ''}${corps ? ` ${corps}` : ''}`);
    const file = restant[chemin.replace(/^\//, '')];
    const r = Array.isArray(file) ? (file.length > 1 ? file.shift() : file[0]) : undefined;
    if (!r || r === 'coupé') throw new Error('réseau');
    return { status: r[0], ok: r[0] < 300, json: async () => r[1] };
  };
  w.eval(`(function (location, history) {\n${js}\n})(window.__loc, window.__hist)`);
  return { w, journal };
}

export async function geste(w, [action, ...a]) {
  const d = w.document;
  if (action === 'saisir') for (const [nom, v] of Object.entries(a[1])) d.querySelector(a[0]).elements[nom].value = v;
  else if (action === 'envoyer') d.querySelector(a[0]).dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  else if (action === 'cliquer') d.querySelector(a[0]).click();
  else if (action === 'fichier') {
    const i = d.querySelector(a[0]);
    Object.defineProperty(i, 'files', { value: [new w.File(['x'], 'essai.yaxsave')], configurable: true });
    i.dispatchEvent(new w.Event('change', { bubbles: true }));
  } else if (action === 'attendre') await attendre(a[0]);
  await attendre(80);
}

const visible = (e) => { for (let x = e; x; x = x.parentElement) if (x.hidden) return false; return true; };
// Ce que voit et peut faire la personne, sans le balisage : formulaire ouvert, champs et valeurs, message, erreur, boutons, champ actif
export function releverSeule(w) {
  const d = w.document, texte = (s) => { const e = [...d.querySelectorAll(s)].find(visible); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  const f = d.activeElement;
  const etape = [...d.querySelectorAll('form[id],div[id^=f-]')].filter(visible).map((x) => x.id).join(' ');
  return { etape, note: texte('#note'), erreurs: [...d.querySelectorAll('[role=alert]')].filter((e) => visible(e) && e.id !== 'note').map((e) => e.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean),
    champs: [...d.querySelectorAll('input,textarea')].filter((i) => visible(i) && (i.name || i.id)).map((i) => `${i.name || i.id}=${i.type === 'file' ? '(fichier)' : i.type === 'checkbox' ? i.checked : i.value}${i.required ? ' *' : ''}`),
    actif: f && f !== d.body ? `${f.closest('form')?.id || ''} ${f.name || f.id}`.trim() : '' };
}
export async function derouler(html, js, scenario) {
  const { w, journal } = ouvrirSeule(html, js, scenario), etapes = [];
  await attendre(80);
  for (const g of [null, ...(scenario.gestes || [])]) { if (g) await geste(w, g); etapes.push(releverSeule(w)); }
  const texte = w.document.body.textContent.replace(/\s+/g, ' ').trim();
  w.close();
  return { journal, etapes, texte };
}

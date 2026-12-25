// Ouvre l'espace client ou la supervision dans jsdom, devant une fausse passerelle, pour essayer un écran comme un utilisateur.
//   const e = await ouvrir({ app: 'client', page: 'devices', role: 'manager', api: { 'POST /devices/:id/switch': { ok: true } } });
//   e.cliquer('.switch'); await e.jusqua(() => e.appels.some((a) => a.cle === 'POST /devices/:id/switch')); e.fermer();
// api : 'MÉTHODE /chemin' → réponse (objet), ou fonction ({ corps, id, chemin, params }) → réponse ; { statut, corps } pour une erreur.
// Sans entrée, une lecture rend la réponse relevée sur le banc (releve.json), une écriture inconnue est une erreur d'essai.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const ICI = dirname(fileURLToPath(import.meta.url));
const brut = JSON.parse(readFileSync(join(ICI, 'releve.json'), 'utf8'));
// Instants relevés ramenés à maintenant
const decaler = (x, d) => (typeof x === 'number' && x > 1.6e12 && x < 2.5e12 ? x + d : Array.isArray(x) ? x.map((y) => decaler(y, d)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, decaler(v, d)])) : x);
export const releve = (cle, vue = 'complet') => { const v = brut[`${vue} ${cle}`]; return v === undefined ? undefined : decaler(v, Date.now() - brut.a); };

let ok = 0, ko = 0;
export const check = (nom, cond, detail = '') => { if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${typeof detail === 'string' ? detail.slice(0, 300) : JSON.stringify(detail)?.slice(0, 300)}`); } };
export const fin = () => { console.log(`${ok} OK, ${ko} échec${ko > 1 ? 's' : ''}`); process.exit(ko ? 1 : 0); };
export const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

const ROLES = { admin: { role: 'admin', roleLabel: 'Administrateur', can: { operate: true, manage: true, admin: true } }, manager: { role: 'manager', roleLabel: 'Gestionnaire de site', can: { operate: true, manage: true, admin: false } }, operator: { role: 'operator', roleLabel: 'Opérateur', can: { operate: true, manage: false, admin: false } } };
export const compte = (role, plus = {}) => ({ ...releve('/auth/me').user, username: role, name: `Essai ${role}`, ...ROLES[role], ...plus });

const jours = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d.getTime(); };
const graphique = (q) => { const p = q.get('period') || 'day', n = p === 'day' ? 12 : p === 'week' ? 7 : 30, pas = p === 'day' ? 7200000 : 86400000, t = jours(p === 'day' ? 0 : n - 1);
  return { period: p, source: 'meter', name: 'Compteur principal', from: t, to: Date.now(), bars: Array.from({ length: n }, (_, i) => ({ ts: t + i * pas, end: t + (i + 1) * pas, kwh: 1 + (i % 4) / 2, offKwh: null, peakKwh: 0, future: false })), kwh: 18.5, coverage: 100, since: null, previous: { kwh: 21, coverage: 100 }, cmpPct: -12, cost: 1850, currency: 'FCFA' }; };
const scene = (id, name, detail) => ({ id, name, detail, configured: id !== 'away', description: "Éteint l'éclairage (3)", on: { types: [], devices: [] }, off: { types: ['light'], devices: [] }, arm: null, needsCode: false, suggested: { on: { types: [], devices: [] }, off: { types: ['light'], devices: [] }, arm: null }, active: false, last: null });
// Réponses des routes ajoutées par la refonte (docs/refonte/CONTRATS.md), pour un écran qui s'en sert
const AJOUTS = {
  'GET /energy/chart': ({ params }) => graphique(params),
  'GET /scenes': { site: 'principal', scenes: [scene('arrival', 'Retour à la maison', 'Lumières et confort'), scene('night', 'Mode nuit', 'Éclairage réduit'), scene('away', 'Mode absence', 'Éteindre et armer'), scene('eco', 'Éco énergie', 'Réduire les usages')], options: { types: [{ id: 'light', label: 'Éclairage', count: 3 }], devices: [], alarms: [] } },
  'GET /solar': { configured: false }, 'GET /events/read': { at: null }, 'GET /diagnostic': { at: null, checks: [] },
  'GET /subscription': { enabled: false, everyMin: 5, sent: { v: 1, version: '1.0.0', sites: 1, devices: 4, devicesOnline: 3 } },
  'GET /interventions': { list: [], statuses: [{ id: 'todo', label: 'À planifier' }, { id: 'planned', label: 'Planifiée' }, { id: 'doing', label: 'En cours' }, { id: 'done', label: 'Terminée' }, { id: 'cancelled', label: 'Annulée' }] }
};
const LUES = Object.keys(brut).filter((k) => k !== 'a').map((k) => k.replace(/^(complet|reduit) /, ''));

export async function ouvrir({ app = 'client', page = 'dashboard', ui = 'nexus', role = app === 'client' ? 'admin' : '', moi = null, api = {}, hosted = false, largeur = 1440, stockage = {} } = {}) {
  const fichier = join(ICI, '../../dist-essai', `${app}.js`);
  if (!existsSync(fichier)) throw new Error(`Construire d'abord l'écran : node tests/outils/construire.mjs ${app}`);
  const erreurs = [], vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) erreurs.push(e.message); });
  vc.on('error', (...a) => erreurs.push(a.map(String).join(' '))); vc.on('warn', (...a) => { if (/Vue warn/.test(String(a[0]))) erreurs.push(a.map(String).join(' ')); });
  const dom = new JSDOM(`<!DOCTYPE html><html lang="fr" data-app="${app === 'client' ? 'admin' : 'front'}"${hosted ? ' data-hosted="1"' : ''}><head><meta name="theme-color" content=""></head><body><div id="app"></div></body></html>`,
    { url: `http://127.0.0.1:3001${app === 'client' ? '/admin/' : '/'}#${page}`, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  const { window: win } = dom, doc = win.document, appels = [];
  Object.assign(win, { innerWidth: largeur, scrollTo: () => {}, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) });
  win.localStorage.setItem('yax.ui', ui);
  for (const [k, v] of Object.entries(stockage)) win.localStorage.setItem(k, v);
  win.HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  win.HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };
  win.URL.createObjectURL = () => 'blob:essai'; win.URL.revokeObjectURL = () => {};
  const utilisateur = moi || (role ? compte(role) : null);
  const table = { 'POST /auth/touch': { ok: true }, 'POST /auth/logout': { ok: true }, ...AJOUTS, ...api };
  // « GET /devices/:id/switch » reconnaît /devices/lampe-hall/switch ; la clé la plus précise l'emporte
  const motif = (cle) => new RegExp(`^${cle.split('?')[0].replace(/:[a-z]+/gi, '([^/]+)')}$`);
  const trouver = (m, chemin, q) => Object.keys(table).filter((k) => k.startsWith(`${m} `)).map((k) => ({ k, r: motif(k.slice(m.length + 1)).exec(chemin), exact: k.includes('?') ? k.split('?')[1].split('&').every((x) => q.includes(x)) : true }))
    .filter((x) => x.r && x.exact).sort((a, b) => (b.k.includes('?') - a.k.includes('?')) || (a.k.match(/:/g)?.length || 0) - (b.k.match(/:/g)?.length || 0))[0];
  win.fetch = async (adresse, opts = {}) => {
    const u = new URL(adresse, win.location.href), m = opts.method || 'GET', chemin = u.pathname.replace(/^\/api/, ''), reduit = u.searchParams.get('vue') === 'supervision' || !utilisateur;
    u.searchParams.delete('vue');
    let corps; try { corps = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body; } catch { corps = opts.body; }
    const t = trouver(m, chemin, u.search), rep = (statut, b, type = 'application/json') => new win.Response(type === 'application/json' ? JSON.stringify(b) : b, { status: statut, headers: { 'Content-Type': type } });
    appels.push({ cle: t?.k.split('?')[0] || `${m} ${chemin}`, methode: m, chemin, recherche: u.search, reduit, corps });
    if (t) { const v = typeof table[t.k] === 'function' ? await table[t.k]({ corps, id: t.r[1] && decodeURIComponent(t.r[1]), chemin, params: u.searchParams }) : table[t.k]; return v?.statut ? rep(v.statut, v.corps ?? { error: 'Erreur' }) : v instanceof win.Response ? v : rep(200, v); }
    if (m === 'GET') {
      if (chemin === '/auth/me') return rep(200, { ...releve('/auth/me'), user: utilisateur });
      const cle = LUES.find((k) => k === `${chemin}${u.search}`) || LUES.find((k) => k.split('?')[0] === chemin && u.search.includes(k.split('?')[1] || '')) || LUES.find((k) => motif(k).test(chemin));
      const v = cle && (releve(cle, reduit ? 'reduit' : 'complet') ?? releve(cle, 'complet') ?? releve(cle, 'reduit'));
      if (v !== undefined && v !== '') return rep(200, v);
      return rep(404, { error: `Route sans donnée d'essai : ${chemin}` });
    }
    erreurs.push(`écriture sans réponse d'essai : ${m} ${chemin}`);
    return rep(500, { error: "Écriture sans réponse d'essai" });
  };
  if (!win.Response) { win.Response = globalThis.Response; win.Headers = globalThis.Headers; win.Request = globalThis.Request; }
  win.structuredClone ||= globalThis.structuredClone; win.TextEncoder ||= globalThis.TextEncoder;
  win.eval(readFileSync(fichier, 'utf8'));
  const e = {
    win, doc, appels, erreurs,
    $: (s, dans = doc) => dans.querySelector(s), $$: (s, dans = doc) => [...dans.querySelectorAll(s)],
    texte: (s = '.main') => (doc.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim(),
    // sélecteur, élément, ou « texte:Libellé » pour un bouton
    trouver: (s) => (typeof s !== 'string' ? s : s.startsWith('texte:') ? [...doc.querySelectorAll('button, a, summary, label')].find((b) => b.textContent.replace(/\s+/g, ' ').trim() === s.slice(6)) || [...doc.querySelectorAll('button, a, summary, label')].find((b) => b.textContent.includes(s.slice(6))) : doc.querySelector(s)),
    cliquer: (s) => { const b = e.trouver(s); if (!b) throw new Error(`Introuvable : ${s}`); b.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); return b; },
    remplir: (s, v) => { const c = e.trouver(s); if (!c) throw new Error(`Champ introuvable : ${s}`); if (c.type === 'checkbox' || c.type === 'radio') c.checked = Boolean(v); else c.value = v; for (const t of ['input', 'change']) c.dispatchEvent(new win.Event(t, { bubbles: true })); return c; },
    soumettre: (s = '#modal form') => e.trouver(s).dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })),
    jusqua: async (cond, ms = 2500) => { const t = Date.now(); while (Date.now() - t < ms) { if (cond()) return true; await attendre(15); } return false; },
    appel: (cle) => [...appels].reverse().find((a) => a.cle === cle),
    fermer: () => { dom.window.close(); }
  };
  await e.jusqua(() => doc.querySelector('.main h1'));
  await attendre(40);
  return e;
}

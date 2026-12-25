// Console de l'éditeur dans jsdom, devant une vraie console en mémoire (port 4110, données temporaires) :
// 1. fidélité à la maquette : feuille de style mot pour mot, puis les 9 pages et 9 fenêtres comparées à celles de console.html
//    ouvertes avec les mêmes données (balises, classes, icônes et textes, sauf la liste CHANGES) ;
// 2. parcours complet : connexion, console vide, formule, client, facture, paiement, ticket, clé d'usage, compte, session finie.
// Usage : node tests/outils/construire.mjs saas saas-connexion && node tests/console-saas.mjs
import { createRequire } from 'node:module';
import http from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const require = createRequire(import.meta.url), { creerConsole } = require('../../backend/saas/console.js');
const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const PORT = 4110, BASE = `http://127.0.0.1:${PORT}`, JOUR = 86400000, MOT = 'motdepasse-essai-1';
const REF = lire('../../Yaxaanaal_V8/reference/console.html'), JS = { saas: lire('../dist-essai/saas.js'), connexion: lire('../dist-essai/saas-connexion.js') };
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok += 1; else { ko += 1; console.log(`ÉCHEC ${nom} ${(typeof detail === 'string' ? detail : JSON.stringify(detail) || '').slice(0, 500)}`); } };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const jour = (n) => new Date(Date.now() + n * JOUR).toISOString().slice(0, 10);
const temporaires = [];

let decalage = 0;
async function lancer() {
  const dossier = mkdtempSync(join(tmpdir(), 'yax-saas-ecran-'));
  temporaires.push(dossier);
  const app = creerConsole({ dossier, horloge: () => Date.now() + decalage });
  await app.comptes.premier({ name: 'Super Admin', username: 'essai', password: MOT }, { ip: '127.0.0.1', local: true, nom: 'essai', secure: false });
  const s = http.createServer(app.gerer);
  await new Promise((r) => s.listen(PORT, '127.0.0.1', r));
  return { app, fermer: async () => { s.closeAllConnections(); await new Promise((r) => s.close(r)); app.fermer(); } };
}

// jsdom n'a ni fenêtre modale ni navigation : la première est imitée, la seconde est notée
function completer(w) {
  w.HTMLDialogElement.prototype.showModal = function ouvrir() { this.open = true; };
  w.HTMLDialogElement.prototype.close = function fermer() { if (this.open) { this.open = false; this.dispatchEvent(new w.Event('close')); } };
  w.scrollTo = () => {};
}
const fenetres = [];
async function page(nom, cookie = { v: '' }, adresse = '/') {
  const journal = [], navigations = [], vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (/navigation/i.test(e.message)) navigations.push(e.message); else journal.push(e.message); });
  vc.on('error', (...a) => journal.push(a.join(' '))); vc.on('warn', (...a) => journal.push(a.join(' ')));
  const dom = new JSDOM('<!doctype html><html lang="fr"><body><div id="root"></div></body></html>', { url: BASE + adresse, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc }), w = dom.window;
  completer(w);
  let enCours = 0;
  w.fetch = async (u, o = {}) => {
    enCours += 1;
    try {
      const r = await fetch(BASE + u, { ...o, redirect: 'manual', headers: { ...o.headers, Origin: BASE, ...(cookie.v && { Cookie: cookie.v }) } });
      const c = r.headers.get('set-cookie'); if (c) cookie.v = c.split(';')[0];
      return r;
    } finally { enCours -= 1; }
  };
  // Attendre la fin des requêtes puis le temps d'affichage : une machine lente met plus de 200 ms à vérifier un mot de passe
  const calme = async (ms) => { do { await attendre(ms); } while (enCours > 0); };
  w.eval(JS[nom]);
  fenetres.push(w);
  await calme(120);
  const $ = (s) => w.document.querySelector(s), $$ = (s) => [...w.document.querySelectorAll(s)];
  const clic = async (cible, texte) => { const b = typeof cible === 'string' ? $$(cible).find((x) => !texte || x.textContent.trim() === texte) : cible; if (!b) throw new Error(`introuvable : ${cible} ${texte || ''}`); b.click(); await calme(70); };
  const saisir = (valeurs) => { for (const [k, v] of Object.entries(valeurs)) { const i = $(`[name="${k}"]`); if (i.tagName === 'SELECT' && ![...i.options].some((x) => x.value === v)) i.value = [...i.options].find((x) => x.textContent.startsWith(v)).value; else i.value = v; i.dispatchEvent(new w.Event(i.tagName === 'SELECT' ? 'change' : 'input')); } };
  const envoyer = async () => { $('form').dispatchEvent(new w.Event('submit', { cancelable: true })); await calme(200); };
  return { w, $, $$, clic, saisir, envoyer, calme, cookie, journal, navigations, aller: (i) => clic($$('nav .nav-btn')[i]), texte: (s) => $(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null };
}
const connecter = async () => { const c = { v: '' }, r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ username: 'essai', password: MOT }) }); c.v = r.headers.get('set-cookie').split(';')[0]; return c; };

try {
  // ---------- 1. Fidélité ----------
  const propre = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, '').trim();
  check('feuille de style de la maquette, mot pour mot', propre([...REF.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')) === propre(lire('../src/console/maquette.css')));

  let c = await lancer();
  const g = c.app.gestion, ids = [];
  decalage = -20 * JOUR;
  for (const [id, price, sites, devices] of [['home', 4000, 1, 25], ['business', 30000, 5, 160], ['entreprise', 90000, 20, 900]]) g.configurer(id, { price, sites, devices }, 'Essai');
  const PARC = [['Client A', 'business', 3, 72, 1, 'Actif'], ['Client <B>', 'home', 1, 12, 0, 'Actif'], ['Client C', 'entreprise', 2, 348, 0, 'Suspendu'], ['Client D', 'business', 0, 0, 0, 'Essai']];
  PARC.forEach(([name, plan], i) => ids.push(g.creerClient({ name, plan, status: 'Actif', renew: jour(i * 5 + 2), email: i ? '' : 'contact@client-a.exemple' }, 'Essai').client.id));
  for (const [i, e, d] of [[0, -18, -5], [2, -17, -10], [1, -11, 4], [3, -8, 7]]) { decalage = e * JOUR; g.facturer({ client: ids[i], due: jour(d) }, 'Essai'); }
  decalage = -2 * JOUR; g.regler({ invoice: 'FAC-0002', method: 'Mobile Money' }, 'Essai'); decalage = 0;
  PARC.forEach(([, , sites, devices, down, status], i) => {
    if (status !== 'Actif') g.modifierClient(ids[i], { status }, 'Essai');
    for (let k = 0; k < sites; k++) { const { key } = g.raccorder(ids[i], { name: `Passerelle ${k + 1}` }, 'Essai'), n = k ? Math.floor(devices / sites) : devices - Math.floor(devices / sites) * (sites - 1); decalage = k < down ? -JOUR : 0; c.app.usage.recevoir(key, { v: 1, version: '3.0.0', sites: 1, devices: n, devicesOnline: n }, '192.0.2.1'); decalage = 0; }
  });
  g.ouvrirTicket({ client: ids[0], title: 'Relevés absents' }, 'Essai'); g.ouvrirTicket({ client: ids[1], title: 'Question sur la facture' }, 'Essai'); g.avancerTicket(2, { state: 'En cours' }, 'Essai');
  const e = g.etat(), P = e.plans.map((p) => p.id), rang = (id) => ids.indexOf(id);
  const donnees = { plans: e.plans.map((p) => [p.name, p.price, p.sites, p.devices]), clients: e.clients.map((x) => ({ name: x.name, plan: P.indexOf(x.plan), sites: x.sites, devices: x.devices, down: x.offline, status: x.status, renew: x.renew, email: x.email })),
    bills: e.invoices.map((f) => ({ c: rang(f.client), amount: f.amount, due: f.due, issued: f.issued, paid: f.paid || '', method: f.method || 'Virement', plan: f.plan })), tickets: e.tickets.map((t) => ({ c: rang(t.client), title: t.title, state: t.state })), audit: [] };

  const m = new JSDOM(REF, { url: 'http://maquette.exemple/', runScripts: 'outside-only' }).window;
  completer(m);
  fenetres.push(m);
  m.localStorage.setItem('ya-saas-v4-demo', JSON.stringify(donnees));
  m.eval(/<script>([\s\S]*?)<\/script>/.exec(REF)[1]);
  // Textes de démonstration remplacés, et rien d'autre
  const CHANGES = new Map([['Simulation · Super admin', 'Super admin · Super Admin'], ['Vue client', 'Se déconnecter'], ['Grille de démonstration en FCFA', 'Grille tarifaire et quotas, en FCFA'], ['Règlements simulés · total 90 000 FCFA', 'Règlements reçus · total 90 000 FCFA'],
    ['Historique local des actions de démonstration', 'Historique des actions sur la console'], ['Maquette privée · Données fictives enregistrées dans ce navigateur. Aucun paiement, envoi ou accès aux installations réelles.', 'Les paiements sont saisis à la main : la console ne débite aucun compte et n’envoie aucune facture.'],
    ['E-mail de contact fictif', 'E-mail de contact'], ['Tarif mensuel fictif en FCFA', 'Tarif mensuel en FCFA'], ['Nouvelle facture simulée', 'Nouvelle facture'], ['Simuler un règlement', 'Enregistrer un paiement'], ['Aucun débit réel.', 'Argent déjà reçu seulement : l’enregistrement est définitif.'],
    ['Réservée aux abonnements actifs. Aucun envoi réel.', 'Réservée aux abonnements actifs. Aucun envoi au client.'], ['Les changements restent dans la maquette. Aucune interruption des équipements.', 'Suspendre un abonnement n’arrête aucun équipement chez le client. Les factures déjà créées ne changent pas.'], ['FAC-0001 · Simulation', 'FAC-0001'], ['FAC-0002 · Simulation', 'FAC-0002']]);
  // Arbre d'un élément : balise, classes, icône, texte. « Vue client » (lien) et l'avatar (bloc) sont devenus un bouton et son contenu.
  const arbre = (el, maquette) => {
    const out = [];
    (function voir(x) {
      const texte = [...x.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').replace(/\s+/g, ' ').trim();
      let nom = x.tagName.toLowerCase();
      if (maquette && (x.matches('a.nav-btn') || x.matches('.topbar > .identity:last-child'))) nom = 'button';
      if (maquette && x.matches('.avatar')) nom = 'span';
      const dessin = nom === 'svg' && !(maquette && x.closest('a.nav-btn')) && !x.closest('.sidebar-bottom') ? x.outerHTML.replace(/\s*<!--.*?-->/g, '') : '';
      out.push([nom, [...x.classList].sort().join('.'), dessin, (maquette && CHANGES.get(texte)) || texte, nom === 'button' ? x.type || 'button' : nom === 'input' ? x.type : '', nom === 'input' || nom === 'select' ? x.value.replace(/^c\d$|^\d$|^(home|business|entreprise|Actif|Essai|Suspendu|Virement)$/, 'choix') : '', nom === 'option' ? x.selected : ''].join('|'));
      if (nom !== 'svg') for (const y of x.children) voir(y);
    }(el));
    return out;
  };
  const comparer = (nom, a, b) => { const i = a.findIndex((x, k) => x !== b[k]); check(`${nom} : même balisage que la maquette (${a.length} éléments)`, i < 0 && a.length === b.length, i < 0 ? `${a.length} au lieu de ${b.length}` : `${a[i]} → ${b[i]}`); };
  let p = await page('saas', await connecter());
  for (let i = 0; i < 9; i++) {
    m.document.querySelector(`[data-do=page][data-id="${i}"]`).click();
    await p.aller(i);
    const a = arbre(m.document.querySelector('#root'), true), b = arbre(p.$('#root'), false);
    if (i === 8) { const court = (l) => l.slice(0, l.findIndex((x) => x.startsWith('tbody'))); comparer('Journal d’audit', court(a), court(b)); } else comparer(p.texte('h1'), a, b);
  }
  const F = [['client', 3, 1, '#rows .link', 'Client D'], ['new', 0, 1, '.head .btn'], ['edit', 1, 3, '#rows tbody tr:nth-child(2) .btn'], ['plan', 1, 2, '#rows tbody tr:nth-child(2) .btn'], ['invoice', 0, 4, '.head .btn'], ['bill', 1, 4, '#rows .link', 'FAC-0002'], ['bill', 0, 4, '#rows .link', 'FAC-0001'], ['pay', 0, 4, '#rows tbody tr:nth-child(2) .btn'], ['newticket', 0, 7, '.head .btn']];
  for (const [quoi, i, n, cible, texte] of F) {
    const b = m.document.createElement('button'); Object.assign(b.dataset, { do: quoi, id: String(i) }); m.document.body.append(b); b.click(); b.remove();
    await p.aller(n); await p.clic(cible, texte);
    const ici = arbre(p.$('#dialog'), false), passerelles = ici.findIndex((x) => x.includes('|Passerelles|'));
    if (quoi === 'client') { check('fiche client : ligne « Passerelles » ajoutée', passerelles > 0 && ici[passerelles + 2].includes('Raccorder une passerelle')); ici.splice(passerelles - 1, 4); }
    comparer(`fenêtre « ${p.texte('#dialog h2')} »`, arbre(m.document.querySelector('#dialog'), true), ici);
    p.$('#dialog').close(); m.document.querySelector('#dialog').close(); await attendre(20);
  }
  check('texte d’un client jamais lu comme du HTML', p.$('b:not([class])') !== null && !p.$$('#rows b').some((x) => x.textContent === ''));
  await p.aller(4); p.$('#search').value = 'client a'; p.$('#search').dispatchEvent(new p.w.Event('input')); await attendre(30);
  check('recherche : factures du client', p.$$('#rows tbody tr').length === 1 && p.texte('#rows tbody tr').includes('Client A'));
  p.$('#filter').value = 'Payée'; p.$('#filter').dispatchEvent(new p.w.Event('change')); await attendre(30);
  check('recherche sans résultat', p.texte('#rows .empty') === 'Aucun résultat');
  await p.aller(3);
  check('recherche et état remis à zéro au changement de page', p.$('#search').value === '' && p.$('#filter').value === '' && p.$$('#rows tbody tr').length === 4);
  check('aucune erreur ni avertissement', p.journal.length === 0, p.journal);
  await c.fermer();

  // ---------- 2. Parcours ----------
  c = await lancer();
  let x = await page('connexion', { v: '' }, '/connexion?expire=1');
  check('connexion : session expirée annoncée', x.texte('.note') === 'Session expirée : reconnectez-vous.' && x.texte('.panel h2') === 'Console de gestion');
  x.saisir({ username: 'essai', password: 'mauvais-mot' }); await x.envoyer();
  check('mauvais mot de passe : dit, sans quitter la page', /encore 4 essais/.test(x.texte('#err')) && !x.navigations.length, x.texte('#err'));
  x.saisir({ password: MOT }); await x.envoyer();
  check('bonne connexion : console ouverte', x.navigations.length === 1 && x.cookie.v.startsWith('yax_console='), x.texte('#err') || '');

  p = await page('saas', x.cookie);
  check('console vide : chiffres à zéro, aucune donnée de démonstration', p.$$('.metric b').map((b) => b.textContent.replace(/\s/g, ' ')).join() === '0,0 FCFA,0 FCFA,0 / 0' && p.texte('.empty') === 'Aucune facture à encaisser', p.$$('.metric b').map((b) => b.textContent));
  await p.aller(2);
  check('formules « À définir », sans prix proposé', p.$$('#rows tbody tr').map((t) => [...t.cells].map((y) => y.textContent).join('|')).join(' ') === 'Home|À définir|À définir|À définir|0|Configurer Business|À définir|À définir|À définir|0|Configurer Entreprise|À définir|À définir|À définir|0|Configurer');
  for (const [i, vide] of [[1, 'Aucun client enregistré'], [3, 'Aucun client enregistré'], [4, 'Aucune facture créée'], [5, 'Aucun paiement enregistré'], [6, 'Aucun client enregistré'], [7, 'Aucune demande enregistrée']]) { await p.aller(i); check(`page ${i} vide : ${vide}`, p.texte('#rows .empty') === vide, p.texte('#rows .empty')); }
  await p.aller(1); await p.clic('.head .btn');
  check('client impossible sans formule configurée', /Aucune formule n’est configurée/.test(p.texte('#dialog p')) && !p.$('#dialog .primary'));
  await p.clic('#dialog .btn', 'Offres et quotas');
  check('la fenêtre mène aux formules', p.texte('h1') === 'Offres et quotas' && !p.$('#dialog').open);
  await p.clic('#rows tbody tr:nth-child(1) .btn');
  p.saisir({ price: '4000', sites: '1', devices: '25' }); await p.envoyer();
  check('formule configurée, message affiché', p.texte('#toast') === 'Offre mise à jour · Home' && p.$('#toast').classList.contains('visible') && !p.$('#dialog').open && p.texte('#rows tbody tr').startsWith('Home4 000 FCFA125'), p.texte('#rows tbody tr'));
  await p.aller(1); await p.clic('.head .btn');
  check('formules non configurées : non choisissables', [...p.$('[name=plan]').options].map((o) => o.disabled).join() === 'false,true,true');
  p.saisir({ name: '   ' }); await p.envoyer();
  check('nom vide refusé dans la fenêtre', p.texte('#err') === 'Indiquez un nom.' && p.$('#dialog').open);
  p.saisir({ name: 'Client Neuf', email: 'a@b.exemple' }); await p.envoyer();
  check('client créé à l’essai', p.texte('#toast') === 'Client créé · Client Neuf · Essai' && p.texte('#rows tbody tr').includes('Essai'), p.texte('#toast'));
  await p.aller(4); await p.clic('.head .btn');
  check('mensualité annoncée', p.texte('#price') === 'Une mensualité · 4 000 FCFA');
  await p.envoyer();
  check('facture refusée pour un essai', p.texte('#err') === 'Cet abonnement est en essai ou suspendu.');
  await p.aller(3); await p.clic('#rows tbody .btn'); p.saisir({ status: 'Actif' }); await p.envoyer();
  await p.aller(4); await p.clic('.head .btn'); p.saisir({ due: jour(-1) }); await p.envoyer();
  check('échéance passée refusée', p.texte('#err') === 'Échéance antérieure à la date d’émission.');
  p.saisir({ due: jour(10) }); await p.envoyer();
  check('facture créée', p.texte('#toast') === 'FAC-0001 créée · Client Neuf' && p.$$('#rows tbody tr').length === 1);
  await p.clic('.head .btn'); await p.envoyer();
  check('seconde facture du jour refusée', /Une facture a déjà été créée aujourd’hui/.test(p.texte('#err')));
  p.$('#dialog').close(); await p.clic('#rows .btn', 'Enregistrer un paiement'); p.saisir({ method: 'Espèces' }); await p.envoyer();
  check('paiement enregistré', p.texte('#toast').replace(/\s/g, ' ') === 'FAC-0001 réglée · 4 000 FCFA' && p.texte('#rows tbody .btn') === 'Détails');
  await p.aller(7); await p.clic('.head .btn'); p.saisir({ title: 'Demande d’essai' }); await p.envoyer();
  for (const [bouton, etat] of [['Prendre en charge', 'En cours'], ['Résoudre', 'Résolu'], ['Rouvrir', 'Ouvert']]) { await p.clic('#rows .btn', bouton); await attendre(100); check(`ticket : ${bouton} → ${etat}`, p.texte('#rows .pill') === etat, p.texte('#rows .pill')); }

  await p.aller(6);
  check('sans passerelle : non provisionné', p.texte('#rows tbody tr') === 'Client Neuf0 / 000 %Non provisionné', p.texte('#rows tbody tr'));
  await p.clic('#rows .link', 'Client Neuf'); await p.clic('#dialog .link', 'Raccorder une passerelle'); await p.envoyer();
  const cle = p.texte('#dialog .secret');
  check('clé d’usage montrée', /^YAXS1-[\w-]{43}$/.test(cle) && /Copiez cette clé maintenant/.test(p.texte('#dialog p')), cle);
  const echap = new p.w.Event('cancel', { cancelable: true }); p.$('#dialog').dispatchEvent(echap);
  check('Échap ne ferme pas la clé', echap.defaultPrevented);
  await p.clic('#dialog .primary');
  check('retour à la fiche, clé disparue de la page', p.texte('#dialog h2') === 'Client Neuf' && p.texte('.passerelle .pill') === 'En attente' && !p.w.document.documentElement.outerHTML.includes(cle));
  let r = await fetch(`${BASE}/api/usage`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cle}` }, body: JSON.stringify({ v: 1, version: '3.0.0', sites: 1, devices: 20, devicesOnline: 18 }) });
  p.$('#dialog').close(); p.w.document.dispatchEvent(new p.w.Event('visibilitychange')); await p.calme(120);
  check('relevé reçu : la page le montre', r.status === 200 && p.texte('#rows tbody tr') === 'Client Neuf1 / 12080 %En ligne', p.texte('#rows tbody tr'));
  await p.clic('#rows .link', 'Client Neuf'); await p.clic('.passerelle .link', 'Retirer');
  check('retrait : confirmation demandée', /sa clé sera refusée/.test(p.texte('#dialog p')));
  await p.envoyer();
  check('passerelle retirée', p.texte('#toast') === 'Passerelle retirée · Client Neuf · Passerelle 1' && p.texte('#rows tbody tr').includes('Non provisionné'));
  await p.aller(8); await attendre(80);
  check('journal : auteur et action, la plus récente en tête', /Super admin · Super AdminPasserelle retirée/.test(p.texte('#rows tbody tr')) && !p.$$('#rows button').length, p.texte('#rows tbody tr'));

  await p.clic('button.identity');
  await attendre(80);
  check('mon compte', p.texte('#dialog h2') === 'Mon compte' && p.texte('.passerelle').includes('Super Admin (vous)'), p.texte('#dialog'));
  await p.clic('#dialog .link', 'Activer'); p.saisir({ current: MOT }); await p.envoyer();
  const totp = require('../../backend/modules/comptes/service/totp.js'), secret = p.texte('#dialog .secret').replace(/\s/g, '');
  check('double authentification : QR code en image et clé', /^data:image\/svg\+xml,/.test(p.$('.qr').src) && secret.length === 32, secret);
  p.saisir({ code: totp.hotp(totp.unbase32(secret), Math.floor(Date.now() / 30000)) }); await p.envoyer();
  check('activée : 10 codes de secours montrés une fois', p.texte('#dialog h2') === 'Codes de secours' && p.$('#dialog .secret').textContent.split('\n').length === 10, p.texte('#dialog'));
  const secours = p.$('#dialog .secret').textContent.split('\n')[0];
  await p.clic('#dialog .primary'); await p.clic('button.identity'); await attendre(80); await p.clic('#dialog .btn', 'Ajouter un compte');
  p.saisir({ name: 'Second', username: 'second', password: 'autre-mot-1' }); await p.envoyer();
  check('second compte créé', p.texte('#toast') === 'Compte de la console créé · Second', p.texte('#err') || '');
  await p.clic('.sidebar-bottom .nav-btn'); await attendre(80);
  check('déconnexion : session fermée et page de connexion', p.navigations.length === 1 && c.app.comptes.sessions.size === 0);
  await p.aller(0); p.w.document.dispatchEvent(new p.w.Event('visibilitychange')); await p.calme(120);
  check('session finie : retour à la connexion', p.navigations.length === 2);
  check('aucune erreur ni avertissement pendant le parcours', p.journal.length === 0, p.journal);
  x = await page('connexion', { v: '' }, '/connexion'); x.saisir({ username: 'essai', password: MOT }); await x.envoyer();
  check('connexion : code demandé', x.texte('.panel h2') === 'Double authentification' && x.$('[name=code]'));
  x.saisir({ code: secours }); await x.envoyer();
  check('code de secours accepté', x.navigations.length === 1, x.texte('#err') || '');
  p = await page('saas', x.cookie);
  await c.fermer();
  p.w.document.dispatchEvent(new p.w.Event('visibilitychange')); await p.calme(150);
  check('console arrêtée : bandeau, dernières valeurs gardées', /Console injoignable/.test(p.texte('.offline-banner')) && p.texte('.metric b') === '1');
  p = await page('saas', x.cookie);
  check('premier chargement impossible : erreur et nouvel essai', /Console injoignable/.test(p.texte('#rows .empty')) && p.texte('#rows .btn') === 'Réessayer');
  x = await page('connexion');
  check('connexion : console arrêtée dite, nouvel essai', /Console injoignable/.test(x.texte('#err')) && x.texte('.panel .primary') === 'Réessayer');
} catch (err) { ko += 1; console.log('ÉCHEC essai interrompu', err); } finally {
  for (const w of fenetres) w.close();
  for (const d of temporaires) rmSync(d, { recursive: true, force: true });
}
console.log(`${ok} OK, ${ko} échec${ko > 1 ? 's' : ''}`);
process.exit(ko ? 1 : 0);

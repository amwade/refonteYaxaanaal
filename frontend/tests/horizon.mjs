// Pages de connexion Horizon (Login_Horizon) : textes de la maquette, thème par espace, bascule sans perte de saisie, fiches, bouton qui
// affiche le mot de passe, aucun reste de démonstration ni lien d'un espace vers l'autre.
// Usage : node tests/outils/construire.mjs connexion saas-connexion && node tests/horizon.mjs
import { existsSync, readFileSync } from 'node:fs';
import { ouvrirSeule, attendre } from './outils/seules.mjs';

const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok += 1; else { ko += 1; console.log(`ÉCHEC ${nom}${detail ? ` : ${detail}` : ''}`); } };
const JS = { client: lire('../dist-essai/connexion.js'), console: lire('../dist-essai/saas-connexion.js') };
const PAGE = { client: lire('../connexion.html'), console: lire('../console/connexion.html') };
const SCRIPT = { client: lire('../public/theme-connexion.js'), console: lire('../console/public/theme-connexion.js') };
const ME = { 'api/auth/me': [[200, { configured: true, reset: true, lan: true, user: null }]] };

async function ouvrir(espace, { stockage = {}, api = {}, search = '' } = {}) {
  const pose = `Object.entries(${JSON.stringify(stockage)}).forEach(([k, v]) => localStorage.setItem(k, v)); HTMLDialogElement.prototype.showModal = function () { this.open = true; }; HTMLDialogElement.prototype.close = function () { this.open = false; };\n`;
  const r = ouvrirSeule(PAGE[espace].replace(/<script[\s\S]*?<\/script>/g, ''), pose + SCRIPT[espace] + JS[espace], { api: { ...ME, ...api }, search });
  await attendre(120);
  const d = r.w.document, $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)], texte = (s) => $(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null;
  const clic = async (e) => { (typeof e === 'string' ? $(e) : e).click(); await attendre(40); };
  return { ...r, $, $$, texte, clic, racine: $('.hz') };
}
const VOULU = {
  client: { depart: 'clair', cle: 'yax.connexion.theme', h1: 'Tous vos espaces,à portée de main.', h2: 'Bienvenue', fiches: 'Domotique|Énergie|Sécurité', pastille: 'Espace client', bouton: 'Se connecter', libelle: 'Identifiant' },
  console: { depart: 'sombre', cle: 'yax.console.theme', h1: 'Votre plateforme,une seule console.', h2: 'Console de gestion', fiches: 'Supervision|Facturation|Accès sécurisé', pastille: 'Super Admin · SaaS', bouton: 'Continuer', libelle: 'Identifiant administrateur' }
};
for (const [espace, v] of Object.entries(VOULU)) {
  const p = await ouvrir(espace), autre = v.depart === 'clair' ? 'sombre' : 'clair', vis = (e) => !e.closest('[hidden]');
  check(`${espace} : page prévue avant l'affichage`, PAGE[espace].includes('<script src="/theme-connexion.js"></script>') && PAGE[espace].indexOf('theme-connexion') < PAGE[espace].indexOf('</head>'));
  check(`${espace} : thème de départ ${v.depart}`, p.racine.classList.contains(v.depart) && p.racine.classList.contains(espace));
  check(`${espace} : titre et présentation`, p.texte('h1') === v.h1 && p.texte('.chip') === v.pastille, p.texte('h1'));
  const h2 = p.$$('.panel h2').find(vis), prim = p.$$('.panel .primary').find(vis);
  check(`${espace} : formulaire`, h2.textContent === v.h2 && prim.textContent.trim() === v.bouton && p.$$('.panel label').find(vis).textContent === v.libelle, `${h2.textContent} ${prim.textContent}`);
  check(`${espace} : un seul logo`, p.$$('.hz img').length === 1);
  const u = p.$('[name=username]'), m = p.$('[name=password]');
  check(`${espace} : champs vides, modifiables, reconnus par un gestionnaire de mots de passe`, !u.value && !m.value && !u.readOnly && !m.readOnly && u.autocomplete === 'username' && m.autocomplete === 'current-password' && u.type === 'text');
  for (const [i, x] of [[u, 'awa.essai'], [m, 'mot-essai']]) { i.value = x; i.dispatchEvent(new p.w.Event('input', { bubbles: true })); }
  const oeil = p.$$('.eye').find(vis);
  await p.clic(oeil); const montre = m.type === 'text' && oeil.getAttribute('aria-label') === 'Masquer le mot de passe' && m.value === 'mot-essai';
  await p.clic(oeil); check(`${espace} : afficher puis masquer le mot de passe`, montre && m.type === 'password' && m.value === 'mot-essai');
  const appels = p.journal.length;
  await p.clic(`[data-theme-choix=${autre}]`);
  check(`${espace} : bascule du thème, sans perte ni demande`, p.racine.classList.contains(autre) && !p.racine.classList.contains(v.depart) && u.value === 'awa.essai' && m.value === 'mot-essai' && p.journal.length === appels && p.$(`[data-theme-choix=${autre}]`).getAttribute('aria-pressed') === 'true');
  check(`${espace} : seul le thème est gardé`, JSON.stringify(Object.entries(p.w.localStorage)) === JSON.stringify([[v.cle, autre]]) && !p.w.sessionStorage.length, JSON.stringify(Object.entries(p.w.localStorage)));
  const boutons = p.$$('.topics button');
  check(`${espace} : fiches`, boutons.map((b) => b.textContent.trim()).join('|') === v.fiches);
  for (const b of boutons) {
    await p.clic(b);
    check(`${espace} : fiche ${b.textContent.trim()}`, p.$('dialog').open && p.texte('dialog h2') === b.textContent.trim() && p.$$('dialog p').length === 2 && !/\d/.test(p.$$('dialog p').map((x) => x.textContent).join(' ')), p.texte('dialog'));
    await p.clic('dialog button'); check(`${espace} : fiche fermée`, !p.$('dialog').open);
  }
  const tout = p.$('.hz').textContent;
  check(`${espace} : aucun reste de démonstration`, !/maquette|démonstration|fictif|demo|simul/i.test(tout) && !/demo\.example|Yaxa-Demo/.test(JS[espace]));
  check(`${espace} : aucun lien vers l'autre espace`, espace === 'client' ? !/super admin|console de gestion|saas/i.test(tout) : !p.$$('a').length);
  p.w.close();
  const q = await ouvrir(espace, { stockage: { [v.cle]: autre } });
  check(`${espace} : choix retrouvé à l'ouverture suivante`, q.racine.classList.contains(autre)); q.w.close();
}

// Préférence déjà enregistrée : l'interface sombre Nexus ; un choix fait sur la page l'emporte
let p = await ouvrir('client', { stockage: { 'yax.ui': 'nexus' } }); check('client : poste réglé sur Nexus, thème sombre', p.racine.classList.contains('sombre')); p.w.close();
p = await ouvrir('client', { stockage: { 'yax.ui': 'nexus', 'yax.connexion.theme': 'clair' } }); check('client : choix de la page avant celui de l’interface', p.racine.classList.contains('clair')); p.w.close();
p = await ouvrir('client', { stockage: { 'yax.connexion.theme': '<b>' } }); check('client : ancienne valeur inconnue, thème clair', p.racine.classList.contains('clair')); p.w.close();

// Second facteur et récupération : la bascule du thème garde l'étape et la saisie
p = await ouvrir('client', { api: { 'api/auth/login': [[200, { need2fa: true, ticket: 'T1' }]] } });
p.$('[name=username]').value = 'awa'; p.$('[name=password]').value = 'x';
p.$('#f-login').dispatchEvent(new p.w.Event('submit', { cancelable: true, bubbles: true }));
p.$('#f-login').dispatchEvent(new p.w.Event('submit', { cancelable: true, bubbles: true })); await attendre(80);
check('client : double envoi, une seule demande', p.journal.filter((x) => x.startsWith('POST')).length === 1, p.journal.join(' | '));
p.$('#2fa-code'.replace('#2', '#\\32 ')).value = '123';
await p.clic('[data-theme-choix=sombre]');
check('client : second facteur gardé après la bascule', !p.$('#f-2fa').hidden && p.$('#f-2fa [name=code]').value === '123'); p.w.close();
p = await ouvrir('client', { api: { 'api/auth/me': [[200, { configured: true, reset: false, lan: true, user: null }]] } });
check('client : sans messagerie, pas de lien, marche à suivre donnée', p.$('#to-forgot').hidden && /demandez à un autre administrateur/.test(p.texte('.hint'))); p.w.close();
p = await ouvrir('console'); await p.clic('.panel .link');
check('console : mot de passe oublié, marche à suivre réelle', p.texte('.panel h2') === 'Mot de passe oublié ?' && !p.$('.panel form') && /Un autre administrateur de la console/.test(p.texte('.panel')) && p.journal.length === 1);
await p.clic('.panel .secondary'); check('console : retour à la connexion', p.texte('.panel h2') === 'Console de gestion'); p.w.close();

for (const f of ['demo.js', 'horizon.js', 'client-clair.html']) check(`rien de la démonstration dans src/horizon : ${f}`, !existsSync(new URL(`../src/horizon/${f}`, import.meta.url)));
console.log(`\n${ok} réussis, ${ko} en échec`);
process.exit(ko ? 1 : 0);

// Connexion, certificat et affichage mural, réécrits avec les composants de la maquette : mêmes demandes, mêmes étapes, mêmes champs et
// mêmes valeurs que les anciennes pages (relevés seules-attendu.json et mural-attendu.json, faits sur elles avant leur retrait).
// Usage : node tests/outils/construire.mjs connexion certificat mural && node tests/pages-seules.mjs
import { existsSync, readFileSync } from 'node:fs';
import { derouler, ouvrirSeule, attendre } from './outils/seules.mjs';
import { CONNEXION, CERTIFICAT } from './outils/seules-scenarios.mjs';
import { CAS, jouer } from './outils/mural-cas.mjs';

const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const page = (nom) => lire(`../${nom}.html`).replace(/<script[\s\S]*?<\/script>/g, '');
const js = (nom) => lire(`../dist-essai/${nom}.js`);
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok += 1; else { ko += 1; console.log(`ÉCHEC ${nom}${detail ? ` : ${detail}` : ''}`); } };
// Seuls changements voulus : le back-office s'appelle « espace client » ; la case « Afficher le mot de passe » est devenue un bouton dans le
// champ (Login_Horizon), elle n'est donc plus dans les champs relevés
const actuel = (o) => JSON.parse(JSON.stringify(o).replaceAll('Vous êtes déconnecté du back-office.', 'Vous êtes déconnecté de l’espace client.').replaceAll(',"show-pw=false"', ''));

const attendu = actuel(JSON.parse(lire('./outils/seules-attendu.json')));
for (const [type, scenarios] of [['connexion', CONNEXION], ['certificat', CERTIFICAT]]) {
  for (const [nom, scenario] of Object.entries(scenarios)) {
    const r = await derouler(page(type), js(type), scenario), a = attendu[type][nom];
    check(`${type} « ${nom} » : demandes et redirections`, JSON.stringify(r.journal) === JSON.stringify(a.journal), `${JSON.stringify(r.journal)} au lieu de ${JSON.stringify(a.journal)}`);
    const diff = a.etapes.findIndex((e, i) => JSON.stringify(e) !== JSON.stringify(r.etapes[i]));
    check(`${type} « ${nom} » : étapes à l'écran`, diff < 0 && r.etapes.length === a.etapes.length, diff < 0 ? '' : `étape ${diff} : ${JSON.stringify(r.etapes[diff])} au lieu de ${JSON.stringify(a.etapes[diff])}`);
  }
}

// Certificat : ce qui s'affiche selon la configuration de la passerelle
const date = new Date(2100000000000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const CERT = {
  'autorité locale, en HTTP': { 'cert-sub': 'Vous êtes connecté en HTTP : les échanges ne sont pas chiffrés.', 'cert-name': 'Yaxaanaal - autorité locale', 'cert-until': date, 'cert-fp': 'AB:CD', 'cert-custom': null, 'cert-off': null, 'cert-open': 'Ouvrir Yaxaanaal en HTTPS (port 3443)' },
  'autorité locale, en HTTPS': { 'cert-sub': 'Vous êtes connecté en HTTPS.', 'cert-name': 'Yaxaanaal - autorité locale', 'cert-open': 'Ouvrir Yaxaanaal' },
  'certificat fourni': { 'cert-name': null, 'cert-custom': 'La passerelle utilise un certificat fourni par votre installateur : rien à installer sur ce poste.', 'cert-off': null },
  'HTTPS coupé': { 'cert-name': null, 'cert-off': "HTTPS n'est pas en service sur cette passerelle.", 'cert-open': null },
  'passerelle injoignable': { 'cert-sub': 'Passerelle injoignable.', 'cert-name': null, 'cert-open': null }
};
const visible = (e) => { for (let x = e; x; x = x.parentElement) if (x.hidden) return false; return Boolean(e); };
for (const [nom, voulu] of Object.entries(CERT)) {
  const { w } = ouvrirSeule(page('certificat'), js('certificat'), CERTIFICAT[nom]);
  await attendre(120);
  for (const [id, texte] of Object.entries(voulu)) {
    const e = w.document.getElementById(id), lu = visible(e) ? e.textContent.replace(/\s+/g, ' ').trim() : null;
    check(`certificat « ${nom} » : #${id}`, lu === texte, `« ${lu} » au lieu de « ${texte} »`);
  }
  if (voulu['cert-open']) check(`certificat « ${nom} » : adresse HTTPS`, w.document.getElementById('cert-open').getAttribute('href') === 'https://192.168.1.4:3443/');
  w.close();
}

// Affichage mural : les barres de la maquette, heure par heure (nm : rien ; z : zéro ; m ; m+o : dont hors horaires)
const barres = (d) => [...d.querySelectorAll('#w-prof .bar-slot')].map((s) => {
  const b = s.querySelector('.bar');
  return !b ? 'nm' : b.classList.contains('vide') ? 'z' : b.querySelector('.bar-hors') ? 'm+o' : 'm';
});
const murAttendu = JSON.parse(lire('./outils/mural-attendu.json'));
for (const [nom, reponses] of Object.entries(CAS)) {
  const r = await jouer(page('mural'), js('mural'), reponses, { bars: barres });
  const { heure, bars: anciennes, ...a } = murAttendu[nom];
  const { bars, ...n } = r;
  for (const k of Object.keys(a)) check(`mural « ${nom} » : ${k}`, JSON.stringify(n[k]) === JSON.stringify(a[k]), `${JSON.stringify(n[k])} au lieu de ${JSON.stringify(a[k])}`);
  // Les heures à venir dépendent de l'heure de l'essai : comparaison jusqu'à la plus petite des deux
  const h = Math.min(heure ?? 23, new Date().getHours());
  const voulues = anciennes.length ? anciennes : Array(24).fill('nm');
  check(`mural « ${nom} » : barres`, bars.length === 24 && JSON.stringify(bars.slice(0, h + 1)) === JSON.stringify(voulues.slice(0, h + 1)), JSON.stringify(bars));
}

// Page hors ligne : autonome (aucune feuille ni script de l'ancienne interface), et tout ce que le service garde existe
const hors = lire('../public/hors-ligne.html');
check('hors ligne : aucune ressource extérieure à la page, hors logo', !/\/style\.css|\/theme\.js|<link rel="stylesheet"|<script src/.test(hors));
for (const f of JSON.parse(lire('../public/sw.js').match(/const FILES = (\[[^\]]*\])/)[1].replaceAll("'", '"'))) check(`service hors ligne : ${f} existe`, existsSync(new URL(`../public${f}`, import.meta.url)));

console.log(`\n${ok} réussis, ${ko} en échec`);
process.exit(ko ? 1 : 0);

// Assemble les guides par profil (contenu/*.md) en pages HTML, puis en PDF si un Chrome est trouvé.
//   node docs/guides/generer.mjs [--sans-pdf]
// Chrome : variable YAX_CHROME, sinon celui de Playwright ou Google Chrome.
import { execFile } from 'node:child_process'; import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os'; import { dirname, join } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';

const ici = dirname(fileURLToPath(import.meta.url)), VERSION = '26 décembre 2026';
// Une ligne « @admin … » ne sort que dans le guide de l'administrateur, « @autres … » que dans les autres
const lire = (n, admin) => readFileSync(join(ici, 'contenu', `${n}.md`), 'utf8').split('\n').filter((l) => !l.startsWith(admin ? '@autres ' : '@admin ')).map((l) => l.replace(/^@(admin|autres) /, '')).join('\n');
const PROBLEMES = '# En cas de problème\n\n';
const DROITS = {
  operateur: [['Consulter le site, les caméras, les passages et les alertes', 'oui'], ['Allumer, éteindre, programmer un arrêt', 'oui'], ['Armer, désarmer, contourner une zone', 'oui, avec le code de la centrale'], ['Ouvrir une porte', 'oui'], ['Voir les pièces en 3D', "oui, si l'administrateur autorise le compte"], ['Régler les horaires, les règles, les personnes ; télécharger les rapports', 'non, gestionnaire'], ['Ajouter du matériel, gérer les comptes, sauvegarder', 'non, administrateur']],
  gestionnaire: [["Tout ce que fait l'opérateur", 'oui'], ['Horaires, plannings, tarif, objectif du site', 'oui'], ['Scènes, règles, anomalies, délestage', 'oui'], ["Personnes du contrôle d'accès et pointage", 'oui'], ['Rapports, exports, factures, recharges', 'oui'], ['Importer une pièce en 3D, associer ses équipements, publier', "oui, si l'administrateur autorise le compte"], ['Ajouter ou retirer du matériel, comptes, destinataires, sauvegarde', 'non, administrateur']],
  administrateur: [["Tout ce que font l'opérateur et le gestionnaire", 'oui'], ['Ajouter et retirer sites, modules, caméras, centrales, terminaux', 'oui'], ['Comptes, rôles, accès depuis Internet, accès support', 'oui'], ['Comptes autorisés à voir les pièces en 3D, protection contre les arrêts', 'oui'], ['Destinataires des alertes, Telegram, e-mail', 'oui'], ['Sauvegarde, restauration, HTTPS, diagnostic', 'oui'], ["Clients, abonnements et factures de l'éditeur", "non, console de l'éditeur"]]
};
const GUIDES = [
  { id: '1-supervision', titre: 'Supervision', profil: 'Personne sans compte', pour: "Pour toute personne qui consulte l'état du site sur un écran, sans compte.", parties: ['supervision'] },
  { id: '2-operateur', titre: 'Opérateur', profil: 'Compte Opérateur', pour: "Pour les agents d'accueil, de sécurité et de maintenance qui utilisent la plateforme chaque jour.", droits: 'operateur', parties: ['connexion', 'ecran', 'quotidien'], pannes: [] },
  { id: '3-gestionnaire', titre: 'Gestionnaire de site', profil: 'Compte Gestionnaire de site', pour: 'Pour la personne qui règle les horaires, suit la consommation, gère les personnes et produit les rapports.', droits: 'gestionnaire', parties: ['connexion', 'ecran', 'quotidien', 'gestion'], pannes: [] },
  { id: '4-administrateur', titre: 'Administrateur', profil: 'Compte Administrateur', pour: 'Pour la personne responsable de la plateforme chez le client : matériel, comptes, alertes et sauvegardes.', droits: 'administrateur', parties: ['connexion', 'ecran', 'administration', 'quotidien', 'gestion'], pannes: ['problemes-administration'] },
  { id: '5-super-administrateur', titre: 'Super administrateur', profil: "Console SaaS de l'éditeur", pour: "Pour l'équipe qui édite Yaxaanaal et suit ses clients, leurs abonnements et leurs passerelles.", parties: ['console'] }
];

const ech = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ligne = (t) => ech(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/ ([;:?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
const image = (n, alt) => { if (!existsSync(join(ici, 'img', `${n}.jpg`))) throw new Error(`image absente : ${n}`); return `<img src="img/${n}.jpg" alt="${ech(alt).replace(/"/g, '&quot;')}">`; };
function rendre(md, ctx) {
  const out = []; let liste = '', table = false;
  const fermer = () => { if (liste) out.push(`</${liste}>`); if (table) out.push('</table>'); liste = ''; table = false; };
  const l = md.split('\n');
  l.forEach((t, i) => {
    let m;
    if ((m = /^\|(.+)\|$/.exec(t))) { const c = m[1].split('|').map((x) => ligne(x.trim())); if (!table) { fermer(); let k = i; while (/^\|/.test(l[k] || '')) k += 1; out.push(k - i > 10 ? '<table class="longue">' : '<table>'); table = true; out.push(`<thead><tr>${c.map((x) => `<th>${x}</th>`).join('')}</tr></thead>`); } else out.push(`<tr>${c.map((x) => `<td>${x}</td>`).join('')}</tr>`); return; }
    if ((m = /^(?:(-)|\d+\.) (.+)$/.exec(t))) { const k = m[1] ? 'ul' : 'ol'; if (liste !== k) { fermer(); out.push(`<${k}>`); liste = k; } out.push(`<li>${ligne(m[2])}</li>`); return; }
    if (!t.trim()) { const s = l.slice(i + 1).find((x) => x.trim()) || ''; if (!(liste === 'ul' && /^- /.test(s))) fermer(); return; }
    fermer();
    if ((m = /^# (.+)$/.exec(t))) { ctx.n += 1; ctx.sommaire.push([ctx.n, m[1]]); out.push(`<h2 id="c${ctx.n}">${ctx.n}. ${ligne(m[1])}</h2>`); }
    else if ((m = /^## (.+)$/.exec(t))) out.push(`<h3>${ligne(m[1])}</h3>`);
    else if ((m = /^!\[(.+)\]\(([^)|]+)(?:\|(\w+))?\)$/.exec(t))) { const noms = m[2].split('+'); out.push(`<figure class="${noms.length > 1 ? 'duo' : m[3] || ''}"><div>${noms.map((n) => image(n, m[1])).join('')}</div><figcaption>${ligne(m[1])}</figcaption></figure>`); }
    else if ((m = /^(!?)> (.+)$/.exec(t))) out.push(`<p class="${m[1] ? 'limite' : 'note'}">${m[1] ? '<b>Attention.</b> ' : ''}${ligne(m[2])}</p>`);
    else out.push(`<p>${ligne(t)}</p>`);
  });
  fermer(); return out.join('\n');
}
const page = (titre, corps) => `<!DOCTYPE html>\n<html lang="fr">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${titre}</title>\n<link rel="stylesheet" href="guide.css">\n</head>\n<body>\n${corps}\n</body>\n</html>\n`;

for (const g of GUIDES) {
  const ctx = { n: 0, sommaire: [] }, admin = g.droits === 'administrateur';
  const corps = g.parties.map((p) => rendre(lire(p, admin), ctx));
  if (g.pannes) corps.push(rendre(PROBLEMES + [lire('problemes-communs', admin).trim(), ...g.pannes.map((p) => lire(p, admin).trim())].join('\n'), ctx));
  const droits = g.droits ? `<h2 class="hors">Ce que permet votre rôle</h2>\n${rendre(['| Action | Votre rôle |', ...DROITS[g.droits].map(([a, b]) => `| ${a} | ${b} |`)].join('\n'), ctx)}` : '';
  writeFileSync(join(ici, `${g.id}.html`), page(`Yaxaanaal : guide ${g.titre}`, `<header class="couv">
<img class="logo" src="img/logo.png" alt="">
<p class="marque">Yaxaanaal · Guide d'utilisation</p>
<h1>${g.titre}</h1>
<p class="pour">${ligne(g.pour)}</p>
<p class="ref">Profil : ${ech(g.profil)}<br>Version de la plateforme décrite : ${VERSION}<br>Les captures montrent un site fictif, avec des appareils simulés.</p>
</header>
<nav class="sommaire"><h2 class="hors">Sommaire</h2>\n<ol>${ctx.sommaire.map(([n, t]) => `<li><a href="#c${n}">${ligne(t)}</a></li>`).join('')}</ol>\n${droits}</nav>
<main>\n${corps.join('\n')}\n</main>
<footer>Yaxaanaal, guide ${g.titre}. © 2026 Ahmed M. WADE.</footer>`));
}
writeFileSync(join(ici, 'index.html'), page("Yaxaanaal : guides d'utilisation", `<main class="index"><img class="logo" src="img/logo.png" alt=""><h1>Guides d'utilisation</h1>
<p>Un guide complet par profil. Votre rôle est écrit en haut à droite de l'écran, après la connexion.</p>
<table><tr><th>Guide</th><th>À qui il s'adresse</th><th>Ouvrir</th></tr>${GUIDES.map((g) => `<tr><td><b>${g.titre}</b></td><td>${ech(g.pour)}</td><td><a href="${g.id}.html">Page</a> · <a href="Yaxaanaal-guide-${g.id}.pdf">PDF</a></td></tr>`).join('')}</table></main>`));
console.log(`${GUIDES.length} guides et la page d'accueil écrits`);

if (!process.argv.includes('--sans-pdf')) {
  const pw = join(homedir(), 'Library/Caches/ms-playwright'), trouve = existsSync(pw) ? readdirSync(pw).filter((d) => d.startsWith('chromium_headless_shell')).flatMap((d) => readdirSync(join(pw, d)).map((x) => join(pw, d, x, 'chrome-headless-shell'))) : [];
  const chrome = [process.env.YAX_CHROME, ...trouve, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((x) => x && existsSync(x));
  if (!chrome) { console.error('Aucun Chrome trouvé : PDF non produits (YAX_CHROME)'); process.exit(1); }
  await Promise.all(GUIDES.map((g) => new Promise((ok, non) => execFile(chrome, ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${join(ici, `Yaxaanaal-guide-${g.id}.pdf`)}`, pathToFileURL(join(ici, `${g.id}.html`)).href], { timeout: 60000 }, (e) => (e ? non(e) : ok())))));
  console.log('PDF écrits');
}

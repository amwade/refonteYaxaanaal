// Supervision : l'ancienne page (pages/app.js) et la page Vue doivent afficher la même chose, faire les mêmes
// requêtes et tracer les mêmes courbes, avec les mêmes réponses de l'API et les mêmes gestes.
import { MAINTENANT, comparateur, lire, sansScripts } from './comparaison.mjs';
import { scenarios } from './supervision-donnees.mjs';

const { comparer, bilan } = comparateur({
  html: sansScripts('../pages/index.html'), VUE_HTML: sansScripts('../index.html'),
  ancien: ['common.js', 'courant.js', 'app.js'].map((f) => lire(`../pages/${f}`)).join('\n'),
  nouveau: lire('../dist-essai/supervision.js'),
  // petites images de la carte Sécurité (et les lignes hors ligne qu'elles remplacent) : absentes de l'ancienne page
  // historique, répartition, arrêt d'un lieu et filtres : ajoutés depuis l'ancienne page, essayés par tests/historique.mjs, arret-lieu.mjs et filtres.mjs
  exclure: '#hist-card, #rep-card, #k-month-box, .place-off, .etat-filtre, .etat-vide, .mur-lien, .meter-card, .sec-cams, #dash-cams .sec-sub, .credit-card, .recharges-card, .credit-band, #day-card, #top-journal, #ebar, #ebar-l, #acc-pointage-sup, #alerts-anom, #dash-gen, #page-access .acc-bar, #page-access .acc-bar + .card', ignorer: /energy\/history|meters|recharges\/summary|access\/attendance|anomalies|generator/
});
for (const [nom, sc] of Object.entries(scenarios(MAINTENANT))) await comparer(nom, sc);
bilan();

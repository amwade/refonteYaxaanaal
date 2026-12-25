// Thème de la page de connexion, posé avant le premier affichage. Choix gardé sur ce poste (affichage seulement, aucun secret) ; sans choix :
// sombre si le poste a retenu l'interface Nexus, clair sinon.
(function () {
  var t = null;
  try { t = localStorage.getItem('yax.connexion.theme') || (localStorage.getItem('yax.ui') === 'nexus' ? 'sombre' : null); } catch (e) { /* stockage refusé */ }
  document.documentElement.dataset.theme = t === 'sombre' ? 'sombre' : 'clair';
}());

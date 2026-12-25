// Thème de la page de connexion de la console, posé avant le premier affichage. Choix gardé sur ce poste (affichage seulement) ; sombre sans choix.
(function () {
  var t = null;
  try { t = localStorage.getItem('yax.console.theme'); } catch (e) { /* stockage refusé */ }
  document.documentElement.dataset.theme = t === 'clair' ? 'clair' : 'sombre';
}());

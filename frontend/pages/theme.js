// Yaxaanaal : thème sombre (par défaut, piste C+) ou clair, et menu de la supervision replié (par défaut) ou déplié,
// au choix de chaque poste (gardés dans ce navigateur).
// Chargé dans <head>, avant l'affichage : la page s'ouvre directement dans le bon thème et la bonne largeur de menu, sans éclair.
// Bouton : tout élément [data-theme-toggle] (voir common.js) ; événement « yax-theme » pour redessiner les graphiques.
// Menu : <html data-menu="rail|open">, utilisé par la supervision seulement (style.css, html[data-app="front"]).
(function () {
  'use strict';
  var KEY = 'yax.theme';
  var COLOR = { dark: '#0A1220', light: '#F3F6FA' };
  function saved() { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; } }
  function apply(t) {
    document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', COLOR[t]);
  }
  function announce(t) {
    try { document.dispatchEvent(new CustomEvent('yax-theme', { detail: t })); } catch (e) { /* très vieux navigateur */ }
  }
  apply(saved());
  window.yaxTheme = {
    current: function () { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; },
    set: function (t) {
      t = t === 'light' ? 'light' : 'dark';
      try { localStorage.setItem(KEY, t); } catch (e) { /* navigation privée : thème gardé pour cette page seulement */ }
      apply(t); announce(t);
    },
    toggle: function () { this.set(this.current() === 'light' ? 'dark' : 'light'); }
  };
  var MKEY = 'yax.menu';
  function menuSaved() { try { return localStorage.getItem(MKEY) === 'open' ? 'open' : 'rail'; } catch (e) { return 'rail'; } }
  function menuApply(m) { document.documentElement.setAttribute('data-menu', m); }
  menuApply(menuSaved());
  window.yaxMenu = {
    current: function () { return document.documentElement.getAttribute('data-menu') === 'open' ? 'open' : 'rail'; },
    set: function (m) {
      m = m === 'open' ? 'open' : 'rail';
      try { localStorage.setItem(MKEY, m); } catch (e) { /* navigation privée */ }
      menuApply(m);
    },
    toggle: function () { this.set(this.current() === 'open' ? 'rail' : 'open'); }
  };
  // Même choix dans les autres onglets ouverts (supervision et back-office)
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) { apply(saved()); announce(saved()); }
    if (e.key === MKEY) { menuApply(menuSaved()); try { document.dispatchEvent(new CustomEvent('yax-menu')); } catch (x) { /* vieux navigateur */ } }
  });
})();

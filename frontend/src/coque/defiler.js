// Sur téléphone les rangées de menus défilent : l'entrée affichée doit s'y voir. Seule la rangée bouge, pas la page.
export function montrerDansLaRangee(bouton) {
  const r = bouton?.parentElement;
  if (!r) return;
  const gauche = bouton.getBoundingClientRect().left - r.getBoundingClientRect().left + r.scrollLeft, droite = gauche + bouton.offsetWidth;
  if (gauche < r.scrollLeft) r.scrollLeft = gauche;
  else if (droite > r.scrollLeft + r.clientWidth) r.scrollLeft = droite - r.clientWidth;
}

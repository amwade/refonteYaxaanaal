// Fiches de la refonte V8 : la carte complète du back-office actuel (outils, notes, retrait) dans une fenêtre.
import { S } from '../etat.js';
import { openModal } from '../ui.js';

export function ouvrirFiche(nom, id) {
  // La carte reprise se masque quand elle ne correspond pas à la recherche de l'en-tête actuel : recherche vidée
  S.search = '';
  const champ = document.getElementById('search');
  if (champ) champ.value = '';
  openModal(nom, { id });
}

// Thème clair ou sombre des pages de connexion, un choix par espace. La valeur de départ est posée par theme-connexion.js, avant l'affichage.
import { ref, watchEffect } from 'vue';
import { stocker } from '../etat/magasin.js';

const FOND = { client: { clair: '#ffffff', sombre: '#102739' }, console: { clair: '#ffffff', sombre: '#15223c' } };
const CLE = { client: 'yax.connexion.theme', console: 'yax.console.theme' };
const DEPART = { client: 'clair', console: 'sombre' };

export function useTheme(espace) {
  const theme = ref(document.documentElement.dataset.theme || DEPART[espace]);
  watchEffect(() => {
    document.documentElement.dataset.theme = theme.value;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', FOND[espace][theme.value]);
  });
  return { theme, choisir: (t) => { theme.value = t; stocker(CLE[espace], t); } };
}

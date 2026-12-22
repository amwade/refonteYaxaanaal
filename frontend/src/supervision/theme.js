// Bouton du thème : theme.js de la page garde le choix du poste.
import { computed, ref } from 'vue';

export function useTheme() {
  const clair = ref(window.yaxTheme?.current() === 'light');
  document.addEventListener('yax-theme', () => (clair.value = window.yaxTheme?.current() === 'light'));
  return {
    libelle: computed(() => (clair.value ? 'Passer au thème sombre' : 'Passer au thème clair')),
    icone: computed(() => (clair.value ? 'moon' : 'sun')),
    basculer: () => window.yaxTheme?.toggle()
  };
}

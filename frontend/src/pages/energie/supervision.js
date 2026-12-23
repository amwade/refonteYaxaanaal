// Énergie, lecture seule (supervision)
import './styles.css';
import Compteur from './Compteur.vue';
import Consommations from './Consommations.vue';
import VueEnsemble from './VueEnsemble.vue';

export const pages = { energy: VueEnsemble, 'energy-meter': Compteur, 'energy-consumption': Consommations };
export const fenetres = {};

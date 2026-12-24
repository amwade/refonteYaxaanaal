// Énergie, lecture seule (supervision)
import './styles.css';
import Compteur from './Compteur.vue';
import Consommations from './Consommations.vue';
import Qualite from './Qualite.vue';
import VueEnsemble from './VueEnsemble.vue';

export const pages = { energy: VueEnsemble, 'energy-meter': Compteur, 'energy-consumption': Consommations, 'energy-quality': Qualite };
export const fenetres = {};

// Énergie : vue d'ensemble, compteur principal, consommations, qualité, délestage (espace client)
import './styles.css';
import Compteur from './Compteur.vue';
import Consommations from './Consommations.vue';
import FenAbonnement from './FenAbonnement.vue';
import FenCompteur from './FenCompteur.vue';
import VueEnsemble from './VueEnsemble.vue';

export const pages = { energy: VueEnsemble, 'energy-meter': Compteur, 'energy-consumption': Consommations };
export const fenetres = { compteur: FenCompteur, 'abonnement-compteur': FenAbonnement };

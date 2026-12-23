// Énergie : vue d'ensemble, compteur principal, consommations, qualité, délestage (espace client)
import './styles.css';
import Compteur from './Compteur.vue';
import Consommations from './Consommations.vue';
import Delestage from './Delestage.vue';
import FenAbonnement from './FenAbonnement.vue';
import FenCompteur from './FenCompteur.vue';
import Qualite from './Qualite.vue';
import VueEnsemble from './VueEnsemble.vue';

export const pages = { energy: VueEnsemble, 'energy-meter': Compteur, 'energy-consumption': Consommations, 'energy-quality': Qualite, 'energy-load': Delestage };
export const fenetres = { compteur: FenCompteur, 'abonnement-compteur': FenAbonnement };

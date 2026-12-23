// Énergie, gestion : Senelec et Woyofal, économies, factures, anomalies, groupe électrogène, solaire (espace client)
import './styles.css';
import Economies from './Economies.vue';
import FenAbonnementSite from './FenAbonnementSite.vue';
import FenGrille from './FenGrille.vue';
import FenLecture from './FenLecture.vue';
import FenRecharge from './FenRecharge.vue';
import Tarifs from './Tarifs.vue';

export const pages = { 'energy-tariffs': Tarifs, 'energy-savings': Economies };
export const fenetres = {
  recharge: FenRecharge, 'lecture-credit': FenLecture, 'abonnement-site': FenAbonnementSite, 'grille-tarifaire': FenGrille
};

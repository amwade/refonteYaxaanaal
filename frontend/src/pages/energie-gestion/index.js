// Énergie, gestion : Senelec et Woyofal, économies, factures, anomalies, groupe électrogène, solaire (espace client)
import './styles.css';
import Anomalies from './Anomalies.vue';
import Economies from './Economies.vue';
import Factures from './Factures.vue';
import FenAbonnementSite from './FenAbonnementSite.vue';
import FenFacture from './FenFacture.vue';
import FenFactureDetail from './FenFactureDetail.vue';
import FenGrille from './FenGrille.vue';
import FenIgnorer from './FenIgnorer.vue';
import FenLecture from './FenLecture.vue';
import FenRecharge from './FenRecharge.vue';
import FenReglagesAnomalies from './FenReglagesAnomalies.vue';
import Tarifs from './Tarifs.vue';

export const pages = { 'energy-tariffs': Tarifs, 'energy-savings': Economies, factures: Factures, anomalies: Anomalies };
export const fenetres = {
  recharge: FenRecharge, 'lecture-credit': FenLecture, 'abonnement-site': FenAbonnementSite, 'grille-tarifaire': FenGrille, facture: FenFacture, 'facture-detail': FenFactureDetail,
  'anomalie-ignorer': FenIgnorer, 'anomalies-reglages': FenReglagesAnomalies
};

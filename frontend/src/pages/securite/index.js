// Sécurité : vue d'ensemble, alarme intrusion, contrôle d'accès, pointage (espace client)
import './styles.css';
import FenArmer from './FenArmer.vue';
import FenCentrale from './FenCentrale.vue';
import FenCorriger from './FenCorriger.vue';
import FenHoraires from './FenHoraires.vue';
import FenImageIntrusion from './FenImageIntrusion.vue';
import FenLierCameras from './FenLierCameras.vue';
import FenPersonne from './FenPersonne.vue';
import FenPorte from './FenPorte.vue';
import FenTerminal from './FenTerminal.vue';
import PageAcces from './PageAcces.vue';
import PageAlarme from './PageAlarme.vue';
import PagePointage from './PagePointage.vue';
import PageSecurite from './PageSecurite.vue';

export const pages = { security: PageSecurite, intrusion: PageAlarme, access: PageAcces, attendance: PagePointage };
export const fenetres = {
  armer: FenArmer, 'ajouter-centrale': FenCentrale, 'lier-cameras': FenLierCameras, 'image-intrusion': FenImageIntrusion, 'ouvrir-porte': FenPorte, 'ajouter-terminal': FenTerminal, personne: FenPersonne,
  'corriger-pointage': FenCorriger, 'horaires-pointage': FenHoraires
};

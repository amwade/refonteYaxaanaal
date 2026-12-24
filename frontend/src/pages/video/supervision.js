// Vidéosurveillance (supervision) : vignettes et vue agrandie ; état des sorties, sans commande
import './styles.css';
import FenVue from './FenVue.vue';
import PageCameras from './PageCameras.vue';

export const pages = { cameras: PageCameras };
export const fenetres = { 'camera-vue': FenVue };

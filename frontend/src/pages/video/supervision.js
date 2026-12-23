// Vidéosurveillance (supervision) : vignettes et vue agrandie ; sorties commandables seulement avec une session
import './styles.css';
import FenVue from './FenVue.vue';
import PageCameras from './PageCameras.vue';

export const pages = { cameras: PageCameras };
export const fenetres = { 'camera-vue': FenVue };

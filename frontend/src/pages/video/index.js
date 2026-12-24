// Vidéosurveillance : caméras, réglages, contrôle, reconnaissance (espace client)
import './styles.css';
import FenAjout from './FenAjout.vue';
import FenControle from './FenControle.vue';
import FenDetection from './FenDetection.vue';
import FenImage from './FenImage.vue';
import FenModifier from './FenModifier.vue';
import FenVue from './FenVue.vue';
import PageCameras from './PageCameras.vue';

export const pages = { cameras: PageCameras };
export const fenetres = { 'camera-vue': FenVue, 'ajouter-camera': FenAjout, 'modifier-camera': FenModifier, 'camera-image': FenImage, 'camera-controle': FenControle, detection: FenDetection };

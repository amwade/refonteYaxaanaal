// Sécurité : vue d'ensemble, alarme intrusion, contrôle d'accès, pointage (espace client)
import './styles.css';
import FenArmer from './FenArmer.vue';
import FenCentrale from './FenCentrale.vue';
import FenImageIntrusion from './FenImageIntrusion.vue';
import FenLierCameras from './FenLierCameras.vue';
import FenPersonne from './FenPersonne.vue';
import FenPorte from './FenPorte.vue';
import FenTerminal from './FenTerminal.vue';
import PageAcces from './PageAcces.vue';
import PageAlarme from './PageAlarme.vue';

export const pages = { intrusion: PageAlarme, access: PageAcces };
export const fenetres = {
  armer: FenArmer, 'ajouter-centrale': FenCentrale, 'lier-cameras': FenLierCameras, 'image-intrusion': FenImageIntrusion, 'ouvrir-porte': FenPorte, 'ajouter-terminal': FenTerminal, personne: FenPersonne
};

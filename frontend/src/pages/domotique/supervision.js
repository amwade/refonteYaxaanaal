// Domotique : équipements et capteurs (supervision : lecture seule, les interrupteurs montrent l'état)
import './styles.css';
import FicheCapteur from './FicheCapteur.vue';
import FicheEquipement from './FicheEquipement.vue';
import PageCapteurs from './PageCapteurs.vue';
import PageEquipements from './PageEquipements.vue';

export const pages = { devices: PageEquipements, sensors: PageCapteurs };
export const fenetres = { equipement: FicheEquipement, capteur: FicheCapteur };

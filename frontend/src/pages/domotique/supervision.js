// Domotique : équipements et capteurs (supervision : lecture ; interrupteurs, intensité et « Éteindre » avec une session)
import './styles.css';
import FenEteindre from './FenEteindre.vue';
import FicheCapteur from './FicheCapteur.vue';
import FicheEquipement from './FicheEquipement.vue';
import PageCapteurs from './PageCapteurs.vue';
import PageEquipements from './PageEquipements.vue';

export const pages = { devices: PageEquipements, sensors: PageCapteurs };
export const fenetres = { equipement: FicheEquipement, capteur: FicheCapteur, eteindre: FenEteindre };

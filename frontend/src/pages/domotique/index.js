// Domotique : équipements, capteurs, horaires et plannings (espace client)
import './styles.css';
import FenAjout from './FenAjout.vue';
import FenArret from './FenArret.vue';
import FenCapteurAjout from './FenCapteurAjout.vue';
import FenCapteurModifier from './FenCapteurModifier.vue';
import FenEteindre from './FenEteindre.vue';
import FenFerie from './FenFerie.vue';
import FenModifier from './FenModifier.vue';
import FenPeriode from './FenPeriode.vue';
import FenPlanning from './FenPlanning.vue';
import FenProtection from './FenProtection.vue';
import FenRaccordement from './FenRaccordement.vue';
import FicheCapteur from './FicheCapteur.vue';
import FicheEquipement from './FicheEquipement.vue';
import PageCapteurs from './PageCapteurs.vue';
import PageEquipements from './PageEquipements.vue';
import PageHoraires from './PageHoraires.vue';

export const pages = { devices: PageEquipements, sensors: PageCapteurs, schedules: PageHoraires };
export const fenetres = { equipement: FicheEquipement, 'ajouter-equipement': FenAjout, 'modifier-equipement': FenModifier, 'arret-equipement': FenArret, raccordement: FenRaccordement, protection: FenProtection, eteindre: FenEteindre, planning: FenPlanning,
  capteur: FicheCapteur, 'ajouter-capteur': FenCapteurAjout, 'modifier-capteur': FenCapteurModifier, 'jour-ferie': FenFerie, periode: FenPeriode };

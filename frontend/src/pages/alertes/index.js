// Automatisations, alertes et rapports (espace client)
import './styles.css';
import Alertes from './Alertes.vue';
import Automatisations from './Automatisations.vue';
import FenAlerte from './FenAlerte.vue';
import FenRegle from './FenRegle.vue';
import FenScene from './FenScene.vue';

export const pages = { automations: Automatisations, notifications: Alertes };
export const fenetres = { alerte: FenAlerte, regle: FenRegle, scene: FenScene };

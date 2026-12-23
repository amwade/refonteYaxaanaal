// Sécurité : vue d'ensemble, alarme intrusion, contrôle d'accès (supervision : lecture, sans aucun nom)
import './styles.css';
import PageAcces from './PageAcces.vue';
import PageAlarme from './PageAlarme.vue';

export const pages = { intrusion: PageAlarme, access: PageAcces };
export const fenetres = {};

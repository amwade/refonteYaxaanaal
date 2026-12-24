// Sécurité : vue d'ensemble, alarme intrusion, contrôle d'accès (supervision : lecture, sans aucun nom)
import './styles.css';
import PageAcces from './PageAcces.vue';
import PageAlarme from './PageAlarme.vue';
import PageSecurite from './PageSecurite.vue';

export const pages = { security: PageSecurite, intrusion: PageAlarme, access: PageAcces };
export const fenetres = {};

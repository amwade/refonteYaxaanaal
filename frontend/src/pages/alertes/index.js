// Automatisations, alertes et rapports (espace client)
import './styles.css';
import Alertes from './Alertes.vue';
import Automatisations from './Automatisations.vue';
import Destinataires from './Destinataires.vue';
import FenAlerte from './FenAlerte.vue';
import FenDestinataire from './FenDestinataire.vue';
import FenMessagerie from './FenMessagerie.vue';
import FenRapportProgramme from './FenRapportProgramme.vue';
import FenRegle from './FenRegle.vue';
import FenScene from './FenScene.vue';
import FenTelegram from './FenTelegram.vue';
import Historique from './Historique.vue';
import Rapports from './Rapports.vue';
import RapportsProgrammes from './RapportsProgrammes.vue';

export const pages = { automations: Automatisations, notifications: Alertes, channels: Destinataires, reports: Rapports, 'scheduled-reports': RapportsProgrammes, 'automation-history': Historique };
export const fenetres = { alerte: FenAlerte, destinataire: FenDestinataire, telegram: FenTelegram, messagerie: FenMessagerie, regle: FenRegle, 'rapport-programme': FenRapportProgramme, scene: FenScene };

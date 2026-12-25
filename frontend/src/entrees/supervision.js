// Supervision (/) : lecture seule, libre sur le réseau local ; une session ajoute les alertes et le journal. Seules les pages de lecture sont livrées ici.
import { createApp } from 'vue';
import '../styles/maquette.css';
import '../styles/complements.css';
import Coque from '../coque/Coque.vue';
import FenProfil from '../coque/FenProfil.vue';
import FenConfirmer from '../ui/FenConfirmer.vue';
import { inscrire } from '../ui/fenetres.js';
import * as administration from '../pages/administration/supervision.js';
import * as alertes from '../pages/alertes/supervision.js';
import * as domotique from '../pages/domotique/supervision.js';
import * as energie from '../pages/energie/supervision.js';
import * as gestion from '../pages/energie-gestion/supervision.js';
import * as jumeau from '../pages/jumeau/supervision.js';
import * as securite from '../pages/securite/supervision.js';
import * as tableau from '../pages/tableau/index.js';
import * as video from '../pages/video/supervision.js';

const groupes = [tableau, domotique, jumeau, energie, gestion, video, securite, alertes, administration];
inscrire(Object.assign({ profil: FenProfil, confirmer: FenConfirmer }, ...groupes.map((g) => g.fenetres)));
createApp(Coque, { pages: Object.assign({}, ...groupes.map((g) => g.pages)) }).mount('#app');

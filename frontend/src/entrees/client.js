// Espace client (/admin/) : servi seulement avec une session, construit à part de la supervision
import { createApp } from 'vue';
import '../styles/maquette.css';
import '../styles/complements.css';
import Coque from '../coque/Coque.vue';
import FenProfil from '../coque/FenProfil.vue';
import FenConfirmer from '../ui/FenConfirmer.vue';
import { inscrire } from '../ui/fenetres.js';
import * as administration from '../pages/administration/index.js';
import * as alertes from '../pages/alertes/index.js';
import * as domotique from '../pages/domotique/index.js';
import * as energie from '../pages/energie/index.js';
import * as gestion from '../pages/energie-gestion/index.js';
import * as jumeau from '../pages/jumeau/index.js';
import * as securite from '../pages/securite/index.js';
import * as tableau from '../pages/tableau/index.js';
import * as video from '../pages/video/index.js';

const groupes = [tableau, domotique, jumeau, energie, gestion, video, securite, alertes, administration];
inscrire(Object.assign({ profil: FenProfil, confirmer: FenConfirmer }, ...groupes.map((g) => g.fenetres)));
createApp(Coque, { pages: Object.assign({}, ...groupes.map((g) => g.pages)) }).mount('#app');

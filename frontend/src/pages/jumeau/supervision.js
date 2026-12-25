// Jumeaux numériques (supervision) : lecture seule, pour une session habilitée ; seules les pièces publiées y sont montrées
import './styles.css';
import FenPhoto from './FenPhoto.vue';
import PageJumeauLecture from './PageJumeauLecture.vue';

export const pages = { twins: PageJumeauLecture };
export const fenetres = { 'jumeau-photo': FenPhoto };

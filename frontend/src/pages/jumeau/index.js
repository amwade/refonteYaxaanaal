// Jumeaux numériques (espace client) : pièces en 3D, équipements à leur place, import et publication
import './styles.css';
import FenAssocier from './FenAssocier.vue';
import FenComptes from './FenComptes.vue';
import FenGerer from './FenGerer.vue';
import FenImporter from './FenImporter.vue';
import FenPhoto from './FenPhoto.vue';
import FenPhotos from './FenPhotos.vue';
import FenReperes from './FenReperes.vue';
import FenVue from './FenVue.vue';
import PageJumeau from './PageJumeau.vue';

export const pages = { twins: PageJumeau };
export const fenetres = { 'jumeau-associer': FenAssocier, 'jumeau-comptes': FenComptes, 'jumeau-gerer': FenGerer, 'jumeau-importer': FenImporter, 'jumeau-photo': FenPhoto, 'jumeau-photos': FenPhotos, 'jumeau-reperes': FenReperes, 'jumeau-vue': FenVue };

// Sites, maintenance, administration, compte de l'utilisateur (espace client)
import './styles.css';
import PageSites from './PageSites.vue';
import FenCleSite from './FenCleSite.vue';
import FenNouveauSite from './FenNouveauSite.vue';
import FenParametresSite from './FenParametresSite.vue';
import FenRattacherAppareils from './FenRattacherAppareils.vue';
import FenRenommerSite from './FenRenommerSite.vue';
import FenSiteDistant from './FenSiteDistant.vue';

export const pages = { sites: PageSites };
export const fenetres = {
  'parametres-site': FenParametresSite, 'nouveau-site': FenNouveauSite, 'rattacher-appareils': FenRattacherAppareils,
  'site-distant': FenSiteDistant, 'cle-site': FenCleSite, 'renommer-site': FenRenommerSite
};

// Sites, maintenance, administration, compte de l'utilisateur (espace client)
import './styles.css';
import PageIntegrations from './PageIntegrations.vue';
import PageSites from './PageSites.vue';
import FenBoitier from './FenBoitier.vue';
import FenCleSite from './FenCleSite.vue';
import FenNouveauSite from './FenNouveauSite.vue';
import FenParametresSite from './FenParametresSite.vue';
import FenRattacherAppareils from './FenRattacherAppareils.vue';
import FenRattacherConsole from './FenRattacherConsole.vue';
import FenRenommerSite from './FenRenommerSite.vue';
import FenSiteDistant from './FenSiteDistant.vue';
import FenAccesSupport from './FenAccesSupport.vue';
import FenCompteInternet from './FenCompteInternet.vue';
import FenCompteMotDePasse from './FenCompteMotDePasse.vue';
import FenCompteRole from './FenCompteRole.vue';
import FenCompteSites from './FenCompteSites.vue';
import FenModifierCompte from './FenModifierCompte.vue';
import FenNouveauCompte from './FenNouveauCompte.vue';
import PageUtilisateurs from './PageUtilisateurs.vue';

export const pages = { sites: PageSites, settings: PageIntegrations, users: PageUtilisateurs };
export const fenetres = {
  'parametres-site': FenParametresSite, 'nouveau-site': FenNouveauSite, 'rattacher-appareils': FenRattacherAppareils,
  'site-distant': FenSiteDistant, 'cle-site': FenCleSite, 'renommer-site': FenRenommerSite,
  'rattacher-console': FenRattacherConsole, boitier: FenBoitier,
  'nouveau-compte': FenNouveauCompte, 'modifier-compte': FenModifierCompte, 'compte-role': FenCompteRole, 'compte-mot-de-passe': FenCompteMotDePasse,
  'compte-sites': FenCompteSites, 'compte-internet': FenCompteInternet, 'acces-support': FenAccesSupport
};

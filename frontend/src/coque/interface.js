// Les trois interfaces de la maquette. Le choix est gardé sur le poste (réglage d'affichage, aucun secret) ; un poste qui n'a rien
// choisi suit l'interface par défaut de la passerelle (config.ui), sinon Connect Home.
import { computed, ref, watchEffect } from 'vue';
import { S, stocke, stocker } from '../etat/magasin.js';

export const INTERFACES = [
  { id: 'home', label: 'Connect Home', desc: 'Résidentiel · clair et chaleureux' },
  { id: 'nexus', label: 'Nexus', desc: 'Pilotage intelligent · sombre' },
  { id: 'business', label: 'Control Center', desc: 'Supervision professionnelle' }
];
const connue = (id) => INTERFACES.some((i) => i.id === id);
const CLE = 'yax.ui';
const choisie = ref(connue(stocke(CLE)) ? stocke(CLE) : '');
export const ui = computed(() => choisie.value || (connue(S.cfg.ui) ? S.cfg.ui : 'home'));
export function choisirInterface(id) { if (connue(id)) { choisie.value = id; stocker(CLE, id); } }

// Couleur de la barre du navigateur et fond de la page : ceux de l'interface
watchEffect(() => {
  document.documentElement.dataset.ui = ui.value;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', ui.value === 'home' ? '#ffffff' : '#101d32');
});

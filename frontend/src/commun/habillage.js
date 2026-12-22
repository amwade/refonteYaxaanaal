// Habillage de la refonte V8 : activation réversible et choix de l'interface (Connect Home, Nexus, Control Center).
// Seuls des réglages d'affichage sont gardés sur le poste (jamais de secret, de code ni de jeton).
import { reactive } from 'vue';

export const INTERFACES = [
  { id: 'home', label: 'Connect Home', desc: 'Résidentiel, clair' },
  { id: 'nexus', label: 'Nexus', desc: 'Pilotage, sombre' },
  { id: 'business', label: 'Control Center', desc: 'Supervision professionnelle' }
];
const CLE_ACTIF = 'yax.v8';
const CLE_UI = 'yax.ui';
const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrire = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* choix non gardé */ } };

// `?v8=1` active, `?v8=0` revient à l'ancienne interface ; sans paramètre, le choix du poste est suivi
function initial() {
  let q = null;
  try { q = new URLSearchParams(location.search).get('v8'); } catch { /* adresse illisible */ }
  if (q === '1') ecrire(CLE_ACTIF, '1');
  if (q === '0') ecrire(CLE_ACTIF, null);
  const ui = lire(CLE_UI);
  return { actif: lire(CLE_ACTIF) === '1', ui: INTERFACES.some((i) => i.id === ui) ? ui : 'home' };
}

export const habillage = reactive(initial());

export function appliquer() {
  const h = document.documentElement;
  if (habillage.actif) { h.dataset.v8 = '1'; h.dataset.ui = habillage.ui; } else { delete h.dataset.v8; delete h.dataset.ui; }
}
export function choisirInterface(id) {
  if (!INTERFACES.some((i) => i.id === id)) return;
  habillage.ui = id; ecrire(CLE_UI, id); appliquer();
}
export function activer(oui) { habillage.actif = !!oui; ecrire(CLE_ACTIF, oui ? '1' : null); appliquer(); }

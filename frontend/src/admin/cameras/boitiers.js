// Boîtiers de site : liste partagée par la page Vidéosurveillance et la fenêtre d'ajout d'une caméra
import { ref, shallowRef } from 'vue';
import { api } from '../api.js';
import { useFenetre } from '../ui.js';

export const boitiers = shallowRef([]);
export async function chargerBoitiers() {
  try { boitiers.value = await api('/boxes'); } catch { /* rôle sans accès, ou passerelle injoignable */ }
}

// Boîtier choisi dans une fenêtre d'ajout : « réseau de la passerelle » à chaque ouverture ; sur un serveur en ligne, le
// premier boîtier
export function useVia(fenetre) {
  const via = ref('');
  useFenetre(fenetre, () => {
    via.value = '';
    chargerBoitiers().then(() => { if (document.documentElement.hasAttribute('data-hosted') && !via.value) via.value = boitiers.value[0]?.id || ''; });
  });
  return via;
}

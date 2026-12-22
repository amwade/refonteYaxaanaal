// Compteurs généraux : liste partagée par la carte de la page Domotique et énergie et les fenêtres
import { shallowRef } from 'vue';
import { api } from '../api.js';

export const compteurs = shallowRef([]);
export async function chargerCompteurs() {
  try { compteurs.value = await api('/meters'); } catch { /* passerelle momentanément injoignable */ }
}

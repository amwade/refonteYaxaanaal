// Groupe électrogène : état partagé par l'onglet et la barre d'onglets
import { reactive } from 'vue';
import { api } from '../api.js';

export const GRP = reactive({ data: null, erreur: '', charge: false });
export async function chargerGroupe() {
  try { GRP.data = await api('/generator'); GRP.erreur = ''; } catch (e) { GRP.erreur = e.message || 'Passerelle injoignable'; } finally { GRP.charge = true; }
}

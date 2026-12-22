// Anomalies de consommation : liste partagée par l'onglet Anomalies, la ligne des fiches d'équipement et la barre d'onglets
import { reactive } from 'vue';
import { api } from '../api.js';

export const ANOM = reactive({ data: null, erreur: '', charge: false });
export async function chargerAnomalies() {
  try { ANOM.data = await api('/anomalies'); ANOM.erreur = ''; } catch (e) { ANOM.erreur = e.message || 'Passerelle injoignable'; } finally { ANOM.charge = true; }
}
// Anomalie ouverte (niveau avertissement) d'un équipement ou d'un compteur
export const anomalieDe = (id) => ANOM.data?.items.find((x) => x.status === 'open' && x.severity === 'warning' && x.target === id) || null;
export const nbOuvertes = () => (ANOM.data ? ANOM.data.items.filter((x) => x.status === 'open' && x.severity === 'warning').length : 0);

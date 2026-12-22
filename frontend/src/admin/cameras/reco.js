// Reconnaissance : état du moteur, réglages et détections, partagés par les onglets de la page Vidéosurveillance
import { reactive } from 'vue';
import { api } from '../api.js';

export const GENRES = { personne: 'Personne', animal: 'Animal', vehicule: 'Véhicule', plaque: 'Plaque' };
export const RECO = reactive({ onglet: 'cameras', etat: null, erreur: '', events: null, total: 0, suite: false, filtre: { genre: '', camera: '', plaque: '' } });

export async function chargerEtat() {
  try { RECO.etat = await api('/detection'); RECO.erreur = ''; } catch (e) { RECO.erreur = e.message; }
}
const question = (avant) => new URLSearchParams(Object.entries({ ...RECO.filtre, ...(avant && { avant }) }).filter(([, v]) => v)).toString();
let demande = 0;
export async function chargerDetections(plus = false) {
  const n = ++demande;
  try {
    const r = await api(`/detection/events?${question(plus ? RECO.events?.at(-1)?.ts : 0)}`);
    if (n !== demande) return;
    RECO.events = plus ? [...(RECO.events || []), ...r.events] : r.events;
    RECO.total = r.total; RECO.suite = r.suite; RECO.erreur = '';
  } catch (e) { if (n === demande) RECO.erreur = e.message; }
}

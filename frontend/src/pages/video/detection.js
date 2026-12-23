// Ce que la reconnaissance a vu : libellés communs à la liste et à l'image agrandie
import { cap1 } from '../../commun/outils.js';
import { enc } from '../../etat/api.js';

export const GENRES = [['personne', 'Personne'], ['animal', 'Animal'], ['vehicule', 'Véhicule'], ['plaque', 'Plaque']];
export function titreDetection(e) {
  if (e.genre === 'plaque') return e.plaque;
  if (e.genre === 'personne') return e.nombre > 1 ? `${e.nombre} personnes` : 'Personne';
  return `${cap1([...new Set(e.objets)].join(', '))}${e.nombre > 1 ? ` (${e.nombre})` : ''}`;
}
export const imageDetection = (e) => `/api/detection/events/${enc(e.id)}/image`;
export const plaqueConnue = (e) => (e.connu ? e.vehicule || 'Véhicule autorisé' : 'Plaque non enregistrée');

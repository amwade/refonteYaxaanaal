// Lecture de l'affichage mural : toujours la vue réduite de la supervision, même si une session est ouverte sur ce poste.
import { hhmm } from '../commun/outils.js';

export async function lire(chemin) {
  const r = await fetch(`/api/${chemin}${chemin.includes('?') ? '&' : '?'}vue=supervision`);
  if (r.status === 401) location.href = '/connexion?retour=supervision'; // poste extérieur au site : connexion exigée
  if (!r.ok) throw new Error(chemin);
  return r.json();
}
const minuit = () => { const m = new Date(); m.setHours(0, 0, 0, 0); return m.getTime(); };
export const quand = (ts) => (ts >= minuit() ? hhmm(ts) : ts >= minuit() - 86400000 ? `hier ${hhmm(ts)}` : `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`);

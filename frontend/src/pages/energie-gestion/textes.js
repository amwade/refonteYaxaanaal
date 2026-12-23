// Dates, montants et réglages du site communs aux pages de gestion de l'énergie
import { nf } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { lireConfig } from '../../etat/donnees.js';
import { relire } from '../../etat/lecture.js';
import { siteId } from '../../etat/site.js';

const jma = (d, o) => new Date(d).toLocaleDateString('fr-FR', o).replace(/^1 /, '1er ');
export const jour = (ts) => jma(ts, { day: 'numeric', month: 'long' });
export const jourAn = (ts) => jma(ts, { day: 'numeric', month: 'long', year: 'numeric' });
export const jourHeure = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const nomMois = (ym, an = true) => jma(`${ym}-15T12:00:00`, { month: 'long', ...(an ? { year: 'numeric' } : {}) });
export const cleJour = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const deCle = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const signe = (n, d = 1) => (n == null ? '–' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${nf(Math.abs(n), d)}`);
// Prix : deux décimales seulement s'il en a
export const prix = (n) => nf(n, n != null && n % 1 ? 2 : 0);

// Réglage du site affiché. La configuration est relue plutôt que prise dans la réponse : un compte limité à un site n'y voit que les siens.
export async function reglerSite(champs) {
  await post('/settings', { site: siteId.value, ...champs });
  await lireConfig();
  await Promise.all(['/energy', '/savings', '/recharges'].map(relire));
}

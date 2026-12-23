// Mêmes écritures que la maquette : montants « 5 000 FCFA », dates « 22/12/2026 »
export const montant = (n) => (n === null || n === undefined ? 'À définir' : `${n.toLocaleString('fr-FR')} FCFA`);
export const nombre = (n) => (n === null || n === undefined ? 'À définir' : n);
export const dateFr = (d) => d.split('-').reverse().join('/');
export const heure = (ts) => new Date(ts).toLocaleString('fr-FR', { timeZone: 'Africa/Dakar' });
// Jour de la console (AAAA-MM-JJ) décalé de n jours
export const decaler = (jour, n) => new Date(Date.parse(`${jour}T00:00:00Z`) + 86400000 * n).toISOString().slice(0, 10);
export const somme = (liste, f) => liste.reduce((a, x) => a + f(x), 0);

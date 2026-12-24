// Périodes des rapports et de l'export des mesures ; nombre de lignes compté comme le serveur (groupes calés sur l'heure locale)
export const PERIODES = [['today', "Aujourd'hui"], ['yesterday', 'Hier'], ['7d', '7 derniers jours'], ['week', 'Cette semaine'], ['month', 'Ce mois-ci'], ['lastmonth', 'Mois dernier'], ['30d', '30 derniers jours']];
export const PAS = [['5', '5 min (toutes les mesures)'], ['15', '15 min'], ['30', '30 min'], ['60', '1 heure'], ['day', '1 jour'], ['week', '1 semaine'], ['month', '1 mois']];
export const UNITE = { 5: '5 min', 15: '15 min', 30: '30 min', 60: 'heure', day: 'jour', week: 'semaine', month: 'mois' };
export const PLAGES = { all: 'Toute la journée', occ: "Heures d'occupation (calendrier du site)", off: "Hors heures d'occupation", custom: 'Plage personnalisée…' };
// Pas des données du compteur, écrit comme le serveur l'attend : minutes (« 15 ») ou jours (« 7d »)
export const PAS_COMPTEUR = [['5', '5 min'], ['10', '10 min'], ['15', '15 min'], ['60', '1 heure'], ['1d', '1 jour'], ['libre', 'À définir…']];
export const UNITES_PAS = { min: { nom: 'minutes', min: 5, max: 1440, aide: 'multiple de 5 minutes, de 5 à 1 440' }, h: { nom: 'heures', min: 1, max: 24, aide: 'nombre entier d\'heures, de 1 à 24' }, j: { nom: 'jours', min: 1, max: 31, aide: 'nombre entier de jours, de 1 à 31' } };
export function pasLibre(nombre, unite) {
  const n = Number(nombre), u = UNITES_PAS[unite];
  if (!Number.isInteger(n) || n < u.min || n > u.max || n % u.min) return '';
  return unite === 'j' ? `${n}d` : String(unite === 'h' ? n * 60 : n);
}
const JOUR = 86400000, p2 = (n) => String(n).padStart(2, '0');
export const minuit = (j, plus = 0) => { const d = new Date(`${j}T00:00:00`); d.setDate(d.getDate() + plus); return d.getTime(); };
// Lignes au plus de [a, b[ : les minutes repartent de minuit chaque jour, comme sur le serveur
export function lignesCompteur(a, b, pas) {
  const jours = Math.max(0, (b - a) / JOUR);
  return pas.endsWith('d') ? Math.ceil(jours / parseInt(pas, 10)) : Math.floor(jours) * Math.ceil(1440 / pas) + Math.ceil(((jours % 1) * 1440) / pas);
}

export const jourIso = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const instantLocal = (ts) => { const d = new Date(ts); return `${jourIso(ts)}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
export const lireInstant = (v) => (v ? new Date(v).getTime() : NaN);
const debutJour = (ts, plus = 0) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + plus); return d.getTime(); };

// [début, fin, pas conseillé]
export function periode(k, now = Date.now()) {
  const d = new Date(now), premier = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return { today: [debutJour(now), now, '60'], yesterday: [debutJour(now, -1), debutJour(now), '60'], '7d': [now - 7 * JOUR, now, '60'], week: [debutJour(now, -((d.getDay() + 6) % 7)), now, 'day'],
    month: [premier, now, 'day'], lastmonth: [new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), premier, 'day'], '30d': [now - 30 * JOUR, now, 'day'] }[k];
}
// Les 12 derniers mois, du plus récent au plus ancien : [« 2026-12 », « décembre 2026 »]
export function douzeMois(now = Date.now()) {
  const d = new Date(now);
  return Array.from({ length: 12 }, (_, i) => { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); return [`${x.getFullYear()}-${p2(x.getMonth() + 1)}`, x.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })]; });
}
export function nombreLignes(a, b, pas) {
  const parJour = ['day', 'week', 'month'].includes(pas), d = new Date(a);
  if (!parJour) { const m = Number(pas); d.setHours(0, Math.floor((d.getHours() * 60 + d.getMinutes()) / m) * m, 0, 0); return Math.ceil((b - d.getTime()) / (m * 60000)); }
  d.setHours(0, 0, 0, 0);
  if (pas === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (pas === 'month') d.setDate(1);
  let n = 0;
  for (; d.getTime() < b && n < 1e6; n++) { if (pas === 'month') d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + (pas === 'week' ? 7 : 1)); }
  return n;
}

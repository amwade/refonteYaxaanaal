'use strict';
// Outils communs de la console : erreurs avec leur code HTTP, dates, montants, vérification des champs reçus.
const JOUR = 86400000;
const erreur = (status, message) => Object.assign(new Error(message), { status });

// Dakar est à l'heure UTC toute l'année : le jour de la console est le jour UTC, quel que soit le fuseau du serveur.
const jour = (ts) => new Date(ts).toISOString().slice(0, 10);
const dateFr = (d) => d.split('-').reverse().join('/');
const montant = (n) => `${n.toLocaleString('fr-FR')} FCFA`;

const COURRIEL = /^[^\s@<>()",;:]+@[^\s@<>()",;:.]+(\.[^\s@<>()",;:.]+)+$/;
// Caractères de contrôle, sauts de ligne et marques d'écriture invisibles : une ligne du journal doit rester lisible
const INVISIBLES = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g;

// Corps d'une demande : un objet JSON avec ces champs seulement
function champs(corps, permis) {
  if (!corps || typeof corps !== 'object' || Array.isArray(corps)) throw erreur(400, 'Demande invalide : un objet JSON est attendu.');
  const inconnu = Object.keys(corps).find((k) => !permis.includes(k));
  if (inconnu !== undefined) throw erreur(400, `Champ inconnu : ${inconnu.replace(INVISIBLES, ' ').slice(0, 40)}.`);
  return corps;
}
function texte(v, vide, max = 95) {
  const t = typeof v === 'string' ? v.replace(INVISIBLES, ' ').replace(/\s+/g, ' ').trim() : '';
  if (!t) throw erreur(400, vide);
  if (t.length > max) throw erreur(400, `Texte trop long : ${max} caractères au plus.`);
  return t;
}
function entier(v, nom, { min = 1, max = 999999999 } = {}) {
  if (!Number.isInteger(v) || v < min || v > max) throw erreur(400, `${nom} : un nombre entier de ${min} à ${max.toLocaleString('fr-FR')}.`);
  return v;
}
function date(v, nom) {
  const t = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  if (!Number.isFinite(t) || jour(t) !== v || v < '2000-01-01' || v > '2100-12-31') throw erreur(400, `${nom} : date invalide.`);
  return v;
}
function courriel(v) {
  const e = typeof v === 'string' ? v.trim() : v ?? '';
  if (e === '') return '';
  if (typeof e !== 'string' || e.length > 95 || !COURRIEL.test(e)) throw erreur(400, 'Adresse e-mail invalide.');
  return e;
}
function parmi(v, liste, message) {
  if (!liste.includes(v)) throw erreur(400, message);
  return v;
}

module.exports = { JOUR, erreur, jour, dateFr, montant, champs, texte, entier, date, courriel, parmi };

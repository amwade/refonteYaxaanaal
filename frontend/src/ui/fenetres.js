// Fenêtres : un seul <dialog> (celui de la maquette), une seule ouverte à la fois. Une fenêtre n'existe dans la page que tant qu'elle
// est ouverte : chaque ouverture repart de zéro, aucun champ ni code ne reste d'une fois sur l'autre.
import { onScopeDispose, reactive, shallowReactive } from 'vue';

export const fenetre = shallowReactive({ nom: '', ctx: null, cle: 0, large: false });
// nom → composant ; rempli par l'entrée de chaque application (client, supervision)
export const registre = {};
export const inscrire = (o) => Object.assign(registre, o);

let origine = null; // élément qui avait le focus à l'ouverture
export function ouvrir(nom, ctx = null) {
  if (!registre[nom]) { console.error(`Fenêtre inconnue : ${nom}`); return; }
  if (!fenetre.nom) origine = document.activeElement;
  gardes.clear();
  Object.assign(fenetre, { nom, ctx, large: false, cle: fenetre.cle + 1 });
}
export function fermer() {
  if (!fenetre.nom) return;
  gardes.clear();
  Object.assign(fenetre, { nom: '', ctx: null });
  const o = origine; origine = null;
  setTimeout(() => { if (!fenetre.nom && o?.isConnected) o.focus?.(); }, 0);
}
// Une fenêtre peut refuser de se fermer par Échap ou par un clic à côté (codes de secours, envoi en cours) : la garde renvoie faux
const gardes = new Set();
export function useGarde(peutFermer) { gardes.add(peutFermer); onScopeDispose(() => gardes.delete(peutFermer)); }
export function demanderFermeture() { if ([...gardes].every((g) => g() !== false)) fermer(); }

// Envoi d'un formulaire : bouton occupé, erreur du serveur sous les champs
export function useEnvoi() {
  const e = reactive({ occupe: false, erreur: '' });
  e.envoyer = async (faire) => {
    if (e.occupe) return false;
    e.occupe = true; e.erreur = '';
    try { await faire(); return true; } catch (err) { e.erreur = err.message || 'Erreur inconnue'; return false; } finally { e.occupe = false; }
  };
  return e;
}

// Confirmation : demander({ titre, texte, ok, danger, code, aide }, faire). faire(code) peut lever une erreur, affichée dans la fenêtre.
export const demander = (question, faire) => ouvrir('confirmer', { ...question, faire });

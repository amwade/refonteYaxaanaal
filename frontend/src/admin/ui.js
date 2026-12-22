// Fenêtres du back-office : ouverture avec un contexte, préparation à chaque ouverture, envoi avec bouton occupé.
import { nextTick, reactive, ref, watch } from 'vue';
import { closeModal, fenetre } from '../commun/fenetres.js';

export { closeModal, fenetre };
export const ouverture = reactive({ n: 0, ctx: null });

const CHAMP = 'input:not([type=radio]):not([type=hidden]):not([readonly]):not([data-nofocus]), select';
export function openModal(nom, ctx = null) {
  ouverture.ctx = ctx;
  fenetre.nom = nom;
  ouverture.n += 1;
  nextTick(() => setTimeout(() => {
    const f = document.getElementById(`m-${nom}`);
    if (f) [...f.querySelectorAll(CHAMP), ...f.querySelectorAll('[data-close]')].find((e) => !e.disabled)?.focus();
  }, 30));
}
// init() est appelé à chaque ouverture de la fenêtre, une fois affichée
export function useFenetre(nom, init) {
  watch(() => ouverture.n, () => { if (fenetre.nom === nom) init?.(ouverture.ctx); }, { flush: 'post' });
}
// Envoi d'un formulaire : libellé d'attente sur le bouton, erreur sous les champs
export function useEnvoi(nom) {
  const e = reactive({ attente: '', erreur: '' });
  e.envoyer = async (attente, run) => {
    e.attente = attente; e.erreur = '';
    try { await run(); } catch (err) { e.erreur = err.message; } finally { e.attente = ''; }
  };
  if (nom) watch(() => ouverture.n, () => { if (fenetre.nom === nom) e.erreur = ''; }, { flush: 'sync' });
  return e;
}
// Gestionnaire Échap ou clic à côté : une fenêtre peut refuser de se fermer
export const gardes = [];
export function demanderFermeture(cible) {
  if (gardes.some((g) => g(cible) === false)) return;
  closeModal();
}
export const formulaire = () => ref(null);

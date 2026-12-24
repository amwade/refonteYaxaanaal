// Envoi d'un formulaire : bouton occupé, erreur sous le champ concerné, mot de passe ou code effacé après un refus
import { ref } from 'vue';
import { retour } from './etat.js';

export function useEnvoi() {
  const erreur = ref('');
  const erreurCode = ref(''); // code de mise en service refusé : message sous son champ, en haut d'un long formulaire
  const occupe = ref(false);
  const effacer = () => { erreur.value = ''; erreurCode.value = ''; };
  function echec(form, err) {
    const pres = /mise en service/i.test(err.message) && Boolean(form.code) && !form.code.closest('.field').hidden;
    (pres ? erreurCode : erreur).value = err.message;
    if (pres) form.code.select();
    return pres;
  }
  // action : renvoie true pour rester sur la page (étape suivante) ; sinon direction le back-office (ou la supervision)
  async function envoyer(form, action) {
    if (occupe.value) return;
    effacer(); occupe.value = true;
    try {
      if (!(await action(Object.fromEntries(new FormData(form))))) location.replace(retour());
    } catch (err) {
      if (echec(form, err)) return; // le reste du formulaire est gardé
      const mdp = form.password || form.code; if (mdp) { mdp.value = ''; mdp.focus(); }
      if (form.password2) form.password2.value = '';
    } finally { occupe.value = false; }
  }
  return { erreur, erreurCode, occupe, effacer, echec, envoyer };
}

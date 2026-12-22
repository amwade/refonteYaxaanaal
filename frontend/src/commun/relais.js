// Interrupteurs : relais d'un module, sortie d'une centrale (code demandé), sortie d'une caméra, porte maintenue ouverte.
import { nextTick, reactive } from 'vue';
import { post, toast } from './session.js';
import { closeModal, openModal } from './fenetres.js';

const appel = (kind, id, sub, on, code) => {
  const e = encodeURIComponent;
  if (kind === 'dev') return post(`/devices/${e(id)}/switch`, { on, code });
  if (kind === 'alarm') return post(`/alarms/${e(id)}/command`, { action: 'output', output: Number(sub), on, code });
  if (kind === 'cam') return post(`/cameras/${e(id)}/relays/${e(sub)}`, { active: on });
  return post(`/access/terminals/${e(id)}/hold`, { door: Number(sub) || 1, on });
};
const FAIT = {
  dev: (n, on) => `${n} ${on ? 'allumé' : 'éteint'}`, alarm: (n, on) => `Sortie ${n} ${on ? 'activée' : 'désactivée'}`,
  cam: (n, on) => `${n} ${on ? 'activée' : 'désactivée'}`, door: (n, on) => `${n} : ${on ? 'porte maintenue ouverte' : 'porte remise en fonctionnement normal'}`
};

export const enCours = reactive(new Map()); // commande partie : état voulu affiché, interrupteur désactivé
export const voulu = reactive(new Map()); // état affiché jusqu'au relevé suivant
export const demande = reactive({ title: 'Commande', text: '', code: true, ok: 'Valider', erreur: '', envoi: false });
let confirmee = null;
const apres = { rafraichir: async () => {}, perdu: () => {} };
export const brancher = (o) => Object.assign(apres, o);

function ask({ title, text, code = false, ok }, run) {
  confirmee = run;
  Object.assign(demande, { title, text, code, ok, erreur: '', envoi: false });
  const form = document.querySelector('#m-relay'); form?.reset();
  openModal('relay');
  nextTick(() => setTimeout(() => document.querySelector(code ? '#m-relay input[name=code]' : '#m-relay-ok')?.focus(), 60));
}

export async function basculer({ kind, id, sub, on: actuel, label }) {
  const on = !actuel, cle = `${kind}|${id}|${sub}`;
  const run = async (code) => {
    enCours.set(cle, true); voulu.set(cle, on);
    try { await appel(kind, id, sub, on, code); toast(FAIT[kind](label, on)); }
    catch (e) {
      voulu.delete(cle);
      if (e.status === 401) { apres.perdu(); throw new Error('Session du back-office expirée : reconnectez-vous pour commander.'); }
      throw e;
    } finally { enCours.delete(cle); }
    try { await apres.rafraichir(kind); } finally { voulu.delete(cle); }
  };
  if (kind === 'alarm') {
    return ask({ title: `${on ? 'Activer' : 'Désactiver'} la sortie · ${label}`, code: true, ok: on ? 'Activer' : 'Désactiver',
      text: 'Comme pour armer ou désarmer, entrez le code de commande de cette centrale.' }, run);
  }
  if (kind === 'door' && on) {
    return ask({ title: `Maintenir la porte ouverte · ${label}`, ok: 'Maintenir ouverte',
      text: "La gâche reste déverrouillée : n'importe qui peut entrer jusqu'au retour au fonctionnement normal. Une alerte le rappelle tant que la porte est maintenue ouverte." }, run);
  }
  try { await run(); } catch (e) {
    // équipement protégé par un code de commande : premier essai sans code (non compté), puis fenêtre de saisie
    if (kind === 'dev' && e.status === 403 && e.reason === 'code') {
      return ask({ title: `${on ? 'Allumer' : 'Éteindre'} · ${label}`, code: true, ok: on ? 'Allumer' : 'Éteindre',
        text: 'Cet équipement est protégé : entrez son code de commande.' }, run);
    }
    toast(e.message);
  }
}

export async function confirmer(form) {
  const champ = form.querySelector('input[name=code]');
  demande.envoi = true; demande.erreur = '';
  try { await confirmee(champ.value); closeModal(); form.reset(); }
  catch (e) { demande.erreur = e.message; if (demande.code) champ.select(); }
  finally { demande.envoi = false; }
}

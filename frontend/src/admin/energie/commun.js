// Équipements : états, arrêts copiés dans le module, retrait.
import { calWhen, hhmm } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { del, enc } from '../api.js';
import { S, refresh } from '../etat.js';
import { closeModal, fenetre, ouverture } from '../ui.js';

export const devMatches = (d) => !S.search || `${d.name} ${d.building || ''} ${d.room} ${d.internet ? 'par internet' : d.host} ${d.typeLabel}`.toLowerCase().includes(S.search);
// Raccordement par Internet pas encore fait : pas une panne
export const linkWaiting = (d) => !d.online && d.link?.state === 'waiting';
export function linkState(d) {
  const l = d.link || {}, at = l.since ? hhmm(l.since) : '';
  if (l.state === 'connected') return `connecté${at ? ` depuis ${at}` : ''}`;
  if (l.state === 'disconnected') return `liaison coupée${at ? ` depuis ${at}` : ''}`;
  return 'en attente de raccordement';
}

// Arrêts copiés dans le module : phrase de la fenêtre Planning et morceau de la fiche
export function copyState(d) {
  const c = d?.offsCopy;
  if (!c) return { text: '', short: '', bad: false };
  const n = c.count, arr = `${n} arrêt${n > 1 ? 's' : ''}`;
  const clock = c.clock === false ? " Le module n'a pas l'heure : ses arrêts ne partiront pas sans la passerelle tant qu'il ne l'a pas reprise par Internet." : '';
  if (c.state === 'error' || c.state === 'full') return { text: `Copie dans le module impossible : ${c.error || 'erreur du module'}. Nouvel essai dans 10 min.${clock}`, short: 'copie dans le module impossible', bad: true };
  if (c.state === 'wait') return { text: `Copie en attente : module injoignable, elle se fera à son retour.${clock}`, short: 'copie dans le module en attente', bad: false };
  if (c.state === 'pending') return { text: `Copie dans le module en cours.${clock}`, short: 'copie dans le module en cours', bad: false };
  if (!c.on) return n ? { text: `${arr} encore dans le module, retirés à son retour.`, short: `${arr} à retirer du module`, bad: false } : { text: '', short: '', bad: false };
  if (!n) return { text: `Aucun arrêt dans les 7 prochains jours : rien dans le module.${clock}`, short: '', bad: Boolean(clock) };
  return { text: `Dans le module : ${c.text}.${clock}`, short: c.clock === false ? 'module sans heure' : `${arr} copié${n > 1 ? 's' : ''} dans le module`, bad: c.clock === false };
}
// Ligne « Planning » de la fiche : la règle suivie, puis la prochaine action
export const planMode = (d) => (d.planning ? (d.planning.mode === 'site' ? (d.planning.pauses ? 'Horaires du site et arrêts propres' : 'Suit les horaires du site') : 'Horaires propres') : d.autoOffAt ? `Arrêt chaque jour à ${d.autoOffAt}` : 'Pas de planning');
export const planNext = (d) => (d.nextAction ? `${d.nextAction.on ? 'allumage' : 'arrêt'} ${calWhen(d.nextAction.ts)}` : '');
export function planText(d) {
  return `${planMode(d)}${d.nextAction ? ` · ${planNext(d)}` : ''}`;
}

export async function retirerEquipement(d) {
  try {
    const r = await del(`/devices/${enc(d.id)}`);
    if (fenetre.nom === 'dev' && ouverture.ctx?.id === d.id) closeModal();
    // arrêts copiés dans un module injoignable : ils y restent (le dire, sinon le module continuerait d'éteindre seul)
    toast(r?.offsLeft ? `${d.name} retiré. Module injoignable : ${r.offsLeft} arrêt${r.offsLeft > 1 ? 's restent' : ' reste'} dans le module, à retirer depuis l'application du fabricant.`
      : `${d.name} retiré. L'historique reste sur le disque de la passerelle.`); await refresh(true);
  } catch (err) { toast(err.message); }
}

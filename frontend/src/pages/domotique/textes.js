// Phrases du groupe Domotique : planning d'un équipement, copie des arrêts dans le module, raccordement, capteurs.
import { calWhen, cap1, dur, hhmm, nf, plural, senLim } from '../../commun/outils.js';
import { quand } from '../../etat/equipements.js';

// Catégories de la maquette pour ce que la plateforme sait suivre
export const CATEGORIES = [['light', 'Éclairage'], ['outlet', 'Prise / relais'], ['ac', 'Climatisation'], ['heater', 'Chauffe-eau'], ['pump', 'Pompe'], ['other', 'Autre']];
export const exiger = (v, message) => { const t = String(v ?? '').trim(); if (!t) throw new Error(message); return t; };

// Planning : la règle suivie, puis la prochaine action
export const planRegle = (d) => (!d.planning ? 'Aucun planning' : d.planning.mode === 'site' ? (d.planning.pauses ? 'Horaires du site et arrêts propres' : 'Suit les horaires du site') : 'Horaires propres');
export const planArret = (d) => (d.planning?.mode === 'site' ? `À la fermeture${d.planning.offAfter ? ` + ${d.planning.offAfter} min` : ''}` : 'À la fin de chaque plage');
export const planSuite = (d) => (d.nextAction ? `${d.nextAction.on ? 'allumage' : 'arrêt'} ${calWhen(d.nextAction.ts)}` : '');
export const minuterie = (d) => (d.status?.output && d.status.timerEndsAt > Date.now() ? d.status.timerEndsAt : null);

// Arrêts copiés dans le module : { texte, court, mal }
export function copieModule(d) {
  const c = d?.offsCopy, r = (texte = '', court = '', mal = false) => ({ texte, court, mal });
  if (!c) return r();
  const n = c.count, arrets = `${n} arrêt${n > 1 ? 's' : ''}`;
  const heure = c.clock === false ? " Le module n'a pas l'heure : ses arrêts ne partiront pas sans la passerelle tant qu'il ne l'a pas reprise par Internet." : '';
  if (c.state === 'error' || c.state === 'full') return r(`Copie dans le module impossible : ${c.error || 'erreur du module'}. Nouvel essai dans 10 min.${heure}`, 'copie dans le module impossible', true);
  if (c.state === 'wait') return r(`Copie en attente : module injoignable, elle se fera à son retour.${heure}`, 'copie dans le module en attente');
  if (c.state === 'pending') return r(`Copie dans le module en cours.${heure}`, 'copie dans le module en cours');
  if (!c.on) return n ? r(`${arrets} encore dans le module, retirés à son retour.`, `${arrets} à retirer du module`) : r();
  if (!n) return r(`Aucun arrêt dans les 7 prochains jours : rien dans le module.${heure}`, '', Boolean(heure));
  return r(`Dans le module : ${c.text}.${heure}`, c.clock === false ? 'module sans heure' : `${arrets} copié${n > 1 ? 's' : ''} dans le module`, c.clock === false);
}
// Raccordement par Internet
export function etatLien(d) {
  const l = d.link || {}, depuis = l.since ? ` depuis ${hhmm(l.since)}` : '';
  if (l.state === 'connected') return `connecté${depuis}`;
  if (l.state === 'disconnected') return `liaison coupée${depuis}`;
  return 'en attente de raccordement';
}
// Adresse du module sur le réseau (espace client seulement) ; un module par Internet ou par boîtier n'a pas de page à ouvrir d'ici
export const surReseau = (d) => Boolean(d.host && !d.internet && !d.boxName);

// Notes de la fiche d'un équipement : [ton, icône, texte]
export function notesEquipement(d, { client }) {
  const s = d.status || {}, out = [];
  if (!d.online && d.link?.state === 'waiting') {
    out.push(['', 'link', client ? "Raccordez le module avec l'outil de raccordement et le code donné à la création : l'équipement passera en ligne dès sa connexion." : 'En attente de raccordement.']);
  } else if (!d.online) out.push(['bad', 'warning', client && d.lastError ? d.lastError : `Module injoignable${d.lastSeen ? `, dernière mesure ${quand(d.lastSeen)}` : ''}.`]);
  if (s.overtemp) out.push(['bad', 'warning', 'Surchauffe du module : relais coupé.']);
  if (minuterie(d)) out.push(['', 'clock', `Arrêt dans ${dur((s.timerEndsAt - Date.now()) / 60000)} (à ${hhmm(s.timerEndsAt)}).`]);
  if (d.offHours24hWh >= 50) out.push(['warn', 'clock', `${dur(d.offHours24hMin)} de marche hors horaires sur 24 h.`]);
  const m = d.missingChannels || [];
  if (client && m.length) out.push(['', 'info', `Ce module a ${d.channelCount} relais : ${m.length > 1 ? `les relais ${m.map((n) => n + 1).join(', ')} ne sont` : `le relais ${m[0] + 1} n'est`} pas encore sur la plateforme.`]);
  return out;
}

// Capteurs
export const signal = (r) => (r == null ? null : `${nf(r)} dBm (${r >= -70 ? 'bon' : r >= -85 ? 'moyen' : 'faible'})`);
export const mesureTemperature = (s) => !(s.kind === 'motion' && s.values?.temperature == null);
export const seuils = (s) => (s.tempMin == null && s.tempMax == null ? 'Aucun' : cap1([s.tempMin != null && `sous ${senLim(s.tempMin)}`, s.tempMax != null && `au-dessus de ${senLim(s.tempMax)}`].filter(Boolean).join(' et ')));
// Ce qui ne va pas et quoi faire (le nom du module n'est connu que de l'espace client)
export function aideCapteur(s) {
  const mod = s.module ? `le module ${s.module}` : 'le module';
  if (s.state === 'missing') return ['warn', `${cap1(mod)} ne relaie plus ce capteur. Associez-le de nouveau depuis l'interface web du module, ou retirez-le.`];
  if (s.state === 'removed') return ['warn', "Le module qui relayait ce capteur a été retiré de la plateforme. Associez le capteur à un autre module, retirez-le d'ici, puis ajoutez-le de nouveau."];
  if (s.state === 'module') return ['bad', `${cap1(mod)} est injoignable : les mesures ne sont plus lues.`];
  if (s.state === 'error') return ['bad', s.error || 'Lecture impossible.'];
  if (s.state === 'silent') return ['warn', s.silentMin ? `Aucune mesure reçue depuis ${dur(s.silentMin)} au moins. Pile vide, ou capteur trop loin de ${mod}.` : 'Aucune mesure reçue récemment. Pile vide, ou capteur trop loin du module.'];
  return null;
}
export { plural };

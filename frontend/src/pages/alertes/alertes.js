// Alertes « À traiter » : suivi, écran où la cause se règle, commande directe ; sortes d'événements du journal
import { reactive } from 'vue';
import { calWhen } from '../../commun/outils.js';
import { SUPERVISION, enc, post } from '../../etat/api.js';
import { S, enSommeil, rafraichir } from '../../etat/donnees.js';
import { quand } from '../../etat/equipements.js';
import { basculer } from '../../etat/relais.js';
import { compteGere, droits } from '../../etat/session.js';
import { aller, visible } from '../../coque/navigation.js';
import { ouvrir, registre } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

export const NIVEAU = { critical: ['bad', 'Critique'], warning: ['warn', 'À surveiller'], info: ['', 'Information'] };
export const masquees = reactive(new Set()); // informations masquées sur ce poste, jusqu'au rechargement de la page
export const prise = (a) => a.ack?.kind === 'ack';
// Report : jamais pour une alerte critique d'alarme ou d'accès (canSnooze) ; un gestionnaire le peut aussi depuis la supervision
export const reportable = (a) => Boolean(a.canSnooze && !prise(a) && !enSommeil(a) && (droits.gerer || (SUPERVISION && compteGere.value)));
export function suivi(a) {
  const par = a.ack?.by && !SUPERVISION ? ` par ${a.ack.by}` : '';
  return prise(a) ? `Prise en charge ${quand(a.ack.at)}${par}` : enSommeil(a) ? `En veille jusqu'à ${calWhen(a.ack.until).replace(/^aujourd'hui à |à (?=\d)/g, '')}${par}` : 'En attente';
}
export const prendre = (a) => suivre(() => post('/alerts/ack', { key: a.key }), 'Alerte prise en charge');
export const liberer = (a) => suivre(() => post('/alerts/unack', { key: a.key }), prise(a) ? 'Alerte libérée' : 'Alerte de nouveau en attente');
export const reporter = (a, heures) => suivre(() => post('/alerts/snooze', { key: a.key, hours: heures }), `Alerte reportée de ${heures} h`);
async function suivre(faire, fait) {
  try { await faire(); toast(fait); } catch (e) { toast(e.message); }
  await rafraichir();
}

// Écran où l'alerte se règle : { t, faire } ou { t, href } (page absente de la supervision), null si aucun n'est permis
export function ecran(a) {
  const id = String(a.deviceId || ''), est = (k) => S.tous[k].some((x) => x.id === id);
  const page = (p, t) => (visible(p) ? { t, faire: () => aller(p) } : SUPERVISION && compteGere.value ? { t: "Ouvrir l'espace client", href: `/admin/#${p}` } : null);
  const fiche = (nom, p, t) => (registre[nom] ? { t, faire: () => ouvrir(nom, { id }) } : page(p, t));
  if (id.startsWith('plateforme:')) return page('system', "Voir l'état de la passerelle");
  if (id === 'sauvegarde') return page('system', 'Voir les sauvegardes');
  if (id.startsWith('groupe:')) return page('energy-generator', 'Voir le groupe électrogène');
  if (id.startsWith('objectif:')) return page('energy-savings', "Voir l'objectif du mois");
  if (id.startsWith('rapports:')) return page('scheduled-reports', 'Voir les rapports programmés');
  if (id === 'courant') return page('energy-quality', 'Voir la qualité électrique');
  if (id === 'console' || id.startsWith('site:')) return page('sites', 'Voir les sites');
  if (a.action === 'alarm' || est('alarms')) return page('intrusion', "Voir l'alarme");
  if (a.action === 'access') return page('access', "Voir le contrôle d'accès");
  if (est('cameras')) return page('cameras', 'Voir les caméras');
  if (est('meters')) return page('energy-meter', 'Voir le compteur');
  if (est('sensors')) return fiche('capteur', 'sensors', 'Voir le capteur');
  return est('devices') ? fiche('equipement', 'devices', "Voir l'équipement") : null;
}
// Ce que l'alerte permet de faire tout de suite, puis l'écran de réglage
export function actions(a) {
  const d = S.tous.devices.find((x) => x.id === a.deviceId), l = [];
  if (a.action === 'off' && d && droits.commander) l.push({ t: 'Éteindre maintenant', faire: () => basculer({ kind: 'dev', id: d.id, on: true, label: d.name }) });
  if (a.action === 'on' && d && droits.commander) l.push({ t: 'Rallumer', faire: () => basculer({ kind: 'dev', id: d.id, on: false, label: d.name }) });
  if (a.action === 'schedule' && d && droits.gerer) {
    l.push({ t: 'Éteindre à chaque fermeture du site', faire: async () => {
      try { const r = await post(`/devices/${enc(d.id)}/planning`, { planning: { mode: 'site', offAfter: 0, on: false } }); toast(`${r.name} : arrêt à chaque fermeture du site${r.nextAction ? `, prochain ${calWhen(r.nextAction.ts)}` : ''}`); await rafraichir(); } catch (e) { toast(e.message); }
    } });
    if (registre.planning) l.push({ t: 'Choisir un planning', faire: () => ouvrir('planning', { id: d.id }) });
  }
  const e = ecran(a);
  return e ? [...l, e] : l;
}

// Sortes d'événements du journal, pour le filtre
export const SORTES = {
  commandes: ['Commandes', ['on', 'off', 'remote', 'timer', 'output', 'hold']],
  automatisations: ['Automatisations', ['scenario', 'auto-on', 'auto-off', 'schedule', 'shed']],
  securite: ['Alarme et accès', ['alarm', 'alarm-end', 'arm', 'disarm', 'bypass', 'tamper', 'tamper-end', 'warn', 'code']],
  pannes: ['Pannes et mesures', ['offline', 'online', 'error', 'battery', 'power', 'anomaly', 'groupe']],
  reglages: ['Réglages et suivi', ['settings', 'site', 'user', 'admin', 'added', 'removed', 'import', 'ack']],
  comptes: ['Connexions et comptes', ['login', 'account']]
};
export const sorteDe = (e) => (['scenarios', 'scenes'].includes(e.deviceId) && e.kind !== 'site' ? 'automatisations' : Object.keys(SORTES).find((k) => SORTES[k][1].includes(e.kind)) || 'reglages');

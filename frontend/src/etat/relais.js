// Commandes : relais d'un module, sortie d'une centrale (code demandé), sortie d'une caméra, porte, intensité et volet.
// Une commande part une seule fois. L'état affiché vient toujours de la passerelle : on attend sa réponse, puis on relit.
import { reactive } from 'vue';
import { commander, enc, post } from './api.js';
import { S, rafraichir } from './donnees.js';
import { relire } from './lecture.js';
import { demander } from '../ui/fenetres.js';
import { toast } from '../ui/message.js';
import { hhmm } from '../commun/outils.js';

export const enCours = reactive(new Set()); // « dev|id|sub » : commande partie, interrupteur bloqué jusqu'à la relecture
export const cleRelais = (kind, id, sub = '') => `${kind}|${id}|${sub}`;

const ENVOI = {
  dev: (id, sub, on, code, confirm) => commander(`/devices/${enc(id)}/switch`, { on, code, ...(confirm && { confirm }) }),
  alarm: (id, sub, on, code) => post(`/alarms/${enc(id)}/command`, { action: 'output', output: Number(sub), on, code }),
  cam: (id, sub, on) => post(`/cameras/${enc(id)}/relays/${enc(sub)}`, { active: on }),
  door: (id, sub, on) => post(`/access/terminals/${enc(id)}/hold`, { door: Number(sub) || 1, on })
};
const FAIT = {
  dev: (n, on) => `${n} · ${on ? 'Activé' : 'Désactivé'}`, alarm: (n, on) => `Sortie ${n} ${on ? 'activée' : 'désactivée'}`,
  cam: (n, on) => `${n} ${on ? 'activée' : 'désactivée'}`, door: (n, on) => `${n} : ${on ? 'porte maintenue ouverte' : 'porte remise en fonctionnement normal'}`
};

// r : { kind, id, sub, on (état actuel), label }
export async function basculer(r) {
  const on = !r.on, cle = cleRelais(r.kind, r.id, r.sub);
  if (enCours.has(cle)) return;
  const partir = async (code, confirme) => {
    enCours.add(cle);
    try {
      const v = await ENVOI[r.kind](r.id, r.sub, on, code, confirme);
      // La passerelle relit le module avant de répondre : un état différent de l'état demandé se dit, il n'est pas supposé
      const contraire = r.kind === 'dev' && v?.status && Boolean(v.status.output) !== on;
      toast(contraire ? `${r.label} : commande envoyée, changement non confirmé par le module` : FAIT[r.kind](r.label, on));
      await (r.kind === 'door' ? relire('/access') : rafraichir());
    } catch (e) { if (e.status === 0) rafraichir(); throw e; } finally { enCours.delete(cle); }
  };
  if (r.kind === 'alarm') {
    demander({ titre: `${on ? 'Activer' : 'Désactiver'} la sortie · ${r.label}`, texte: 'Comme pour armer ou désarmer, entrez le code de commande de cette centrale.', code: true, ok: on ? 'Activer' : 'Désactiver' }, partir);
    return;
  }
  if (r.kind === 'door' && on) {
    demander({ titre: `Maintenir la porte ouverte · ${r.label}`, texte: "La gâche reste déverrouillée : n'importe qui peut entrer jusqu'au retour au fonctionnement normal. Une alerte le rappelle tant que la porte est maintenue ouverte.", ok: 'Maintenir ouverte' }, partir);
    return;
  }
  const d = r.kind === 'dev' && !on ? S.tous.devices.find((x) => x.id === r.id) : null;
  if (d?.guarded) { demander(questionProtege(r.label, d.codeLock), (code) => partir(code, true)); return; }
  await sansCodePuisAvec(partir, { titre: `${on ? 'Allumer' : 'Éteindre'} · ${r.label}`, ok: on ? 'Allumer' : 'Éteindre' });
}
// Équipement protégé contre les arrêts (réfrigérateur) : confirmation à chaque fois ; la passerelle vérifie que le compte est autorisé
const questionProtege = (nom, code) => ({ titre: `Éteindre · ${nom}`, texte: `Cet équipement marche en continu et il est protégé contre les arrêts. L'éteindre coupe son alimentation jusqu'à ce que quelqu'un le rallume. Seuls les comptes autorisés par un administrateur peuvent le faire.${code ? ' Son code de commande est aussi demandé.' : ''}`, code, danger: true, ok: 'Éteindre', attente: 'Arrêt en cours…' });
// Équipement à code : premier essai sans code (non compté par la passerelle), puis la fenêtre de saisie. Le code n'est pas gardé.
export async function sansCodePuisAvec(partir, question) {
  try { await partir(); } catch (e) {
    if (e.status === 403 && e.reason === 'code') demander({ ...question, texte: 'Cet équipement est protégé : entrez son code de commande.', code: true }, partir);
    else if (e.status === 409 && e.reason === 'confirm') demander(questionProtege(question.titre.split(' · ')[1] || 'équipement', false), () => partir('', true)); // protection posée depuis le dernier relevé
    else toast(e.message);
  }
}
// Intensité (1 à 100) d'un variateur, position (0 à 100) ou mouvement d'un volet
export function reglerNiveau(d, valeur) {
  const cle = cleRelais('dev', d.id, 'niveau');
  if (enCours.has(cle)) return Promise.resolve();
  const volet = d.control === 'cover', corps = volet ? (typeof valeur === 'string' ? { action: valeur } : { position: valeur }) : { brightness: Math.max(1, valeur) };
  const partir = async (code) => {
    enCours.add(cle);
    try { await commander(volet ? `/devices/${enc(d.id)}/cover` : `/devices/${enc(d.id)}/level`, { ...corps, code }); toast('Réglage enregistré'); await rafraichir(); } finally { enCours.delete(cle); }
  };
  return sansCodePuisAvec(partir, { titre: `Régler · ${d.name}`, ok: 'Régler' });
}

// Plusieurs équipements : un à la fois, par la même route que l'interrupteur (droits et codes vérifiés par le serveur)
export async function eteindrePlusieurs(liste) {
  const echecs = [];
  for (const d of liste) {
    try { await commander(`/devices/${enc(d.id)}/switch`, { on: false }); } catch (e) { if (e.status === 401) throw e; echecs.push(`${d.name} : ${e.message}`); }
  }
  await rafraichir();
  const faits = liste.length - echecs.length;
  if (faits) toast(`${faits} ${faits > 1 ? 'équipements éteints' : 'équipement éteint'}`);
  if (echecs.length) throw new Error(`Non éteint : ${echecs.join(' ; ')}`);
}

// Portes maintenues ouvertes d'un terminal d'accès
export function portesTenues(t) {
  if (!t.canHold) return [];
  return Array.from({ length: t.doors || 1 }, (_, i) => {
    const porte = i + 1, h = (t.holdOpen || []).find((x) => x.door === porte);
    return { kind: 'door', id: t.id, sub: porte, name: t.doors > 1 ? `Porte ${porte} maintenue ouverte` : 'Porte maintenue ouverte', on: Boolean(h), disabled: t.online === false,
      label: t.doors > 1 ? `${t.name} · porte ${porte}` : t.name, state: h ? `déverrouillée depuis ${hhmm(h.since)}` : 'fonctionnement normal (verrouillée)' };
  });
}

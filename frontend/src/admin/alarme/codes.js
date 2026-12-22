// Commandes d'une centrale : toujours confirmées par son code de commande.
import { inPart, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { api, enc, post } from '../api.js';
import { S } from '../etat.js';
import { openModal } from '../ui.js';

const envoyer = (id, body) => post(`/alarms/${enc(id)}/command`, body);
const demander = (titre, texte, ok, run) => openModal('code', { titre, texte, ok, run });
const centrale = (id) => S.alarms.find((x) => x.id === id);

export function commande(b) {
  const a = centrale(b.dataset.al); if (!a) return;
  const cmd = b.dataset.alarmCmd, all = b.dataset.sub === 'all';
  const s = all ? null : a.subsystems.find((x) => String(x.id) === b.dataset.sub);
  if (!all && !s) return;
  const target = all ? 'toutes les partitions' : s.name, subsystem = all ? 'all' : s.id;
  if (cmd === 'disarm') {
    demander(`Désarmer · ${target}`, `${a.name}. ${s && s.alarm ? "L'alarme et la sirène s'arrêteront. " : ''}Entrez le code de commande de cette centrale.`, 'Désarmer',
      async (code) => { await envoyer(a.id, { action: 'disarm', subsystem, code }); toast(`${a.name} · ${target} : désarmée`); });
    return;
  }
  const mode = cmd === 'stay' ? 'stay' : 'away';
  const zs = a.zones.filter((z) => (all || inPart(z, s)) && !z.bypassed && (z.status === 'trigger' || z.open || z.fault) && !(mode === 'stay' && z.stayAway));
  const warn = zs.length ? ` Attention : ${zs.length} ${plural(zs.length, 'zone')} ouverte${zs.length > 1 ? 's' : ''} ou en défaut (${zs.map((z) => z.name).join(', ')}) : la centrale peut refuser l'armement. Fermez-les ou contournez-les.` : '';
  const desc = mode === 'stay'
    ? `${a.name}. Armement partiel (présence sur place) : les zones « ignorée en partiel » restent désactivées.${warn}`
    : `${a.name}. La temporisation de sortie démarre dès la validation.${warn}`;
  demander(`Armer ${mode === 'stay' ? 'partiellement' : 'totalement'} · ${target}`, desc, 'Armer', async (code) => {
    try { await envoyer(a.id, { action: 'arm', subsystem, mode, code }); }
    catch (e) { throw new Error(/refusé l'armement/.test(e.message) ? `${e.message}. Une zone ouverte ou en défaut peut empêcher l'armement : fermez-la ou contournez-la.` : e.message); }
    toast(`${a.name} · ${target} : armement en cours (temporisation de sortie)`);
  });
}
export function contourner(b) {
  const a = centrale(b.dataset.al); if (!a) return;
  const z = a.zones.find((x) => String(x.id) === b.dataset.alarmBypass); if (!z) return;
  const on = b.dataset.on === 'true';
  demander(`${on ? 'Contourner' : 'Rétablir'} la zone · ${z.name}`,
    on ? `${a.name}. La zone sera ignorée par l'alarme jusqu'à son rétablissement (détecteur en panne, fenêtre laissée ouverte…).` : `${a.name}. La zone sera de nouveau surveillée.`,
    on ? 'Contourner' : 'Rétablir',
    async (code) => { await envoyer(a.id, { action: 'bypass', zone: z.id, bypass: on, code }); toast(`Zone ${z.name} ${on ? 'contournée' : 'rétablie'}`); });
}
export function retirer(b) {
  const a = centrale(b.dataset.alarmRemove); if (!a) return;
  demander(`Retirer la centrale · ${a.name}`, 'La centrale continue de fonctionner normalement : la plateforme cesse seulement de la suivre et de la commander.', 'Retirer',
    async (code) => { await api(`/alarms/${enc(a.id)}`, { method: 'DELETE', body: JSON.stringify({ code }) }); toast(`Centrale ${a.name} retirée`); });
}

// Centrales d'alarme : état résumé, partitions, et commandes confirmées par le code de la centrale (envoyé une fois, jamais gardé)
import { cap1, hhmm, inPart, plural } from '../../commun/outils.js';
import { SUPERVISION, del, enc, post } from '../../etat/api.js';
import { rafraichir, rafraichirCentrales } from '../../etat/donnees.js';
import { demander } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

export const armee = (s) => Boolean(s.arming) && s.arming !== 'disarm';
export const ouverte = (z) => z.status === 'trigger' || z.open;
export const bloquee = (a) => a.controlsLockedUntil > Date.now();
// La supervision suit l'alarme sans la commander (armer, désarmer et contourner se font dans l'espace client)
export const commandable = (a, droits) => !SUPERVISION && droits.operer && !a.restricted;
export const prete = (a) => a.online === true && !a.pausedUntil && !bloquee(a) && a.subsystems.length > 0;

// État d'une ou de plusieurs centrales : { ton, court, phrase, armees, reste }
export function etatAlarme(liste) {
  if (!liste.length) return { ton: '', court: 'Absente', phrase: 'Aucune centrale', armees: 0, reste: 0 };
  const joignables = liste.filter((a) => a.online !== false && !a.pausedUntil), parties = joignables.flatMap((a) => a.subsystems || []);
  const armees = parties.filter(armee).length, reste = parties.length - armees;
  if (parties.some((s) => s.alarm)) return { ton: 'bad', court: 'Alarme', phrase: 'Alarme en cours', armees, reste };
  if (liste.some((a) => a.pausedUntil)) return { ton: 'bad', court: 'Mot de passe refusé', phrase: 'État inconnu', armees, reste };
  if (joignables.length < liste.length) return { ton: 'bad', court: 'Hors ligne', phrase: 'État inconnu', armees, reste };
  if (!parties.length) return { ton: '', court: 'Vérification', phrase: 'État en cours de lecture', armees, reste };
  if (!armees) return { ton: '', court: 'Désarmée', phrase: 'Protection désactivée', armees, reste };
  return reste ? { ton: 'warn', court: 'Armée en partie', phrase: 'Protection activée en partie', armees, reste } : { ton: 'good', court: 'Armée', phrase: 'Protection activée', armees, reste };
}
export const etatPartie = (s) => (s.alarm ? 'Alarme en cours' : cap1(s.label || s.arming || 'inconnue'));
// Ce qui empêche de commander ou de lire la centrale : [ton, texte]
export function remarques(a) {
  const out = [];
  if (a.restricted) out.push(['', "Contenu non autorisé depuis Internet : seul l'état est visible."]);
  if (a.pausedUntil) out.push(['bad', `Mot de passe refusé : la passerelle ne réessaiera qu'à ${hhmm(a.pausedUntil)} pour ne pas bloquer le compte.${SUPERVISION ? '' : " S'il a été changé dans la centrale, retirez-la puis ajoutez-la de nouveau."}`]);
  else if (a.online === false) out.push(['bad', a.lastError || 'Centrale injoignable']);
  if (bloquee(a)) out.push(['warn', `Trop de codes erronés : commandes bloquées jusqu'à ${hhmm(a.controlsLockedUntil)}.`]);
  return out;
}
export const zonesDe = (a, sub) => a.zones.filter((z) => sub === 'all' || a.subsystems.some((s) => String(s.id) === String(sub) && inPart(z, s)));

// Une commande part une seule fois. Code faux ou blocage : la centrale est relue pour dire l'heure de fin du blocage.
export async function commander(a, corps) {
  try { await post(`/alarms/${enc(a.id)}/command`, corps); } catch (e) { rafraichirCentrales().catch(() => {}); throw e; }
  rafraichir();
}
export function contourner(a, z) {
  const on = !z.bypassed;
  demander({ titre: `${on ? 'Contourner' : 'Rétablir'} la zone ${z.name} ?`, code: true, ok: on ? 'Contourner' : 'Rétablir',
    texte: on ? `${a.name}. La zone sera ignorée par l'alarme jusqu'à son rétablissement (détecteur en panne, fenêtre laissée ouverte).` : `${a.name}. La zone sera de nouveau surveillée.` },
  async (code) => { await commander(a, { action: 'bypass', zone: z.id, bypass: on, code }); toast(`Zone ${z.name} ${on ? 'contournée' : 'rétablie'}`); });
}
export function retirerCentrale(a) {
  demander({ titre: `Retirer la centrale ${a.name} ?`, code: true, ok: 'Retirer', danger: true, texte: 'La centrale continue de fonctionner normalement : la plateforme cesse seulement de la suivre et de la commander.' },
    async (code) => {
      try { await del(`/alarms/${enc(a.id)}`, { code }); } catch (e) { rafraichirCentrales().catch(() => {}); throw e; }
      toast(`Centrale ${a.name} retirée`); await rafraichir();
    });
}
export const alerteZones = (zs) => (zs.length ? `${zs.length} ${plural(zs.length, 'zone')} ${zs.length > 1 ? 'ouvertes' : 'ouverte'} ou en défaut : ${zs.map((z) => z.name).join(', ')}. La centrale peut refuser l'armement. Fermez-les ou contournez-les.` : '');

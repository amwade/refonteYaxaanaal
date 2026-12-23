// Autres passerelles suivies par la console centrale : ce que dit leur dernier état, en clair.
import { hhmm, nf } from '../../commun/outils.js';

export const ilYA = (ts) => {
  if (!ts) return 'jamais';
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `il y a ${s} s`;
  const m = Math.round(s / 60); if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60); if (h < 48) return `il y a ${h} h`;
  return `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
};
export const dateHeure = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
export const enKwh = (wh) => (wh == null ? '–' : `${nf(wh / 1000, wh >= 100000 ? 0 : 1)} kWh`);

const ETATS = { ok: ['good', 'Joignable'], down: ['bad', 'Injoignable'], invited: ['warn', 'En attente du site'], expired: ['', 'Clé expirée'], detached: ['', 'Détaché'] };
export const etatDe = (s) => (s.local ? ['good', 'Ce site'] : ETATS[s.state] || ['', s.state]);
export const rattache = (s) => s.local || s.state === 'ok' || s.state === 'down';
export const quandDe = (s) => (s.local ? 'cette passerelle' : s.state === 'invited' ? `clé valable jusqu'au ${dateHeure(s.invitedUntil)}`
  : s.state === 'detached' ? `le ${dateHeure(s.detachedAt)}` : s.state === 'expired' ? 'créez une nouvelle clé' : `dernier contact ${ilYA(s.lastSeen)}`);

export function alertesDe(r) {
  const a = r?.alerts || [], urgentes = a.filter((x) => x.level === 'critical').length;
  return { urgentes, total: urgentes + a.filter((x) => x.level === 'warning').length };
}
// Textes d'une case : [texte, ton]
export function alarmeDe(r) {
  if (!r?.alarms?.length) return ['–', ''];
  const parts = r.alarms.flatMap((a) => a.partitions);
  if (parts.some((p) => p.alarm)) return ['Intrusion', 'bad'];
  if (r.alarms.some((a) => !a.online)) return ['Centrale injoignable', 'warn'];
  const armees = parts.filter((p) => p.arming && p.arming !== 'disarm').length;
  return [!armees ? 'Désarmée' : armees === parts.length ? 'Armée' : `Armée (${armees} sur ${parts.length})`, ''];
}
export function sauvegardeDe(r) {
  const b = r?.backup;
  if (!b) return ['–', ''];
  if (!b.key) return ['Aucune phrase', 'warn'];
  if (b.failing) return ['En échec', 'warn'];
  if (!b.lastOk) return [b.auto ? 'Pas encore faite' : 'Jamais automatique', 'warn'];
  return [ilYA(b.lastOk), Date.now() - b.lastOk > 9 * 86400000 ? 'warn' : ''];
}
const COURANT = { dark: 'Coupure', low: 'Sous-tension', high: 'Surtension' };
export function courantDe(r) {
  const p = r?.power;
  if (!p) return ['–', ''];
  if (p.state === 'normal') return [p.voltage ? `Normal · ${nf(p.voltage, 0)} V` : 'Normal', ''];
  return [`${COURANT[p.state] || p.state}${p.since ? ` depuis ${hhmm(p.since)}` : ''}`, 'warn'];
}
export const economieDe = (r) => (!r?.savings ? '–' : r.savings.savedCost != null ? `${nf(r.savings.savedCost, 0)} ${r.currency || 'FCFA'}` : enKwh(r.savings.savedWh));

// « Synchronisation Cloud » de la maquette : la liaison avec la console centrale, seule à recevoir l'état de cette passerelle
export function cloud(v) {
  if (!v) return { ton: '', etat: '–', texte: 'Lecture en cours…' };
  const l = v.link;
  if (l?.linked) {
    if (l.revoked) return { ton: 'bad', etat: 'Retiré', texte: `La console « ${l.console.name} » a retiré ce site : plus rien n'est envoyé` };
    return !l.lastOk || Date.now() - l.lastOk > 3 * 60000 ? { ton: 'warn', etat: 'Hors ligne', texte: `En attente de reconnexion à « ${l.console.name} » · dernier envoi réussi : ${ilYA(l.lastOk)}` }
      : { ton: 'good', etat: 'Actif', texte: `Synchronisé avec « ${l.console.name} » · dernier envoi ${ilYA(l.lastOk)}` };
  }
  const n = v.sites?.length || 0;
  return n ? { ton: 'good', etat: 'Actif', texte: `Cette passerelle est la console centrale · ${n} ${n > 1 ? 'passerelles suivies' : 'passerelle suivie'}` }
    : { ton: '', etat: 'Non rattaché', texte: 'Aucune console centrale : la passerelle fonctionne seule' };
}

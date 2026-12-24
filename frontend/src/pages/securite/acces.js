// Contrôle d'accès : textes des personnes, des passages et des terminaux ; enrôlement attendu d'un terminal ou d'un téléphone
import { computed, reactive } from 'vue';
import { accResult, hhmm, nf } from '../../commun/outils.js';
import { SUPERVISION, enc, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { surSite } from '../../etat/site.js';
import { toast } from '../../ui/message.js';

export const DOIGTS = ['Pouce droit', 'Index droit', 'Majeur droit', 'Annulaire droit', 'Auriculaire droit', 'Pouce gauche', 'Index gauche', 'Majeur gauche', 'Annulaire gauche', 'Auriculaire gauche'];
export const compter = (n, s, p = `${s}s`) => `${nf(n)} ${n > 1 ? p : s}`;
export const jourDe = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const dateFr = (d) => (d ? d.split('-').reverse().join('/') : '');
export const initiales = (nom) => String(nom || '').split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0].toUpperCase()).join('');
export const quiPasse = (e) => e.name || (e.kind === 'access' ? (e.card ? `Badge inconnu ${e.card}` : 'Personne inconnue') : e.kind === 'remote' ? 'Espace client' : '–');
export const nomTerminal = (t) => `${t.name} (${t.brandLabel})${t.online ? '' : ' · hors ligne'}`;
export const TON_PASSAGE = { ok: '', acc: '', m: '', no: 'bad', warn: 'warn' };
export const resultat = (e) => { const [c, t] = accResult(e); return { ton: TON_PASSAGE[c], texte: t.split(' · ')[0] }; };

// Terminaux du site, relus toutes les 3 s tant qu'un écran les montre
export function useTerminaux() {
  const l = useLecture('/access', 3000);
  return reactive({ l, liste: computed(() => (l.v?.terminals || []).filter(surSite)), limite: computed(() => Boolean(l.v?.restricted)) });
}
// Une ligne par porte
export const portes = (t) => Array.from({ length: Math.max(1, t.doors || 1) }, (_, i) => {
  const no = i + 1, h = (t.holdOpen || []).find((x) => x.door === no);
  return { no, tenue: Boolean(h), titre: t.doors > 1 ? `Serrure · porte ${no}` : 'Serrure',
    texte: t.pausedUntil || t.problem ? 'État inconnu : mot de passe du terminal refusé' : t.online === false ? 'État inconnu : terminal hors ligne' : h ? `Maintenue ouverte depuis ${hhmm(h.since)}` : t.online ? 'Verrouillée' : 'Vérification en cours' };
});
export const ouvrable = (t) => !SUPERVISION && !t.restricted;
export async function ouvrirPorte(t, porte) {
  await post(`/access/terminals/${enc(t.id)}/open`, { door: porte });
  toast(`Porte ouverte à distance : ${t.name}${t.doors > 1 ? ` (porte ${porte})` : ''}`);
}

// Le terminal (ou le téléphone) renvoie l'empreinte ou la photo plus tard : on compare la fiche à ce qu'elle était
export const attente = reactive({ w: null });
const empreinteDe = (u, w) => JSON.stringify(w.genre === 'doigt' ? u.fingers.filter((x) => x.finger === w.doigt) : u.face);
export function attendreDe(u, w) { attente.w = { ...w, id: u.id, depuis: Date.now(), tard: false, base: empreinteDe(u, w) }; }
export function verifierAttente(personnes) {
  const w = attente.w;
  if (!w) return;
  const u = personnes.find((x) => x.id === w.id);
  if (!u) attente.w = null;
  else if (empreinteDe(u, w) !== w.base) { toast(w.genre === 'doigt' ? `Empreinte reçue de ${w.source} : ${DOIGTS[w.doigt].toLowerCase()}` : `Photo reçue de ${w.source}`); attente.w = null; }
  else if (!w.tard && Date.now() > w.depuis + 120000) attente.w = { ...w, tard: true };
}
export const classer = (personnes, u) => [...personnes.filter((x) => x.id !== u.id), u].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

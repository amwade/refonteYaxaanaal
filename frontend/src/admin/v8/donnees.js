// Tableau de bord V8 : chiffres tirés des relevés de la passerelle, jamais inventés. Une valeur absente reste absente.
import { lsMulti, lsOf, LS } from '../parametres/sites-locaux.js';
import { linkWaiting } from '../energie/commun.js';
import { nf, senIssue } from '../../commun/outils.js';

export const auSite = (x) => !lsMulti() || lsOf(x) === LS.site;
export const enMarche = (d) => Boolean(d.online && d.status?.output);
export const puissanceW = (d) => (d.online && Number.isFinite(d.status?.apower) ? d.status.apower : 0);
// « 0,4 W », « 12 W », « 1 450 W »
export const watts = (w) => `${nf(w, w > 0 && w < 10 ? 1 : 0)} W`;
export const ICONE_TYPE = { light: 'light', ac: 'snow', heater: 'plug', pump: 'plug', plug: 'plug', other: 'plug' };
export const iconeType = (t) => ICONE_TYPE[t] || 'plug';
// Hors horaires : même règle que la fiche de l'équipement (relais fermé, 3 W au moins)
export const horsHoraires = (d) => Boolean(d.online && d.offHoursNow && d.status?.output && d.status.apower >= 3);
export function etatEquipement(d) {
  if (linkWaiting(d)) return ['', 'En attente de raccordement'];
  if (!d.online) return ['warn', 'Hors ligne'];
  if (!d.relay) return ['good', 'Mesure seule'];
  if (horsHoraires(d)) return ['warn', d.type === 'light' ? 'Allumé hors horaires' : 'En marche hors horaires'];
  return d.status?.output ? ['good', d.type === 'light' ? 'Allumé' : 'En marche'] : ['', d.type === 'light' ? 'Éteint' : 'Arrêté'];
}
// Lieu d'un équipement ou d'un capteur : « Bâtiment A › Salle 1 »
const net = (v) => String(v || '').trim();
export const lieu = (x) => [net(x.building), net(x.room)].filter(Boolean).join(' › ');
export const clePiece = (x) => `${net(x.building)}\u001f${net(x.room)}`;
const fr = (a, b) => a.localeCompare(b, 'fr');
// Bâtiment puis pièce, les lieux non renseignés en dernier, puis le nom
export function ordreLieu(a, b) {
  const [ba, bb, ra, rb] = [net(a.building), net(b.building), net(a.room), net(b.room)];
  return (!ba) - (!bb) || fr(ba, bb) || (!ra) - (!rb) || fr(ra, rb) || fr(String(a.name || ''), String(b.name || ''));
}
// Pièces des équipements : une par bâtiment et pièce, avec le nombre d'équipements et ceux en marche
export function piecesDe(ds) {
  const m = new Map();
  for (const d of [...ds].sort(ordreLieu)) {
    const cle = clePiece(d);
    const x = m.get(cle) || { cle, nom: net(d.room) || 'Sans pièce', batiment: net(d.building), n: 0, actifs: 0 };
    x.n += 1; if (enMarche(d)) x.actifs += 1;
    m.set(cle, x);
  }
  return [...m.values()];
}
// Filtres de l'écran Équipements
export const ETATS = [['tous', 'Tous'], ['en-ligne', 'En ligne'], ['hors-ligne', 'Hors ligne'], ['actifs', 'Actifs'], ['hors-horaires', 'Hors horaires']];
export function selonEtat(d, e) {
  if (e === 'en-ligne') return Boolean(d.online);
  if (e === 'hors-ligne') return !d.online;
  if (e === 'actifs') return enMarche(d);
  if (e === 'hors-horaires') return horsHoraires(d);
  return true;
}
export const correspond = (d, q) => !net(q) || [d.name, d.building, d.room, d.typeLabel, d.modelLabel].map(net).join(' ').toLocaleLowerCase('fr').includes(net(q).toLocaleLowerCase('fr'));
// Pastille d'un capteur (senPill : on, off, warn, bad) dans les classes de la maquette
export const PASTILLE = { on: 'good', off: '', warn: 'warn', bad: 'bad' };
// Pastille d'un capteur = disponibilité, comme la maquette (« En ligne ») ; ce qui demande attention passe devant
// (texte court pour un capteur muet : l'heure de la dernière mesure est sous les valeurs). La mesure est en pied de carte.
export function pastilleCapteur(s) {
  if (s.state === 'silent') return ['warn', 'Aucune nouvelle'];
  const p = senIssue(s);
  return p ? [PASTILLE[p[0]] ?? '', p[1]] : ['good', 'En ligne'];
}
// Pièce : icône d'après le nom quand il est parlant, sinon une porte
export function iconePiece(nom) {
  const n = String(nom || '').toLowerCase();
  if (/salon|séjour|sejour/.test(n)) return 'sofa';
  if (/chambre/.test(n)) return 'bed';
  if (/cuisine/.test(n)) return 'kitchen';
  return 'door';
}
// Attention d'abord : hors ligne, en marche hors horaires, en marche, éteint
export function trier(ds) {
  const rang = (d) => (!d.online ? 0 : d.offHoursNow && enMarche(d) ? 1 : enMarche(d) ? 2 : 3);
  return [...ds].sort((a, b) => rang(a) - rang(b));
}
// Historique : somme par barre et écart avec la période précédente, seulement si chaque équipement est mesuré à 80 %
export function serie(h) {
  if (!h?.buckets) return null;
  const ids = new Set((h.devices || []).map((d) => d.id));
  const barres = h.buckets.map((b) => ({ key: b.key, ts: b.ts, wh: Object.entries(b.d || {}).reduce((a, [id, v]) => a + (ids.has(id) ? (Array.isArray(v) ? v[0] : v) || 0 : 0), 0) }));
  const total = barres.reduce((a, b) => a + b.wh, 0);
  const cmp = (h.devices || []).map((d) => d.cmp).filter(Boolean);
  const ok = cmp.length > 0 && cmp.every((c) => c.ok);
  const prev = cmp.reduce((a, c) => a + c.prevWh, 0), cur = cmp.reduce((a, c) => a + c.wh, 0);
  const ecart = ok && prev >= 50 ? Math.round(((cur - prev) / prev) * 100) : null;
  return { barres, total, ecart };
}
export const etiquette = (periode, key) => (periode === '1d' ? `${key}h` : String(key).slice(8, 10) || key);

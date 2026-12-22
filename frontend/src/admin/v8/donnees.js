// Tableau de bord V8 : chiffres tirés des relevés de la passerelle, jamais inventés. Une valeur absente reste absente.
import { lsMulti, lsOf, LS } from '../parametres/sites-locaux.js';

export const auSite = (x) => !lsMulti() || lsOf(x) === LS.site;
export const enMarche = (d) => Boolean(d.online && d.status?.output);
export const puissanceW = (d) => (d.online && Number.isFinite(d.status?.apower) ? d.status.apower : 0);
export const ICONE_TYPE = { light: 'light', ac: 'snow', heater: 'plug', pump: 'plug', plug: 'plug', other: 'plug' };
export const iconeType = (t) => ICONE_TYPE[t] || 'plug';
export function etatEquipement(d) {
  if (!d.online) return ['warn', 'Hors ligne'];
  if (!d.relay) return ['good', 'Mesure seule'];
  return d.status?.output ? ['good', d.type === 'light' ? 'Allumé' : 'En marche'] : ['', d.type === 'light' ? 'Éteint' : 'Arrêté'];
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

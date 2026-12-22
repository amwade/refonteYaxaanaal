// Historique d'énergie par jour ou par mois et répartition (page Domotique et énergie). Les totaux viennent de la passerelle,
// par équipement : l'écran les additionne selon le bâtiment et la pièce choisis.
import { computed, shallowReactive } from 'vue';
import { nf } from '../commun/outils.js';
import { api } from '../commun/session.js';
import { NO_PLACE, S, bOf, place, placeOk, rOf, siteQ } from './etat.js';

export const PERIODES = [['1d', '1 jour'], ['7d', '7 jours'], ['30d', '30 jours'], ['12m', '12 mois']];
export const H = shallowReactive({ period: '30d', group: 'eq', v: null, site: '', erreur: false, tout: false, choisi: null }); // choisi : jour ou mois pointé, commun aux deux graphiques

let demande = 0;
export async function chargerHistorique() {
  if (S.page !== 'devices') return;
  const n = ++demande, path = siteQ(`/energy/history?period=${H.period}`);
  try {
    const v = await api(path);
    if (n !== demande) return; // période ou site changé entre-temps
    H.v = v; H.site = siteQ(''); H.erreur = false;
  } catch {
    if (n === demande) H.erreur = true;
  }
}
export function choisirPeriode(p) {
  if (p === H.period) return;
  H.period = p; H.tout = false; H.erreur = false; H.choisi = null;
  chargerHistorique();
}

// Réponse affichable : celle de la période et du site à l'écran
export const donnees = computed(() => (H.v && H.v.period === H.period && H.site === siteQ('') ? H.v : null));
export const lieu = computed(() => [place.building === NO_PLACE ? 'Sans bâtiment' : place.building, place.room === NO_PLACE ? 'Sans pièce' : place.room].filter(Boolean).join(' · '));

// Haut d'un axe : 1, 2 ou 5 × une puissance de dix, en kWh
export function hautAxe(valeurs) {
  const m = Math.max(0.01, ...valeurs.map((wh) => wh / 1000));
  const p = 10 ** Math.floor(Math.log10(m));
  return [1, 2, 5, 10].map((k) => k * p).find((x) => x >= m);
}
export const axe = (x) => nf(x, Number.isInteger(x) ? 0 : (String(+x.toFixed(3)).split('.')[1] || '').length);

const cout = (wh, tarif) => (tarif ? (wh / 1000) * tarif : null);
// Montant d'un ensemble : inconnu dès qu'un équipement qui a consommé n'a pas de tarif
const somme = (rows, champ, tarifChamp) => (rows.some((r) => r[champ] > 0 && r[tarifChamp] == null) || !rows.some((r) => r[tarifChamp] != null)
  ? null : rows.reduce((a, r) => a + (r[tarifChamp] || 0), 0));

export const vue = computed(() => {
  const v = donnees.value;
  if (!v) return null;
  const rows = new Map(v.devices.filter(placeOk).map((d) => [d.id, { ...d, wh: 0, off: 0 }]));
  const barres = v.buckets.map((b) => {
    let wh = 0, off = 0, mesure = false;
    for (const [id, [w, o]] of Object.entries(b.d)) {
      const r = rows.get(id);
      if (!r) continue;
      mesure = true; wh += w; off += o; r.wh += w; r.off += o;
    }
    return { key: b.key, ts: b.ts, wh, off: Math.min(off, wh), mesure };
  });
  const liste = [...rows.values()].map((r) => ({ ...r, cout: cout(r.wh, r.tariff), coutOff: cout(r.off, r.tariff) }));
  const wh = liste.reduce((a, r) => a + r.wh, 0), off = Math.min(liste.reduce((a, r) => a + r.off, 0), wh);
  const comptes = liste.filter((r) => r.cmp && (r.cmp.wh > 0 || r.cmp.prevWh > 0));
  const avant = comptes.reduce((a, r) => a + r.cmp.prevWh, 0), pendant = comptes.reduce((a, r) => a + r.cmp.wh, 0);
  const ecart = comptes.length && comptes.every((r) => r.cmp.ok) && avant >= 50 ? Math.round(((pendant - avant) / avant) * 100) : null;
  // Cumul : journées complètes (sans aujourd'hui) face à la période précédente, seulement si elle est comparable ;
  // sur 12 mois, cumul depuis le premier mois mesuré
  let total = 0, total0 = 0;
  // 1 jour : pas de cumul, la courbe est la puissance moyenne de chaque heure (kW = kWh de l'heure) face à hier
  const jour = v.period === '1d';
  const pleines = jour ? [] : v.period === '12m' ? barres.slice(Math.max(0, barres.findIndex((b) => b.mesure))) : barres.slice(0, -1);
  const moyenne = barres.map((b, i) => {
    const duree = Math.min(1, Math.max(0.05, (Date.now() - b.ts) / 3600000)); // heure en cours : moyenne sur le temps écoulé
    let avant = 0;
    if (ecart != null) for (const [id, w] of Object.entries(v.previous[i] || {})) if (rows.has(id)) avant += w;
    return { key: b.key, ts: b.ts, wh: b.wh / duree, avant: ecart == null ? null : avant / duree };
  });
  const cumul = jour ? moyenne : pleines.map((b, i) => {
    total += b.wh;
    if (ecart != null) for (const [id, w] of Object.entries(v.previous[i] || {})) if (rows.has(id)) total0 += w;
    return { key: b.key, ts: b.ts, wh: total, avant: ecart == null ? null : total0 };
  });
  return { barres, cumul, liste, wh, off, cout: somme(liste, 'wh', 'cout'), coutOff: somme(liste, 'off', 'coutOff'), ecart,
    mesure: barres.some((b) => b.mesure), debut: barres.find((b) => b.mesure)?.ts ?? null };
});

export const regroupements = computed(() => {
  const l = vue.value?.liste || [];
  return [...(l.some(bOf) ? [['building', 'Bâtiment']] : []), ...(l.some(rOf) ? [['room', 'Pièce']] : []), ['eq', 'Équipement']];
});
export const groupe = computed(() => (regroupements.value.some(([g]) => g === H.group) ? H.group : 'eq'));

export const repartition = computed(() => {
  const v = vue.value;
  if (!v || !(v.wh > 0)) return [];
  const par = groupe.value, out = new Map();
  for (const r of v.liste) {
    const [k, nom, ou] = par === 'building' ? [bOf(r), bOf(r) || 'Sans bâtiment', '']
      : par === 'room' ? [`${bOf(r)}|${rOf(r)}`, rOf(r) || 'Sans pièce', bOf(r)]
        : [r.id, r.removed ? `${r.name} (retiré)` : r.name, [rOf(r), bOf(r)].filter(Boolean).join(', ')];
    if (!out.has(k)) out.set(k, { k, nom, ou, rows: [] });
    out.get(k).rows.push(r);
  }
  const lignes = [...out.values()].map((g) => ({ ...g, wh: g.rows.reduce((a, r) => a + r.wh, 0), off: g.rows.reduce((a, r) => a + r.off, 0), cout: somme(g.rows, 'wh', 'cout') }))
    .sort((a, b) => b.wh - a.wh || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
  const max = lignes[0]?.wh || 1;
  return lignes.map((l) => ({ ...l, part: (l.wh / v.wh) * 100, largeur: (l.wh / max) * 100, partOff: l.wh > 0 ? (Math.min(l.off, l.wh) / l.wh) * 100 : 0 }));
});

// Historique d'énergie des équipements suivis (GET /energy/history) : la passerelle donne l'énergie par équipement et par barre,
// l'écran l'additionne selon le bâtiment et l'espace choisis. Un écart n'est calculé que si les mesures sont complètes des deux côtés.
import { nf } from '../../commun/outils.js';
import { batimentDe, pieceDe } from '../../etat/equipements.js';

export const PERIODES = [['1d', '1 jour'], ['7d', '7 jours'], ['30d', '30 jours'], ['month', 'Mois'], ['12m', '12 mois']];
export const SANS = '\u001f'; // choix « Sans bâtiment » ou « Sans espace »
// Ce qui est comparé : mêmes heures qu'hier, mêmes jours du mois précédent, ou les journées complètes et autant d'avant
const face = (v) => (v.period === '1d' ? 'face à hier, à la même heure' : v.period === 'month' ? 'face aux mêmes jours du mois précédent' : `${v.days} jours complets face aux ${v.days} précédents`);

const montant = (wh, tarif) => (tarif == null ? null : (wh / 1000) * tarif);
// Montant d'un ensemble : inconnu dès qu'un équipement qui a consommé n'a pas de tarif
const somme = (l, champ, cout) => (!l.some((r) => r[cout] != null) || l.some((r) => r[champ] > 0 && r[cout] == null) ? null : l.reduce((a, r) => a + (r[cout] || 0), 0));
const ici = (choix, valeur) => !choix || (choix === SANS ? !valeur : valeur === choix);

// v : réponse de la passerelle ; lieu : { batiment, piece } choisis ('' : tous)
export function lireHistorique(v, lieu, maintenant = Date.now()) {
  if (!v) return null;
  const par = new Map(v.devices.filter((d) => ici(lieu.batiment, batimentDe(d)) && ici(lieu.piece, pieceDe(d))).map((d) => [d.id, { ...d, wh: 0, off: 0 }]));
  const barres = v.buckets.map((b) => {
    let wh = 0, off = 0, mesure = false;
    for (const [id, [w, o]] of Object.entries(b.d)) { const r = par.get(id); if (!r) continue; mesure = true; wh += w; off += o; r.wh += w; r.off += o; }
    return { cle: b.key, ts: b.ts, wh, off: Math.min(off, wh), mesure };
  });
  const liste = [...par.values()].map((r) => ({ ...r, cout: montant(r.wh, r.tariff), coutOff: montant(r.off, r.tariff) }));
  const wh = liste.reduce((a, r) => a + r.wh, 0), off = Math.min(liste.reduce((a, r) => a + r.off, 0), wh);
  const comptes = liste.filter((r) => r.cmp && (r.cmp.wh > 0 || r.cmp.prevWh > 0)), avant = comptes.reduce((a, r) => a + r.cmp.prevWh, 0);
  const ecart = comptes.length && comptes.every((r) => r.cmp.ok) && avant >= 50 ? Math.round(((comptes.reduce((a, r) => a + r.cmp.wh, 0) - avant) / avant) * 100) : null;
  const jour = v.period === '1d', annee = v.period === '12m', hier = (i) => Object.entries(v.previous?.[i] || {}).reduce((a, [id, w]) => a + (par.has(id) ? w : 0), 0);
  let courbe;
  if (jour) {
    // Puissance moyenne de chaque heure ; celle de l'heure en cours est moyennée sur le temps écoulé
    courbe = barres.map((b, i) => { const h = Math.min(1, Math.max(0.05, (maintenant - b.ts) / 3600000)); return { ts: b.ts, v: b.mesure ? b.wh / 1000 / h : null, avant: ecart == null ? null : hier(i) / 1000 / h }; });
  } else {
    // Cumul à la fin de chaque journée complète (aujourd'hui n'y est pas) ; sur 12 mois, depuis le premier mois mesuré
    const fin = (ts) => { const d = new Date(ts); if (annee) d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + 1); return Math.min(d.getTime(), maintenant) - 60000; };
    let a = 0, b0 = 0;
    courbe = (annee ? barres.slice(Math.max(0, barres.findIndex((b) => b.mesure))) : barres.slice(0, -1))
      .map((b, i) => { a += b.wh; if (ecart != null) b0 += hier(i); return { ts: fin(b.ts), v: a / 1000, avant: ecart == null ? null : b0 / 1000 }; });
  }
  return { barres, courbe, liste, wh, off, cout: somme(liste, 'wh', 'cout'), coutOff: somme(liste, 'off', 'coutOff'), ecart, face: annee ? '' : face(v), monnaie: v.currency,
    mesure: barres.some((b) => b.mesure), debut: barres.find((b) => b.mesure)?.ts ?? null };
}

export const GROUPES = [['eq', 'Équipements'], ['room', 'Espaces'], ['building', 'Bâtiments']];
export function repartir(h, par) {
  const out = new Map();
  for (const r of h?.liste || []) {
    const b = batimentDe(r), p = pieceDe(r);
    const [cle, nom, ou] = par === 'building' ? [b, b || 'Sans bâtiment', ''] : par === 'room' ? [`${b}|${p}`, p || 'Sans espace', b] : [r.id, r.removed ? `${r.name} (retiré)` : r.name, [p, b].filter(Boolean).join(', ')];
    if (!out.has(cle)) out.set(cle, { cle, nom, ou, rows: [] });
    out.get(cle).rows.push(r);
  }
  return [...out.values()].map((g) => ({ cle: g.cle, nom: g.nom, ou: g.ou, wh: g.rows.reduce((a, r) => a + r.wh, 0), off: g.rows.reduce((a, r) => a + r.off, 0), cout: somme(g.rows, 'wh', 'cout') }))
    .map((g) => ({ ...g, part: h.wh > 0 ? (g.wh / h.wh) * 100 : 0 })).sort((a, b) => b.wh - a.wh || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
}

// Étiquettes d'une barre : courte sous le graphique, longue au survol et dans le tableau des valeurs
const date = (ts, o) => new Date(ts).toLocaleDateString('fr-FR', o), hh = (ts) => `${String(new Date(ts).getHours()).padStart(2, '0')}h`;
const JOURS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
export const etiquette = (p, ts) => (p === '1d' ? hh(ts) : p === '7d' ? JOURS[new Date(ts).getDay()] : p === '12m' ? date(ts, { month: 'short' }) : String(new Date(ts).getDate()));
export const quandBarre = (p, ts) => (p === '1d' ? `${hh(ts)} à ${hh(ts + 3600000)}` : p === '12m' ? date(ts, { month: 'long', year: 'numeric' }) : date(ts, { weekday: 'short', day: 'numeric', month: 'short' }));
export const kwhDe = (wh) => `${nf(wh / 1000, wh < 100000 ? 2 : 0)} kWh`;

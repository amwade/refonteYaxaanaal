'use strict';
// Rapport de l'export des mesures : synthèse chiffrée, interprétation et courbes (PDF), synthèse du classeur.
// Entrée : paramètres de l'export (période, pas, plage) et, par équipement, les lignes de mesures.aggregate().
const { Mise, C, nf } = require('../../../core/pdf-rapport');
const { freeCover, siteLandmarks } = require('./rapport-commun');

const MAX_POINTS = 62; // au-delà, les barres d'un graphique sont regroupées
const fr = (ts, o) => new Date(ts).toLocaleString('fr-FR', o);
const day = (ts) => fr(ts, { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');
const money = (v, cur) => `${nf(v, 0)} ${cur}`;

// per : [{ name, type, room, tariff, rows }] ; renvoie les totaux utiles à l'interprétation et aux graphiques
function analyse(p, per, { bucketMin, now }) {
  const withOff = p.slot.kind === 'all' || p.slot.kind === 'custom';
  const devs = per.map((d) => {
    const e = d.rows.reduce((a, b) => a + b.energyWh, 0), off = d.rows.reduce((a, b) => a + b.offWh, 0), n = d.rows.reduce((a, b) => a + b.buckets, 0);
    const maxRow = d.rows.reduce((a, b) => (!a || b.maxPower > a.maxPower ? b : a), null);
    return { ...d, wh: e, offWh: off, buckets: n, avgW: n ? d.rows.reduce((a, b) => a + b.avgPower * b.buckets, 0) / n : null, maxW: maxRow ? maxRow.maxPower : null, maxAt: maxRow?.start ?? null,
      onH: d.rows.reduce((a, b) => a + b.onMin, 0) / 60 };
  });
  const starts = [...new Set(devs.flatMap((d) => d.rows.map((x) => x.start)))].sort((a, b) => a - b);
  const idx = devs.map((d) => new Map(d.rows.map((x) => [x.start, x])));
  const series = starts.map((t) => {
    const rows = idx.map((m) => m.get(t)).filter(Boolean);
    return { start: t, end: rows[0].end, wh: rows.reduce((a, r) => a + r.energyWh, 0), offWh: rows.reduce((a, r) => a + r.offWh, 0), maxW: Math.max(...rows.map((r) => r.maxPower)) };
  });
  const total = devs.reduce((a, d) => a + d.wh, 0), off = devs.reduce((a, d) => a + d.offWh, 0);
  const costs = devs.map((d) => (d.tariff ? (d.wh / 1000) * d.tariff : null));
  const expected = Math.max(1, Math.round((Math.min(p.to, now) - p.from) / (bucketMin * 60000)));
  return { withOff, devs, series, total, off, cost: costs.every((c) => c != null) && costs.length ? costs.reduce((a, c) => a + c, 0) : null, expected, bucketMin };
}

function interpret(p, a, cur) {
  const out = [];
  if (!a.devs.length || a.total <= 0) return [`Aucune énergie mesurée du ${day(p.from)} au ${day(p.to - 1)} pour les équipements choisis : rien à interpréter.`];
  out.push(`Énergie du ${day(p.from)} au ${day(p.to - 1)} : ${nf(a.total / 1000, 1)} kWh${a.cost != null ? ` (${money(a.cost, cur)})` : ''} pour ${a.devs.length} équipement${a.devs.length > 1 ? 's' : ''}, pas de ${p.stepLabel}, plage : ${p.slot.label}.`);
  if (a.devs.length > 1) {
    const top = [...a.devs].sort((x, y) => y.wh - x.wh)[0];
    out.push(`${top.name} est l'équipement le plus consommateur : ${nf(top.wh / 1000, 1)} kWh, ${Math.round((top.wh / a.total) * 100)} % du total.`);
  }
  if (a.withOff && a.off > 0) {
    const worst = [...a.devs].sort((x, y) => y.offWh - x.offWh)[0];
    out.push(`Hors horaires d'ouverture : ${nf(a.off / 1000, 1)} kWh, ${nf((a.off / a.total) * 100, 1)} % de l'énergie${a.devs.length > 1 && worst.offWh > 0 ? `. Le plus concerné : ${worst.name} (${nf(worst.offWh / 1000, 1)} kWh)` : ''}.`);
  } else if (a.withOff) out.push("Aucune énergie hors horaires d'ouverture sur la période.");
  if (a.series.length > 2) {
    const hi = a.series.reduce((x, y) => (y.wh > x.wh ? y : x)), avg = a.total / a.series.length;
    out.push(`Plus forte consommation par ${p.stepLabel} : ${nf(hi.wh / 1000, 2)} kWh, le ${fr(hi.start, typeof p.step === 'number' && p.step < 1440 ? { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'long', year: 'numeric' })}, soit ${Math.round((hi.wh / avg - 1) * 100)} % de plus que la moyenne.`);
  }
  const pk = [...a.devs].filter((d) => d.maxW != null).sort((x, y) => y.maxW - x.maxW)[0];
  if (pk) out.push(`Puissance maximale relevée : ${nf(pk.maxW, 0)} W sur ${pk.name}, au cours du créneau commençant le ${fr(pk.maxAt, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`);
  const low = a.devs.filter((d) => d.buckets / a.expected < 0.8);
  if (low.length) out.push(`Mesures incomplètes (moins de 80 % des tranches de ${a.bucketMin} min) : ${low.map((d) => `${d.name} ${Math.round((d.buckets / a.expected) * 100)} %`).join(', ')}. Les totaux de ces équipements sont sous-estimés.`);
  else out.push(`Mesures sur au moins 80 % des tranches de ${a.bucketMin} min attendues pour chaque équipement.`);
  return out;
}

// Regroupe des lignes consécutives pour tenir en MAX_POINTS barres
function groupSeries(series) {
  if (series.length <= MAX_POINTS) return series.map((s) => ({ ...s, n: 1 }));
  const k = Math.ceil(series.length / MAX_POINTS), out = [];
  for (let i = 0; i < series.length; i += k) {
    const g = series.slice(i, i + k);
    out.push({ start: g[0].start, end: g.at(-1).end, wh: g.reduce((x, y) => x + y.wh, 0), offWh: g.reduce((x, y) => x + y.offWh, 0), maxW: Math.max(...g.map((y) => y.maxW)), n: g.length });
  }
  return out;
}

const labelOf = (p) => (typeof p.step === 'number' && p.step < 1440 ? (ts) => fr(ts, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : (ts) => fr(ts, { day: '2-digit', month: '2-digit' }));

function kpis(p, a, cur) {
  const pk = [...a.devs].filter((d) => d.maxW != null).sort((x, y) => y.maxW - x.maxW)[0];
  return [
    { label: 'Énergie', value: `${nf(a.total / 1000, 1)} kWh`, sub: a.cost != null ? `environ ${money(a.cost, cur)}` : 'tarif non renseigné' },
    { label: 'Hors horaires', value: a.withOff ? `${nf(a.off / 1000, 1)} kWh` : 'sans objet', tone: 'orange', sub: a.withOff && a.total > 0 ? `${nf((a.off / a.total) * 100, 1)} % de l'énergie` : p.slot.label },
    { label: 'Puissance maximale', value: pk ? `${nf(pk.maxW, 0)} W` : 'aucune mesure', sub: pk ? pk.name : '' },
    { label: 'Équipements', value: nf(a.devs.length, 0), sub: `pas de ${p.stepLabel}` }
  ];
}

function buildPdf({ p, per, site, cur, bucketMin, now }) {
  const a = analyse(p, per, { bucketMin, now });
  const mise = new Mise({ title: `Mesures ${day(p.from)} au ${day(p.to - 1)} · ${site.name}`, subject: 'Export des mesures électriques', footerLeft: `${site.name} · Mesures électriques`, editedAt: now });
  mise.header({ site, title: 'Mesures électriques', period: `du ${day(p.from)} au ${day(p.to - 1)} · pas de ${p.stepLabel} · ${p.slot.label}`, edited: fr(now, { dateStyle: 'long', timeStyle: 'short' }), landmarks: siteLandmarks(site) });
  mise.tiles(kpis(p, a, cur));
  mise.h2('Interprétation');
  mise.bullets(interpret(p, a, cur));
  if (a.series.length) {
    const g = groupSeries(a.series), lab = labelOf(p), k = 1000;
    mise.h2('Évolution', 240);
    mise.chart({ title: `Énergie par ${p.stepLabel}${g[0].n > 1 ? ` (regroupée par ${g[0].n})` : ''}`, unit: 'kWh', cats: g.map((x) => lab(x.start)), series: [
      { name: 'Énergie', color: C.accent, kind: 'bar', values: g.map((x) => x.wh / k) },
      ...(a.withOff ? [{ name: 'dont hors horaires', color: C.orange, kind: 'bar', values: g.map((x) => x.offWh / k) }] : [])] });
    mise.chart({ title: 'Puissance maximale par créneau', unit: 'W', cats: g.map((x) => lab(x.start)), height: 150, series: [{ name: 'Puissance maximale', color: C.accent, kind: 'line', values: g.map((x) => x.maxW) }] });
  }
  const top = [...a.devs].filter((d) => d.wh > 0).sort((x, y) => y.wh - x.wh).slice(0, 10);
  if (top.length > 1) {
    mise.h2('Répartition par équipement', top.length * 18 + 40);
    mise.hbars({ title: 'Énergie sur la période', unit: 'kWh', valueName: 'Énergie', partName: a.withOff ? 'dont hors horaires' : '', items: top.map((d) => ({ label: d.name, value: d.wh / 1000, part: a.withOff ? d.offWh / 1000 : 0 })) });
  }
  mise.h2('Détail par équipement', 80);
  mise.table([{ h: 'Équipement', w: 3.2 }, { h: 'Pièce', w: 1.8 }, { h: 'Énergie (kWh)', w: 1.8, align: 'right' }, { h: 'Hors horaires', w: 1.7, align: 'right' }, { h: 'Moy. (W)', w: 1.2, align: 'right' }, { h: 'Max (W)', w: 1.2, align: 'right' }, { h: 'Marche (h)', w: 1.4, align: 'right' }],
    a.devs.slice(0, 45).map((d) => [d.name, d.room || '', nf(d.wh / 1000, 2), a.withOff ? nf(d.offWh / 1000, 2) : '', d.avgW != null ? nf(d.avgW, 0) : '', d.maxW != null ? nf(d.maxW, 0) : '', nf(d.onH, 1)]));
  if (a.devs.length > 45) mise.paragraph(`${a.devs.length - 45} autres équipements dans le classeur Excel.`, { size: 8.5, color: C.soft });
  mise.h2('Mesures et méthode');
  mise.bullets([
    `Mesures de base : tranches de ${bucketMin} min (compteur de chaque module, relevé toutes les 10 s), regroupées par ${p.stepLabel}. Plage retenue : ${p.slot.label}.`,
    'Hors horaires : en dehors des jours et heures d\'ouverture du site de chaque équipement.',
    a.cost != null ? 'Montants : énergie × tarif du kWh du site de chaque équipement.' : 'Montants : indisponibles, le tarif du kWh n\'est pas renseigné pour tous les équipements.'], { size: 8.5 });
  return mise.build();
}

// Feuille de synthèse du classeur de l'export ; dataSheet : { name, cat, energy, off } pour les graphiques (null : pas de graphique)
function cover({ p, per, site, cur, bucketMin, now, dataSheet }) {
  const a = analyse(p, per, { bucketMin, now });
  const lm = [{ label: 'Période', value: `${day(p.from)} au ${day(p.to - 1)}` }, { label: 'Pas', value: p.stepLabel }, { label: 'Plage', value: p.slot.label }, ...siteLandmarks(site).filter((x) => x.value)];
  return freeCover({ site, title: 'Mesures électriques', period: `du ${day(p.from)} au ${day(p.to - 1)}`, now, landmarks: lm, kpis: kpis(p, a, cur), bullets: interpret(p, a, cur),
    charts: dataSheet ? [{ kind: 'col', title: `Énergie par ${p.stepLabel}`, yTitle: p.unit, data: dataSheet.name, cat: dataSheet.cat, series: [{ col: dataSheet.energy, color: '09788F' }, ...(dataSheet.off != null ? [{ col: dataSheet.off, color: 'F2B655' }] : [])] }] : [] });
}

module.exports = { analyse, interpret, buildPdf, cover, groupSeries };

'use strict';
// Bilan mensuel : interprétation par règles chiffrées, version PDF et feuille de synthèse du classeur (avec graphiques).
// Aucune phrase sans chiffre mesuré derrière ; quand les mesures ne suffisent pas, le rapport le dit.
const { Mise, C, nf } = require('../../../core/pdf-rapport');
const { freeCover, siteLandmarks } = require('./rapport-commun');

const DAY_MS = 86400000;
const kwh = (wh) => `${nf(wh / 1000, 1)} kWh`;
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g;
const noIp = (s) => String(s || '').replace(IP, '').replace(/\s{2,}/g, ' ').trim();
const money = (v, cur) => (v == null ? null : `${nf(v, 0)} ${cur}`);
const signed = (p) => (p > 0 ? `+${p} %` : p < 0 ? `−${-p} %` : '0 %');
const dayName = (ts) => new Date(ts).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const dateFr = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');
const durMs = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

// Période couverte : du 1er au dernier jour écoulé
function periodText(m, now) {
  const end = Math.min(now, m.to) - 1;
  const a = new Date(m.from), b = new Date(end);
  const first = '1er', last = b.getDate();
  const tail = b.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return a.getMonth() === b.getMonth() ? `du ${first} au ${last === 1 ? '1er' : last} ${tail}${m.complete ? '' : ' (mois en cours)'}` : `${dateFr(m.from)} au ${dateFr(end)}`;
}

// Comparaison avec le mois précédent sur les mêmes jours, seulement si 80 % des jours sont mesurés des deux côtés
// Jours étudiés : les jours écoulés en entier (le jour en cours n'a que des mesures partielles)
function closedDays(m, now) {
  const today = new Date(now).setHours(0, 0, 0, 0);
  return m.complete ? m.days : m.days.filter((d) => d.ts < today);
}

function compare(m, prevDays, now) {
  const days = closedDays(m, now), n = days.length;
  if (!n || !prevDays?.length) return null;
  const cur = days, prev = prevDays.slice(0, n);
  const ok = (list) => list.filter((d) => d.measured).length >= Math.ceil(n * 0.8) && list.length >= n;
  if (!ok(cur) || !ok(prev)) return null;
  const a = cur.reduce((s, d) => s + d.wh, 0), b = prev.reduce((s, d) => s + d.wh, 0);
  return b > 0 ? { n, pct: Math.round(((a - b) / b) * 100), curWh: a, prevWh: b } : null;
}

/**
 * Interprétation : liste de constats { text }, tous tirés des chiffres du bilan.
 * ctx = { prevDays, pw, meters, now }
 */
function interpret(m, ctx) {
  const out = [], cur = m.currency, t = m.totals;
  const days = closedDays(m, ctx.now), done = days.length, measured = days.filter((d) => d.measured);
  const where = m.sites ? 'sur l\'ensemble des sites' : '';
  if (!measured.length) return ['Aucune mesure d\'énergie ce mois-ci : le bilan ne peut ni comparer ni interpréter la consommation.'];
  out.push(`Consommation de ${m.label}${where ? ` ${where}` : ''} : ${kwh(t.wh)}${t.cost != null ? ` (${money(t.cost, cur)})` : ''}, mesures sur ${measured.length} des ${done} jour${done > 1 ? 's' : ''} écoulé${done > 1 ? 's' : ''}${m.complete ? '' : ' (mois en cours)'}.`);
  if (measured.length < done) out.push(`${done - measured.length} jour${done - measured.length > 1 ? 's' : ''} sans aucune mesure (module injoignable ou passerelle arrêtée) : la consommation réelle est sans doute plus élevée.`);

  const cmp = compare(m, ctx.prevDays, ctx.now);
  if (cmp) {
    const word = cmp.pct === 0 ? 'stable' : cmp.pct > 0 ? 'en hausse' : 'en baisse';
    out.push(`Par rapport à ${m.previous?.label || 'au mois précédent'}, sur les mêmes ${cmp.n} jours : consommation ${word} (${signed(cmp.pct)}, ${kwh(cmp.curWh)} contre ${kwh(cmp.prevWh)}).`);
  } else if (ctx.prevDays?.length) out.push('Comparaison avec le mois précédent impossible : au moins 80 % des jours doivent être mesurés des deux côtés.');

  if (measured.length >= 3) {
    const avg = measured.reduce((a, d) => a + d.wh, 0) / measured.length;
    const peak = measured.reduce((a, d) => (d.wh > a.wh ? d : a));
    const low = measured.reduce((a, d) => (d.wh < a.wh ? d : a));
    out.push(`Jour le plus consommateur : ${dayName(peak.ts)}, ${kwh(peak.wh)}${avg > 0 ? `, soit ${Math.round(((peak.wh - avg) / avg) * 100)} % de plus que la moyenne de ${kwh(avg)} par jour` : ''}. Jour le plus bas : ${dayName(low.ts)}, ${kwh(low.wh)}.`);
  }

  if (t.wh > 0) {
    const share = (t.offWh / t.wh) * 100;
    let s = `Hors horaires d'ouverture : ${kwh(t.offWh)}, ${nf(share, 1)} % de la consommation${t.offCost != null ? ` (${money(t.offCost, cur)})` : ''}.`;
    const top = m.devices.filter((d) => d.offWh > 0).sort((a, b) => b.offWh - a.offWh).slice(0, 3);
    if (top.length && t.offWh > 0) s += ` Les plus concernés : ${top.map((d) => `${noIp(d.name)} (${kwh(d.offWh)}, ${Math.round((d.offWh / t.offWh) * 100)} % du hors horaires)`).join(', ')}.`;
    out.push(s);
    const first = [...m.devices].sort((a, b) => b.wh - a.wh)[0];
    if (first && first.wh > 0 && m.devices.length > 1) out.push(`${noIp(first.name)} est l'équipement le plus consommateur : ${kwh(first.wh)}, ${Math.round((first.wh / t.wh) * 100)} % du total.`);
  }

  if (t.cuts) {
    const denom = t.savedWh + t.offWh;
    out.push(`La plateforme a coupé ${t.cuts} fois des équipements hors horaires : ${kwh(t.savedWh)} évités${t.savedCost != null ? ` (${money(t.savedCost, cur)})` : ''}${denom > 0 ? `, soit ${Math.round((t.savedWh / denom) * 100)} % de ce qui aurait été consommé hors horaires sans ces coupures` : ''}.`);
  } else out.push('Aucune coupure comptée ce mois-ci : aucun équipement n\'a été éteint par un scénario, un planning, une minuterie ou une commande à distance hors horaires.');

  if (m.objective) {
    const o = m.objective;
    let s = o.wh > o.targetWh ? `Objectif du mois (${kwh(o.targetWh)}) dépassé de ${kwh(o.wh - o.targetWh)} : ${o.pct} % consommé.` : `Objectif du mois : ${o.pct} % consommé sur ${kwh(o.targetWh)}.`;
    if (!m.complete && measured.length >= 5 && o.wh <= o.targetWh) {
      const projected = (t.wh / measured.length) * m.totalDays;
      s += ` Au rythme des jours mesurés, la fin de mois serait à environ ${kwh(projected)}${projected > o.targetWh ? ', au-dessus de l\'objectif' : ', sous l\'objectif'}.`;
    }
    out.push(s);
  }

  const pw = ctx.pw;
  if (pw) {
    const s = pw.stats, parts = [];
    if (s.cuts) parts.push(`${s.cuts} coupure${s.cuts > 1 ? 's' : ''} de courant, ${s.unknownStart ? 'au plus ' : ''}${durMs(s.cutMs)} au total`);
    if (s.low) parts.push(`${s.low} épisode${s.low > 1 ? 's' : ''} de sous-tension`);
    if (s.high) parts.push(`${s.high} épisode${s.high > 1 ? 's' : ''} de surtension`);
    out.push(parts.length ? `Courant électrique : ${parts.join(', ')}.` : 'Courant électrique : aucune coupure ni tension anormale relevée.');
  }
  for (const r of ctx.meters || []) {
    const tot = r.peakKwh + r.offKwh;
    let s = `${noIp(r.name)} : ${nf(r.peakKwh, 0)} kWh en heures de pointe sur ${nf(tot, 0)} kWh${tot > 0 ? ` (${Math.round((r.peakKwh / tot) * 100)} %)` : ''}`;
    if (r.maxKw != null) s += `, puissance maximale ${nf(r.maxKw, 1)} kW`;
    if (r.exceed != null) s += r.exceed ? `, ${r.exceed} dépassement${r.exceed > 1 ? 's' : ''} de la puissance souscrite` : ', aucun dépassement de la puissance souscrite';
    out.push(`${s}.`);
  }
  return out;
}

// Indicateurs du haut de page
function kpis(m, cmp) {
  const t = m.totals, cur = m.currency;
  const first = { label: 'Consommation', value: kwh(t.wh), sub: [money(t.cost, cur), cmp ? `${signed(cmp.pct)} sur ${cmp.n} jours vs mois précédent` : null].filter(Boolean).join(' · ') };
  const off = { label: 'Hors horaires', value: kwh(t.offWh), tone: 'orange', sub: [t.wh > 0 ? `${nf((t.offWh / t.wh) * 100, 1)} % du total` : null, money(t.offCost, cur)].filter(Boolean).join(' · ') };
  const saved = { label: 'Économisé', value: kwh(t.savedWh), tone: 'green', sub: [`${t.cuts} coupure${t.cuts > 1 ? 's' : ''}`, money(t.savedCost, cur)].filter(Boolean).join(' · ') };
  const last = m.objective
    ? { label: 'Objectif du mois', value: `${m.objective.pct} %`, tone: m.objective.wh > m.objective.targetWh ? 'red' : undefined, sub: `de ${kwh(m.objective.targetWh)}` }
    : { label: 'Jours mesurés', value: `${m.measuredDays} / ${m.complete ? m.totalDays : m.elapsedDays}`, sub: m.complete ? 'mois terminé' : 'mois en cours' };
  return [first, off, saved, last];
}

const landmarks = siteLandmarks;

// Cumul par jour (null après le dernier jour écoulé ou mesuré)
function cumul(days) { let s = 0; return days.map((d) => { if (!d.measured && !s) return null; s += d.wh || 0; return Math.round(s) / 1000; }); }

function buildPdf({ m, site, pw, meters, prevDays, now }) {
  const cur = m.currency, t = m.totals;
  const edited = new Date(now).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
  const mise = new Mise({ title: `Bilan énergie ${m.label} · ${site.name}`, subject: 'Bilan mensuel de l\'énergie', footerLeft: `${site.name} · Bilan énergie ${m.label}`, editedAt: now });
  const cmp = compare(m, prevDays, now);
  mise.header({ site, title: `Bilan énergie · ${m.label}`, period: periodText(m, now), edited, landmarks: landmarks(site) });
  mise.tiles(kpis(m, cmp));

  mise.h2('Interprétation');
  mise.bullets(interpret(m, { prevDays, pw, meters, now }));

  const labels = m.days.map((d) => String(new Date(d.ts).getDate()));
  mise.h2('Évolution de la consommation', 190);
  mise.chart({ title: 'Consommation par jour', unit: 'kWh', cats: labels, xLabel: 'jour du mois', series: [
    { name: 'Consommation', color: C.accent, kind: 'bar', values: m.days.map((d) => (d.measured ? d.wh / 1000 : null)) },
    { name: 'dont hors horaires', color: C.orange, kind: 'bar', values: m.days.map((d) => (d.measured ? d.offWh / 1000 : null)) }] });
  const prevCum = cumul(prevDays || []);
  mise.chart({ title: 'Consommation cumulée du mois', unit: 'kWh', cats: labels, xLabel: 'jour du mois', series: [
    ...(prevCum.some((v) => v != null) ? [{ name: m.previous?.label || 'Mois précédent', color: C.grey, kind: 'line', values: m.days.map((_, i) => prevCum[i] ?? null), dash: [3, 2] }] : []),
    { name: m.label, color: C.accent, kind: 'line', values: cumul(m.days) }] });
  if (t.cuts) mise.chart({ title: 'Énergie évitée par les coupures, par jour', unit: 'kWh', cats: labels, xLabel: 'jour du mois', height: 140, series: [
    { name: 'Économisé', color: C.green, kind: 'bar', values: m.days.map((d) => d.savedWh / 1000) }] });

  const top = m.devices.filter((d) => d.wh > 0).sort((a, b) => b.wh - a.wh).slice(0, 10);
  if (top.length) {
    mise.h2('Répartition par équipement', Math.min(top.length, 10) * 18 + 40);
    mise.hbars({ title: 'Consommation du mois, dix premiers équipements', unit: 'kWh', valueName: 'Consommation', partName: 'dont hors horaires',
      items: top.map((d) => ({ label: noIp(m.sites ? `${d.siteName} · ${d.name}` : d.name), value: d.wh / 1000, part: d.offWh / 1000 })) });
  }

  if (m.byOrigin.length) {
    mise.h2('Économies par règle');
    mise.table([{ h: 'Règle', w: 5 }, { h: 'Coupures', w: 1.4, align: 'right' }, { h: 'Énergie (kWh)', w: 1.8, align: 'right' }, { h: `Montant (${cur})`, w: 1.8, align: 'right' }],
      m.byOrigin.map((o) => [o.label, nf(o.cuts, 0), nf(o.savedWh / 1000, 1), o.savedCost != null ? nf(o.savedCost, 0) : '']));
  }

  mise.h2('Détail par équipement');
  mise.table([{ h: 'Équipement', w: 4 }, { h: 'Pièce', w: 2.4 }, { h: 'Conso. (kWh)', w: 1.6, align: 'right' }, { h: 'Hors horaires', w: 1.6, align: 'right' }, { h: 'Marche (h)', w: 1.3, align: 'right' }, { h: 'Économisé', w: 1.5, align: 'right' }],
    m.devices.slice(0, 40).map((d) => [noIp(d.name), d.room || '', nf(d.wh / 1000, 1), nf(d.offWh / 1000, 1), nf(d.onMin / 60, 1), nf(d.savedWh / 1000, 1)]));
  if (m.devices.length > 40) mise.paragraph(`${m.devices.length - 40} autres équipements dans le classeur Excel.`, { size: 8.5, color: C.soft });

  if (pw) {
    mise.h2('Courant électrique');
    const s = pw.stats;
    mise.table([{ h: 'Indicateur', w: 5 }, { h: 'Valeur', w: 3, align: 'right' }], [
      ['Coupures de courant', nf(s.cuts, 0)], ['dont coupures partielles', nf(s.partial || 0, 0)], ['Durée totale des coupures', `${s.unknownStart ? 'au plus ' : ''}${durMs(s.cutMs)}`],
      ['Épisodes de sous-tension', nf(s.low || 0, 0)], ['Épisodes de surtension', nf(s.high || 0, 0)]]);
  }

  if (meters?.length) {
    mise.h2('Compteur général');
    mise.table([{ h: 'Compteur', w: 3 }, { h: 'Pointe (kWh)', w: 1.6, align: 'right' }, { h: 'Hors pointe', w: 1.6, align: 'right' }, { h: 'Puiss. max (kW)', w: 1.8, align: 'right' }, { h: 'Dépassements', w: 1.6, align: 'right' }],
      meters.map((r) => [noIp(r.site ? `${r.site} · ${r.name}` : r.name), nf(r.peakKwh, 0), nf(r.offKwh, 0), r.maxKw != null ? nf(r.maxKw, 1) : '', r.exceed != null ? nf(r.exceed, 0) : '']));
  }

  mise.h2('Mesures et méthode');
  mise.bullets([
    `Mesures : ${m.measuredDays} jour${m.measuredDays > 1 ? 's' : ''} sur ${m.complete ? m.totalDays : m.elapsedDays}${m.complete ? '' : ' (mois en cours)'}. Compteur de chaque module, relevé toutes les 10 s et regroupé par tranches de 5 min.`,
    `Hors horaires : en dehors des jours et heures d'ouverture réglés dans les paramètres du site.${m.tariff ? ` Montants : énergie × ${nf(m.tariff, 2)} ${cur} par kWh.` : ' Tarif du kWh non renseigné : aucun montant.'}`,
    "Énergie évitée : puissance mesurée avant la coupure × temps passé éteint hors horaires, 12 h au plus, rien pendant un trou de mesure. Seules les coupures de la plateforme comptent.",
    'Estimation : la facture du distributeur fait foi.'
  ], { size: 8.5 });
  return mise.build();
}

// Feuille de synthèse du classeur : en-tête centré, repères, indicateurs, interprétation, graphiques liés aux feuilles de données
function coverSheet({ m, site, pw, meters, prevDays, now, daySheet, deviceSheet, deviceNameCol, deviceCols }) {
  const cmp = compare(m, prevDays, now), dayCols = daySheet.cols;
  const charts = [
    { kind: 'col', title: 'Consommation par jour', yTitle: 'kWh', data: daySheet.name, cat: 0, series: [{ col: 1, color: '09788F' }, { col: 2, color: 'F2B655' }] },
    { kind: 'line', title: 'Consommation cumulée du mois', yTitle: 'kWh', data: daySheet.name, cat: 0, series: [...(dayCols.prevCum != null ? [{ col: dayCols.prevCum, color: '6B7A90' }] : []), { col: dayCols.cum, color: '09788F' }] },
    ...(m.totals.cuts ? [{ kind: 'col', title: 'Énergie évitée par jour', yTitle: 'kWh', data: daySheet.name, cat: 0, series: [{ col: 3, color: '157B4C' }] }] : []),
    ...(deviceSheet && m.devices.length && m.devices.length <= 25 ? [{ kind: 'barh', title: 'Consommation par équipement', yTitle: 'kWh', data: deviceSheet, cat: deviceNameCol,
      series: [{ col: deviceCols.wh, color: '09788F' }, { col: deviceCols.off, color: 'F2B655' }] }] : [])
  ];
  return freeCover({ site, title: `Bilan énergie · ${m.label}`, period: periodText(m, now), now, landmarks: landmarks(site).filter((x) => x.value), kpis: kpis(m, cmp),
    bullets: interpret(m, { prevDays, pw, meters, now }), charts });
}

module.exports = { interpret, compare, kpis, landmarks, cumul, buildPdf, coverSheet, periodText, DAY_MS };

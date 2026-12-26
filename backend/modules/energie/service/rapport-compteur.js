'use strict';
// Rapport mensuel du compteur général : énergie par jour, heures de pointe, puissance maximale face à la puissance souscrite.
const { Mise, C, nf } = require('../../../core/pdf-rapport');
const { freeCover, siteLandmarks } = require('./rapport-commun');
const { phasesOf } = require('./compteurs');

const money = (v, cur) => (v == null ? null : `${nf(v, 0)} ${cur}`);
const dateTime = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const dayName = (ts) => new Date(ts).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const monthRange = (ym) => { const [y, m] = ym.split('-').map(Number); return { from: new Date(y, m - 1, 1).getTime(), to: new Date(y, m, 1).getTime() }; };
const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); };
const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const hh = (s) => s.replace(':', ' h ').replace(/ h 00$/, ' h');

// Chiffres du mois d'un compteur : période, jours, mois précédent
function collect(meters, id, ym, now, ctx = {}) {
  const m = meters.get(id), { from, to } = monthRange(ym), p = monthRange(shift(ym, -1));
  const end = Math.min(to, now + 1);
  return { id, name: m.cfg.name, phaseCount: phasesOf(m.cfg), ym, label: monthLabel(ym), from, to, complete: now >= to, contract: meters.contract(m), currency: meters.currency(),
    period: meters.period(m, from, to, now), prev: meters.period(m, p.from, p.to, now), prevLabel: monthLabel(shift(ym, -1)),
    days: meters.daily(m, from, end, now), profile: meters.profile(m, from, end, now),
    week: meters.period(m, Math.max(from, end - 7 * 86400000), end, now), tracked: ctx.trackedKwh ?? null, integree: Boolean(m.extra?.calculated?.includes('kwh')), differe: Boolean(m.client?.delayed), apparente: `énergie active sur énergie apparente${m.extra?.calculated?.includes('kva') ? ', calculée à partir de la tension et du courant' : ''}`, phases: meters.phaseStats(m, from, end, now) };
}

// Constats chiffrés ; chaque phrase s'appuie sur une mesure
function interpret(d, now) {
  const out = [], p = d.period, c = d.contract, cur = d.currency;
  if (!p.kwh && p.maxKw == null) return ["Aucune mesure du compteur ce mois-ci : le rapport ne peut ni comparer ni interpréter la consommation."];
  const tot = p.peakKwh + p.offKwh;
  out.push(`Énergie du mois : ${nf(p.kwh, 0)} kWh, dont ${nf(p.peakKwh, 0)} kWh en heures de pointe (${hh(c.peakStart)} à ${hh(c.peakEnd)})${tot > 0 ? `, soit ${Math.round((p.peakKwh / tot) * 100)} %` : ''}.`);
  if (p.cost != null) out.push(`Montant estimé : ${money(p.cost, cur)} (pointe ${money(p.peakCost, cur)}, hors pointe ${money(p.offCost, cur)}${p.fixedCost != null ? `, prime fixe ${money(p.fixedCost, cur)}` : ', hors prime fixe'}). Le compteur Senelec fait foi.`);
  else out.push('Montant non calculé : les prix de la pointe et du hors pointe ne sont pas renseignés (abonnement du compteur).');
  if (p.coverage < 80) out.push(`Mesures sur ${p.coverage} % de la période seulement : les totaux sont sous-estimés.`);
  else out.push(`Mesures sur ${p.coverage} % de la période.`);
  if (d.differe) out.push("Ce compteur est lu par Internet : il envoie ses mesures quand elles changent, toutes les 5 à 10 minutes en général. L'énergie est celle qu'il a comptée ; les puissances valent d'un envoi au suivant, et un pic très court peut manquer.");
  if (d.integree) out.push("Ce compteur n'envoie pas de total : son énergie est calculée d'après la puissance lue à chaque relevé. Ce qui est consommé pendant un arrêt de la plateforme n'est pas compté.");
  if (d.prev.coverage >= 80 && p.coverage >= 80 && d.complete && d.prev.kwh > 0) {
    const pct = Math.round(((p.kwh - d.prev.kwh) / d.prev.kwh) * 100);
    out.push(`Par rapport à ${d.prevLabel} : énergie ${pct === 0 ? 'stable' : pct > 0 ? 'en hausse' : 'en baisse'} (${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)} %, ${nf(p.kwh, 0)} kWh contre ${nf(d.prev.kwh, 0)} kWh).`);
  } else out.push('Comparaison avec le mois précédent impossible : mois en cours ou mesures incomplètes (80 % de la période requis des deux côtés).');
  const days = d.days.filter((x) => x.measured && x.windows >= 1 && (d.complete || x.ts < new Date(now).setHours(0, 0, 0, 0)));
  if (days.length >= 3) {
    const hi = days.reduce((a, x) => (x.kwh > a.kwh ? x : a)), lo = days.reduce((a, x) => (x.kwh < a.kwh ? x : a)), avg = days.reduce((a, x) => a + x.kwh, 0) / days.length;
    out.push(`Jour le plus consommateur : ${dayName(hi.ts)}, ${nf(hi.kwh, 0)} kWh${avg > 0 ? ` (${Math.round(((hi.kwh - avg) / avg) * 100)} % de plus que la moyenne de ${nf(avg, 0)} kWh par jour)` : ''}. Jour le plus bas : ${dayName(lo.ts)}, ${nf(lo.kwh, 0)} kWh.`);
  }
  if (p.maxKw != null) {
    let s = `Puissance maximale (moyenne sur 10 min) : ${nf(p.maxKw, 1)} kW, le ${dateTime(p.maxTs)}`;
    if (c.subscribedKw) s += `, soit ${Math.round((p.maxKw / c.subscribedKw) * 100)} % des ${nf(c.subscribedKw, 1)} kW souscrits`;
    out.push(`${s}.`);
  }
  if (d.week?.maxKw != null && d.week.maxKw !== p.maxKw) out.push(`Puissance maximale des 7 derniers jours de la période : ${nf(d.week.maxKw, 1)} kW, le ${dateTime(d.week.maxTs)}.`);
  const busy = (d.profile || []).filter((x) => x.avgKw != null);
  if (busy.length >= 12) {
    const top = busy.reduce((a, x) => (x.avgKw > a.avgKw ? x : a));
    out.push(`Heure la plus chargée : ${top.hour} h à ${top.hour + 1} h, ${nf(top.avgKw, 1)} kW en moyenne sur le mois.`);
  }
  if (p.pf != null) out.push(`Facteur de puissance moyen du mois : ${nf(p.pf, 2)} (${d.apparente || 'énergie active sur énergie apparente'})${c.pfMin != null ? (p.pf < c.pfMin ? `, sous le minimum réglé de ${nf(c.pfMin, 2)}` : `, au-dessus du minimum réglé de ${nf(c.pfMin, 2)}`) : ''}.`);
  if (p.imbAvg != null) out.push(`Déséquilibre des courants entre phases : ${p.imbAvg} % en moyenne, ${p.imbMax} % au plus fort${c.imbalanceMaxPct != null && p.imbMax > c.imbalanceMaxPct ? `, au-dessus du maximum réglé de ${c.imbalanceMaxPct} %` : ''}.`);
  const ph = d.phases?.rows || [], somme = ph.reduce((a, x) => a + (x.avgKw || 0), 0);
  if (ph.length === 3 && ph.every((x) => x.avgKw != null) && somme > 0) {
    const top = ph.reduce((a, x) => (x.avgKw > a.avgKw ? x : a));
    out.push(`Phase la plus chargée : ${top.name}, ${nf(top.avgKw, 1)} kW en moyenne, soit ${Math.round((top.avgKw / somme) * 100)} % de la puissance des trois phases.`);
  }
  if (d.tracked != null && p.kwh > 0 && p.coverage >= 80) {
    if (d.tracked > p.kwh) out.push(`Les équipements suivis (${nf(d.tracked, 0)} kWh) dépassent le compteur général (${nf(p.kwh, 0)} kWh) : mesures à contrôler.`);
    else out.push(`Équipements suivis par un module : ${nf(d.tracked, 0)} kWh, soit ${Math.round((d.tracked / p.kwh) * 100)} % du compteur général ; ${nf(p.kwh - d.tracked, 0)} kWh ne sont pas suivis (équipements suivis seulement).`);
  }
  if (c.subscribedKw) {
    if (p.exceed) {
      const nd = d.days.filter((x) => x.exceed > 0).length;
      out.push(`Puissance souscrite dépassée sur ${p.exceed} tranche${p.exceed > 1 ? 's' : ''} de 10 min, répartie${nd > 1 ? 's' : ''} sur ${nd} jour${nd > 1 ? 's' : ''}. Au-delà, le distributeur peut facturer un dépassement : à comparer avec votre facture.`);
    } else out.push('Aucun dépassement de la puissance souscrite ce mois-ci.');
    const near = d.days.filter((x) => x.maxKw != null && x.maxKw >= (c.subscribedKw * c.alertPct) / 100 && !x.exceed).length;
    if (near) out.push(`${near} jour${near > 1 ? 's' : ''} avec une puissance au-dessus de ${c.alertPct} % de la puissance souscrite sans la dépasser.`);
  } else out.push("Puissance souscrite non renseignée : aucun dépassement ne peut être signalé.");
  return out;
}

// Une ligne par phase du type choisi (L, ou L1 à L3) ; moyennes de 10 min
const PHASE_COLS = ['Phase', 'Moyenne (kW)', 'Maximum (kW)', 'Tension min (V)', 'Tension max (V)', 'Courant moy. (A)', 'Courant max (A)'];
const PHASE_COLORS = ['#0E7F7A', '#2F6BC9', '#6E8A1E']; // teintes de l'écran, assombries pour le papier
const phaseRows = (d) => (d.phases?.rows || []).map((x) => [x.name, x.avgKw, x.maxKw, x.vMin, x.vMax, x.avgA, x.maxA]);
const phaseNote = (d) => `Moyennes sur 10 min, d'après ${nf(d.phases.windows, 0)} tranche${d.phases.windows > 1 ? 's' : ''} du mois où le détail par phase est enregistré.`;

const titre = (d) => (d.name === 'Compteur général' ? `Compteur général · ${d.label}` : `Compteur général « ${d.name} » · ${d.label}`);

function kpis(d) {
  const p = d.period, c = d.contract, cur = d.currency, tot = p.peakKwh + p.offKwh;
  return [
    { label: 'Énergie du mois', value: `${nf(p.kwh, 0)} kWh`, sub: p.cost != null ? `environ ${money(p.cost, cur)}` : 'montant non calculé' },
    { label: 'Heures de pointe', value: `${nf(p.peakKwh, 0)} kWh`, tone: 'orange', sub: tot > 0 ? `${Math.round((p.peakKwh / tot) * 100)} % de l'énergie` : '' },
    { label: 'Puissance maximale', value: p.maxKw != null ? `${nf(p.maxKw, 1)} kW` : 'aucune mesure', sub: c.subscribedKw ? `souscrite : ${nf(c.subscribedKw, 1)} kW` : 'souscrite : non renseignée' },
    { label: 'Dépassements', value: p.exceed == null ? 'non suivis' : nf(p.exceed, 0), tone: p.exceed ? 'red' : 'green', sub: 'tranches de 10 min' }
  ];
}

function buildPdf(d, site, now) {
  const mise = new Mise({ title: `Compteur général ${d.label} · ${site.name}`, subject: 'Rapport du compteur général', footerLeft: `${site.name} · Compteur général ${d.label}`, editedAt: now });
  const end = Math.min(d.to, now) - 1;
  const period = `du 1er au ${new Date(end).getDate()} ${new Date(end).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}${d.complete ? '' : ' (mois en cours)'}`;
  mise.header({ site, title: titre(d), period, edited: new Date(now).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }), landmarks: siteLandmarks(site) });
  mise.tiles(kpis(d));
  mise.h2('Interprétation');
  mise.bullets(interpret(d, now));
  const c = d.contract, labels = d.days.map((x) => String(new Date(x.ts).getDate()));
  mise.h2('Évolution', 240);
  mise.chart({ title: 'Énergie par jour', unit: 'kWh', cats: labels, xLabel: 'jour du mois', series: [
    { name: 'Énergie', color: C.accent, kind: 'bar', values: d.days.map((x) => (x.measured ? x.kwh : null)) },
    { name: 'dont heures de pointe', color: C.orange, kind: 'bar', values: d.days.map((x) => (x.measured ? x.peakKwh : null)) }] });
  mise.chart({ title: 'Puissance maximale par jour (moyenne sur 10 min)', unit: 'kW', cats: labels, xLabel: 'jour du mois', series: [
    { name: 'Puissance maximale', color: C.accent, kind: 'bar', values: d.days.map((x) => x.maxKw) },
    ...(c.subscribedKw ? [{ name: 'Puissance souscrite', color: C.red, kind: 'line', dash: [4, 2], values: d.days.map(() => c.subscribedKw) }] : [])] });
  if ((d.profile || []).some((x) => x.avgKw != null)) {
    mise.chart({ title: 'Puissance par heure du jour', unit: 'kW', cats: d.profile.map((x) => String(x.hour)), xLabel: 'heure du jour', series: [
      { name: 'Moyenne', color: C.accent, kind: 'bar', values: d.profile.map((x) => x.avgKw) },
      { name: 'Maximum (moyenne sur 10 min)', color: C.orange, kind: 'line', values: d.profile.map((x) => x.maxKw) },
      ...(c.subscribedKw ? [{ name: 'Puissance souscrite', color: C.red, kind: 'line', dash: [4, 2], values: d.profile.map(() => c.subscribedKw) }] : [])] });
  }
  if (d.phases) {
    mise.h2(d.phaseCount === 1 ? 'Mesures de la phase' : 'Mesures par phase', 110);
    mise.table(PHASE_COLS.map((h, i) => (i ? { h, w: 1.6, align: 'right' } : { h, w: 1 })), phaseRows(d).map((r) => r.map((v, i) => (i ? (v == null ? '' : nf(v, i < 3 || i > 4 ? 2 : 1)) : v))));
    mise.bullets([phaseNote(d)], { size: 8.5 });
    if (d.phaseCount === 3) mise.chart({ title: 'Puissance moyenne de chaque phase, par heure du jour', unit: 'kW', cats: d.phases.rows[0].hours.map((_, h) => String(h)), xLabel: 'heure du jour',
      series: d.phases.rows.map((x, i) => ({ name: x.name, color: PHASE_COLORS[i], kind: 'line', values: x.hours })) });
  }
  mise.h2('Détail par jour', 80);
  mise.table([{ h: 'Jour', w: 2.6 }, { h: 'Énergie (kWh)', w: 1.6, align: 'right' }, { h: 'Pointe (kWh)', w: 1.6, align: 'right' }, { h: 'Hors pointe (kWh)', w: 1.8, align: 'right' },
    { h: 'Puiss. max (kW)', w: 1.7, align: 'right' }, { h: 'Dépass.', w: 1.2, align: 'right' }],
  d.days.filter((x) => x.measured).map((x) => [new Date(x.ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }), nf(x.kwh, 1), nf(x.peakKwh, 1), nf(x.offKwh, 1), x.maxKw != null ? nf(x.maxKw, 1) : '', c.subscribedKw ? nf(x.exceed, 0) : '']));
  mise.h2('Mesures et méthode');
  mise.bullets([
    `Énergie : compteur ${d.phaseCount === 1 ? 'monophasé' : 'triphasé'}, relevé toutes les 10 s et regroupé par tranches de 10 min ; la part en pointe est répartie au prorata du temps passé dans la plage de pointe.`,
    `Heures de pointe : ${hh(c.peakStart)} à ${hh(c.peakEnd)} (réglage de l'abonnement du compteur). Puissance maximale : plus forte moyenne sur une tranche de 10 min.`,
    'Estimation : le compteur du distributeur fait foi.'], { size: 8.5 });
  return mise.build();
}

// Classeur : synthèse puis tableau par jour (les graphiques de la synthèse en lisent les colonnes)
function sheets(d, site, now) {
  const c = d.contract, cur = d.currency;
  const dayRows = d.days.filter((x) => x.measured || !x.future);
  const daySheet = { name: 'Par jour', title: titre(d), subtitle: `${site.name} · énergie en kWh, puissance en moyenne sur 10 min`,
    columns: [{ header: 'Jour', type: 'day', width: 13 }, { header: 'Énergie (kWh)', type: 'n3', width: 15 }, { header: 'Heures de pointe (kWh)', type: 'n3', width: 22 },
      { header: 'Hors pointe (kWh)', type: 'n3', width: 18 }, { header: 'Puissance max (kW)', type: 'n1', width: 19 }, { header: 'Puissance souscrite (kW)', type: 'n1', width: 23 },
      { header: 'Tranches au-dessus de la souscrite', type: 'int', width: 30 }, { header: 'Mesures (tranches de 10 min)', type: 'int', width: 26 }],
    rows: dayRows.map((x) => [x.ts, x.measured ? x.kwh : null, x.measured ? x.peakKwh : null, x.measured ? x.offKwh : null, x.maxKw, c.subscribedKw ?? null, c.subscribedKw ? x.exceed : null, x.windows]) };
  const p = d.period;
  const bilan = { name: 'Bilan', title: `Compteur général · ${d.label}`, subtitle: site.name,
    columns: [{ header: 'Indicateur', width: 44 }, { header: 'Valeur', width: 22 }, { header: 'Remarque', width: 50 }],
    rows: [['Énergie du mois (kWh)', nf(p.kwh, 2), ''], ['Heures de pointe (kWh)', nf(p.peakKwh, 2), `${hh(c.peakStart)} à ${hh(c.peakEnd)}`], ['Hors pointe (kWh)', nf(p.offKwh, 2), ''],
      [`Montant estimé (${cur})`, p.cost != null ? nf(p.cost, 0) : 'non calculé', p.fixedCost != null ? `dont prime fixe ${nf(p.fixedCost, 0)}` : 'hors prime fixe'],
      ['Puissance maximale (kW)', p.maxKw != null ? nf(p.maxKw, 1) : '', p.maxTs ? dateTime(p.maxTs) : ''], ['Puissance souscrite (kW)', c.subscribedKw ? nf(c.subscribedKw, 1) : 'non renseignée', ''],
      ['Dépassements (tranches de 10 min)', p.exceed == null ? '' : nf(p.exceed, 0), ''],
      ['Facteur de puissance moyen', p.pf == null ? '' : nf(p.pf, 2), d.apparente || 'énergie active sur énergie apparente'],
      ...(d.phaseCount === 1 ? [] : [['Déséquilibre des courants (moyen, maximal, %)', p.imbAvg == null ? '' : `${p.imbAvg} ; ${p.imbMax}`, '']]),
      ['Énergie des équipements suivis (kWh)', d.tracked == null ? '' : nf(d.tracked, 1), 'équipements suivis seulement'], ['Mesures (% de la période)', nf(p.coverage, 0), 'estimation : le compteur du distributeur fait foi']] };
  const profSheet = { name: 'Profil par heure', title: `Profil par heure · ${d.label}`, subtitle: `${site.name} · puissance en kW, moyenne sur 10 min`,
    columns: [{ header: 'Heure du jour', width: 15 }, { header: 'Puissance moyenne (kW)', type: 'n1', width: 24 }, { header: 'Puissance maximale (kW)', type: 'n1', width: 25 }, { header: 'Tranches mesurées', type: 'int', width: 20 }],
    rows: (d.profile || []).map((x) => [`${String(x.hour).padStart(2, '0')} h`, x.avgKw, x.maxKw, x.n]) };
  const phaseSheet = d.phases && { name: 'Par phase', title: `${d.phaseCount === 1 ? 'Mesures de la phase' : 'Mesures par phase'} · ${d.label}`, subtitle: `${site.name} · ${phaseNote(d)}`,
    columns: PHASE_COLS.map((header, i) => (i ? { header, type: i === 3 || i === 4 ? 'n1' : 'n3', width: 22 } : { header, width: 10 })), rows: phaseRows(d) };
  const cover = freeCover({ site, title: titre(d), period: `${d.label}${d.complete ? '' : ' (mois en cours)'}`, now, landmarks: siteLandmarks(site).filter((x) => x.value),
    kpis: kpis(d), bullets: interpret(d, now), charts: [
      { kind: 'col', title: 'Énergie par jour', yTitle: 'kWh', data: 'Par jour', cat: 0, series: [{ col: 1, color: '09788F' }, { col: 2, color: 'F2B655' }] },
      { kind: 'line', title: 'Puissance maximale par jour', yTitle: 'kW', data: 'Par jour', cat: 0, series: [{ col: 4, color: '09788F' }, ...(c.subscribedKw ? [{ col: 5, color: 'C2282D' }] : [])] }] });
  return [cover, bilan, daySheet, profSheet, ...(phaseSheet ? [phaseSheet] : [])];
}

module.exports = { collect, interpret, kpis, buildPdf, sheets, monthRange, monthLabel };

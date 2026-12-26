'use strict';
// Données du compteur général au pas demandé (5 min à 24 h, ou en jours), en CSV et en Excel.
// Un pas multiple de 10 min se calcule sur les tranches de 10 min, gardées depuis l'ajout du compteur ; les autres (5, 15, 25 min…) sur celles
// de 5 min, qui n'existent que depuis cette fonction. Rien n'est reconstitué : une ligne n'existe que si une tranche a été mesurée.
const { buildWorkbook } = require('../../../core/xlsx');
const { freeCover, siteLandmarks } = require('./rapport-commun');
const { WINDOW_MS, FINE_MS, covered, phaseNames, phasesOf } = require('./compteurs');

const MIN = 60000, MAX_CHART = 3000;
const httpError = (status, message) => Object.assign(new Error(message), { status });
const round = (x, d) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
const nf = (x, d = 0) => x.toLocaleString('fr-FR', { maximumFractionDigits: d });
const dayOf = (ts, plus = 0) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus).getTime(); };
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const instant = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// « 15 » : minutes ; « 7d » : jours. 1 440 minutes valent un jour
function parseStep(v) {
  const m = /^(\d{1,4})(d?)$/.exec(String(v ?? '').trim()), n = m ? Number(m[1]) : 0;
  if (m?.[2] && n >= 1 && n <= 31) return { days: n };
  if (m && !m[2] && n >= 5 && n <= 1440 && n % 5 === 0) return n === 1440 ? { days: 1 } : { minutes: n };
  throw httpError(400, 'Pas invalide : un multiple de 5 minutes jusqu\'à 24 heures, ou de 1 à 31 jours');
}
const baseOf = (step) => (step.days || step.minutes % 10 === 0 ? WINDOW_MS : FINE_MS);
function stepLabel(step) {
  if (step.days) return step.days === 1 ? '1 jour' : `${step.days} jours`;
  const h = Math.floor(step.minutes / 60), m = step.minutes % 60;
  return !h ? `${m} min` : m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

// Tranche qui contient ts : les minutes se comptent depuis minuit (la dernière du jour s'arrête à minuit), les jours depuis le début de la période
function bounds(ts, step, from) {
  if (step.days) {
    const k = Math.floor(Math.round((dayOf(ts) - dayOf(from)) / 86400000) / step.days) * step.days;
    return [dayOf(from, k), dayOf(from, k + step.days)];
  }
  const day = dayOf(ts), a = day + Math.floor((ts - day) / (step.minutes * MIN)) * step.minutes * MIN;
  return [a, Math.min(a + step.minutes * MIN, dayOf(ts, 1))];
}

// Énergie : somme des tranches. Puissance, kVA et phases : moyennes pondérées par la durée mesurée. Maximum et déséquilibre : plus fortes valeurs.
function aggregate(meters, m, { from, to, step }, now) {
  const base = baseOf(step), groups = new Map(), last = Math.floor(now / base) * base;
  for (const w of meters.closed(m, from, to, base)) {
    const [a, b] = bounds(w.ts, step, from), k = Math.max(w.span, 1);
    let g = groups.get(a);
    if (!g) groups.set(a, g = { start: Math.max(a, from), end: Math.min(b, to), ms: 0, t: 0, w: 0, max: 0, wh: 0, peakWh: 0, va: 0, vaT: 0, imb: null, ph: null });
    g.ms += covered(w, base); g.t += k; g.w += w.avgW * k; g.max = Math.max(g.max, w.maxW); g.wh += w.wh; g.peakWh += w.peakWh;
    if (w.va != null) { g.va += w.va * k; g.vaT += k; }
    if (w.imb != null) g.imb = Math.max(g.imb ?? 0, w.imb);
    const ph = meters.phasesIn(m, w, base);
    if (ph) {
      g.ph = g.ph || ph.map(() => ({ kw: [0, 0], v: [0, 0], a: [0, 0] }));
      ph.forEach((f, i) => { for (const x of ['kw', 'v', 'a']) if (f[x] != null) { g.ph[i][x][0] += f[x] * k; g.ph[i][x][1] += k; } });
    }
  }
  const avg = ([sum, t], d) => (t ? round(sum / t, d) : null);
  return [...groups.values()].map((g) => ({ start: g.start, end: g.end, avgKw: round(g.w / g.t / 1000, 2), maxKw: round(g.max / 1000, 2), kwh: round(g.wh / 1000, 3), peakKwh: round(g.peakWh / 1000, 3),
    kva: g.vaT ? round(g.va / g.vaT / 1000, 2) : null, imb: g.imb, pct: Math.min(100, Math.round((g.ms * 100) / Math.max(base, Math.min(g.end, last) - g.start))),
    phases: g.ph && g.ph.map((f) => ({ kw: avg(f.kw, 2), v: avg(f.v, 1), a: avg(f.a, 2) })) }));
}

// Colonnes [titre, type Excel, décimales du CSV, largeur, valeur]. simple : le CSV d'origine, sans fin de tranche ni part mesurée
function columns(m, step, simple) {
  const day = step.days ? 'day' : 'date', phases = phaseNames(phasesOf(m.cfg));
  const when = simple ? [['Début de la tranche', day, 0, 20, (r) => r.start]] : step.days === 1 ? [['Jour', day, 0, 13, (r) => r.start]]
    : [[step.days ? 'Premier jour' : 'Début de la tranche', day, 0, 20, (r) => r.start], [step.days ? 'Dernier jour' : 'Fin de la tranche', day, 0, 20, (r) => (step.days ? r.end - 1 : r.end)]];
  return [...when, ['Puissance moyenne (kW)', 'n3', 2, 24, (r) => r.avgKw], ['Puissance maximale (kW)', 'n3', 2, 25, (r) => r.maxKw], ['Énergie (kWh)', 'n3', 3, 15, (r) => r.kwh],
    ['Dont heures de pointe (kWh)', 'n3', 3, 28, (r) => r.peakKwh], ['Puissance apparente (kVA)', 'n3', 2, 26, (r) => r.kva],
    ...(simple || phases.length > 1 ? [['Déséquilibre des courants (%)', 'int', 0, 29, (r) => r.imb]] : []),
    ...(simple ? [] : [['Mesures (% de la tranche)', 'int', 0, 25, (r) => r.pct]]),
    ...phases.flatMap((p, i) => [[`Puissance ${p} (kW)`, 'n3', 2, 18, (r) => r.phases?.[i].kw], [`Tension ${p} (V)`, 'n1', 1, 16, (r) => r.phases?.[i].v], [`Courant ${p} (A)`, 'n3', 2, 17, (r) => r.phases?.[i].a]])];
}

// Données de la période, ou refus expliqué : un fichier vide ne dirait pas pourquoi
function read(meters, m, q, now) {
  const rows = aggregate(meters, m, q, now);
  if (rows.length) return rows;
  if (baseOf(q.step) === FINE_MS && meters.closed(m, q.from, q.to).length) {
    throw httpError(409, `Pas de mesure à ce pas sur cette période : le détail de 5 min est gardé depuis ${m.fineSince == null ? 'quelques minutes seulement' : `le ${instant(m.fineSince)}`}. Choisissez 10 min, 1 h ou 1 jour.`);
  }
  throw httpError(409, 'Aucune mesure du compteur sur cette période');
}

// CSV en français : « ; », virgule décimale, dates JJ/MM/AAAA, ouvert tel quel par Excel
function csv(cols, rows) {
  const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' }), time = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  const cell = ([, type, d, , get], r) => { const v = get(r); return v == null ? '' : type === 'day' ? day.format(v) : type === 'date' ? time.format(v) : String(round(v, d)).replace('.', ','); };
  return Buffer.from(`\ufeff${[cols.map((c) => c[0]).join(';'), ...rows.map((r) => cols.map((c) => cell(c, r)).join(';'))].join('\r\n')}\r\n`, 'utf8');
}

function sheet(meters, m, q, rows, siteName) {
  const cols = columns(m, q.step), fine = baseOf(q.step) === FINE_MS && (m.fineSince ?? Infinity) > q.from;
  const note = !rows.length ? 'aucune mesure à ce pas sur cette période' : 'énergie en somme, puissance, tension et courant en moyenne, maximum = plus forte valeur relevée';
  return { name: 'Mesures', title: `Mesures du compteur · une ligne par ${stepLabel(q.step)}`,
    subtitle: `${siteName} · ${note}${fine && m.fineSince != null ? ` · détail de 5 min gardé depuis le ${instant(m.fineSince)}` : ''}`,
    columns: cols.map(([header, type, , width]) => ({ header, type, width })), rows: rows.map((r) => cols.map((c) => c[4](r) ?? null)) };
}

// Feuille « Mesures » ajoutée au classeur du rapport du mois
const monthSheet = (meters, m, q, siteName, now) => sheet(meters, m, q, aggregate(meters, m, q, now), siteName);

// Classeur d'une période libre : synthèse aux logos du client et de Yaxaanaal, puis les mesures
function workbook(meters, m, q, site, now) {
  const rows = read(meters, m, q, now), data = sheet(meters, m, q, rows, site.name), p = meters.period(m, q.from, q.to, now), c = meters.contract(m);
  const col = (h) => data.columns.findIndex((x) => x.header.startsWith(h)), tot = p.peakKwh + p.offKwh, end = Math.min(q.to, now) - 1;
  const cover = freeCover({ site, title: `Données du compteur général${m.cfg.name === 'Compteur général' ? '' : ` « ${m.cfg.name} »`} · une ligne par ${stepLabel(q.step)}`, period: `du ${jour(q.from)} au ${jour(end)}`, now,
    landmarks: siteLandmarks(site).filter((x) => x.value), kpis: [
      { label: 'Énergie de la période', value: `${nf(p.kwh)} kWh`, sub: `mesures sur ${p.coverage} % de la période` },
      { label: 'Heures de pointe', value: `${nf(p.peakKwh)} kWh`, sub: tot > 0 ? `${Math.round((p.peakKwh / tot) * 100)} % de l'énergie` : '' },
      { label: 'Puissance maximale', value: p.maxKw != null ? `${nf(p.maxKw, 1)} kW` : 'aucune mesure', sub: 'moyenne sur 10 min' },
      { label: 'Puissance souscrite', value: c.subscribedKw ? `${nf(c.subscribedKw, 1)} kW` : 'non renseignée', sub: '' }],
    charts: rows.length > 1 && rows.length <= MAX_CHART ? [{ kind: 'col', title: `Énergie par ${stepLabel(q.step)}`, yTitle: 'kWh', data: 'Mesures', cat: 0, series: [{ col: col('Énergie'), color: '09788F' }, { col: col('Dont heures'), color: 'F2B655' }] },
      { kind: 'line', title: 'Puissance moyenne et maximale', yTitle: 'kW', data: 'Mesures', cat: 0, series: [{ col: col('Puissance moyenne'), color: '09788F' }, { col: col('Puissance maximale'), color: 'F2B655' }] }] : [] });
  return buildWorkbook([cover, data]);
}

module.exports = { parseStep, stepLabel, baseOf, aggregate, columns, read, csv, monthSheet, workbook };

'use strict';
// Rapport du contrôle d'accès : passages, refus, portes, heures de fréquentation. Chiffres agrégés seulement : aucun nom,
// matricule, badge ni donnée biométrique (le détail nominatif reste dans le classeur du journal).
const { Mise, C, nf } = require('../../../core/pdf-rapport');
const { freeCover, siteLandmarks } = require('../../energie/service/rapport-commun');

const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayLong = (k) => new Date(`${k}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const plural = (n, one, many) => `${nf(n, 0)} ${n > 1 ? many : one}`;

// rows : lignes du journal depuis `since` ; offHours(row) : passage hors horaires du site du terminal
function collect(rows, { since, now, offHours }) {
  const acc = rows.filter((e) => e.kind === 'access'), granted = acc.filter((e) => e.granted), refused = acc.filter((e) => e.granted === false);
  const days = [];
  for (let t = new Date(since).setHours(0, 0, 0, 0); t <= now; t = new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate() + 1).getTime()) days.push({ ts: t, key: dayKey(t), granted: 0, refused: 0 });
  const byKey = new Map(days.map((x) => [x.key, x]));
  const hours = Array.from({ length: 24 }, (_, h) => ({ h, granted: 0, refused: 0 }));
  for (const e of acc) {
    const d = byKey.get(dayKey(e.ts)), h = hours[new Date(e.ts).getHours()];
    const k = e.granted ? 'granted' : 'refused';
    if (d) d[k]++;
    h[k]++;
  }
  const count = (list, f) => { const m = new Map(); for (const e of list) { const k = f(e); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
  const terminals = count(acc, (e) => e.terminalName || 'terminal retiré').map(([name, n]) => ({ name, n, refused: refused.filter((e) => (e.terminalName || 'terminal retiré') === name).length }));
  const reasons = count(refused, (e) => e.reason || 'motif non précisé');
  const off = granted.filter((e) => offHours(e));
  return { since, now, days, hours, total: acc.length, granted: granted.length, refused: refused.length, terminals, reasons,
    people: new Set(granted.filter((e) => e.userId).map((e) => e.userId)).size, unknown: refused.filter((e) => !e.userId).length,
    offHours: off.length, forced: rows.filter((e) => e.kind === 'door' && e.code === 'forced').length, held: rows.filter((e) => e.kind === 'door' && e.code === 'held').length,
    remote: rows.filter((e) => e.kind === 'remote').length, byMethod: count(granted, (e) => e.method || 'autre'), offDays: off.length ? count(off, (e) => dayKey(e.ts)).slice(0, 3) : [] };
}

function interpret(d) {
  const out = [];
  if (!d.total && !d.forced && !d.held && !d.remote) return [`Aucun passage enregistré sur la période (${d.days.length} jours) : le journal est vide ou les terminaux n'ont pas été relevés.`];
  out.push(`${plural(d.total, 'passage', 'passages')} sur ${plural(d.days.length, 'jour', 'jours')} : ${nf(d.granted, 0)} autorisé${d.granted > 1 ? 's' : ''} et ${nf(d.refused, 0)} refusé${d.refused > 1 ? 's' : ''} (${pct(d.refused, d.total)} %).`);
  if (d.people) out.push(`${plural(d.people, 'personne distincte est passée', 'personnes distinctes sont passées')} au moins une fois.`);
  const busy = d.days.reduce((a, x) => (x.granted + x.refused > a.granted + a.refused ? x : a), d.days[0]);
  if (busy && busy.granted + busy.refused > 0) out.push(`Jour le plus fréquenté : ${dayLong(busy.key)}, ${plural(busy.granted + busy.refused, 'passage', 'passages')}.`);
  const peak = d.hours.reduce((a, x) => (x.granted + x.refused > a.granted + a.refused ? x : a), d.hours[0]);
  if (peak.granted + peak.refused > 0) out.push(`Heure la plus chargée : ${peak.h} h à ${peak.h + 1} h, ${pct(peak.granted + peak.refused, d.total)} % des passages.`);
  if (d.offHours) out.push(`${plural(d.offHours, 'passage autorisé a eu lieu', 'passages autorisés ont eu lieu')} hors des horaires du site${d.offDays[0] ? `, surtout le ${dayLong(d.offDays[0][0])} (${d.offDays[0][1]})` : ''}.`);
  else if (d.granted) out.push('Aucun passage autorisé hors des horaires du site.');
  if (d.refused) {
    out.push(`Motif de refus le plus fréquent : ${d.reasons[0][0]} (${d.reasons[0][1]} sur ${d.refused}).`);
    if (d.unknown) out.push(`${plural(d.unknown, 'refus concerne', 'refus concernent')} une personne ou un badge inconnu de la base.`);
    const t = d.terminals.filter((x) => x.refused).sort((a, b) => b.refused - a.refused)[0];
    if (t && d.terminals.length > 1) out.push(`Terminal avec le plus de refus : ${t.name}, ${t.refused} (${pct(t.refused, t.n)} % de ses passages).`);
  }
  if (d.forced) out.push(`${plural(d.forced, 'porte forcée', 'portes forcées')} relevée${d.forced > 1 ? 's' : ''} : à vérifier avec la vidéo.`);
  if (d.held) out.push(`${plural(d.held, 'porte restée', 'portes restées')} ouverte${d.held > 1 ? 's' : ''} trop longtemps.`);
  if (d.remote) out.push(`${plural(d.remote, 'ouverture à distance', 'ouvertures à distance')} depuis l’espace client.`);
  return out;
}

function kpis(d) {
  return [
    { label: 'Passages', value: nf(d.total, 0), sub: `${nf(d.people, 0)} personne${d.people > 1 ? 's' : ''} distincte${d.people > 1 ? 's' : ''}` },
    { label: 'Autorisés', value: nf(d.granted, 0), tone: 'green', sub: d.offHours ? `dont ${d.offHours} hors horaires` : 'tous pendant les horaires' },
    { label: 'Refusés', value: nf(d.refused, 0), tone: d.refused ? 'orange' : 'green', sub: `${pct(d.refused, d.total)} % des passages` },
    { label: 'Portes forcées', value: nf(d.forced, 0), tone: d.forced ? 'red' : 'green', sub: `${d.held} restée${d.held > 1 ? 's' : ''} ouverte${d.held > 1 ? 's' : ''}` }
  ];
}

function buildPdf(d, site) {
  const dl = (t, y) => { const x = new Date(t); return `${x.getDate() === 1 ? '1er' : x.getDate()} ${x.toLocaleDateString('fr-FR', { month: 'long', ...(y && { year: 'numeric' }) })}`; };
  const label = `${dl(d.since)} au ${dl(d.now, true)}`;
  const mise = new Mise({ title: `Contrôle d'accès · ${site.name}`, subject: "Rapport du contrôle d'accès", footerLeft: `${site.name} · Contrôle d'accès`, editedAt: d.now });
  mise.header({ site, title: "Contrôle d'accès", period: `du ${label}`, edited: new Date(d.now).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }), landmarks: siteLandmarks(site) });
  mise.tiles(kpis(d));
  mise.h2('Interprétation');
  mise.bullets(interpret(d));
  if (d.total) {
    mise.h2('Évolution', 240);
    mise.chart({ title: 'Passages par jour', unit: '', integer: true, cats: d.days.map((x) => String(new Date(x.ts).getDate())), xLabel: 'jour du mois', series: [
      { name: 'Autorisés', color: C.accent, kind: 'bar', values: d.days.map((x) => x.granted) }, { name: 'Refusés', color: C.orange, kind: 'bar', values: d.days.map((x) => x.refused) }] });
    mise.chart({ title: 'Passages par heure de la journée', unit: '', integer: true, cats: d.hours.map((x) => String(x.h)), xLabel: 'heure', series: [
      { name: 'Autorisés', color: C.accent, kind: 'bar', values: d.hours.map((x) => x.granted) }, { name: 'Refusés', color: C.orange, kind: 'bar', values: d.hours.map((x) => x.refused) }] });
    mise.h2('Par terminal', 80);
    mise.table([{ h: 'Terminal', w: 4 }, { h: 'Passages', w: 1.5, align: 'right' }, { h: 'Refusés', w: 1.5, align: 'right' }, { h: 'Part de refus', w: 1.8, align: 'right' }],
      d.terminals.map((t) => [t.name, nf(t.n, 0), nf(t.refused, 0), `${pct(t.refused, t.n)} %`]));
    if (d.reasons.length) {
      mise.h2('Motifs de refus', 80);
      mise.table([{ h: 'Motif', w: 5 }, { h: 'Refus', w: 1.5, align: 'right' }, { h: 'Part', w: 1.5, align: 'right' }], d.reasons.slice(0, 8).map(([r, n]) => [r, nf(n, 0), `${pct(n, d.refused)} %`]));
    }
  }
  mise.h2('Mesures et méthode');
  mise.bullets(['Source : journal des passages (90 jours gardés). Hors horaires : calendrier du site du terminal, jours fériés compris.',
    'Aucun nom, matricule, badge ni donnée biométrique dans ce rapport ; le détail nominatif est dans le classeur du journal.'], { size: 8.5 });
  return mise.build();
}

// Feuilles de tête du classeur du journal : synthèse puis tableaux lus par ses graphiques
function sheets(d, site) {
  const daySheet = { name: 'Par jour', title: "Passages par jour", subtitle: site.name, columns: [{ header: 'Jour', type: 'day', width: 13 }, { header: 'Autorisés', type: 'int', width: 12 }, { header: 'Refusés', type: 'int', width: 12 }],
    rows: d.days.map((x) => [x.ts, x.granted, x.refused]) };
  const hourSheet = { name: 'Par heure', title: 'Passages par heure', subtitle: site.name, columns: [{ header: 'Heure', width: 10 }, { header: 'Autorisés', type: 'int', width: 12 }, { header: 'Refusés', type: 'int', width: 12 }],
    rows: d.hours.map((x) => [`${x.h} h`, x.granted, x.refused]) };
  const cover = freeCover({ site, title: "Contrôle d'accès", period: `du ${new Date(d.since).toLocaleDateString('fr-FR')} au ${new Date(d.now).toLocaleDateString('fr-FR')}`, now: d.now,
    landmarks: siteLandmarks(site).filter((x) => x.value), kpis: kpis(d), bullets: interpret(d), charts: [
      { kind: 'col', title: 'Passages par jour', yTitle: '', data: 'Par jour', cat: 0, series: [{ col: 1, color: '09788F' }, { col: 2, color: 'F2B655' }] },
      { kind: 'col', title: 'Passages par heure', yTitle: '', data: 'Par heure', cat: 0, series: [{ col: 1, color: '09788F' }, { col: 2, color: 'F2B655' }] }] });
  return [cover, daySheet, hourSheet];
}

module.exports = { collect, interpret, kpis, buildPdf, sheets };

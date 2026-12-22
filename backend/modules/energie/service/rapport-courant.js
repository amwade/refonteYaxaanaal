'use strict';
// Rapport mensuel de la qualité du courant : coupures, pannes du réseau, tensions anormales, redémarrages échelonnés.
// Chiffres tirés de PowerMonitor.report() ; noms d'équipements seulement, ni adresse ni nom de personne.
const { Mise, C, nf } = require('../../../core/pdf-rapport');
const { freeCover, siteLandmarks } = require('./rapport-commun');

const monthRange = (ym) => { const [y, m] = ym.split('-').map(Number); return { from: new Date(y, m - 1, 1).getTime(), to: new Date(y, m, 1).getTime() }; };
const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); };
const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const hm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
const dayLong = (ts) => new Date(ts).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const dur = (ms) => {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'moins d\'une minute';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), r = min % 60;
  return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
};

// power : PowerMonitor ; site : site de la passerelle ou null pour tous
function collect(power, ym, site, now) {
  const { from, to } = monthRange(ym), pm = monthRange(shift(ym, -1)), end = Math.min(to, now + 1);
  const cur = power.report(from, end, site), prev = power.report(pm.from, pm.to, site);
  const nDays = new Date(from).getMonth() === new Date(end - 1).getMonth() ? new Date(end - 1).getDate() : new Date(to - 1).getDate();
  const days = Array.from({ length: nDays }, (_, i) => ({ ts: new Date(new Date(from).getFullYear(), new Date(from).getMonth(), i + 1).getTime(), cuts: 0, cutMs: 0, volts: 0, reboots: 0, network: 0 }));
  for (const e of cur.events) {
    const d = days[new Date(e.start).getDate() - 1];
    if (!d) continue;
    if (e.kind === 'cut' || e.kind === 'partial') { d.cuts++; d.cutMs += e.durationMs; } else if (e.kind === 'low' || e.kind === 'high') d.volts++;
    else if (e.kind === 'reboot') d.reboots++; else if (e.kind === 'network') d.network++;
  }
  return { ym, label: monthLabel(ym), prevLabel: monthLabel(shift(ym, -1)), from, to, complete: now >= to, site, stats: cur.stats, events: cur.events, prev: prev.stats,
    prevKnown: prev.events.length > 0 || prev.stats.cuts > 0, days };
}

// Constats chiffrés ; une phrase par mesure
function interpret(d, now) {
  const s = d.stats, out = [];
  const total = s.cuts + s.low + s.high + s.reboots + s.network;
  if (!total) return [`Aucune coupure, aucune tension anormale ni aucun redémarrage de module relevés en ${d.label}. La passerelle ne détecte que ce que ses modules mesurent : un module hors tension au moment de la coupure ne signale rien.`];
  if (s.cuts) {
    out.push(`${s.cuts} coupure${s.cuts > 1 ? 's' : ''} de courant en ${d.label}${s.partial ? ` (dont ${s.partial} partielle${s.partial > 1 ? 's' : ''}, sur une partie des modules)` : ''}, pour ${dur(s.cutMs)} au total ; la plus longue a duré ${dur(s.longestMs)}.`);
    const long = d.events.filter((e) => (e.kind === 'cut' || e.kind === 'partial') && e.durationMs === s.longestMs)[0];
    if (long) out.push(`Coupure la plus longue : ${dayLong(long.start)} à ${hm(long.start)}${long.open ? ', encore en cours' : ''}.`);
    const worst = d.days.reduce((a, x) => (x.cuts > a.cuts ? x : a), d.days[0]);
    if (worst && worst.cuts >= 2) out.push(`Jour le plus touché : ${dayLong(worst.ts)}, ${worst.cuts} coupures.`);
    const hours = d.events.filter((e) => e.kind === 'cut' || e.kind === 'partial').map((e) => new Date(e.start).getHours());
    const eve = hours.filter((h) => h >= 18 && h < 23).length;
    if (hours.length >= 3 && eve / hours.length >= 0.5) out.push(`${eve} coupures sur ${hours.length} ont commencé entre 18 h et 23 h, période de forte demande du réseau.`);
  } else out.push(`Aucune coupure de courant en ${d.label}.`);
  if (s.unknownStart) out.push(`${s.unknownStart} coupure${s.unknownStart > 1 ? 's' : ''} dont le début est inconnu (passerelle arrêtée ou module non vu avant) : la durée est alors minimale.`);
  if (s.low || s.high) {
    const lows = d.events.filter((e) => e.kind === 'low' && e.minV != null).map((e) => e.minV), highs = d.events.filter((e) => e.kind === 'high' && e.maxV != null).map((e) => e.maxV);
    out.push(`Tension anormale : ${s.low} épisode${s.low > 1 ? 's' : ''} de sous-tension${lows.length ? ` (minimum ${nf(Math.min(...lows), 0)} V)` : ''} et ${s.high} de surtension${highs.length ? ` (maximum ${nf(Math.max(...highs), 0)} V)` : ''}.`);
  }
  if (s.reboots) out.push(`${s.reboots} redémarrage${s.reboots > 1 ? 's' : ''} isolé${s.reboots > 1 ? 's' : ''} d'un module sans coupure générale : cause possible, un module débranché ou une panne locale.`);
  if (s.network) out.push(`${s.network} panne${s.network > 1 ? 's' : ''} du réseau Wi-Fi ou d'Internet sans coupure de courant.`);
  if (s.restarts) out.push(`${s.restarts} équipement${s.restarts > 1 ? 's' : ''} rallumé${s.restarts > 1 ? 's' : ''} par le redémarrage échelonné après une coupure.`);
  const p = d.prev;
  if (d.complete && d.prevKnown) {
    const diff = s.cuts - p.cuts;
    out.push(`Par rapport à ${d.prevLabel} : ${p.cuts} coupure${p.cuts > 1 ? 's' : ''} (${diff === 0 ? 'inchangé' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)}`}), ${dur(p.cutMs)} de coupure au total.`);
  } else out.push('Comparaison avec le mois précédent impossible : mois en cours ou aucun événement relevé le mois précédent.');
  return out;
}

function kpis(d) {
  const s = d.stats;
  return [
    { label: 'Coupures', value: nf(s.cuts, 0), tone: s.cuts ? 'red' : 'green', sub: s.partial ? `dont ${s.partial} partielle${s.partial > 1 ? 's' : ''}` : 'générales' },
    { label: 'Durée coupée', value: s.cutMs ? dur(s.cutMs) : 'aucune', sub: s.longestMs ? `la plus longue : ${dur(s.longestMs)}` : '' },
    { label: 'Tensions anormales', value: nf(s.low + s.high, 0), tone: s.low + s.high ? 'orange' : 'green', sub: `${s.low} sous-tension, ${s.high} surtension` },
    { label: 'Pannes du réseau', value: nf(s.network, 0), sub: `${s.reboots} redémarrage${s.reboots > 1 ? 's' : ''} isolé${s.reboots > 1 ? 's' : ''}` }
  ];
}

const KIND = { cut: 'Coupure de courant', partial: 'Coupure partielle', reboot: 'Redémarrage d\'un module', low: 'Sous-tension', high: 'Surtension', network: 'Panne du réseau' };
const detailRow = (e) => [new Date(e.start).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), KIND[e.kind] || e.label || e.kind,
  e.open ? 'en cours' : e.kind === 'reboot' ? '' : dur(e.durationMs), e.devices.map((x) => x.name).slice(0, 4).join(', ') + (e.devices.length > 4 ? `, +${e.devices.length - 4}` : ''),
  e.kind === 'low' && e.minV != null ? `${nf(e.minV, 0)} V` : e.kind === 'high' && e.maxV != null ? `${nf(e.maxV, 0)} V` : ''];

function buildPdf(d, site, now) {
  const mise = new Mise({ title: `Qualité du courant ${d.label} · ${site.name}`, subject: 'Rapport du courant électrique', footerLeft: `${site.name} · Courant ${d.label}`, editedAt: now });
  const end = Math.min(d.to, now) - 1;
  const period = `du 1er au ${new Date(end).getDate()} ${new Date(end).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}${d.complete ? '' : ' (mois en cours)'}`;
  mise.header({ site, title: `Qualité du courant · ${d.label}`, period, edited: new Date(now).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }), landmarks: siteLandmarks(site) });
  mise.tiles(kpis(d));
  mise.h2('Interprétation');
  mise.bullets(interpret(d, now));
  const labels = d.days.map((x) => String(new Date(x.ts).getDate()));
  mise.h2('Évolution', 240);
  mise.chart({ title: 'Durée de coupure par jour', unit: 'min', cats: labels, xLabel: 'jour du mois', series: [{ name: 'Coupure', color: C.red, kind: 'bar', values: d.days.map((x) => Math.round(x.cutMs / 60000)) }] });
  mise.chart({ title: 'Événements par jour', unit: '', integer: true, cats: labels, xLabel: 'jour du mois', series: [
    { name: 'Coupures', color: C.red, kind: 'bar', values: d.days.map((x) => x.cuts) },
    { name: 'Tensions anormales', color: C.orange, kind: 'bar', values: d.days.map((x) => x.volts) }] });
  if (d.events.length) {
    mise.h2('Événements du mois', 80);
    mise.table([{ h: 'Début', w: 2.2 }, { h: 'Nature', w: 2.6 }, { h: 'Durée', w: 1.3, align: 'right' }, { h: 'Équipements touchés', w: 4 }, { h: 'Tension', w: 1.2, align: 'right' }], d.events.map(detailRow));
  }
  mise.h2('Mesures et méthode');
  mise.bullets([
    'Coupures déduites du redémarrage des modules et de leur silence ; un événement est compté le jour où il commence.',
    'Tension : un épisode s\'ouvre après 3 relevés hors des seuils réglés dans les paramètres du courant.'], { size: 8.5 });
  return mise.build();
}

function sheets(d, site, now) {
  const dayCols = [{ header: 'Jour', type: 'day', width: 13 }, { header: 'Coupures', type: 'int', width: 11 }, { header: 'Durée coupée (min)', type: 'int', width: 19 },
    { header: 'Tensions anormales', type: 'int', width: 19 }, { header: 'Redémarrages isolés', type: 'int', width: 19 }, { header: 'Pannes du réseau', type: 'int', width: 17 }];
  const daySheet = { name: 'Par jour', title: `Qualité du courant · ${d.label}`, subtitle: site.name, columns: dayCols,
    rows: d.days.map((x) => [x.ts, x.cuts, Math.round(x.cutMs / 60000), x.volts, x.reboots, x.network]) };
  const evSheet = { name: 'Événements', title: `Événements · ${d.label}`, subtitle: site.name,
    columns: [{ header: 'Début', type: 'date', width: 18 }, { header: 'Fin', type: 'date', width: 18 }, { header: 'Nature', width: 26 }, { header: 'Durée (min)', type: 'int', width: 13 },
      { header: 'Équipements touchés', width: 46 }, { header: 'Tension mini (V)', type: 'n1', width: 16 }, { header: 'Tension maxi (V)', type: 'n1', width: 16 }],
    rows: d.events.map((e) => [e.start, e.end, KIND[e.kind] || e.kind, Math.round(e.durationMs / 60000), e.devices.map((x) => x.name).join(', '), e.minV, e.maxV]) };
  const cover = freeCover({ site, title: `Qualité du courant · ${d.label}`, period: `${d.label}${d.complete ? '' : ' (mois en cours)'}`, now, landmarks: siteLandmarks(site).filter((x) => x.value),
    kpis: kpis(d), bullets: interpret(d, now), charts: [
      { kind: 'col', title: 'Durée de coupure par jour', yTitle: 'min', data: 'Par jour', cat: 0, series: [{ col: 2, color: 'C2282D' }] },
      { kind: 'col', title: 'Événements par jour', yTitle: '', data: 'Par jour', cat: 0, series: [{ col: 1, color: 'C2282D' }, { col: 3, color: 'F2B655' }] }] });
  return [cover, daySheet, evSheet];
}

module.exports = { collect, interpret, kpis, buildPdf, sheets, monthRange, monthLabel };

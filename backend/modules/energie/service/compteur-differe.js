'use strict';
// Compteur lu après coup : il envoie ses mesures à un service en ligne quand elles changent, et la plateforme relit ces envois datés.
// Entre deux envois, la dernière valeur connue est gardée, une heure au plus : au-delà la mesure est absente, rien n'est supposé.
// L'énergie est celle que le compteur a comptée : chaque envoi donne les Wh ajoutés depuis le précédent. Ils sont répartis sur cet
// intervalle d'après la puissance connue, sans que leur total change.
// Une tranche reste ouverte, donc recalculée à chaque lecture, tant que l'envoi d'énergie qui la couvre n'est pas arrivé.
const MIN = 60000, TEN = 10 * MIN, FIVE = 5 * MIN;
const READ_MS = 5 * MIN;        // une lecture toutes les 5 min : environ 9 000 appels par mois
const HOLD_MS = 60 * MIN;       // durée de validité d'une mesure ; écart le plus long vu sur un vrai compteur : 38 min
const LATE_MS = 15 * MIN;       // un envoi peut arriver au service avec du retard : ces dernières minutes sont relues
const WAIT_MS = 6 * 60 * MIN;   // attente la plus longue d'un envoi d'énergie avant de fermer une tranche
const FIRST_MS = 24 * 60 * MIN; // à l'ajout, la journée écoulée est relue
const BACK_MS = 7 * FIRST_MS;   // arrêt de la plateforme rattrapé au plus

const floor = (t, size) => Math.floor(t / size) * size;
const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

// Suivi d'un compteur, gardé entre deux démarrages :
//   until : fin des tranches fermées · addTs : dernier envoi d'énergie entièrement réparti · rest : ce qui reste à répartir d'un envoi à
//   cheval sur until, et la puissance moyenne de son intervalle entier · last : dernières valeurs connues à until
const begin = (dev, end, now) => ({ dev, until: floor(Math.max(end || 0, now - FIRST_MS), TEN), addTs: null, rest: null, last: null });
// Reprise après un arrêt trop long : le suivi repart plus tard, le premier envoi d'énergie n'a plus de début connu
const resume = (s, now) => (s.until >= now - BACK_MS ? s : { ...s, until: floor(now - BACK_MS, TEN), addTs: null, rest: null, last: null });

// Envois déjà lus et envois relus, sans double, dans l'ordre
const merge = (a, b) => [...new Map([...a, ...b].map((e) => [`${e.k}|${e.ts}`, e])).values()].sort((p, q) => p.ts - q.ts);
const apply = (cur, e) => ({ ...cur, ...(e.k === 'e' ? {} : { [e.k]: e.x }), ts: e.ts });
const latest = (s, sent) => sent.reduce((cur, e) => (cur && e.ts < cur.ts ? cur : apply(cur || {}, e)), s.last);

// Suite d'intervalles à valeurs constantes sur [until, now[
function steps(s, sent, now) {
  const out = [];
  let cur = s.last, t = s.until;
  const hold = (to) => {
    const end = cur ? Math.min(to, cur.ts + HOLD_MS) : 0;
    if (cur?.w != null && end > t) out.push({ from: t, to: end, v: cur.v ?? null, a: cur.a ?? null, w: cur.w });
  };
  for (const e of sent) {
    if (e.ts > now) break;
    if (e.ts > s.until) { hold(e.ts); t = e.ts; }
    if (!cur || e.ts >= cur.ts) cur = apply(cur || {}, e);
  }
  hold(now);
  return out;
}

// Envois d'énergie à répartir : { ts, from, to, wh, mean? }. Le tout premier est écarté : le début de la période qu'il compte est inconnu
function adds(s, sent) {
  const out = [];
  let prev = s.addTs;
  for (const e of sent) {
    if (e.k !== 'e' || (prev != null && e.ts <= prev)) continue;
    if (prev != null) { const to = Math.max(e.ts, s.until + 1); out.push({ ts: e.ts, from: Math.max(prev, s.until), to, ...(s.rest?.ts === e.ts ? s.rest : { wh: e.x }) }); }
    prev = e.ts;
  }
  return out;
}

const overlap = (x, a, b) => Math.max(0, Math.min(x.to, b) - Math.max(x.from, a));
// Part de chaque tranche dans un envoi d'énergie : puissance connue × durée ; puissance moyenne de l'intervalle là où elle manque
function share(add, list, size) {
  const parts = [];
  for (let t = floor(add.from, size); t < add.to; t += size) {
    const from = Math.max(t, add.from), to = Math.min(t + size, add.to);
    let known = 0, work = 0;
    for (const x of list) { const ms = overlap(x, from, to); known += ms; work += Math.max(0, x.w) * ms; }
    parts.push({ ts: t, from, to, known, work });
  }
  const sum = (k) => parts.reduce((n, p) => n + p[k], 0), work = sum('work');
  const mean = add.mean !== undefined ? add.mean : work > 0 ? work / sum('known') : null; // null : aucune puissance connue, parts égales
  for (const p of parts) p.weight = mean === null ? p.to - p.from : p.work + (p.to - p.from - p.known) * mean;
  const total = sum('weight') || 1;
  return parts.map((p) => ({ ts: p.ts, from: p.from, to: p.to, wh: (add.wh * p.weight) / total, mean }));
}

// Tranches de [until, now[, sous la forme gardée par Meters ; peak(a, b) : part de l'intervalle en heures de pointe
function build(s, sent, now, size, peak) {
  const list = steps(s, sent, now), by = new Map();
  const slot = (ts) => { if (!by.has(ts)) by.set(ts, { ts, ms: 0, sum: 0, max: 0, va: 0, vaMs: 0, v: [0, 0], a: [0, 0], wh: 0, peakWh: 0 }); return by.get(ts); };
  for (const x of list) {
    for (let t = floor(x.from, size); t < x.to; t += size) {
      const g = slot(t), ms = overlap(x, t, t + size);
      g.ms += ms; g.sum += x.w * ms; g.max = Math.max(g.max, x.w);
      if (x.v != null && x.a != null) { g.va += Math.max(x.v * x.a, Math.abs(x.w)) * ms; g.vaMs += ms; }
      for (const k of ['v', 'a']) if (x[k] != null) { g[k][0] += x[k] * ms; g[k][1] += ms; }
    }
  }
  for (const add of adds(s, sent)) for (const p of share(add, list, size)) { const g = slot(p.ts); g.wh += p.wh; g.peakWh += p.wh * peak(p.from, p.to); }
  const avg = ([sum, ms], d) => (ms ? round(sum / ms, d) : null);
  return [...by.values()].sort((p, q) => p.ts - q.ts).map((g) => ({ ts: g.ts, avgW: g.ms ? Math.round(g.sum / g.ms) : 0, maxW: Math.round(g.max), wh: round(g.wh, 2), peakWh: round(g.peakWh, 2), span: g.ms, ms: g.ms,
    ...(g.vaMs ? { va: Math.round(g.va / g.vaMs) } : {}), ...(g.ms ? { ph: [[round(g.sum / g.ms / 1000, 2), avg(g.v, 1), avg(g.a, 2)]] } : {}) }));
}

// Tranches qu'aucun envoi ne changera plus : { until, ten, fine, next (suivi à garder), sent (envois encore utiles) }, ou null
function close(s, sent, now, peak) {
  const list = adds(s, sent), lastAdd = list.length ? list[list.length - 1].ts : 0;
  const until = floor(Math.max(Math.min(now - LATE_MS, lastAdd), now - WAIT_MS), TEN);
  if (until <= s.until) return null;
  const before = (size) => build(s, sent, now, size, peak).filter((w) => w.ts < until);
  const across = list.find((a) => a.from < until && a.to > until), known = steps(s, sent, now);
  const left = across ? share(across, known, TEN).filter((p) => p.ts >= until) : [];
  const rest = across ? { ts: across.ts, wh: left.reduce((n, p) => n + p.wh, 0), mean: left[0].mean } : null;
  const done = sent.filter((e) => e.ts <= until), counted = done.filter((e) => e.k === 'e').map((e) => e.ts);
  return { until, ten: before(TEN), fine: before(FIVE), sent: sent.filter((e) => e.ts > until),
    next: { ...s, until, addTs: counted.length ? Math.max(...counted) : s.addTs, rest, last: latest(s, done) } };
}

module.exports = { begin, resume, merge, latest, steps, build, close, adds, READ_MS, HOLD_MS, LATE_MS, WAIT_MS, FIRST_MS, BACK_MS };

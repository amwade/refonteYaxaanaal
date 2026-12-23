// Prépaiement Woyofal : calcul d'une recharge, journal des recharges par site, conseil d'achat.
//
// Principe (grille CRSE du 1er janvier 2026, Senelec, 7infos, Senpages) : les tranches se calculent sur le cumul des kWh achetés
// dans le mois civil, pas sur la consommation. Le cumul repart de zéro le 1er ; le crédit non consommé est reporté. Une recharge
// qui franchit un seuil est coupée : chaque part est valorisée au prix de sa tranche. Prélèvements : redevance au premier achat
// du mois, taxe communale sur l'énergie (et la TVA pour la part de la dernière tranche). Tous les montants viennent de la
// grille (tarifs.js) : rien n'est écrit en dur ici.
'use strict';

const depot = require('../../../core/repository/stockage');
const tarifs = require('./tarifs');

const DAY = 86400000;
const KEEP = 900;
const r2 = (x) => Math.round(x * 100) / 100;
const httpError = (status, message) => Object.assign(new Error(message), { status });
const monthStart = (ts) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
const nextMonth = (ts) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(); };
const daysIn = (ts) => Math.round((nextMonth(ts) - monthStart(ts)) / DAY);
const ymOf = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

// Les trois bandes d'une catégorie : bornes en kWh cumulés, prix du kWh, TVA (dernière bande seulement)
function bands(cat, g) {
  const [l1, l2] = cat.limits, p = cat.prices;
  return [
    { n: 1, from: 0, to: l1, price: p[0], vat: 0 },
    { n: 2, from: l1, to: l2, price: p[1], vat: 0 },
    { n: 3, from: l2, to: Infinity, price: g.woyofal.thirdAtSecond ? p[1] : p[2], vat: cat.vat || 0 }
  ];
}
// Coût d'un kWh crédité dans une bande : prix, TVA éventuelle, puis taxe communale sur le total
const unit = (b, g) => b.price * (1 + b.vat / 100) * (1 + g.woyofal.communalTaxPct / 100);
const trancheAt = (cat, cum) => (cum >= cat.limits[1] ? 3 : cum >= cat.limits[0] ? 2 : 1);

// Énergie créditée par une recharge de `amount` FCFA quand `cum` kWh ont déjà été achetés ce mois
function credit(cat, g, cum, amount, first) {
  const fee = first ? g.woyofal.redevance : 0;
  const out = { kwh: 0, fee, parts: [], left: 0, stamp: amount > g.woyofal.stampFrom, belowMin: amount < g.woyofal.minRecharge };
  let left = amount - fee, pos = cum;
  if (left <= 0) { out.left = r2(Math.max(0, left)); return out; }
  for (const b of bands(cat, g)) {
    if (pos >= b.to) continue;
    const u = unit(b, g), k = Math.min(b.to - Math.max(pos, b.from), left / u);
    if (k > 1e-9) { out.parts.push({ tranche: b.n, kwh: r2(k), price: b.price, vat: b.vat, cost: r2(k * u) }); out.kwh += k; left -= k * u; pos += k; }
    if (left <= 1e-9) break;
  }
  out.kwh = r2(out.kwh);
  return out;
}
// Coût de `kwh` kWh achetés quand `cum` kWh l'ont déjà été (sans la redevance)
function cost(cat, g, cum, kwh) {
  let left = kwh, pos = cum, total = 0;
  for (const b of bands(cat, g)) {
    if (pos >= b.to || left <= 1e-9) continue;
    const k = Math.min(b.to - Math.max(pos, b.from), left);
    total += k * unit(b, g); left -= k; pos += k;
  }
  return total;
}
const amountFor = (cat, g, cum, kwh, first) => Math.ceil(cost(cat, g, cum, kwh) + (first ? g.woyofal.redevance : 0));

// Consommation journalière moyenne d'un site : compteur général s'il y en a un, sinon équipements suivis (sous-estimation)
function dailyConsumption(app, site, now, wanted) {
  const today = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate()).getTime();
  const from = today - 30 * DAY, per = [];
  const meters = (app.meters?.list() || []).filter((m) => app.localSites.of(m) === site && app.meters.has(m.id));
  if (meters.length) {
    const sum = new Map();
    for (const m of meters) for (const d of app.meters.daily(app.meters.get(m.id), from, today, now)) if (d.measured) sum.set(d.ts, (sum.get(d.ts) || 0) + d.kwh);
    for (const [, kwh] of [...sum.entries()].sort((a, b) => a[0] - b[0])) per.push(kwh);
    if (per.length) return mean(per, wanted, 'compteur');
  }
  const h = app.economies.history('30d', now, site);
  for (const b of h.buckets) {
    if (b.ts >= today) continue;
    const wh = Object.values(b.d).reduce((s, v) => s + v[0], 0);
    if (wh > 0) per.push(wh / 1000);
  }
  return per.length ? mean(per, wanted, 'equipements') : { dailyKwh: null, days: 0, source: null };
}
function mean(per, wanted, source) {
  const last = per.slice(-wanted);
  return { dailyKwh: r2(last.reduce((s, x) => s + x, 0) / last.length), days: last.length, source };
}

class Recharges {
  // consumption(site, now) → { dailyKwh, days, source } ; sites : LocalSites
  constructor({ file, sites, consumption, logEvent = () => {} }) {
    Object.assign(this, { file, sites, consumption, logEvent });
    this.entries = [];
    try { const s = JSON.parse(depot.lire(file, 'utf8')); if (Array.isArray(s.entries)) this.entries = s.entries; } catch { /* premier démarrage */ }
  }
  persist() {
    this.entries.sort((a, b) => a.at - b.at);
    if (this.entries.length > KEEP) this.entries.splice(0, this.entries.length - KEEP);
    try { depot.ecrire(this.file, JSON.stringify({ entries: this.entries })); } catch { /* disque plein ou lecture seule */ }
  }
  // Catégorie à tranches d'un site en prépaiement ; null sinon
  category(site) {
    const plan = this.sites.plan(site);
    const c = plan && plan.meter === 'woyofal' ? tarifs.entry(plan.code) : null;
    return c && c.kind === 'tranches' ? c : null;
  }
  need(site) {
    if (!this.sites.has(site)) throw httpError(400, 'Site inconnu');
    const c = this.category(site);
    if (!c) throw httpError(409, "Ce site n'est pas en prépaiement : choisissez un abonnement avec compteur prépayé dans Énergie → Senelec et Woyofal");
    return c;
  }

  // Recharges d'un mois dans l'ordre, avec l'énergie créditée (celle du ticket si elle est saisie, sinon le calcul)
  chain(site, ym, cat, g) {
    const list = this.entries.filter((e) => e.site === site && e.kind === 'recharge' && ymOf(e.at) === ym).sort((a, b) => a.at - b.at);
    let cum = 0;
    return list.map((e, i) => {
      const c = credit(cat, g, cum, e.amount, i === 0);
      const kwh = e.kwh ?? c.kwh;
      const row = { id: e.id, at: e.at, amount: e.amount, kwh: r2(kwh), calcKwh: c.kwh, gap: e.kwh == null ? null : r2(e.kwh - c.kwh), fee: c.fee, parts: c.parts, ticket: e.kwh != null, note: e.note || '', cumAfter: r2(cum + kwh) };
      cum += kwh;
      return row;
    });
  }
  reading(site) { return this.entries.filter((e) => e.site === site && e.kind === 'reading').sort((a, b) => b.at - a.at)[0] || null; }

  view(site, now = Date.now()) {
    const cat = this.need(site), g = tarifs.current();
    const ym = ymOf(now), rows = this.chain(site, ym, cat, g);
    const cum = rows.length ? rows[rows.length - 1].cumAfter : 0, t = trancheAt(cat, cum);
    const b = bands(cat, g)[t - 1];
    const history = [];
    for (let k = 1; k <= 5; k++) {
      const d = new Date(new Date(now).getFullYear(), new Date(now).getMonth() - k, 1), key = ymOf(d.getTime()), r = this.chain(site, key, cat, g);
      if (r.length) history.push({ ym: key, recharges: r.length, amount: r.reduce((s, x) => s + x.amount, 0), kwh: r2(r.reduce((s, x) => s + x.kwh, 0)), tranche: trancheAt(cat, r[r.length - 1].cumAfter) });
    }
    const rd = this.reading(site);
    return {
      site, siteName: this.sites.name(site), currency: 'FCFA',
      category: { code: cat.code, name: cat.name, limits: cat.limits, bands: bands(cat, g).map((x) => ({ tranche: x.n, from: x.from, to: Number.isFinite(x.to) ? x.to : null, price: x.price, vat: x.vat, perKwh: r2(unit(x, g)) })) },
      params: { ...g.woyofal, version: g.version, custom: tarifs.isCustom() },
      month: { ym, start: monthStart(now), end: nextMonth(now), daysLeft: r2((nextMonth(now) - now) / DAY), cumKwh: r2(cum), tranche: t, nextPerKwh: r2(unit(b, g)),
        roomKwh: Number.isFinite(b.to) ? r2(b.to - cum) : null, first: rows.length === 0, spent: rows.reduce((s, x) => s + x.amount, 0), recharges: rows },
      history, reading: rd && { id: rd.id, at: rd.at, kwh: rd.kwh },
      advice: this.advise(site, cat, g, cum, rows, rd, now)
    };
  }

  // Résumé du tableau de bord : crédit estimé, date de la prochaine recharge, conseils courts. `money` : montants en FCFA
  // (back-office seulement ; la supervision ne reçoit que des kWh et des dates). Site hors prépaiement : { active: false }.
  summary(site, now = Date.now(), money = false) {
    if (!this.sites.has(site)) throw httpError(400, 'Site inconnu');
    const cat = this.category(site);
    if (!cat) return { active: false };
    const g = tarifs.current(), ym = ymOf(now), rows = this.chain(site, ym, cat, g);
    const cum = rows.length ? rows[rows.length - 1].cumAfter : 0, t = trancheAt(cat, cum);
    const rd = this.reading(site), a = this.advise(site, cat, g, cum, rows, rd, now), band = bands(cat, g)[t - 1];
    const fmt = (x) => r2(x).toLocaleString('fr-FR');
    const out = {
      active: true, site, category: { code: cat.code, name: cat.name, limits: cat.limits },
      month: { ym, cumKwh: r2(cum), tranche: t, daysLeft: a.daysLeft, recharges: rows.length, spent: rows.reduce((s, x) => s + x.amount, 0),
        nextPerKwh: r2(unit(band, g)), roomKwh: Number.isFinite(band.to) ? r2(band.to - cum) : null, first: rows.length === 0, redevance: g.woyofal.redevance },
      currency: 'FCFA',
      reading: rd ? { kwh: rd.kwh, at: rd.at } : null, credit: null, next: null, tips: []
    };
    if (a.balance) {
      out.credit = { kwh: a.balance.kwh, readKwh: a.balance.readKwh, readAt: a.balance.at, ageDays: a.balance.ageDays, old: a.balance.old, days: a.creditDays };
      if (a.creditDays != null && a.daily > 0) {
        const left = Math.max(0, a.creditDays - a.marginDays);
        out.next = { by: now + left * DAY, inDays: r2(left), urgent: a.creditDays < 1 + a.marginDays, marginDays: a.marginDays };
      }
    }
    // Prévision jusqu'au 1er du mois prochain (carte Recharges Woyofal) : consommation prévue, achat minimal et tranche atteinte
    out.forecast = a.daily != null && a.daily > 0 && a.minimum ? { daysLeft: a.daysLeft, dailyKwh: r2(a.daily), useKwh: r2(a.daily * a.daysLeft), source: a.source,
      balanceKwh: a.balance ? a.balance.kwh : null, needKwh: a.minimum.kwh, amount: a.minimum.amount, marginDays: a.marginDays, cumAfter: a.forecastCum, tranche: a.forecastTranche } : null;
    // Crédit bas : en jours si la consommation est mesurée, sinon en kWh d'après la dernière lecture
    const lowDays = g.advice.lowDays ?? 7, lowKwh = g.advice.lowKwh ?? 20;
    out.low = out.credit && out.credit.days != null ? out.credit.days < lowDays : !!out.reading && out.reading.kwh < lowKwh;
    const t1 = out.tips, m = a.minimum, cur = 'FCFA';
    if (a.daily != null) {
      if (m && m.kwh > 0) t1.push(`Pour tenir jusqu'au 1er du mois prochain : au moins ${fmt(m.kwh)} kWh${money ? ` (environ ${fmt(m.amount)} ${cur})` : ''}.`);
      else if (a.balance) t1.push("Le crédit suffit jusqu'au 1er du mois prochain : rien à acheter pour l'instant.");
      if (a.kind === 'defer') t1.push(`Fin de mois, déjà en tranche 2 : achetez le minimum maintenant et le reste après le 1er${money ? ` (économie estimée ${fmt(a.defer.saving)} ${cur})` : ''}.`);
      if (a.untilTranche) t1.push(`Il reste ${fmt(a.untilTranche.kwh)} kWh à acheter avant la tranche 2.`);
    }
    for (const n of a.notes) if (t1.length < 4) t1.push(n);
    out.tips = t1.slice(0, 4);
    return out;
  }

  advise(site, cat, g, cum, rows, rd, now) {
    const a = g.advice, c = this.consumption(site, now, a.averageDays) || {};
    const daily = c.dailyKwh, daysLeft = (nextMonth(now) - now) / DAY, nextDays = daysIn(nextMonth(now));
    const out = { daily: daily ?? null, dailyDays: c.days || 0, source: c.source || null, marginDays: a.marginDays, daysLeft: r2(daysLeft), kind: 'none', notes: [] };
    if (daily == null || daily <= 0) { out.notes.push('Aucune consommation mesurée : le conseil demande des mesures (compteur général ou équipements suivis).'); return out; }
    if (c.source === 'equipements') out.notes.push('Consommation des équipements suivis seulement : elle est inférieure à celle du compteur du client, le conseil sous-estime le besoin.');
    let balance = null;
    if (rd) {
      const age = (now - rd.at) / DAY;
      balance = Math.max(0, r2(rd.kwh - daily * age));
      out.balance = { kwh: balance, readKwh: rd.kwh, at: rd.at, ageDays: r2(age), old: age > 3 };
      if (age > 3) out.notes.push('La dernière lecture du crédit date de plus de 3 jours : relisez le compteur (code 801) pour un conseil plus juste.');
    } else out.notes.push('Saisissez le crédit restant lu sur le compteur (code 801) pour connaître les jours de crédit et le montant juste.');
    const have = balance ?? 0;
    out.creditDays = balance == null ? null : r2(balance / daily);
    const needKwh = Math.max(0, r2(daily * (daysLeft + a.marginDays) - have));
    const first = rows.length === 0;
    out.minimum = { kwh: needKwh, amount: needKwh > 0 ? Math.max(amountFor(cat, g, cum, needKwh, first), 0) : 0 };
    out.forecastCum = r2(cum + needKwh);
    out.forecastTranche = trancheAt(cat, cum + needKwh - 1e-9);
    const usual = this.usualKwh(site, cat, g, now);
    // Fin de mois avec un cumul déjà au-delà de la première tranche : acheter le minimum et le reste après le 1er
    if (usual && daysLeft <= a.endWindowDays && cum >= cat.limits[0] && needKwh < usual) {
      const carried = Math.max(0, have + needKwh - daily * daysLeft);
      const forecastNext = Math.max(0, daily * nextDays - carried);
      const defer = usual - needKwh, movable = Math.min(defer, Math.max(0, cat.limits[0] - forecastNext));
      const nowAll = cost(cat, g, cum, usual);
      const plan = cost(cat, g, cum, needKwh) + cost(cat, g, cum + needKwh, defer - movable) + cost(cat, g, forecastNext, movable);
      out.kind = 'defer';
      out.defer = { usualKwh: r2(usual), movableKwh: r2(movable), saving: Math.max(0, Math.round(nowAll - plan)), nextRoomKwh: r2(Math.max(0, cat.limits[0] - forecastNext)) };
      if (out.defer.saving <= 0) { out.kind = 'normal'; out.notes.push('Le mois prochain, la première tranche sera déjà utilisée par vos achats : reporter ne fait pas économiser.'); }
    } else out.kind = 'normal';
    if (cum < cat.limits[0]) {
      const room = cat.limits[0] - cum;
      out.untilTranche = { kwh: r2(room), amount: amountFor(cat, g, cum, room, first) };
    }
    if (out.creditDays != null && out.creditDays < 1 + a.marginDays) out.notes.push(`Le crédit tient environ ${out.creditDays.toLocaleString('fr-FR')} jour(s) : rechargez sans attendre.`);
    return out;
  }
  // Énergie habituelle d'une recharge : moyenne des trois dernières recharges du journal
  usualKwh(site, cat, g, now) {
    const done = [];
    for (let k = 0; k < 4 && done.length < 3; k++) {
      const d = new Date(new Date(now).getFullYear(), new Date(now).getMonth() - k, 1);
      done.unshift(...this.chain(site, ymOf(d.getTime()), cat, g).map((x) => x.kwh));
    }
    const last = done.slice(-3);
    return last.length ? last.reduce((s, x) => s + x, 0) / last.length : null;
  }

  // Simulation d'un achat (sans rien écrire) : montant → énergie, ou énergie → montant
  simulate(site, { amount, kwh }, now = Date.now()) {
    const cat = this.need(site), g = tarifs.current(), rows = this.chain(site, ymOf(now), cat, g);
    const cum = rows.length ? rows[rows.length - 1].cumAfter : 0, first = rows.length === 0;
    if (amount != null && amount !== '') {
      const a = Number(amount);
      if (!Number.isFinite(a) || a <= 0 || a > 100000000) throw httpError(400, 'Montant invalide');
      return { amount: a, ...credit(cat, g, cum, a, first), cumKwh: r2(cum) };
    }
    const k = Number(kwh);
    if (!Number.isFinite(k) || k <= 0 || k > 100000) throw httpError(400, 'Énergie invalide');
    return { kwh: k, amount: amountFor(cat, g, cum, k, first), cumKwh: r2(cum), first };
  }

  addRecharge(site, b, by, now = Date.now()) {
    this.need(site);
    const amount = Number(String(b.amount).replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) throw httpError(400, 'Montant invalide');
    const kwh = b.kwh === undefined || b.kwh === null || b.kwh === '' ? null : Number(String(b.kwh).replace(',', '.'));
    if (kwh !== null && (!Number.isFinite(kwh) || kwh <= 0 || kwh > 100000)) throw httpError(400, 'Énergie du ticket invalide');
    const at = b.at === undefined || b.at === '' ? now : Number(b.at);
    if (!Number.isFinite(at) || at > now + DAY || at < now - 400 * DAY) throw httpError(400, 'Date invalide (jusqu’à 400 jours en arrière)');
    const e = { id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, site, kind: 'recharge', at, amount: Math.round(amount), kwh, note: String(b.note || '').slice(0, 80) };
    this.entries.push(e); this.persist();
    this.logEvent('recharges', 'settings', `Recharge Woyofal enregistrée (${e.amount} FCFA)`, `site ${this.sites.name(site)}`, by);
    return e;
  }
  addReading(site, b, by, now = Date.now()) {
    this.need(site);
    const kwh = Number(String(b.kwh).replace(',', '.'));
    if (!Number.isFinite(kwh) || kwh < 0 || kwh > 100000) throw httpError(400, 'Crédit restant invalide');
    const at = b.at === undefined || b.at === '' ? now : Number(b.at);
    if (!Number.isFinite(at) || at > now + 60000 || at < now - 60 * DAY) throw httpError(400, 'Date invalide');
    const e = { id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, site, kind: 'reading', at, kwh };
    this.entries = this.entries.filter((x) => !(x.site === site && x.kind === 'reading' && now - x.at > 30 * DAY));
    this.entries.push(e); this.persist();
    this.logEvent('recharges', 'settings', 'Crédit restant du compteur noté', `site ${this.sites.name(site)}`, by);
    return e;
  }
  remove(site, id, by) {
    const i = this.entries.findIndex((e) => e.id === id && e.site === site);
    if (i < 0) throw httpError(404, 'Entrée inconnue');
    const [e] = this.entries.splice(i, 1);
    this.persist();
    this.logEvent('recharges', 'settings', e.kind === 'recharge' ? `Recharge Woyofal retirée (${e.amount} FCFA)` : 'Lecture du crédit retirée', `site ${this.sites.name(site)}`, by);
  }
  // Un site retiré emporte son journal
  forget(site) { const n = this.entries.length; this.entries = this.entries.filter((e) => e.site !== site); if (this.entries.length !== n) this.persist(); }
}

module.exports = { Recharges, credit, cost, amountFor, bands, unit, trancheAt, dailyConsumption, monthStart, nextMonth, ymOf };

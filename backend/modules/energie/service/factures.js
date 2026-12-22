'use strict';
// Factures Senelec : saisies à la main (rien n'est lu dans un PDF), comparées au compteur général sur les mêmes dates.
// Constats chiffrés par règles, sans IA : « comparaison impossible » dit sa raison (mesures sous 80 %, période pas terminée,
// rien à comparer). Le compteur de la Senelec fait foi : la plateforme n'ajuste jamais d'elle-même les prix du compteur.
const crypto = require('crypto');
const depot = require('../../../core/repository/stockage');

const MAX_PER_METER = 36, MAX_DAYS = 130, COVERAGE_MIN = 80;
const TOL = { energy: 2, peak: 5, off: 5, maxKw: 5, amount: 5 }; // % d'écart au-delà duquel « à vérifier »
const DAY = 86400000;

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const dayTs = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(dayTs(s)) && new Date(dayTs(s)).getDate() === Number(s.slice(8));
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const fr = (n, d = 0) => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

// Champs saisis : tous facultatifs sauf les dates ; vide = absent
function checkInvoice(b) {
  if (!isDay(b.from) || !isDay(b.to)) throw bad('Dates de début et de fin requises (AAAA-MM-JJ)');
  const from = dayTs(b.from), to = dayTs(b.to);
  if (to < from) throw bad('La fin de la période précède son début');
  if ((to - from) / DAY + 1 > MAX_DAYS) throw bad(`Période trop longue (${MAX_DAYS} jours au plus)`);
  const out = { from: b.from, to: b.to };
  const num = (k, lo, hi, nom, d = 2) => {
    if (b[k] === undefined || b[k] === null || b[k] === '') return;
    const n = Number(b[k]);
    if (!Number.isFinite(n) || n < lo || n > hi) throw bad(`${nom} : de ${lo} à ${hi}`);
    out[k] = round(n, d);
  };
  num('kwh', 0, 10000000, 'Énergie facturée (kWh)');
  num('peakKwh', 0, 10000000, 'Énergie en pointe (kWh)');
  num('offKwh', 0, 10000000, 'Énergie hors pointe (kWh)');
  num('maxKw', 0, 100000, 'Puissance maximale (kW)', 1);
  num('subscribedKw', 0, 100000, 'Puissance souscrite (kW)', 1);
  num('fixed', 0, 1e10, 'Prime fixe', 0);
  num('penalty', 0, 1e10, 'Pénalités de dépassement', 0);
  num('taxes', 0, 1e10, 'Autres taxes et redevances', 0);
  num('total', 0, 1e10, 'Montant total à payer', 0);
  if (out.peakKwh != null && out.kwh != null && out.peakKwh > out.kwh * 1.001) throw bad("L'énergie en pointe dépasse l'énergie facturée");
  if (out.offKwh != null && out.kwh != null && out.offKwh > out.kwh * 1.001) throw bad("L'énergie hors pointe dépasse l'énergie facturée");
  if (!['kwh', 'peakKwh', 'offKwh', 'maxKw', 'total'].some((k) => out[k] != null)) throw bad("Saisissez au moins l'énergie, la puissance maximale ou le montant de la facture");
  return out;
}

// Un écart relatif du compteur face à la facture (en %), signé : positif = le compteur a mesuré plus
const gap = (billed, measured) => (billed > 0 && measured != null ? round(((measured - billed) / billed) * 100, 1) : null);

// Constats d'une facture face au compteur : { verdict: ok|check|impossible, coverage, lines, notes }
// `measured` = meters.period(...) ; `contract` = abonnement du compteur ; `tracked` = kWh des équipements suivis ou null
function compare(inv, measured, contract, tracked, currency, now = Date.now()) {
  const notes = [], lines = [];
  const toTs = dayTs(inv.to) + DAY;
  const out = (verdict, why) => ({ verdict, coverage: measured.coverage, lines, notes: why ? [why, ...notes] : notes });
  if (toTs > now) return out('impossible', "Période pas terminée : la comparaison se fait une fois la dernière journée écoulée.");
  if (measured.coverage < COVERAGE_MIN) return out('impossible', `Mesures sur ${measured.coverage} % de la période seulement (${COVERAGE_MIN} % requis) : les totaux du compteur seraient sous-estimés.`);
  if (!(measured.kwh > 0)) return out('impossible', 'Aucune énergie mesurée par le compteur sur cette période.');
  const add = (key, label, billed, mes, unit, tol, d = 0) => {
    if (billed == null || mes == null) return;
    const g = gap(billed, mes);
    lines.push({ key, label, billed: round(billed, d), measured: round(mes, d), unit, diffPct: g, level: g == null ? null : Math.abs(g) <= tol ? 'ok' : 'check' });
  };
  add('energy', 'Énergie', inv.kwh, measured.kwh, 'kWh', TOL.energy);
  add('peak', 'Énergie en pointe', inv.peakKwh, measured.peakKwh, 'kWh', TOL.peak);
  add('off', 'Énergie hors pointe', inv.offKwh, measured.offKwh, 'kWh', TOL.off);
  add('maxKw', 'Puissance maximale', inv.maxKw, measured.maxKw, 'kW', TOL.maxKw, 1);
  // Montant : hors taxes et pénalités saisies, face à l'estimation faite avec les prix du compteur (énergie et prime fixe)
  if (inv.total != null) {
    const base = inv.total - (inv.taxes || 0) - (inv.penalty || 0);
    if (measured.cost == null) notes.push("Montant non comparé : les prix de la pointe et du hors pointe ne sont pas renseignés dans l'abonnement du compteur.");
    else {
      add('amount', `Montant hors taxes et pénalités (${currency})`, base, measured.cost, currency, TOL.amount);
      if (inv.taxes == null) notes.push('Autres taxes et redevances non saisies : le montant total est comparé tel quel, un écart est attendu.');
      const kwhRef = inv.kwh ?? measured.kwh;
      if (kwhRef > 0 && measured.kwh > 0) notes.push(`Prix moyen facturé : ${fr(base / kwhRef, 1)} ${currency}/kWh ; prix moyen estimé avec vos prix : ${fr(measured.cost / measured.kwh, 1)} ${currency}/kWh. Ajustez les prix de l'abonnement du compteur si l'écart persiste d'une facture à l'autre.`);
    }
  }
  if (inv.subscribedKw != null && contract.subscribedKw && Math.abs(inv.subscribedKw - contract.subscribedKw) > 0.05) {
    notes.push(`La facture indique ${fr(inv.subscribedKw, 1)} kW souscrits, le compteur est réglé sur ${fr(contract.subscribedKw, 1)} kW : corrigez l'abonnement du compteur.`);
  }
  if (inv.penalty > 0) notes.push(`Pénalités de dépassement facturées : ${fr(inv.penalty)} ${currency}${measured.exceed != null ? `. Le compteur a vu ${measured.exceed} tranche${measured.exceed > 1 ? 's' : ''} de 10 min au-dessus de la puissance souscrite.` : '.'}`);
  if (tracked != null) {
    const free = Math.max(0, measured.kwh - tracked);
    notes.push(`Les équipements suivis expliquent ${fr(tracked, 0)} kWh sur ${fr(measured.kwh, 0)} kWh mesurés par le compteur : ${fr(free, 0)} kWh (${Math.round((free / measured.kwh) * 100)} %) ne sont pas suivis.`);
  }
  if (!lines.length) return out('impossible', "Rien à comparer : la facture ne porte ni énergie, ni puissance, ni montant comparable.");
  const en = lines.find((l) => l.key === 'energy');
  if (en && en.level === 'ok') notes.unshift(`Énergie cohérente : le compteur général a mesuré ${fr(measured.kwh, 0)} kWh, la facture en indique ${fr(inv.kwh, 0)} (écart de ${en.diffPct > 0 ? '+' : ''}${fr(en.diffPct, 1)} %). Le compteur de la Senelec fait foi.`);
  else if (en) notes.unshift(`Écart d'énergie de ${en.diffPct > 0 ? '+' : ''}${fr(en.diffPct, 1)} % : le compteur général a mesuré ${fr(Math.abs(measured.kwh - inv.kwh), 0)} kWh de ${en.diffPct > 0 ? 'plus' : 'moins'} que la facture. Causes possibles : capteurs de courant mal placés ou mal réglés, charges branchées avant le compteur Senelec ou après le Pro 3EM, période de lecture différente (index de la Senelec lu à une autre date).`);
  return { verdict: lines.some((l) => l.level === 'check') ? 'check' : 'ok', coverage: measured.coverage, lines, notes };
}

class Invoices {
  constructor({ file, meters, tracked = () => null, now = Date.now }) {
    Object.assign(this, { file, meters, tracked, now });
    this.items = [];
    try { const s = JSON.parse(depot.lire(this.file, 'utf8')); this.items = Array.isArray(s.invoices) ? s.invoices : []; } catch { /* premier démarrage */ }
  }
  persist() { try { depot.ecrire(this.file, JSON.stringify({ invoices: this.items })); } catch { /* disque plein ou lecture seule */ } }
  forgetMeter(meter) { const n = this.items.length; this.items = this.items.filter((x) => x.meter !== meter); if (this.items.length !== n) this.persist(); }
  add(meter, body, by) {
    const inv = { id: crypto.randomBytes(6).toString('hex'), meter, ...checkInvoice(body || {}), addedAt: this.now(), addedBy: by ? String(by).slice(0, 80) : '' };
    this.items.push(inv);
    const mine = this.items.filter((x) => x.meter === meter).sort((a, b) => a.addedAt - b.addedAt);
    for (const old of mine.slice(0, Math.max(0, mine.length - MAX_PER_METER))) this.items = this.items.filter((x) => x.id !== old.id);
    this.persist();
    return inv;
  }
  remove(meter, id) {
    const n = this.items.length;
    this.items = this.items.filter((x) => !(x.meter === meter && x.id === id));
    if (this.items.length === n) { const e = new Error('Facture inconnue'); e.status = 404; throw e; }
    this.persist();
  }
  // Factures d'un compteur, les plus récentes d'abord, chacune avec sa comparaison
  list(meter, now = this.now()) {
    const m = this.meters.get(meter), contract = this.meters.contract(m), currency = this.meters.currency();
    return this.items.filter((x) => x.meter === meter).sort((a, b) => (a.to < b.to ? 1 : a.to > b.to ? -1 : b.addedAt - a.addedAt)).map((x) => {
      const from = dayTs(x.from), to = dayTs(x.to) + DAY;
      const measured = this.meters.period(m, from, to, now);
      const { meter: _m, addedBy: _a, ...inv } = x;
      return { ...inv, cmp: compare(x, measured, contract, this.tracked(meter, from, to, now), currency, now) };
    });
  }
}

exports.Invoices = Invoices; exports.checkInvoice = checkInvoice; exports.compare = compare; exports.TOL = TOL; exports.COVERAGE_MIN = COVERAGE_MIN;

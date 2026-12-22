// Abonnements Senelec : prix du kWh retenu pour un site d'après son type d'abonnement.
// Grille du 1er janvier 2026 (décision CRSE n° 2025-140 du 26 décembre 2025, document officiel lu le 17 déc. 2026).
// La grille est une donnée : celle fournie avec la plateforme (BUILTIN) peut être remplacée par un administrateur
// (config.tariffGrid), et elle vaut alors pour tous les sites de la passerelle qui n'ont pas saisi leurs propres prix.
'use strict';

const httpError = (status, message) => Object.assign(new Error(message), { status });
const tranches = (code, name, prices, limits, vat) => ({ code, name, kind: 'tranches', prices, limits, vat });
const horaire = (code, name, off, peak, fixedPerKw) => ({ code, name, kind: 'pointe', off, peak, fixedPerKw });

// Prélèvements du prépaiement (Woyofal) : montants repris de Senpages et recoupés avec les seuils en FCFA publiés par 7infos
// (150 kWh x 91,17 x 1,025 + 429 = 14 446 FCFA) ; aucun document officiel ne les donne, d'où « à confirmer sur un ticket ».
const BUILTIN = {
  version: 1,
  since: '2026-01-01',
  source: 'Décision CRSE n° 2025-140 du 26 décembre 2025',
  categories: [
    tranches('DPP', 'Domestique petite puissance', [82, 136.49, 159.36], [150, 250], 18),
    tranches('DMP', 'Domestique moyenne puissance', [111.23, 143.54, 158.46], [50, 300], 18),
    tranches('PPP', 'Professionnel petite puissance', [147.43, 189.84, 208.63], [50, 500], 0),
    tranches('PMP', 'Professionnel moyenne puissance', [165.01, 191.01, 210.81], [100, 500], 0),
    horaire('DGP', 'Domestique grande puissance', 118.37, 170.53, 956.13),
    horaire('PGP', 'Professionnel grande puissance', 140.74, 232.23, 2868.39),
    horaire('TCU', 'Moyenne tension, courte utilisation', 155.5, 248.28, 961.76),
    horaire('TG', 'Moyenne tension, tarif général', 111.91, 184.65, 4093.6),
    horaire('TLU', 'Moyenne tension, longue utilisation', 91.93, 151.72, 9880.54)
  ],
  woyofal: { redevance: 429, communalTaxPct: 2.5, stampFrom: 100000, minRecharge: 1000, thirdAtSecond: true },
  advice: { marginDays: 2, averageDays: 14, endWindowDays: 7, lowDays: 7, lowKwh: 20 }
};

let grid = BUILTIN;
const catalog = () => grid.categories;
const entry = (code) => catalog().find((c) => c.code === code) || null;
const builtinEntry = (code) => BUILTIN.categories.find((c) => c.code === code) || null;

const num = (v, name, min, max) => {
  const n = Number(String(v).replace(',', '.'));
  if (v === '' || v === null || v === undefined || !Number.isFinite(n) || n < min || n > max) throw httpError(400, `${name} invalide (${min} à ${max})`);
  return n;
};

// Grille saisie dans le back-office : tout est relu, borné et recopié (rien d'autre n'est gardé)
function checkGrid(body) {
  if (!body || !Array.isArray(body.categories) || !body.categories.length || body.categories.length > 30) throw httpError(400, 'Grille invalide : au moins une catégorie');
  const seen = new Set();
  const categories = body.categories.map((c) => {
    const code = String(c?.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2,8}$/.test(code) || seen.has(code)) throw httpError(400, 'Code de catégorie invalide ou en double (2 à 8 lettres ou chiffres)');
    seen.add(code);
    const name = String(c.name || '').trim().slice(0, 80);
    if (!name) throw httpError(400, `Nom requis pour la catégorie ${code}`);
    if (c.kind === 'pointe') {
      return horaire(code, name, num(c.off, `Prix hors pointe de ${code}`, 0, 10000), num(c.peak, `Prix de pointe de ${code}`, 0, 100000), num(c.fixedPerKw, `Prime fixe de ${code}`, 0, 1000000));
    }
    if (c.kind !== 'tranches') throw httpError(400, `Type de catégorie inconnu pour ${code}`);
    const prices = [0, 1, 2].map((i) => num(c.prices?.[i], `Prix de la tranche ${i + 1} de ${code}`, 0, 10000));
    const limits = [0, 1].map((i) => num(c.limits?.[i], `Seuil ${i + 1} de ${code}`, 1, 1000000));
    if (limits[1] <= limits[0]) throw httpError(400, `Les seuils de ${code} doivent augmenter`);
    return tranches(code, name, prices, limits, num(c.vat, `TVA de ${code}`, 0, 100));
  });
  const w = body.woyofal || {}, a = body.advice || {};
  return {
    version: BUILTIN.version, custom: true, baseVersion: BUILTIN.version, updatedAt: Date.now(),
    since: String(body.since || '').slice(0, 10), source: String(body.source || '').trim().slice(0, 160),
    categories,
    woyofal: {
      redevance: num(w.redevance, 'Redevance', 0, 100000), communalTaxPct: num(w.communalTaxPct, 'Taxe communale', 0, 100),
      stampFrom: num(w.stampFrom, 'Seuil du droit de timbre', 0, 100000000), minRecharge: num(w.minRecharge, 'Recharge minimale', 0, 1000000),
      thirdAtSecond: w.thirdAtSecond !== false
    },
    advice: {
      marginDays: num(a.marginDays, 'Marge de sécurité', 0, 30), averageDays: Math.round(num(a.averageDays, 'Jours de moyenne', 3, 60)),
      endWindowDays: Math.round(num(a.endWindowDays, 'Fenêtre de fin de mois', 0, 28)),
      lowDays: num(a.lowDays ?? BUILTIN.advice.lowDays, 'Alerte de crédit bas (jours)', 0, 60), lowKwh: num(a.lowKwh ?? BUILTIN.advice.lowKwh, 'Alerte de crédit bas (kWh)', 0, 100000)
    }
  };
}
// Grille en service : la saisie de l'administrateur si elle est valide, sinon celle fournie avec la plateforme
function setGrid(saved) {
  if (!saved) { grid = BUILTIN; return grid; }
  try { grid = checkGrid(saved); grid.updatedAt = saved.updatedAt || grid.updatedAt; grid.baseVersion = saved.baseVersion ?? BUILTIN.version; } catch { grid = BUILTIN; }
  return grid;
}
const current = () => grid;
const isCustom = () => grid !== BUILTIN;
const outdated = () => isCustom() && (grid.baseVersion ?? 0) < BUILTIN.version;
const builtin = () => BUILTIN;

function number(v, fallback, max, message) {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > max) throw httpError(400, message);
  return n;
}

// Abonnement choisi dans le back-office ; null = prix unique saisi à la main.
// Les prix et la TVA ne sont gardés dans l'abonnement (custom) que s'ils diffèrent de la grille : sinon l'abonnement suit la grille.
function checkPlan(body) {
  if (!body || !body.code) return null;
  const c = entry(String(body.code));
  if (!c) throw httpError(400, 'Type d’abonnement inconnu');
  const price = (v, fallback) => number(v, fallback, 10000, 'Prix du kWh invalide');
  if (c.kind === 'pointe') return { code: c.code, off: price(body.off, c.off), peak: price(body.peak, c.peak) };
  const meter = body.meter === 'woyofal' ? 'woyofal' : 'facture';
  const prices = c.prices.map((p, i) => price(body.prices?.[i], p));
  if (meter === 'woyofal') prices[2] = prices[1]; // Woyofal : pas de troisième tranche
  const tranche = number(body.tranche, 1, 3, 'Tranche invalide (1 à 3)');
  if (![1, 2, 3].includes(tranche)) throw httpError(400, 'Tranche invalide (1 à 3)');
  const vat = meter === 'woyofal' ? 0 : number(body.vat, c.vat, 100, 'TVA invalide (0 à 100 %)');
  const base = meter === 'woyofal' ? [c.prices[0], c.prices[1], c.prices[1]] : c.prices;
  const custom = prices.some((p, i) => p !== base[i]) || (meter !== 'woyofal' && vat !== c.vat);
  return { code: c.code, meter, prices, tranche, vat, custom };
}

const trancheOf = (kwh, limits) => (kwh > limits[1] ? 3 : kwh > limits[0] ? 2 : 1);

// Abonnement enregistré avant l'existence de la grille modifiable : suit la grille s'il avait les prix d'origine
function followsGrid(plan) {
  if (plan.custom !== undefined) return !plan.custom;
  const b = builtinEntry(plan.code);
  if (!b || b.kind !== 'tranches' || !Array.isArray(plan.prices)) return true;
  const base = plan.meter === 'woyofal' ? [b.prices[0], b.prices[1], b.prices[1]] : b.prices;
  return plan.prices.every((p, i) => p === base[i]) && (plan.meter === 'woyofal' || plan.vat === b.vat);
}

// monthKwh, prevKwh : consommation du compteur général (mois en cours, mois précédent complet) ; peakShare : part mesurée
// en heures de pointe. Sans mesure : la tranche indiquée, et le prix hors pointe (estimation prudente).
function effective(plan, { monthKwh = null, prevKwh = null, peakShare = null } = {}) {
  const c = entry(plan?.code);
  if (!c) return null;
  const round = (x) => Math.round(x * 100) / 100;
  if (c.kind === 'pointe') {
    const own = plan.off != null && (plan.off !== builtinEntry(c.code)?.off || plan.peak !== builtinEntry(c.code)?.peak);
    const off = own ? plan.off : c.off, peak = own ? plan.peak : c.peak;
    const share = peakShare == null ? null : Math.min(1, Math.max(0, peakShare));
    return { price: round(off + (peak - off) * (share || 0)), share };
  }
  const follow = followsGrid(plan);
  const prices = follow ? (plan.meter === 'woyofal' ? [c.prices[0], c.prices[1], c.prices[1]] : c.prices) : plan.prices;
  const vat = follow ? (plan.meter === 'woyofal' ? 0 : c.vat) : plan.vat;
  const base = prevKwh == null ? plan.tranche : trancheOf(prevKwh, c.limits);
  const tranche = Math.max(base, monthKwh == null ? 1 : trancheOf(monthKwh, c.limits));
  return { price: round(prices[tranche - 1] * (tranche === 3 ? 1 + vat / 100 : 1)), tranche, measured: prevKwh != null || tranche > plan.tranche };
}

// « Domestique petite puissance, tranche 2 » : pour le bilan et le journal
function describe(plan, result) {
  const c = entry(plan?.code);
  if (!c) return '';
  if (c.kind === 'tranches') return `${c.name}, tranche ${result.tranche}`;
  return `${c.name}, ${result.share == null ? 'prix hors pointe' : `${Math.round(result.share * 100)} % en heures de pointe`}`;
}

module.exports = {
  get CATALOG() { return catalog(); }, catalog, checkPlan, checkGrid, setGrid, current, builtin, isCustom, outdated, effective, describe, entry
};

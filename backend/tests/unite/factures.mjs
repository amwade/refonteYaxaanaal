// Factures Senelec : validation, comparaison au compteur général, refus de conclure, stockage (sans réseau)
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
const require = createRequire(import.meta.url);
const F = require('../../modules/energie/service/factures');
let ok = 0, ko = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d ?? ''); } };
const refuse = (b) => { try { F.checkInvoice(b); return null; } catch (e) { return e.status === 400 ? e.message : `statut ${e.status}`; } };

check('dates absentes refusées', /Dates/.test(refuse({ kwh: 10 })));
check('30 février refusé', /Dates/.test(refuse({ from: '2026-02-30', to: '2026-03-10', kwh: 1 })));
check('fin avant début refusée', /précède/.test(refuse({ from: '2026-03-10', to: '2026-03-01', kwh: 1 })));
check('période de plus de 130 jours refusée', /trop longue/.test(refuse({ from: '2026-01-01', to: '2026-06-30', kwh: 1 })));
check('facture sans aucun chiffre refusée', /au moins/.test(refuse({ from: '2026-03-01', to: '2026-03-31' })));
check('énergie négative refusée', Boolean(refuse({ from: '2026-03-01', to: '2026-03-31', kwh: -5 })));
check('pointe au-dessus du total refusée', /pointe/.test(refuse({ from: '2026-03-01', to: '2026-03-31', kwh: 100, peakKwh: 200 })));
const v = F.checkInvoice({ from: '2026-03-01', to: '2026-03-31', kwh: '1234,5'.replace(',', '.'), maxKw: '', total: 150000.4 });
check('champs vides absents, montants arrondis', v.kwh === 1234.5 && !('maxKw' in v) && v.total === 150000, JSON.stringify(v));

const mes = (o = {}) => ({ kwh: 1000, peakKwh: 200, offKwh: 800, maxKw: 40, exceed: 0, cost: 100000, coverage: 100, ...o });
const contract = { subscribedKw: 50 };
const NOW = Date.UTC(2026, 3, 15);
const inv = (o = {}) => ({ from: '2026-03-01', to: '2026-03-31', kwh: 1010, ...o });
let c = F.compare(inv(), mes(), contract, null, 'FCFA', NOW);
check('1 % d\'écart : cohérent', c.verdict === 'ok' && c.lines[0].diffPct === -1 && /cohérente/.test(c.notes[0]), JSON.stringify(c));
c = F.compare(inv({ kwh: 900 }), mes(), contract, null, 'FCFA', NOW);
check('11 % d\'écart : à vérifier', c.verdict === 'check' && /Causes possibles/.test(c.notes[0]), JSON.stringify(c));
c = F.compare(inv(), mes({ coverage: 60 }), contract, null, 'FCFA', NOW);
check('mesures sous 80 % : impossible, avec la raison', c.verdict === 'impossible' && /60 %/.test(c.notes[0]) && c.lines.length === 0);
c = F.compare(inv({ to: '2026-04-20' }), mes(), contract, null, 'FCFA', NOW);
check('période pas terminée : impossible', c.verdict === 'impossible' && /pas terminée/.test(c.notes[0]));
c = F.compare(inv(), mes({ kwh: 0 }), contract, null, 'FCFA', NOW);
check('aucune mesure : impossible', c.verdict === 'impossible');
c = F.compare({ from: '2026-03-01', to: '2026-03-31', note: 1 }, mes(), contract, null, 'FCFA', NOW);
check('rien de comparable : impossible', c.verdict === 'impossible' && /Rien à comparer/.test(c.notes[0]));
c = F.compare(inv({ total: 120000, taxes: 15000, penalty: 5000 }), mes(), contract, null, 'FCFA', NOW);
check('montant : taxes et pénalités retirées, prix moyens dits', c.lines.find((l) => l.key === 'amount').billed === 100000 && c.notes.some((n) => /Prix moyen facturé/.test(n)), JSON.stringify(c.lines));
c = F.compare(inv({ total: 120000 }), mes({ cost: null }), contract, null, 'FCFA', NOW);
check('prix absents : montant non comparé et dit', !c.lines.some((l) => l.key === 'amount') && c.notes.some((n) => /non comparé/.test(n)));
c = F.compare(inv({ subscribedKw: 60 }), mes(), contract, null, 'FCFA', NOW);
check('puissance souscrite différente signalée', c.notes.some((n) => /60,0 kW souscrits/.test(n)));
c = F.compare(inv({ penalty: 8000 }), mes({ exceed: 3 }), contract, null, 'FCFA', NOW);
check('pénalités : tranches de dépassement citées', c.notes.some((n) => /3 tranches/.test(n)));
c = F.compare(inv(), mes(), contract, 700, 'FCFA', NOW);
check('énergie non suivie en kWh et %', c.notes.some((n) => /300 kWh \(30 %\)/.test(n)), JSON.stringify(c.notes));
c = F.compare(inv({ peakKwh: 150 }), mes(), contract, null, 'FCFA', NOW);
check('pointe 25 % d\'écart : à vérifier', c.verdict === 'check' && c.lines.find((l) => l.key === 'peak').level === 'check');

// ----- stockage -----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factures-'));
const file = path.join(dir, 'factures.json');
const meters = { get: () => ({}), contract: () => contract, currency: () => 'FCFA', period: () => mes() };
let t = NOW;
const make = () => new F.Invoices({ file, meters, tracked: () => null, now: () => t });
let s = make();
const a = s.add('m1', { from: '2026-02-01', to: '2026-02-28', kwh: 1000 }, 'Ana · poste');
s.add('m1', { from: '2026-03-01', to: '2026-03-31', kwh: 1000 });
s.add('m2', { from: '2026-03-01', to: '2026-03-31', kwh: 5 });
const l = s.list('m1');
check('liste : récentes d\'abord, comparées, sans auteur ni compteur', l.length === 2 && l[0].to === '2026-03-31' && l[0].cmp && !('addedBy' in l[0]) && !('meter' in l[0]));
check('rechargement depuis le fichier', make().list('m1').length === 2);
for (let i = 0; i < 40; i++) { t += 1000; s.add('m1', { from: '2025-01-01', to: '2025-01-31', kwh: i + 1 }); }
check('36 factures au plus par compteur, autre compteur intact', s.items.filter((x) => x.meter === 'm1').length === 36 && s.list('m2').length === 1);
let e = null; try { s.remove('m1', 'inconnue'); } catch (x) { e = x; }
check('retrait d\'une facture inconnue : 404', e && e.status === 404);
s.remove('m2', s.list('m2')[0].id);
check('retrait', s.list('m2').length === 0);
s.forgetMeter('m1');
check('retrait du compteur : factures oubliées', make().items.length === 0);
console.log(`\n${ok} réussis, ${ko} échecs`);
process.exit(ko ? 1 : 0);

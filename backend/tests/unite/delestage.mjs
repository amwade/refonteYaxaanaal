// Délestage : seuils, maintien, priorités, simulation, garde-fous. Sans réseau.
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
const require = createRequire(import.meta.url);
const D = require('../../modules/energie/service/delestage');
let ok = 0, ko = 0;
const check = (n, c, d = '') => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d); } };

// ----- réglages -----
check('réglages : valeurs de départ en simulation', D.settings(null).mode === 'sim' && D.settings(null).startPct === 95 && D.settings(null).backPct === 80 && D.settings(null).holdMin === 2 && D.settings(null).pauseSec === 60);
const bad = (b) => { try { D.checkSettings(b); } catch (e) { return e.status; } return 0; };
check('réglages : mode inconnu 400', bad({ mode: 'auto' }) === 400);
check('réglages : seuil hors bornes 400', bad({ startPct: 120 }) === 400 && bad({ holdMin: 0 }) === 400 && bad({ pauseSec: 5 }) === 400);
check('réglages : retour au-dessus de la coupure 400', bad({ backPct: 96 }) === 400 && bad({ startPct: 70, backPct: 70 }) === 400);
check('réglages : champ étranger ignoré', !('x' in D.checkSettings({ x: 1 })));
check('priorité : 1 à 3 seulement', D.priorityOf({ shed: { priority: 2 } }) === 2 && D.priorityOf({ shed: { priority: 4 } }) === null && D.priorityOf({}) === null);
check('équipement : priorité invalide 400', (() => { try { D.checkShed({ priority: 9 }); } catch (e) { return e.status === 400; } })());
check('équipement : null retire', D.checkShed(null) === null && D.checkShed({ priority: 1 }).priority === 1);

// ----- moteur -----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-'));
const t0 = Date.UTC(2026, 11, 21, 10, 0, 0);
let kwNow = 100, meterOnline = true;
const dev = (id, pr, w) => [id, { cfg: { id, name: `Équipement ${id}`, shed: pr ? { priority: pr } : undefined, onThresholdW: 3 }, online: true, status: { output: true, apower: w } }];
const devices = new Map([dev('c1', 2, 1400), dev('e1', 1, 2100), dev('l1', 3, 300), dev('x', null, 900)]);
const cmds = [], events = [], sent = [];
const mcfg = { id: 'cg', name: 'Compteur', shed: { mode: 'on' } };
const meters = {
  list: () => [mcfg], cfg: () => mcfg, get: () => ({ cfg: mcfg }), contract: () => ({ subscribedKw: 100 }),
  recentKw: () => (meterOnline ? kwNow : null)
};
const sites = { of: () => 'principal' };
const mk = (file = 'd.json') => new D.Shedder({ file: path.join(dir, file), devices: () => devices, meters, sites, hasRelay: () => true,
  switchDevice: async (d, on, label, origin) => { cmds.push([d.cfg.id, on, origin]); d.status.output = on; d.status.apower = on ? d.status.apower : 0; },
  logEvent: (...a) => events.push(a), notify: (m) => sent.push(m) });
const S = mk();
const at = (min, sec = 0) => t0 + min * 60000 + sec * 1000;
await S.tick(at(0)); await S.tick(at(1));
check('actif : 100 % depuis 1 min, rien (maintien de 2 min)', cmds.length === 0);
await S.tick(at(2));
check('actif : maintien atteint, un seul équipement coupé, de priorité 1', cmds.length === 1 && cmds[0][0] === 'e1' && cmds[0][1] === false && cmds[0][2] === 'shed', JSON.stringify(cmds));
check('actif : un message envoyé sans adresse IP, module énergie', sent.length === 1 && sent[0].module === 'energie' && !/\d+\.\d+\.\d+\.\d+/.test(JSON.stringify(sent)));
check('actif : journal « shed »', events.some((e) => e[1] === 'shed' && e[0] === 'e1'));
await S.tick(at(2, 20));
check('actif : pause de 60 s respectée', cmds.length === 1);
kwNow = 98;
await S.tick(at(3, 5)); await S.tick(at(5, 10));
check('actif : toujours trop haut, deuxième coupure (priorité 2), jamais un équipement non désigné', cmds.length === 2 && cmds[1][0] === 'c1' && !cmds.some((c) => c[0] === 'x'), JSON.stringify(cmds));
// retour : sous 80 % pendant le maintien, le dernier coupé revient d'abord
kwNow = 70;
await S.tick(at(6)); await S.tick(at(8, 10));
check('actif : puissance redescendue, le dernier coupé est rallumé', cmds.length === 3 && cmds[2][0] === 'c1' && cmds[2][1] === true, JSON.stringify(cmds));
check('actif : second message pour le rallumage', sent.length === 3);
// un retour qui dépasserait le seuil est refusé : 90 kW + 2,1 kW = 92,1 < 95 donc permis ; à 94 kW non
kwNow = 79;
await S.tick(at(9, 30)); await S.tick(at(12));
check('actif : rallumage de e1 (79 + 2,1 kW < 95 %)', cmds.length === 4 && cmds[3][0] === 'e1' && cmds[3][1] === true, JSON.stringify(cmds));
check('actif : plus rien de coupé', S.activeCount('cg') === 0);

// mesure absente : jamais de décision
kwNow = 100; meterOnline = false;
const n0 = cmds.length;
await S.tick(at(20)); await S.tick(at(30));
check('mesure absente : aucune commande', cmds.length === n0);
meterOnline = true;
await S.tick(at(31)); await S.tick(at(32, 5));
check('mesure revenue : le maintien repart de zéro (pas de coupure immédiate)', cmds.length === n0, JSON.stringify(cmds.slice(n0)));
await S.tick(at(33, 10));
check('mesure revenue : coupure après le maintien', cmds.length === n0 + 1);

// garde-fous : 3 coupures par heure au plus
const S2 = mk('d2.json'); devices.forEach((d, id) => { d.status.output = true; d.status.apower = id === 'x' ? 900 : d.status.apower || 500; });
cmds.length = 0; mcfg.shed = { mode: 'on', pauseSec: 15, holdMin: 1 };
for (let i = 0; i < 12; i++) await S2.tick(at(100 + i));
check('garde-fou : 3 coupures par heure au plus', cmds.filter((c) => !c[1]).length === 3, JSON.stringify(cmds));

// 60 min coupé : rallumage forcé
const S3 = mk('d3.json'); cmds.length = 0; devices.forEach((d) => { d.status.output = true; d.status.apower = 800; });
mcfg.shed = { mode: 'on' };
await S3.tick(at(200)); await S3.tick(at(202));
const cut1 = cmds.length;
kwNow = 90;
await S3.tick(at(262, 30));
check('60 min : rallumage forcé même sans retour de la puissance', cmds.length === cut1 + 1 && cmds[cut1][1] === true, JSON.stringify(cmds));

// rallumage à la main respecté
const S4 = mk('d4.json'); cmds.length = 0; devices.forEach((d) => { d.status.output = true; d.status.apower = 800; });
kwNow = 100; mcfg.shed = { mode: 'on' };
await S4.tick(at(300)); await S4.tick(at(302));
const shed1 = [...Object.keys(S4.state.shed)][0];
devices.get(shed1).status.output = true; devices.get(shed1).status.apower = 800; // quelqu'un le rallume
await S4.tick(at(303, 30));
check('à la main : rallumage reconnu, plus compté comme coupé', S4.activeCount('cg') === 0 && S4.state.manual[shed1] > at(303));
const before = cmds.length;
await S4.tick(at(306)); await S4.tick(at(308));
check('à la main : l\'équipement n\'est pas recoupé avant 30 min', !cmds.slice(before).some((c) => c[0] === shed1 && !c[1]), JSON.stringify(cmds.slice(before)));

// simulation : aucune commande, décisions notées, puissance virtuelle retirée
const S5 = mk('d5.json'); cmds.length = 0; sent.length = 0; events.length = 0;
devices.forEach((d) => { d.status.output = true; d.status.apower = 800; }); kwNow = 100; mcfg.shed = { mode: 'sim' };
await S5.tick(at(400)); await S5.tick(at(402));
check('simulation : aucune commande, aucun message', cmds.length === 0 && sent.length === 0);
check('simulation : décision notée et journal « Simulation »', S5.view('cg').decisions.length === 1 && S5.view('cg').decisions[0].sim === true && events.some((e) => /Simulation/.test(e[2])));
check('simulation : l\'équipement reste allumé', [...devices.values()].every((d) => d.status.output));
// 100 kW avec 0,8 kW virtuel retiré : encore trop haut, une seconde coupure simulée ; jamais plus de 3 par heure
for (let i = 0; i < 20; i++) await S5.tick(at(404 + i));
check('simulation : 3 coupures simulées au plus par heure', S5.view('cg').decisions.filter((d) => d.kind === 'cut').length <= 3);
// désactivé
mcfg.shed = { mode: 'off' };
await S5.tick(at(500));
check('désactivé : rien ne bouge', cmds.length === 0);

// passage de actif à simulation : rallume ce qui était coupé
const S6 = mk('d6.json'); cmds.length = 0;
devices.forEach((d) => { d.status.output = true; d.status.apower = 800; }); kwNow = 100; mcfg.shed = { mode: 'on' };
await S6.tick(at(600)); await S6.tick(at(602));
check('actif : un équipement coupé', S6.activeCount('cg') === 1);
await S6.setSettings('cg', { mode: 'sim' }, 'essai');
check('actif → simulation : l\'équipement coupé est rallumé', S6.activeCount('cg') === 0 && cmds.at(-1)[1] === true && [...devices.values()].every((d) => d.status.output));

// état gardé sur disque : une passerelle relancée sait ce qu'elle a coupé
mcfg.shed = { mode: 'on' }; cmds.length = 0;
devices.forEach((d) => { d.status.output = true; d.status.apower = 800; }); kwNow = 100;
const S7 = mk('d7.json'); await S7.tick(at(700)); await S7.tick(at(702));
check('relance : coupures relues au démarrage', mk('d7.json').activeCount('cg') === 1);

check('vue : seuils en kW, équipements triés par priorité', (() => { const v = S7.view('cg'); return v.startKw === 95 && v.backKw === 80 && v.items.map((i) => i.priority).join('') === '123'; })());
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

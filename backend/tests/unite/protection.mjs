// Protection contre les arrêts (sans réseau) : plannings, arrêts copiés dans le module, délestage, console centrale, commande automatique
import { createRequire } from 'module';
import os from 'os'; import path from 'path';
const require = createRequire(import.meta.url);
const { PlanningEngine } = require('../../modules/energie/service/plannings'), { ModuleOffs } = require('../../modules/energie/service/arrets-module');
const { Shedder } = require('../../modules/energie/service/delestage');
let ok = 0, ko = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d ?? ''); } };

const semaine = Array.from({ length: 7 }, () => [['08:00', '18:00']]);
const libre = { cfg: { id: 'a', name: 'Lampe', host: 'h1', copyOffs: true, autoOffAt: '22:00', planning: { mode: 'custom', week: semaine, on: true, holidays: 'normal' } }, online: true, status: { output: true, apower: 90 }, sys: { utcOffset: 0 } };
const garde = { ...libre, cfg: { ...libre.cfg, id: 'b', name: 'Réfrigérateur', host: 'h2', guard: { allow: [] }, shed: { priority: 1 } } };
libre.cfg.shed = { priority: 1 };
const devices = new Map([['a', libre], ['b', garde]]), jour = { day: () => ({ ranges: [], holiday: null }) }, faux = path.join(os.tmpdir(), 'yax-absent', 'x.json');
const P = new PlanningEngine({ calendar: jour, devices: () => devices, hasRelay: () => true, command: async () => {}, file: faux }), t0 = new Date(2026, 0, 5).getTime();
const act = (d) => P.actions(d.cfg, t0, t0 + 86400000 - 1);
check('planning : allumages gardés, aucun arrêt pour un équipement protégé', act(libre).filter((a) => !a.on).length === 2 && act(garde).length === 1 && act(garde)[0].on);
const M = new ModuleOffs({ devices: () => devices, plannings: P, hasRelay: () => true, save: () => {} });
check('aucun arrêt copié dans le module', M.wanted(libre, t0).length > 0 && M.wanted(garde, t0).length === 0);
const D = new Shedder({ file: faux, devices: () => devices, meters: {}, sites: { of: () => 'principal' }, hasRelay: () => true, switchDevice: async () => {} });
check('délestage : jamais candidat', D.candidates({ cfg: {} }).map((x) => x.dev.cfg.id).join() === 'a');

const envoyes = [], journal = [], app = { devices, config: { devices: [libre.cfg, garde.cfg] }, saveConfig() {}, logEvent: (...a) => journal.push(a), hasRelay: () => true, pollDevice: async () => {}, round: (x) => x, moduleOffs: { kick: () => {} },
  auth: { accounts: [{ username: 'moi' }, { username: 'support', support: true }] } };
for (const f of ['../../modules/energie/service/protection', '../../modules/alertes/service/scenarios-moteur', '../../modules/sites/service/liaison-sites']) require(f).fonctions(app);
for (const d of devices.values()) d.client = { setSwitch: async (n, on) => envoyes.push([d.cfg.id, on]) };
const refus = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };
check('moteurs automatiques : arrêt refusé avant tout envoi, allumage permis', /protégé/.test(await refus(() => app.switchDevice(garde, false, 'x'))) && (await refus(() => app.switchDevice(garde, true, 'x'))) === null && (await refus(() => app.switchDevice(libre, false, 'x'))) === null && JSON.stringify(envoyes) === '[["b",true],["a",false]]', envoyes);
check('console centrale : arrêt refusé', /protégé/.test(await refus(() => app.remoteSwitch({ deviceId: 'b', on: false }))) && envoyes.length === 2);
const qui = (username, extra) => app.checkGuard(garde, { username, ...extra }, true)?.status ?? 0;
check('à la main : compte non autorisé, puis autorisé', qui('moi') === 403 && (app.guardDevice(garde, 'x', ['moi']), qui('moi') === 0) && app.checkGuard(garde, { username: 'moi' }).status === 409);
check('accès support : jamais autorisé', /inconnu/.test(await refus(() => app.guardDevice(garde, 'x', ['support']))) && (garde.cfg.guard.allow.push('support'), qui('support', { support: true }) === 403));
app.guardDevice(garde, 'x'); check('protéger de nouveau garde les comptes choisis', garde.cfg.guard.allow.includes('moi'));
libre.cfg.restartAfterCut = true;
check('redémarrage échelonné actif : à retirer d’abord (il resterait éteint au retour du courant)', /redémarrage échelonné/.test(await refus(() => app.guardDevice(libre, 'x'))) && !libre.cfg.guard);
console.log(`\n${ok} OK, ${ko} échec(s)`); process.exitCode = ko ? 1 : 0;

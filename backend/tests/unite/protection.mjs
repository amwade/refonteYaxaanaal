// Protection contre les arrêts (sans réseau) : plannings, arrêts copiés dans le module, délestage, console centrale, commande automatique
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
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

// ----- Alertes d'un équipement protégé : éteint, injoignable, ne consomme plus. Vraies tranches de mesure, vraie liste, vrai envoi (sans réseau) -----
const { MeasurementStore } = require('../../modules/energie/repository/mesures-store'), { Notifier } = require('../../modules/alertes/service/notifications');
const { Anomalies } = require('../../modules/energie/service/anomalies');
const MIN = 60000, H = 60 * MIN, dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'yax-garde-'));
let T = Math.floor(Date.now() / (5 * MIN)) * 5 * MIN, sombres = new Set();
const frigo = { cfg: { id: 'f', name: 'Réfrigérateur', host: 'h', guard: { allow: ['moi'] } }, online: true, status: null, stateSince: null, seenSince: null }, parc = new Map([['f', frigo]]);
const a = { devices: parc, cameras: new Map(), config: { devices: [frigo.cfg] }, events: [], saveConfig() {}, hasRelay: () => true, moduleOffs: { kick() {} }, auth: { accounts: [{ username: 'moi' }] }, localSites: { multi: false, of: () => 'principal' }, cfgOfId: (id) => parc.get(id)?.cfg,
  round: (x) => x, power: { darkIds: () => sombres, alerts: () => [] }, alarms: { alerts: () => [] }, access: { alerts: () => [] }, publicDevice: (d) => ({ id: d.cfg.id, name: d.cfg.name, online: d.online, status: d.status, relay: true, guarded: Boolean(d.cfg.guard), lastError: d.lastError }),
  store: new MeasurementStore({ dataDir: dossier }), logEvent(deviceId, kind, text, detail, by) { a.events.push({ ts: T, deviceId, kind, text, detail, ...(by && { by }) }); } };
for (const f of ['../../modules/energie/service/horaires', '../../modules/energie/service/protection', '../../modules/alertes/service/liste']) require(f).fonctions(a);
const messages = []; a.notifier = new Notifier({ config: { notifications: { enabled: true, telegram: { token: 't' }, email: {}, recipients: [] } }, save() {}, logEvent() {}, getAlerts: () => liste(), moduleOf: () => 'energie', stateFile: path.join(dossier, 'n.json'), siteName: () => 'Essai', siteIds: () => null });
a.notifier.enqueue = (r, m) => messages.push(`${m.subject}\n${m.text}`); a.notifier.addRecipient({ channel: 'telegram', to: '111', level: 'critical' }, 'essai');
const liste = () => { const vrai = Date.now; Date.now = () => T; try { return a.alerts(false); } finally { Date.now = vrai; } };
const releve = (w, output = true) => { frigo.online = true; const avant = frigo.status?.output; frigo.status = { relay: true, output, apower: w, ts: T }; if (avant === undefined) frigo.seenSince = T; else if (avant !== output) frigo.stateSince = frigo.seenSince = T; a.store.addSample('f', { ts: T, apower: w }); };
const passer = (min, w, output) => { for (let i = 0; i < min; i++) { T += MIN; releve(w, output); a.notifier.tick(T); } }, titres = () => liste().map((x) => x.title).join();
passer(60, 90); check('en marche : aucune alerte', titres() === '');
for (let i = 0; i < 6; i++) { passer(50, 0.6); passer(20, 90); }
check('cycles normaux (50 min d’arrêt du compresseur) : aucune alerte, aucun message', titres() === '' && messages.length === 0);
passer(110, 0.6); check('moins de 2 h sans consommer : rien', titres() === '');
const debut = T - 110 * MIN; passer(20, 0.6); let al = liste()[0];
check('plus de 2 h : « ne consomme plus », critique, avec l’heure du début', al?.title === 'Réfrigérateur ne consomme plus' && al.level === 'critical' && /sous 3 W depuis \d\d:\d\d|depuis le/.test(al.text) && T - debut >= 2 * H, al);
check('un message, une seule fois', messages.length === 1 && /ne consomme plus/.test(messages[0]), messages);
passer(6, 90); check('il reprend : alerte levée et « Rétabli »', titres() === '' && messages.length === 2 && /Rétabli/.test(messages[1]), messages.slice(1));
passer(60, 0.6); T += 3 * H; passer(30, 0.6);
check('trou de 3 h dans les mesures (passerelle arrêtée) : la période repart de zéro', titres() === '');
frigo.cfg.guard.idleMin = 15; check('délai réglé à 15 min', titres() === 'Réfrigérateur ne consomme plus'); frigo.cfg.guard.idleMin = 0; check('délai 0 : jamais d’alerte sans consommation', titres() === ''); delete frigo.cfg.guard.idleMin;
passer(40, 90);

T += MIN; releve(0, false); a.logEvent('f', 'off', 'Réfrigérateur éteint', 'interrupteur mural'); al = liste()[0];
check('éteint par le mur : alerte tout de suite, avec la cause et « Rallumer »', al?.title === 'Réfrigérateur éteint' && al.level === 'critical' && al.action === 'on' && /interrupteur mural/.test(al.text), al);
messages.length = 0; passer(3, 0, false); check('message après 1 min, une seule fois', messages.length === 1 && /Réfrigérateur éteint/.test(messages[0]), messages);
passer(180, 0, false); T += MIN; releve(0.6); a.logEvent('f', 'on', 'Réfrigérateur allumé', 'x');
check('rallumé après 3 h : pas de « ne consomme plus » pour le temps passé éteint', titres() === '');
passer(40, 90); messages.length = 0;
T += MIN; releve(0, false); a.logEvent('f', 'off', 'Réfrigérateur éteint', 'espace client Yaxaanaal', 'Awa · poste'); passer(29, 0, false);
check('éteint à la main par un compte autorisé : 30 min pour le rallumer', titres() === '' && messages.length === 0);
passer(4, 0, false); check('puis alerte, sans nom de personne', titres() === 'Réfrigérateur éteint' && messages.length === 1 && !/Awa/.test(messages[0] + JSON.stringify(liste())), messages);
a.events = []; frigo.stateSince = null; check('heure inconnue : dite inconnue, jamais inventée', /depuis une heure inconnue/.test(liste()[0].text));
messages.length = 0; a.unguardDevice(frigo, 'essai'); for (let i = 0; i < 5; i++) { T += MIN; a.notifier.tick(T); }
check('protection retirée : plus d’alerte, pas de faux « Rétabli »', titres() === '' && messages.length === 0, messages);

a.guardDevice(frigo, 'essai', ['moi'], 60); check('délai enregistré et au journal', frigo.cfg.guard.idleMin === 60 && /alerte après 1 h sans consommation/.test(a.events.at(-1).detail));
a.guardDevice(frigo, 'essai', []); a.forgetGuardAccount('moi'); check('changer les comptes garde le délai', frigo.cfg.guard.idleMin === 60 && frigo.cfg.guard.allow.length === 0);
a.guardDevice(frigo, 'essai', ['moi'], 60); a.guardDevice(frigo, 'essai', null, 240); check('changer le délai garde les comptes', frigo.cfg.guard.idleMin === 240 && frigo.cfg.guard.allow.join() === 'moi');
check('délais refusés', (await Promise.all([10, 1441, 30.5, '60', -1].map((v) => refus(() => a.guardDevice(frigo, 'essai', null, v))))).every((m) => /Délai invalide/.test(m || '')));

frigo.online = false; frigo.lastError = 'Pas de réponse'; sombres = new Set(['f']); al = liste()[0];
check('tous les modules injoignables : l’équipement protégé garde son alerte critique', al?.title === 'Réfrigérateur injoignable' && al.level === 'critical' && /Équipement protégé/.test(al.text), al);
frigo.cfg.guard = undefined; check('non protégé : fondu dans l’alerte commune, comme avant', titres() === ''); frigo.cfg.guard = { allow: [] };
frigo.online = true; frigo.status = { relay: true, output: true, apower: 0 };
const N = new Anomalies({ config: {}, file: path.join(dossier, 'an.json'), devices: () => parc, logEvent() {}, notify() {} }), regles = N.settings(), ouvertes = () => N.state.items.length;
N.watchIdle(T, regles); N.watchIdle(T + H, regles); const protege = ouvertes(); frigo.cfg.guard = undefined; N.watchIdle(T, regles); N.watchIdle(T + H, regles);
check('anomalie « Allumé sans consommer » (30 min) : pas pour un équipement protégé, inchangée pour les autres', protege === 0 && ouvertes() === 1);
fs.rmSync(dossier, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`); process.exitCode = ko ? 1 : 0;

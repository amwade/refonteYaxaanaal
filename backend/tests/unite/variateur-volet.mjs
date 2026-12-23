// Variateur et volet, sans réseau : lecture de l'état, client du variateur, détection par Internet, relais inchangé, liste fermée des liaisons.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const releves = require('../../modules/energie/service/releves.js');
const { DimmerClient } = require('../../modules/energie/adapter/variateur.js');
const { allowed } = require('../../modules/energie/adapter/liens.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };

const mesures = [], journal = [];
let sauve = 0;
const app = { config: {}, devices: new Map(), isLink: (h) => String(h).startsWith('lien:'), store: { addSample: (id, s) => mesures.push([id, s]) }, SOURCE_LABEL: {}, lastSwitchTs: () => null,
  logEvent: (...a) => journal.push(a), saveConfig: () => { sauve++; } };
releves.fonctions(app); releves.demarrer(app);
const faux = (raw) => ({ appels: [], raw, async getDeviceInfo() { return { app: 'X' }; }, async getStatus() { return this.raw; }, async call(m, p) { this.appels.push([m, p]); return null; } });
app.deviceClient = (cfg) => (cfg.comp === 'light' ? new DimmerClient(cfg.client) : cfg.client);
const equipement = (raw, cfg = {}) => { const client = faux(raw); const c = { id: 'e', name: 'E', switchId: 0, host: 'x', client, ...cfg }; return { cfg: c, client: app.deviceClient(c), base: client, online: false }; };

// ---------- Lecture ----------
const relais = { 'switch:0': { output: true, apower: 12, source: 'init', aenergy: { total: 5 } }, 'switch:1': { output: false } };
check('relais : lu comme avant, avec ou sans argument', JSON.stringify(app.extractSample(relais, 0)) === JSON.stringify(app.extractSample(relais, 0, '')) && app.extractSample(relais, 0).relay && app.extractSample(relais, 0).output === true);
const lum = { 'light:0': { output: false, brightness: 42, apower: 0, source: 'HTTP_in', timer_started_at: 100, timer_duration: 60 } };
let s = app.extractSample(lum, 0, 'light');
check('variateur : relais, état, minuterie', s.relay === true && s.output === false && s.timerEndsAt === 160000 && !('brightness' in s) && !('level' in s), s);
check('intensité ; absente ou étrange : null', app.readLevel(lum, 0) === 42 && app.readLevel({ 'light:0': {} }, 0) === null && app.readLevel({}, 0) === null && app.readLevel({ 'light:0': { brightness: '42' } }, 0) === null);
const vol = (o) => ({ 'cover:0': { state: 'stopped', apower: 0, pos_control: true, current_pos: 65, aenergy: { total: 9 }, ...o } });
s = app.extractSample(vol({ apower: 150 }), 0, 'cover');
check('volet : pas un relais, pas d\'état allumé, énergie lue', s.relay === false && s.output === null && s.apower === 150 && s.energyTotalWh === 9, s);
check('volet : état et position', JSON.stringify(app.readCover(vol(), 0)) === '{"state":"stopped","position":65,"canPosition":true}');
check('volet non calibré : ni position ni réglage de position', JSON.stringify(app.readCover(vol({ pos_control: false, current_pos: null }), 0)) === '{"state":"stopped","position":null,"canPosition":false}');
check('volet en calibration ou état inconnu : null', app.readCover(vol({ state: 'calibrating' }), 0).state === null && app.readCover(vol({ current_pos: null }), 0).position === null && app.readCover({}, 0) === null);

// ---------- Relevé et type de commande ----------
let d = equipement(relais);
await app.pollDevice(d);
check('relais : fiche inchangée', app.hasRelay(d) && app.hasSwitch(d) && d.level === null && d.cover === null && d.channels.length === 2 && !d.cfg.comp && sauve === 0);
d = equipement({ 'pm1:0': { apower: 50 } }, { meterOnly: true });
await app.pollDevice(d);
check('mesure seule : en marche d\'après la puissance, pas de relais', !app.hasRelay(d) && d.status.output === true);
d = equipement(lum, { comp: 'light' });
await app.pollDevice(d);
check('variateur : commandable comme un relais, pas un vrai relais', app.hasRelay(d) && !app.hasSwitch(d) && d.level === 42 && d.channels.length === 1);
d.base.raw = { 'light:0': { ...lum['light:0'], output: true } };
await app.pollDevice(d);
check('allumage noté au journal', journal.some((x) => x[1] === 'on' && /E allumé/.test(x[2])), journal);
d = equipement(vol({ apower: 150 }), { comp: 'cover' });
await app.pollDevice(d);
check('volet qui bouge : jamais « en marche »', !app.hasRelay(d) && !app.hasSwitch(d) && d.status.output === null && d.cover.position === 65);
check('volet pas encore lu : pas un relais', !app.hasRelay(equipement({}, { comp: 'cover' })));

// ---------- Ajout par Internet : reconnu à la première réponse ----------
d = equipement(lum, { host: 'lien:a', copyOffs: true });
await app.pollDevice(d);
check('variateur reconnu, enregistré, client changé, copie des arrêts retirée', d.cfg.comp === 'light' && sauve === 1 && d.client instanceof DimmerClient && !('copyOffs' in d.cfg) && d.level === 42, d.cfg);
d = equipement(vol(), { host: 'lien:b' }); await app.pollDevice(d);
check('volet reconnu', d.cfg.comp === 'cover' && d.cover.position === 65);
d = equipement({ ...relais, ...lum }, { host: 'lien:c' }); await app.pollDevice(d);
check('module à relais : reste un relais', !d.cfg.comp && app.hasSwitch(d));
d = equipement(lum); await app.pollDevice(d);
check('module du réseau local : jamais changé tout seul', !d.cfg.comp);

// ---------- Client ----------
const base = faux(lum), c = new DimmerClient(base);
await c.setSwitch(0, true); await c.toggle(0);
check('allumer et basculer : Light.Set seulement', JSON.stringify(base.appels) === '[["Light.Set",{"id":0,"on":true}],["Light.Set",{"id":0,"on":true}]]', base.appels);
base.raw = {}; let erreur = null; try { await c.toggle(0); } catch (e) { erreur = e; }
check('état inconnu : pas de bascule au hasard', Boolean(erreur) && base.appels.length === 2);
check('callPost seulement si le client en a un', !('callPost' in c) && new DimmerClient({ callPost: () => 7 }).callPost() === 7);

// ---------- Liste fermée ----------
const oui = [['Light.Set', { id: 0, on: true }], ['Light.Set', { id: 0, brightness: 40 }], ['Light.Set', { id: 0, on: true, toggle_after: 60 }], ['Cover.Open', { id: 0 }], ['Cover.Close', { id: 1 }], ['Cover.Stop', { id: 0 }], ['Cover.GoToPosition', { id: 0, pos: 0 }]];
const non = [['Light.Set', { id: 0, transition_duration: 5 }], ['Light.Set', { on: true }], ['Light.Set', { id: 0, brightness: 101 }], ['Light.Set', { id: 0, on: 'true' }], ['Light.Set', undefined], ['Light.SetConfig', { id: 0 }],
  ['Light.Toggle', { id: 0 }], ['Cover.Open', { id: 0, duration: 5 }], ['Cover.GoToPosition', { id: 0, pos: -1 }], ['Cover.GoToPosition', { id: 0, rel: 5 }], ['Cover.Calibrate', { id: 0 }], ['Cover.SetConfig', { id: 0 }], ['Light.Set', { id: 0, constructor: 1 }]];
check('liaison par Internet : méthodes et champs du contrat', oui.every((x) => allowed(...x)), oui.filter((x) => !allowed(...x)));
check('tout le reste refusé', non.every((x) => !allowed(...x)), non.filter((x) => allowed(...x)));

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

// Scènes rapides : rien par défaut, réglage vérifié, équipements résolus sur leur site, code d'alarme avant toute commande, armement
// d'abord, équipement protégé ou hors ligne jamais commandé, une scène à la fois par site, dernière exécution gardée.
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { Scenes, SCENES } = require('../../modules/alertes/service/scenes.js');
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); } };
const refus = async (f) => { try { await f(); return {}; } catch (e) { return e; } };
const err = (status, message) => Object.assign(new Error(message), { status });

const dir = mkdtempSync(path.join(os.tmpdir(), 'yax-scenes-')), file = path.join(dir, 'scenes.json');
const T = Date.UTC(2026, 11, 23, 18), journal = [], ordres = [];
const dev = (id, type, site, plus = {}) => [id, { cfg: { id, name: id.toUpperCase(), type, site, room: 'Hall', ...plus.cfg }, online: plus.online ?? true, status: plus.status === undefined ? { output: plus.output ?? false, relay: true } : plus.status, relais: plus.relais ?? true }];
const monde = () => {
  const devices = new Map([dev('l1', 'light', 'principal'), dev('l2', 'light', 'principal'), dev('l3', 'light', 'annexe'), dev('c1', 'ac', 'principal', { output: true }), dev('p1', 'pump', 'principal'), dev('m1', 'light', 'principal', { relais: false })]);
  const central = { cfg: { id: 'alarme', name: 'Centrale', site: 'principal' }, online: true, busy: false, lastSeen: 0, subsystems: [{ id: 1, name: 'Bureaux', arming: 'disarm' }, { id: 2, name: 'Dépôt', arming: 'disarm' }] };
  const alarms = { alarms: new Map([['alarme', central]]), faux: 0, panne: null, async poll(al) { ordres.push('releve'); if (!this.panne) al.lastSeen = Date.now(); },
    checkCode(al, code) { if (this.faux >= 5) throw err(423, 'Trop de codes erronés'); if (!code) throw err(400, 'Code requis'); if (code !== '4821') { this.faux += 1; throw err(403, 'Code incorrect'); } },
    async command(id, b, from) { ordres.push(`arme:${b.subsystem}:${b.mode}:${from}`); if (this.panne) throw this.panne; } };
  const config = {}, sites = { multi: true, of: (c) => c.site || 'principal', name: (id) => (id === 'annexe' ? 'Annexe' : 'Siège') };
  let sauve = 0;
  const s = new Scenes({ config, save: () => { sauve += 1; }, file, now: () => T, logEvent: (...a) => journal.push(a), devices: () => devices, hasRelay: (d) => d.relais, sites, alarms: () => alarms,
    typeLabels: { light: 'Éclairage', ac: 'Climatiseur', outlet: 'Prise', pump: 'Pompe', other: 'Autre' },
    switchDevice: async (d, on, label, origin, who) => { ordres.push(`${d.cfg.id}:${on}:${origin}:${who}:${label}`); if (d.echec) throw new Error('10.0.0.7:80 : délai dépassé'); d.status.output = on; } });
  return { s, devices, central, alarms, config, sauves: () => sauve };
};
const vide = { types: [], devices: [] };
try {
  // ---------- Rien par défaut ----------
  let m = monde(), v = m.s.view('principal');
  check('quatre scènes, dans l\'ordre de la maquette', v.scenes.map((x) => x.id).join() === 'arrival,night,away,eco' && SCENES.length === 4);
  check('aucune n\'est réglée au départ', v.scenes.every((x) => !x.configured && x.description === '' && x.arm === null && !x.needsCode && !x.active && x.last === null && JSON.stringify(x.on) === JSON.stringify(vide)), v.scenes[0]);
  check('scène non réglée : 409, rien de commandé', (await refus(() => m.s.run('principal', 'away', { code: '4821' }))).status === 409 && !ordres.length, ordres);
  check('scène inconnue : 404', (await refus(() => m.s.run('principal', 'fete'))).status === 404 && (await refus(() => m.s.configure('principal', 'constructor', {}))).status === 404);
  check('champs du contrat', Object.keys(v.scenes[0]).join() === 'id,name,detail,configured,description,on,off,arm,needsCode,suggested,active,last' && Object.keys(v).join() === 'site,scenes,options', Object.keys(v.scenes[0]));
  check('choix proposés : équipements à relais du site, types présents, centrale du site', v.options.devices.map((d) => d.id).join() === 'l1,l2,c1,p1' && JSON.stringify(v.options.types.map((t) => [t.id, t.count])) === '[["light",2],["ac",1],["pump",1]]' && v.options.alarms[0].subsystems.length === 2, v.options);
  const conseil = Object.fromEntries(v.scenes.map((x) => [x.id, x.suggested]));
  check('réglages proposés', conseil.arrival.on.types.join() === 'light' && conseil.night.off.types.join() === 'light' && conseil.night.arm === null && conseil.away.off.types.join() === 'light,ac' && conseil.away.arm.alarm === 'alarme' && conseil.eco.off.types.join() === 'ac', conseil);
  v = m.s.view('annexe');
  check('proposition limitée à ce que le site a', v.options.alarms.length === 0 && v.scenes[2].suggested.arm === null && v.scenes[2].suggested.off.types.join() === 'light' && v.scenes[3].suggested.off.types.length === 0, v.scenes[2]);

  // ---------- Réglage ----------
  const regle = (id, b, o = {}) => m.s.configure('principal', id, b, { by: 'Awa · poste 7', ...o });
  for (const [nom, id, b] of [['type inconnu', 'eco', { off: { types: ['four'] } }], ['type « constructor »', 'eco', { off: { types: ['constructor'] } }], ['équipement inconnu', 'eco', { off: { devices: ['x'] } }], ['équipement d\'un autre site', 'eco', { off: { devices: ['l3'] } }],
    ['équipement sans relais', 'eco', { off: { devices: ['m1'] } }], ['liste qui n\'en est pas une', 'eco', { off: { types: 'light' } }], ['côté qui n\'est pas un objet', 'eco', { on: ['light'] }], ['même type des deux côtés', 'eco', { on: { types: ['pump'] }, off: { types: ['pump'] } }],
    ['équipement allumé par son type et éteint par son nom', 'eco', { on: { types: ['light'] }, off: { devices: ['l1'] } }], ['armement d\'une scène qui n\'arme pas', 'eco', { arm: { alarm: 'alarme', subsystem: 'all', mode: 'away' } }],
    ['centrale inconnue', 'away', { arm: { alarm: 'x', subsystem: 'all', mode: 'away' } }], ['partition inconnue', 'away', { arm: { alarm: 'alarme', subsystem: 9, mode: 'away' } }], ['mode inconnu', 'away', { arm: { alarm: 'alarme', subsystem: 'all', mode: 'disarm' } }], ['armement qui n\'est pas un objet', 'away', { arm: 'alarme' }]])
    check(`${nom} : 400`, (await refus(() => regle(id, b))).status === 400);
  check('centrale d\'un autre site : 400', (await refus(() => m.s.configure('annexe', 'away', { arm: { alarm: 'alarme', subsystem: 'all', mode: 'away' } }))).status === 400);
  check('aucun refus n\'a rien enregistré', m.sauves() === 0 && !m.config.scenes && !journal.length, m.config);
  regle('away', { off: { types: ['light', 'ac'] }, arm: { alarm: 'alarme', subsystem: 'all', mode: 'away' } });
  const abs = m.s.view('principal').scenes[2];
  check('scène réglée : description et code demandé', abs.configured && abs.needsCode && abs.description === "Éteint l'éclairage (2) et les climatiseurs (1), arme l'alarme", abs);
  check('journal du réglage : genre privé, auteur, site', journal.length === 1 && journal[0][1] === 'site' && journal[0][2] === 'Scène « Mode absence » réglée' && journal[0][3].startsWith('Siège · Éteint') && journal[0][4] === 'Awa · poste 7', journal);
  regle('away', { off: { types: ['light', 'ac'] }, arm: { alarm: 'alarme', subsystem: 'all', mode: 'away' } });
  check('même réglage enregistré deux fois : ni écriture ni journal', m.sauves() === 1 && journal.length === 1);
  regle('arrival', { on: { types: ['pump'], devices: ['l1', 'l2'] } });
  check('description par noms', m.s.view('principal').scenes[0].description === 'Allume les pompes (1), « L1 » et « L2 »', m.s.view('principal').scenes[0].description);
  check('compte limité depuis Internet : ne touche pas à une scène qui arme', (await refus(() => regle('away', {}, { limited: true }))).restricted === true && (await refus(() => regle('night', { arm: { alarm: 'alarme', subsystem: 1, mode: 'stay' } }, { limited: true }))).status === 403);

  // ---------- Exécution ----------
  journal.length = 0; ordres.length = 0;
  let e = await refus(() => m.s.run('principal', 'away', { by: 'Awa · poste 7' }));
  check('sans code : 403, raison « code »', e.status === 403 && e.reason === 'code', e);
  e = await refus(() => m.s.run('principal', 'away', { code: '0000' }));
  check('code faux : 403, raison « code », rien de commandé', e.status === 403 && e.reason === 'code' && !ordres.length, ordres);
  m.alarms.faux = 5; e = await refus(() => m.s.run('principal', 'away', { code: '4821' })); m.alarms.faux = 0;
  check('commandes de la centrale bloquées : 423', e.status === 423 && e.reason === 'code' && !ordres.length, e);
  check('compte limité depuis Internet : 403, avant le code', (await refus(() => m.s.run('principal', 'away', { code: '0000', limited: true }))).restricted === true && m.alarms.faux === 0);
  let r = await m.s.run('principal', 'away', { code: '4821', by: 'Awa · poste 7', name: 'Awa' });
  check('scène appliquée : résultat du contrat', r.ok && r.done === 1 && r.already === 2 && r.armed === true && r.result === "1 équipement éteint, alarme armée, 2 déjà dans l'état voulu" && Object.keys(r).join() === 'ok,result,done,already,failed,skipped,armed', r);
  check('armement demandé avant les équipements', ordres.findIndex((o) => o.startsWith('arme:all:away')) >= 0 && ordres.findIndex((o) => o.startsWith('arme:')) < ordres.findIndex((o) => o.startsWith('c1:')), ordres);
  check('commande à distance, avec l\'auteur et le nom de la scène', ordres.includes('c1:false:remote:Awa · poste 7:scène « Mode absence »') && !ordres.some((o) => /^(l1|l2|l3|m1|p1):/.test(o)), ordres);
  check('journal de l\'exécution, sans le code', journal.length === 1 && journal[0][1] === 'scenario' && journal[0][2] === 'Scène « Mode absence »' && journal[0][4] === 'Awa · poste 7' && !JSON.stringify(journal).includes('4821'), journal);
  v = m.s.view('principal');
  check('dernière scène appliquée, dernière exécution', v.scenes.filter((x) => x.active).map((x) => x.id).join() === 'away' && v.scenes[2].last.at === T && v.scenes[2].last.by === 'Awa' && v.scenes[2].last.ok, v.scenes[2].last);
  check('vue réduite : sans nom de personne', !('by' in m.s.view('principal', false).scenes[2].last) && !JSON.stringify(m.s.view('principal', false)).includes('Awa'));
  check('fichier en 0600, sans code ni poste', (statSync(file).mode & 0o777) === 0o600 && !/4821|poste/.test(readFileSync(file, 'utf8')), readFileSync(file, 'utf8'));
  for (const x of m.central.subsystems) x.arming = 'away';
  ordres.length = 0;
  r = await m.s.run('principal', 'away', { code: '4821' });
  check('déjà armée comme demandé : pas de nouvelle commande, dit « déjà armée »', r.armed === true && /alarme déjà armée/.test(r.result) && ordres.join() === 'releve', ordres);
  m.central.lastSeen = 0; m.alarms.panne = err(502, 'délai dépassé'); ordres.length = 0;
  r = await m.s.run('principal', 'away', { code: '4821' });
  check('relevé en échec : l\'ancien état ne suffit pas à dire « déjà armée »', r.armed === false && ordres.some((o) => o.startsWith('arme:')), r);
  m.alarms.panne = null;
  m.central.subsystems[1].arming = 'stay'; ordres.length = 0;
  r = await m.s.run('principal', 'away', { code: '4821' });
  check('une partition en mode partiel : l\'armement total est demandé', ordres.some((o) => o.startsWith('arme:all:away')), ordres);
  m.central.subsystems[1].arming = 'disarm';

  m.devices.get('c1').status.output = true; m.devices.get('l1').status.output = true; m.devices.get('l2').status.output = true;
  m.devices.get('l1').cfg.codeHash = 'abc'; m.devices.get('l2').online = false; m.devices.get('c1').echec = true;
  m.alarms.panne = err(502, '10.0.0.3 : délai dépassé'); ordres.length = 0; journal.length = 0;
  r = await m.s.run('principal', 'away', { code: '4821' });
  check('centrale injoignable : les équipements sont commandés quand même, ok faux', !r.ok && r.armed === false && ordres.some((o) => o.startsWith('c1:false')) && /alarme non armée : délai dépassé/.test(r.result), r);
  check('équipement protégé par un code : jamais commandé, listé', r.skipped.length === 1 && r.skipped[0].id === 'l1' && r.skipped[0].reason === 'protégé par un code de commande' && !ordres.some((o) => o.startsWith('l1:')), r.skipped);
  check('hors ligne ou en échec : listés, sans adresse, un seul essai', r.failed.map((f) => f.id).join() === 'l2,c1' && ordres.filter((o) => o.startsWith('c1:')).length === 1 && !ordres.some((o) => o.startsWith('l2:')) && !/10\.0\.0/.test(JSON.stringify(r)), r.failed);
  check('échec noté au journal et dans la dernière exécution', journal.at(-1)[1] === 'error' && m.s.view('principal').scenes[2].last.ok === false, journal);
  m.alarms.panne = null; m.devices.get('c1').echec = false; delete m.devices.get('l1').cfg.codeHash; m.devices.get('l2').online = true;

  // ---------- Une scène à la fois par site ----------
  regle('eco', { off: { types: ['ac'] } }); m.s.configure('annexe', 'arrival', { on: { types: ['light'] } });
  const premiere = m.s.run('principal', 'eco');
  e = await refus(() => m.s.run('principal', 'arrival'));
  check('deuxième scène sur le même site : 409', e.status === 409 && /déjà en cours/.test(e.message), e);
  check('un autre site n\'attend pas', (await m.s.run('annexe', 'arrival')).done === 1);
  check('la première se termine, la suivante est permise', (await premiere).ok && (await m.s.run('principal', 'arrival')).ok);
  check('la scène de l\'annexe ne touche pas au premier site', m.s.view('annexe').scenes[0].active && m.s.view('principal').scenes[0].active && m.s.view('annexe').scenes[0].last.result === '1 équipement allumé', m.s.view('annexe').scenes[0]);

  // ---------- Après le réglage : appareils retirés, types changés ----------
  regle('eco', { off: { devices: ['c1'] } }); m.devices.delete('c1');
  check('équipement retiré : la scène redevient non réglée', !m.s.view('principal').scenes[3].configured && (await refus(() => m.s.run('principal', 'eco'))).status === 409);
  regle('eco', { on: { types: ['pump'] }, off: { devices: ['l1'] } }); m.devices.get('l1').cfg.type = 'pump'; ordres.length = 0;
  r = await m.s.run('principal', 'eco');
  check('conflit apparu après le réglage : non commandé', r.skipped.some((x) => x.id === 'l1') && !ordres.some((o) => o.startsWith('l1:')), r);
  m.devices.get('l1').cfg.type = 'light';
  m.alarms.alarms.delete('alarme');
  r = await m.s.run('principal', 'away', {});
  check('centrale retirée : pas de code demandé, dit non armée, ok faux', !m.s.view('principal').scenes[2].needsCode && !r.ok && r.armed === false && /centrale retirée/.test(r.result), r);

  // ---------- Reprise et retrait ----------
  const relu = new Scenes({ config: m.config, save: () => {}, file, logEvent: () => {}, devices: () => m.devices, hasRelay: (d) => d.relais, sites: m.s.sites, alarms: () => m.alarms, typeLabels: m.s.typeLabels, switchDevice: async () => {} });
  check('dernière scène gardée après un redémarrage', JSON.stringify(relu.view('principal')) === JSON.stringify(m.s.view('principal')));
  const active = m.s.view('principal').scenes.find((x) => x.active).id;
  m.s.configure('principal', active, {});
  check('réglage vidé : non réglée, plus active', !m.s.view('principal').scenes.some((x) => x.id === active && (x.configured || x.active)));
  m.s.forget('annexe');
  check('site retiré : réglages et dernière exécution oubliés', !m.config.scenes.annexe && !JSON.parse(readFileSync(file, 'utf8')).annexe && m.config.scenes.principal, m.config);
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

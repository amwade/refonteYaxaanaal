// Scénarios « à une heure donnée » : validation, phrase, une seule fois par jour choisi, rattrapage de 5 min au plus, rien à
// l'enregistrement ni à la reprise si l'heure est passée, relance de la passerelle sans second départ, horloge du boîtier.
// Moteur réel et vrai fichier d'état (dossier temporaire), équipements simulés, aucune attente : l'heure est pilotée par l'essai.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { ScenarioEngine, KINDS } = require('../../modules/alertes/service/scenarios.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const dossier = mkdtempSync(join(tmpdir(), 'yax-heure-')), ETAT = join(dossier, 'scenarios.json');
const vraieHeure = Date.now;
let T = 0;
Date.now = () => T;
// Heure locale : l'essai donne la même chose quel que soit le fuseau du poste. Lundi 21 décembre 2026 = jour 1.
const a = (jour, h, m, s = 0) => new Date(2026, 11, jour, h, m, s).getTime();

const dev = (id, type, site = 'principal') => ({ cfg: { id, name: id, type, site }, online: true, status: { relay: true, output: false } });
const parc = new Map([['l1', dev('l1', 'light')], ['l2', dev('l2', 'light', 'annexe')], ['c1', dev('c1', 'ac')]]);
const ferme = { principal: true, annexe: true };
const commandes = [], journal = [], images = [];
let pendant = null;
const moteur = (config) => new ScenarioEngine({ config, save: () => {}, logEvent: (...x) => journal.push(x), stateFile: ETAT,
  isOffHours: (ts, id) => ferme[parc.get(id)?.cfg.site || 'principal'], devices: () => parc, hasRelay: () => true,
  switchDevice: async (d, on) => { commandes.push(`${d.cfg.id}:${on ? 'on' : 'off'}`); pendant?.(); }, cameras: () => new Map([['cam', { cfg: { id: 'cam', name: 'Hall' } }]]),
  snapshot: async () => { images.push(1); return null; }, notifier: { cfg: { enabled: true, recipients: [] } }, alarms: () => [], terminals: () => [],
  typeLabels: { light: 'Éclairage', ac: 'Climatiseur' } });
const config = { scenarios: [] };
let eng = moteur(config);
const refus = (b) => { try { eng.check({ name: 'Essai', then: { switch: 'on', types: ['light'] }, ...b }); return 'accepté'; } catch (e) { return e.status; } };
const attendre = () => new Promise((r) => setImmediate(r));
// Passe la passerelle à l'instant voulu, puis un tour du moteur ; rend les commandes parties
const tour = async (t) => { T = t; commandes.length = 0; eng.tick(t); await attendre(); return commandes.join(' '); };
// Passerelle arrêtée puis relancée : nouveau moteur, même configuration et même fichier d'état
const relancer = () => { eng = moteur(config); };

// ---------- Validation ----------
T = a(21, 12, 0);
check('déclencheur proposé avec son libellé', KINDS.time === 'À une heure donnée' && eng.publicView().options.kinds.time === 'À une heure donnée');
for (const at of ['24:00', '7:30', '19h00', '', null, undefined, '19:60', 1900]) check(`heure « ${at} » refusée`, refus({ when: { kind: 'time', at } }) === 400);
for (const days of [[7], [-1], ['lundi'], [null], [1.5], 'lundi', { 0: 1 }]) check(`jours ${JSON.stringify(days)} refusés`, refus({ when: { kind: 'time', at: '19:00', days } }) === 400);
const lu = (when) => eng.check({ name: 'Essai', when: { kind: 'time', ...when }, then: { switch: 'on', types: ['light'], cameras: ['cam'] } });
check('jours absents ou vides : tous les jours', lu({ at: '19:00' }).when.days.length === 7 && lu({ at: '19:00', days: [] }).when.days.length === 7 && lu({ at: '19:00', days: null }).when.days.length === 7);
check('jours en double ou en texte : rangés', JSON.stringify(lu({ at: '19:00', days: ['2', 1, 1] }).when.days) === '[1,2]', lu({ at: '19:00', days: ['2', 1, 1] }).when);
check('pas d\'images pour une heure donnée', lu({ at: '19:00' }).then.cameras.length === 0);
check('sans équipement : refusé', refus({ when: { kind: 'time', at: '19:00' }, then: { switch: 'on' } }) === 400);
check('sans action, ou images seulement : refusé', refus({ when: { kind: 'time', at: '19:00' }, then: {} }) === 400 && refus({ when: { kind: 'time', at: '19:00' }, then: { cameras: ['cam'] } }) === 400);

// ---------- Phrase ----------
const phrase = (when, extra = {}) => eng.describe({ ...lu(when), ...extra });
check('phrase : chaque jour', phrase({ at: '19:00' }) === "Chaque jour à 19:00 : allumer l'éclairage (2).", phrase({ at: '19:00' }));
check('phrase : jours choisis', phrase({ at: '07:30', days: [2, 1] }) === "Lun., mar. à 07:30 : allumer l'éclairage (2).", phrase({ at: '07:30', days: [2, 1] }));
check('phrase : dimanche en fin de semaine', phrase({ at: '08:00', days: [0, 6] }).startsWith('Sam., dim. à 08:00 :'), phrase({ at: '08:00', days: [0, 6] }));
check('phrase : hors horaires', phrase({ at: '19:00' }, { offHoursOnly: true }).startsWith('Chaque jour à 19:00, hors horaires :'));

// ---------- Une seule fois, à la minute dite ----------
const ajouter = (b) => eng.add({ name: 'Soir', then: { switch: 'on', types: ['light'] }, ...b }, 'essai');
T = a(21, 18, 0);
let sc = ajouter({ when: { kind: 'time', at: '19:00' } });
check('avant l\'heure : rien', await tour(a(21, 18, 59, 50)) === '');
check('à l\'heure : les équipements visés sont commandés', await tour(a(21, 19, 0, 5)) === 'l1:on l2:on', commandes);
check('dernière exécution : heure prévue, sans rattrapage', eng.last[sc.id]?.reason === 'Heure prévue : 19:00' && eng.last[sc.id].ok, eng.last[sc.id]);
check('journal : exécution du scénario', journal.some((j) => j[1] === 'scenario' && /Scénario « Soir »/.test(j[2]) && /Heure prévue : 19:00/.test(j[3])));
check('jamais deux fois dans la minute, ni dans les 5 min, ni plus tard', (await tour(a(21, 19, 0, 20))) + (await tour(a(21, 19, 4))) + (await tour(a(21, 23, 0))) === '');
check('le lendemain : de nouveau', await tour(a(22, 19, 0, 10)) === 'l1:on l2:on');

// ---------- Relance de la passerelle ----------
relancer();
check('relance dans la même minute : pas de second départ', await tour(a(22, 19, 0, 40)) === '');
let ecrit = null;
pendant = () => { ecrit ??= JSON.parse(readFileSync(ETAT, 'utf8')).times?.[sc.id]; };
await tour(a(23, 19, 0, 3));
check('le passage est noté sur le disque avant la commande', ecrit >= a(23, 19, 0), ecrit);
pendant = null;
relancer();
check('arrêtée à l\'heure dite, relancée 4 min plus tard : rattrapée', await tour(a(24, 19, 4)) === 'l1:on l2:on', commandes);
check('le rattrapage est dit', eng.last[sc.id].reason === 'Heure prévue : 19:00 (rattrapage à 19:04)', eng.last[sc.id].reason);
relancer();
check('puis plus rien ce jour-là', await tour(a(24, 19, 4, 30)) === '');
relancer();
check('relancée 6 min après l\'heure : pas de rattrapage', await tour(a(25, 19, 6)) === '');
check('ni aux tours suivants', (await tour(a(25, 19, 6, 15))) + (await tour(a(25, 20, 0))) === '');
rmSync(ETAT, { force: true });
relancer();
check('fichier d\'état perdu : pas de rattrapage à l\'aveugle', await tour(a(26, 19, 2)) === '');
check('puis l\'heure suivante part normalement', await tour(a(27, 19, 0, 1)) === 'l1:on l2:on');

// ---------- Enregistrement, modification, suspension ----------
eng.remove(sc.id, 'essai');
check('retrait : plus de trace dans le fichier d\'état', !(sc.id in JSON.parse(readFileSync(ETAT, 'utf8')).times));
T = a(28, 19, 0, 30);
sc = ajouter({ when: { kind: 'time', at: '19:00' } });
check('enregistré juste après l\'heure : rien ce jour-là', (await tour(a(28, 19, 0, 45))) + (await tour(a(28, 19, 3))) === '');
check('le lendemain : une fois', await tour(a(29, 19, 0, 2)) === 'l1:on l2:on');
T = a(29, 20, 1);
eng.update(sc.id, { name: 'Soir', when: { kind: 'time', at: '20:00' }, then: { switch: 'off', types: ['light'] } }, 'essai');
check('heure avancée à une heure déjà passée : rien ce jour-là', await tour(a(29, 20, 1, 15)) === '');
T = a(29, 21, 0);
eng.update(sc.id, { enabled: false }, 'essai');
check('suspendu : rien', await tour(a(30, 20, 0, 5)) === '');
T = a(30, 20, 2);
eng.update(sc.id, { enabled: true }, 'essai');
check('remis en service après l\'heure : pas de rattrapage', await tour(a(30, 20, 2, 10)) === '');
parc.get('l1').status.output = parc.get('l2').status.output = true;
check('puis le jour suivant : éteint', await tour(a(31, 20, 0, 1)) === 'l1:off l2:off', commandes);
parc.get('l1').status.output = parc.get('l2').status.output = false;
eng.remove(sc.id, 'essai');

// ---------- Jours choisis, passage de minuit ----------
T = a(14, 12, 0); // lundi 14 décembre 2026
sc = ajouter({ when: { kind: 'time', at: '23:58', days: [1] } });
check('jour choisi (lundi), arrêtée à 23:58, relancée à 00:01 : rattrapée', await tour(a(15, 0, 1)) === 'l1:on l2:on', commandes);
check('mardi 23:58 : jour non choisi, rien', (await tour(a(15, 23, 58, 5))) + (await tour(a(16, 0, 1))) === '');
check('lundi suivant : de nouveau', await tour(a(21, 23, 58, 5)) === 'l1:on l2:on');
eng.remove(sc.id, 'essai');

// ---------- Hors horaires seulement, plusieurs sites ----------
T = a(21, 12, 0);
sc = ajouter({ when: { kind: 'time', at: '13:00' }, offHoursOnly: true });
ferme.principal = false;
check('hors horaires : seulement les équipements du site fermé', await tour(a(21, 13, 0, 5)) === 'l2:on', commandes);
ferme.annexe = false;
const avant = eng.last[sc.id].at;
check('tous les sites ouverts : rien, et rien de plus une fois fermés', (await tour(a(22, 13, 0, 5))) === '' && (ferme.principal = ferme.annexe = true) && (await tour(a(22, 13, 1))) === '' && eng.last[sc.id].at === avant);
eng.remove(sc.id, 'essai');

// ---------- Horloge d'un boîtier sans pile ----------
T = a(21, 12, 0);
sc = ajouter({ when: { kind: 'time', at: '19:00' } });
await tour(a(21, 19, 0, 5));
relancer();
check('horloge pas encore réglée (1970) : rien', await tour(new Date(1970, 0, 1, 19, 0, 5).getTime()) === '');
check('puis à l\'heure, 2 min après un départ déjà fait : pas de second départ', await tour(a(21, 19, 2)) === '');
check('horloge en retard de quelques heures au démarrage : pas de second départ', (await tour(a(21, 14, 0))) + (await tour(a(21, 19, 3))) === '');
eng.times[sc.id] = new Date(2036, 0, 1).getTime(); eng.persist(); relancer();
await tour(a(22, 10, 0));
check('trace laissée par une horloge en avance de plusieurs années : le scénario repart', await tour(a(22, 19, 0, 5)) === 'l1:on l2:on', eng.times);

// ---------- Exécution à la demande et images ----------
T = a(22, 20, 0); commandes.length = 0;
const r = await eng.runNow(sc.id, 'essai');
check('exécution à la demande', r.reason === 'Exécution à la demande' && commandes.join(' ') === 'l1:on l2:on', r);
check('aucune image demandée', images.length === 0);
writeFileSync(ETAT, 'illisible');
let demarre = true;
try { relancer(); eng.tick(a(23, 12, 0)); } catch { demarre = false; }
check('fichier d\'état illisible : le moteur démarre', demarre);

Date.now = vraieHeure;
rmSync(dossier, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

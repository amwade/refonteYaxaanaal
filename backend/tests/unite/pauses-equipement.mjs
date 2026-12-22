// Arrêts propres à un équipement en plus des horaires du site (plannings.js, mode « site » avec pauses) : validation, actions
// du jour (arrêt, rallumage, pause hors ouverture, fin ramenée à la fermeture), hors horaires, copie dans le module.
process.env.TZ = 'Africa/Dakar';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { PlanningEngine, checkPlanning, describePlanning } = require('../../modules/energie/service/plannings.js');
const { Calendar } = require('../../modules/energie/service/calendrier.js');
const { wantedJobs } = require('../../modules/energie/service/arrets-module.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const dir = mkdtempSync(join(tmpdir(), 'yax-pauses-'));
const NOW = new Date(2026, 11, 9, 6, 0).getTime(); // mercredi 9 déc. 2026, 06:00
const WEEK = [[], [['07:30', '18:30']], [['07:30', '18:30']], [['07:30', '18:30']], [['07:30', '18:30']], [['07:30', '18:30']], [['08:00', '13:00']]];
const calendar = new Calendar({ calendar: { week: WEEK, holidays: [], periods: [] } });
const pe = new PlanningEngine({ calendar, devices: () => new Map(), hasRelay: () => true, command: async () => {}, file: join(dir, 'p.json') });
const hh = (ts) => new Date(ts).toTimeString().slice(0, 5);
const jour = (cfg) => pe.actions(cfg, NOW, new Date(2026, 11, 9, 23, 59).getTime()).map((a) => `${hh(a.ts)}${a.on ? '+' : '-'}`);
const semaine = (r) => Array.from({ length: 7 }, (_, d) => (d >= 1 && d <= 5 ? r : []));

// Validation
const base = { mode: 'site', offAfter: 0, on: false, onBefore: 0 };
const p = checkPlanning({ ...base, pauses: semaine([['13:00', '14:30']]), pausesOn: true });
check('pauses acceptées', p.pauses[3][0][0] === '13:00' && p.pausesOn === true, p);
check('sans pauses : rien de plus', !('pauses' in checkPlanning(base)));
let err = null; try { checkPlanning({ ...base, pauses: semaine([]) }); } catch (e) { err = e; }
check('pauses vides refusées (400)', err?.status === 400, err?.message);
err = null; try { checkPlanning({ ...base, pauses: semaine([['14:00', '13:00']]) }); } catch (e) { err = e; }
check('plage inversée refusée (400)', err?.status === 400, err?.message);
err = null; try { checkPlanning({ ...base, pauses: [[]] }); } catch (e) { err = e; }
check('semaine incomplète refusée (400)', err?.status === 400, err?.message);
check('description', /arrêts propres/.test(describePlanning(p)) && /rallumé/.test(describePlanning(p)), describePlanning(p));

// Actions du jour
let cfg = { id: 'x', planning: p };
check('arrêt à 13:00, rallumage à 14:30, fermeture à 18:30', JSON.stringify(jour(cfg)) === JSON.stringify(['13:00-', '14:30+', '18:30-']), jour(cfg));
cfg = { id: 'x', planning: checkPlanning({ ...base, pauses: semaine([['13:00', '14:30']]), pausesOn: false }) };
check('sans rallumage : arrêt seulement', JSON.stringify(jour(cfg)) === JSON.stringify(['13:00-', '18:30-']), jour(cfg));
cfg = { id: 'x', planning: checkPlanning({ ...base, on: true, onBefore: 15, pauses: semaine([['13:00', '14:30']]), pausesOn: true }) };
check('avec allumage à l\'ouverture : 07:15+ puis pause', JSON.stringify(jour(cfg)) === JSON.stringify(['07:15+', '13:00-', '14:30+', '18:30-']), jour(cfg));
cfg = { id: 'x', planning: checkPlanning({ ...base, pauses: semaine([['19:00', '20:00']]), pausesOn: true }) };
check('pause hors ouverture : sans effet', JSON.stringify(jour(cfg)) === JSON.stringify(['18:30-']), jour(cfg));
cfg = { id: 'x', planning: checkPlanning({ ...base, pauses: semaine([['18:00', '20:00']]), pausesOn: true }) };
check('pause qui dépasse la fermeture : pas de rallumage', JSON.stringify(jour(cfg)) === JSON.stringify(['18:00-', '18:30-']), jour(cfg));
cfg = { id: 'x', planning: checkPlanning({ ...base, pauses: semaine([['12:00', '12:30'], ['15:00', '15:15']]), pausesOn: true }) };
check('deux pauses dans la journée', JSON.stringify(jour(cfg)) === JSON.stringify(['12:00-', '12:30+', '15:00-', '15:15+', '18:30-']), jour(cfg));
const sam = pe.actions({ id: 'x', planning: p }, new Date(2026, 11, 12, 0, 0).getTime(), new Date(2026, 11, 12, 23, 59).getTime()).map((a) => hh(a.ts));
check('samedi sans pause : seulement la fermeture', JSON.stringify(sam) === JSON.stringify(['13:00']), sam);

// Hors horaires
cfg = { id: 'x', planning: p };
const t = (h, m) => new Date(2026, 11, 9, h, m).getTime();
check('dans la pause : en pause', pe.inPause(cfg, t(13, 30)) === true);
check('avant et après la pause : pas en pause', !pe.inPause(cfg, t(12, 59)) && !pe.inPause(cfg, t(14, 30)));
check('sans pauses : jamais en pause', pe.inPause({ id: 'y', planning: checkPlanning(base) }, t(13, 30)) === false);
check('ownHours reste nul (suit le site)', pe.ownHours(cfg, t(13, 30)) === null);

// Copie dans le module : seuls les arrêts, jamais l'allumage
const w = wantedJobs(pe.actions(cfg, NOW, NOW + 86400000 - 1));
const specs = w.map((j) => j.timespec);
check('copie : arrêts de 13:00 et 18:30 seulement', specs.includes('0 1 13 * * 3') && specs.includes('0 31 18 * * 3') && specs.length === 2, specs);

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

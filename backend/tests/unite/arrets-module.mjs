// Arrêts copiés dans le module (lib/arrets-module.js), sans réseau : plannings voulus d'après les plannings et le calendrier
// (heure du module, jours fériés, plage de nuit, arrêt quotidien, deux relais), écritures dans un faux module (seuls les
// plannings de la passerelle sont touchés, place limitée à 20, changements faits ailleurs recopiés, retrait), liste fermée
// des liaisons par Internet.
process.env.TZ = 'Africa/Dakar';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { ModuleOffs, wantedJobs, describeJobs, allowedJob } = require('../../modules/energie/service/arrets-module.js');
const { PlanningEngine } = require('../../modules/energie/service/plannings.js');
const { Calendar } = require('../../modules/energie/service/calendrier.js');
const { allowed } = require('../../modules/energie/adapter/liens.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const dir = mkdtempSync(join(tmpdir(), 'yax-arrets-'));

// Mercredi 9 déc. 2026, 10:00 à Dakar ; semaine du lundi au vendredi 07:30-18:30, samedi 08:00-13:00
const NOW = new Date(2026, 11, 9, 10, 0).getTime();
const WEEK = [[], [['07:30', '18:30']], [['07:30', '18:30']], [['07:30', '18:30']], [['07:30', '18:30']], [['07:30', '18:30']], [['08:00', '13:00']]];
const siteCfg = { calendar: { week: WEEK, holidays: [], periods: [] } };
const calendar = new Calendar(siteCfg);
const devices = new Map();
const hasRelay = (d) => d.status?.relay !== false;
const plannings = new PlanningEngine({ calendar, devices: () => devices, hasRelay, command: async () => {}, file: join(dir, 'plannings.json') });
const win = (cfg) => plannings.actions(cfg, NOW - 60000, NOW + 7 * 86400000 - 60001);
const specs = (jobs) => jobs.map((j) => j.timespec);

try {
  // ---------- Plannings voulus ----------
  const site = { id: 'a', planning: { mode: 'site', offAfter: 0, on: true, onBefore: 15 } };
  let w = wantedJobs(win(site));
  check('suit le site : un planning par heure, 1 min après, jamais d\'allumage', JSON.stringify(specs(w)) === JSON.stringify(['0 1 13 * * 6', '0 31 18 * * 1,2,3,4,5']), specs(w));
  check('appel : éteindre le relais 0, rien d\'autre', w.every((j) => JSON.stringify(j.calls) === JSON.stringify([{ method: 'Switch.Set', params: { id: 0, on: false } }])), w);
  w = wantedJobs(win({ ...site, planning: { mode: 'site', offAfter: 30, on: false, onBefore: 0 } }));
  check('délai après la fermeture compris (18:30 + 30 min + 1 min)', specs(w).includes('0 1 19 * * 1,2,3,4,5'), specs(w));
  w = wantedJobs(win(site), { offsetSec: 3600 });
  check('heure du module décalée d\'une heure (fuseau du module)', JSON.stringify(specs(w)) === JSON.stringify(['0 1 14 * * 6', '0 31 19 * * 1,2,3,4,5']), specs(w));
  w = wantedJobs(win(site), { offsetSec: -3600, switchId: 1 });
  check('décalage négatif et relais 1', specs(w).includes('0 31 17 * * 1,2,3,4,5') && w[0].calls[0].params.id === 1, w);
  siteCfg.calendar.holidays = [{ date: '2026-12-14', name: 'Essai férié' }]; calendar.invalidate();
  w = wantedJobs(win(site));
  check('jour férié dans les 7 jours : ce jour-là sans arrêt', specs(w).includes('0 31 18 * * 2,3,4,5'), specs(w));
  siteCfg.calendar.holidays = []; calendar.invalidate();
  const night = { id: 'n', planning: { mode: 'custom', week: Array.from({ length: 7 }, () => [['19:00', '06:00']]), on: true, holidays: 'normal' } };
  w = wantedJobs(win(night));
  check('plage de nuit : arrêt le lendemain à 06:01, chaque jour', JSON.stringify(specs(w)) === JSON.stringify(['0 1 6 * * *']), specs(w));
  w = wantedJobs(win({ id: 'm', planning: { mode: 'custom', week: [[], [['20:00', '23:59']], [], [], [], [], []], on: false, holidays: 'normal' } }));
  check('arrêt à 23:59 le lundi : 00:00 le mardi', JSON.stringify(specs(w)) === JSON.stringify(['0 0 0 * * 2']), specs(w));
  w = wantedJobs(win({ ...site, autoOffAt: '22:00' }));
  check('arrêt quotidien en plus du planning', specs(w).includes('0 1 22 * * *') && specs(w).length === 3, specs(w));
  w = wantedJobs(win({ id: 'q', autoOffAt: '18:30', planning: { mode: 'site', offAfter: 0, on: false, onBefore: 0 } }));
  check('même heure (planning et arrêt quotidien) : un seul planning à 18:31', JSON.stringify(specs(w)) === JSON.stringify(['0 1 13 * * 6', '0 31 18 * * *']), specs(w));
  check('description lisible', describeJobs(wantedJobs(win(site))) === '13:01 le samedi · 18:31 du lundi au vendredi', describeJobs(wantedJobs(win(site))));
  check('description : jours épars', describeJobs([{ timespec: '0 5 7 * * 1,3,5' }]) === '07:05 le lundi, mercredi et vendredi');

  // ---------- Liste fermée (liaison par Internet) ----------
  const job = { enable: true, timespec: '0 31 18 * * 1,2,3,4,5', calls: [{ method: 'Switch.Set', params: { id: 0, on: false } }] };
  check('liaison : planning de la passerelle accepté', allowed('Schedule.Create', job) && allowed('Schedule.Update', { id: 3, ...job }) && allowed('Schedule.Delete', { id: 3 }) && allowed('Schedule.List', {}));
  check('liaison : allumage refusé', !allowed('Schedule.Create', { ...job, calls: [{ method: 'Switch.Set', params: { id: 0, on: true } }] }));
  check('liaison : autre méthode dans un planning refusée', !allowed('Schedule.Create', { ...job, calls: [{ method: 'Shelly.Reboot', params: {} }] }));
  check('liaison : deux appels refusés', !allowed('Schedule.Create', { ...job, calls: [job.calls[0], job.calls[0]] }));
  check('liaison : autre forme d\'heure refusée (@sunset, année)', !allowed('Schedule.Create', { ...job, timespec: '@sunset' }) && !allowed('Schedule.Create', { ...job, timespec: '0 31 18 * * 1 2027' }));
  check('liaison : champ inconnu ou identifiant à la création refusés', !allowedJob({ ...job, extra: 1 }) && !allowed('Schedule.Create', { id: 4, ...job }));
  check('liaison : Schedule.DeleteAll jamais permis', !allowed('Schedule.DeleteAll', {}));
  check('liaison : retrait sans identifiant refusé', !allowed('Schedule.Delete', {}) && !allowed('Schedule.Delete', { id: 1, all: true }));

  // ---------- Écritures dans un faux module ----------
  function fakeModule(others = 0) {
    const m = { rev: 7, next: 50, jobs: [], calls: [], failCreateAfter: Infinity };
    for (let i = 0; i < others; i++) m.jobs.push({ id: m.next++, enable: true, timespec: `0 ${i} 6 * * 0`, calls: [{ method: 'Switch.Set', params: { id: 0, on: true } }] });
    m.client = {
      async callPost(method, p) {
        m.calls.push(method);
        if (method === 'Schedule.List') return { jobs: m.jobs.map((j) => JSON.parse(JSON.stringify(j))), rev: m.rev };
        if (method === 'Schedule.Create') {
          if (m.jobs.length >= 20) throw new Error('trop de plannings');
          if (m.failCreateAfter-- <= 0) throw new Error('module muet');
          m.jobs.push({ id: m.next++, enable: true, timespec: p.timespec, calls: p.calls }); return { id: m.next - 1, rev: ++m.rev };
        }
        if (method === 'Schedule.Update') { Object.assign(m.jobs.find((j) => j.id === p.id), { timespec: p.timespec, calls: p.calls }); return { rev: ++m.rev }; }
        if (method === 'Schedule.Delete') { m.jobs = m.jobs.filter((j) => j.id !== p.id); return { rev: ++m.rev }; }
        throw new Error(`méthode inattendue ${method}`);
      }
    };
    return m;
  }
  const log = [];
  let saves = 0;
  const offs = new ModuleOffs({ devices: () => devices, plannings, hasRelay, save: () => saves++, logEvent: (id, kind, text, detail, by) => log.push({ id, kind, text, detail, by }) });
  const mk = (id, host, m, cfg = {}) => {
    const d = { cfg: { id, name: `Équipement ${id}`, host, switchId: 0, copyOffs: true, planning: { mode: 'site', offAfter: 0, on: false, onBefore: 0 }, ...cfg },
      client: m.client, online: true, status: { relay: true }, sys: { utcOffset: 0, clock: true, scheduleRev: m.rev } };
    devices.set(id, d); return d;
  };
  const poll = (m, ...ds) => ds.forEach((d) => { d.sys.scheduleRev = m.rev; });

  const m1 = fakeModule(1);
  const d1 = mk('d1', '10.0.0.1', m1);
  offs.st.set('10.0.0.1', { by: 'Essai · local' });
  await offs.sync('10.0.0.1', NOW);
  const own = () => (d1.cfg.moduleJobs || []).map((j) => j.timespec).sort();
  check('copie : deux plannings créés, celui d\'une autre application gardé', m1.jobs.length === 3 && m1.jobs[0].id === 50 && JSON.stringify(own()) === JSON.stringify(['0 1 13 * * 6', '0 31 18 * * 1,2,3,4,5']), m1.jobs);
  check('copie : identifiants et révision gardés, configuration écrite', d1.cfg.moduleJobs.every((j) => j.id > 50) && d1.cfg.moduleJobsRev === m1.rev && saves > 0, d1.cfg);
  check('journal : arrêts copiés, avec l\'auteur et les heures', log.some((e) => e.kind === 'settings' && /arrêts copiés dans le module/.test(e.text) && e.by === 'Essai · local' && e.detail === '13:01 le samedi · 18:31 du lundi au vendredi'), log);
  check('vue : à jour, 2 arrêts', offs.view(d1, NOW).state === 'ok' && offs.view(d1, NOW).count === 2, offs.view(d1, NOW));
  poll(m1, d1);
  check('rien à faire au passage suivant (même révision)', offs.due('10.0.0.1', NOW) === false);
  const before = m1.calls.length;
  await offs.tick(NOW + 3600000);
  check('passage une heure plus tard : aucune écriture', m1.calls.length === before, m1.calls.slice(before));

  // planning changé : samedi retiré
  d1.cfg.planning = { mode: 'custom', week: WEEK.map((r, i) => (i === 6 ? [] : r)), on: false, holidays: 'closed' };
  const n0 = m1.calls.length;
  await offs.kick(d1, 'Essai · local');
  check('planning changé : un retrait, rien d\'autre', JSON.stringify(m1.calls.slice(n0)) === JSON.stringify(['Schedule.List', 'Schedule.Delete']) && JSON.stringify(own()) === JSON.stringify(['0 31 18 * * 1,2,3,4,5']), m1.calls.slice(n0));
  poll(m1, d1);

  // effacé ailleurs (application du fabricant) puis changé ailleurs
  m1.jobs = m1.jobs.filter((j) => j.id !== d1.cfg.moduleJobs[0].id); m1.rev++; poll(m1, d1);
  check('effacé ailleurs : révision changée, module relu', offs.due('10.0.0.1', NOW) === true);
  log.length = 0;
  await offs.tick(NOW);
  check('effacé ailleurs : recopié, journal sans auteur', m1.jobs.some((j) => j.timespec === '0 31 18 * * 1,2,3,4,5') && log.some((e) => /recopiés/.test(e.text) && !e.by), log);
  poll(m1, d1);
  const mine = m1.jobs.find((j) => j.id === d1.cfg.moduleJobs[0].id); mine.timespec = '0 0 20 * * 1'; m1.rev++; poll(m1, d1);
  const n1 = m1.calls.length;
  await offs.tick(NOW);
  check('changé ailleurs : remis comme voulu (mise à jour du même planning)', mine.timespec === '0 31 18 * * 1,2,3,4,5' && m1.calls.slice(n1).includes('Schedule.Update') && m1.jobs.length === 2, m1.calls.slice(n1));
  poll(m1, d1);

  // case décochée : retrait, l'autre application garde son planning
  d1.cfg.copyOffs = false;
  await offs.kick(d1, 'Essai · local');
  check('case décochée : plannings de la passerelle retirés, l\'autre gardé', m1.jobs.length === 1 && m1.jobs[0].id === 50 && !d1.cfg.moduleJobs, m1.jobs);
  check('journal : arrêts retirés du module', log.some((e) => /arrêts retirés du module/.test(e.text)), log);
  devices.delete('d1');

  // place : 19 plannings d'une autre application
  const m2 = fakeModule(19);
  const d2 = mk('d2', '10.0.0.2', m2);
  log.length = 0;
  await offs.sync('10.0.0.2', NOW);
  check('pas assez de place : rien écrit', m2.jobs.length === 19 && !d2.cfg.moduleJobs && !m2.calls.includes('Schedule.Create'), m2.calls);
  check('pas assez de place : état et message clairs', offs.view(d2, NOW).state === 'full' && /il manque de la place \(2 arrêts à copier ; 20 plannings au plus par module, dont 19 déjà pris/.test(offs.view(d2, NOW).error), offs.view(d2, NOW));
  check('pas assez de place : une ligne au journal', log.filter((e) => e.kind === 'error').length === 1, log);
  check('pas assez de place : nouvel essai 10 min plus tard seulement', offs.due('10.0.0.2', NOW + 60000) === false && offs.due('10.0.0.2', NOW + 11 * 60000) === true);
  await offs.sync('10.0.0.2', NOW + 11 * 60000);
  check('même refus : pas de deuxième ligne au journal', log.filter((e) => e.kind === 'error').length === 1, log);
  devices.delete('d2');

  // module à deux relais : deux équipements, un seul module
  const m3 = fakeModule(0);
  const c0 = mk('c0', '10.0.0.3', m3), c1 = mk('c1', '10.0.0.3', m3, { switchId: 1, autoOffAt: '22:00', planning: undefined });
  await offs.sync('10.0.0.3', NOW);
  check('deux relais : plannings de chacun, relais 0 et 1', m3.jobs.length === 3 && m3.jobs.filter((j) => j.calls[0].params.id === 1).map((j) => j.timespec).join() === '0 1 22 * * *' && c0.cfg.moduleJobs.length === 2 && c1.cfg.moduleJobs.length === 1, m3.jobs);
  check('deux relais : même révision gardée pour les deux', c0.cfg.moduleJobsRev === m3.rev && c1.cfg.moduleJobsRev === m3.rev);
  poll(m3, c0, c1);
  const left = await offs.clear(c1);
  check('équipement retiré : ses plannings retirés, ceux de l\'autre relais gardés', left === 0 && m3.jobs.length === 2 && m3.jobs.every((j) => j.calls[0].params.id === 0), m3.jobs);
  devices.delete('c1');
  c0.online = false;
  check('équipement retiré, module injoignable : plannings restés comptés', await offs.clear(c0) === 2 && m3.jobs.length === 2);
  check('module injoignable : copie en attente, pas d\'appel', offs.due('10.0.0.3', NOW) === false);
  devices.delete('c0');

  // heure du module inconnue (décalage absent) : rien écrit, pas de journal
  const m4 = fakeModule(0);
  const d4 = mk('d4', '10.0.0.4', m4);
  d4.sys.utcOffset = null;
  log.length = 0;
  await offs.sync('10.0.0.4', NOW);
  check('décalage horaire inconnu : rien écrit, état en erreur, journal muet', !m4.calls.length && offs.view(d4, NOW).state === 'error' && !log.length, { calls: m4.calls, v: offs.view(d4, NOW) });
  d4.sys.utcOffset = 0; offs.st.delete('10.0.0.4');
  m4.failCreateAfter = 1;
  await offs.sync('10.0.0.4', NOW);
  check('échec au milieu : le planning déjà créé reste connu (retirable)', d4.cfg.moduleJobs?.length === 1 && m4.jobs.length === 1 && offs.view(d4, NOW).state === 'error', { jobs: d4.cfg.moduleJobs, v: offs.view(d4, NOW) });
  m4.failCreateAfter = Infinity; offs.st.delete('10.0.0.4');
  await offs.sync('10.0.0.4', NOW);
  check('nouvel essai : copie complète, sans doublon', m4.jobs.length === 2 && d4.cfg.moduleJobs.length === 2, m4.jobs);
  d4.sys.clock = false;
  check('heure perdue : signalée sur la fiche', offs.view(d4, NOW).clock === false);
  devices.delete('d4');

  // sans relais (mesure seule) : rien voulu
  const m5 = fakeModule(0);
  const d5 = mk('d5', '10.0.0.5', m5); d5.status.relay = false;
  await offs.sync('10.0.0.5', NOW);
  check('module sans relais : aucun planning écrit', !m5.jobs.length);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

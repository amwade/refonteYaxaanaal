// Scénario « à une heure donnée » sur le banc : rôles, refus, phrase, vrai départ à la minute dite (une seule fois) sur un module
// simulé, heure déjà passée à l'enregistrement, journal. Attend la prochaine minute : jusqu'à 2 min.
import { attendre, call, check, fin, login, sansIp } from './outils.mjs';
import { siteLimite } from '../outils/site-limite.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const ID = 'lampe-hall', then = { switch: 'on', devices: [ID] };
const corps = (when, extra = {}) => ({ name: 'Essai heure', when: { kind: 'time', ...when }, then, ...extra });
const creer = (c, b, opts) => call(c, 'POST', '/scenarios', b, opts);
const etat = async () => (await call(A, 'GET', `/devices/${ID}`)).body.status?.output;
const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const lignes = async (nom) => (await call(A, 'GET', '/events?limit=200')).body.filter((e) => e.deviceId === 'scenarios' && e.kind === 'scenario' && e.text.includes(`« ${nom} »`));
const depart = await etat(), ids = [];
let annexe = null;
try {
  // ---------- Droits et refus ----------
  check('sans session : 401', (await creer(null, corps({ at: '19:00' }))).status === 401);
  check('opérateur : 403', (await creer(O, corps({ at: '19:00' }))).status === 403);
  check('autre origine : 403', (await creer(G, corps({ at: '19:00' }), { origine: 'http://ailleurs.exemple' })).status === 403);
  annexe = await siteLimite(A);
  check('compte limité à un site : scénarios fermés (403)', (await creer(annexe.cookie, corps({ at: '19:00' }))).status === 403);
  for (const [nom, w] of [['heure absente', {}], ['heure impossible', { at: '25:00' }], ['heure sans zéro', { at: '7:00' }], ['jour inconnu', { at: '19:00', days: [8] }], ['jours en texte', { at: '19:00', days: 'lundi' }]]) {
    const r = await creer(G, corps(w));
    check(`${nom} : 400`, r.status === 400 && Boolean(r.body.error), r.text.slice(0, 150));
  }
  check('sans équipement : 400', (await creer(G, { ...corps({ at: '19:00' }), then: { switch: 'on' } })).status === 400);
  let r = await call(G, 'GET', '/scenarios');
  check('déclencheur proposé : « À une heure donnée »', r.body.options.kinds.time === 'À une heure donnée', r.body.options.kinds);

  // ---------- Heure déjà passée à l'enregistrement ----------
  await call(A, 'POST', `/devices/${ID}/switch`, { on: false });
  if (new Date().getSeconds() > 50) await attendre(12000); // début de minute : l'heure choisie est bien la minute en cours
  const passee = hhmm(Date.now());
  r = await creer(G, corps({ at: passee }, { name: 'Heure passée' }));
  const tard = r.body.scenarios?.find((s) => s.name === 'Heure passée');
  ids.push(tard?.id);
  check('enregistré : tous les jours par défaut', r.status === 201 && tard.when.at === passee && tard.when.days.length === 7, r.text.slice(0, 200));

  // ---------- Vrai départ à la minute dite ----------
  const cible = Math.ceil((Date.now() + 5000) / 60000) * 60000, at = hhmm(cible), jour = new Date(cible).getDay();
  r = await creer(G, corps({ at, days: [jour] }, { name: 'Lampe du soir' }));
  const sc = r.body.scenarios?.find((s) => s.name === 'Lampe du soir');
  ids.push(sc?.id);
  check('phrase : jour, heure et équipement, sans adresse', new RegExp(`^[A-Z][a-z]{2}\\. à ${at} : allumer Lampe hall\\.$`).test(sc?.summary) && sansIp(r), sc?.summary);
  r = await creer(G, corps({ at, days: [(jour + 1) % 7] }, { name: 'Autre jour' }));
  ids.push(r.body.scenarios?.find((s) => s.name === 'Autre jour')?.id);
  await attendre(Math.max(0, cible - Date.now() - 1500));
  check('avant l\'heure : rien', (await etat()) === false && !(await lignes('Lampe du soir')).length);
  const fini = cible + 32000;
  while (Date.now() < fini && !(await etat())) await attendre(1000);
  check('à l\'heure dite : équipement allumé', (await etat()) === true);
  await attendre(Math.max(0, cible + 50000 - Date.now()));
  const vue = (await call(G, 'GET', '/scenarios')).body.scenarios;
  check('une seule exécution dans la minute', (await lignes('Lampe du soir')).length === 1, (await lignes('Lampe du soir')).length);
  check('dernière exécution : heure prévue', vue.find((s) => s.id === sc.id)?.last?.reason === `Heure prévue : ${at}` && vue.find((s) => s.id === sc.id).last.ok, vue.find((s) => s.id === sc.id)?.last);
  check('heure passée à l\'enregistrement, ou autre jour : jamais parti', !(await lignes('Heure passée')).length && !(await lignes('Autre jour')).length && !vue.find((s) => s.id === tard.id).last);
  const ev = (await call(A, 'GET', '/events?limit=200')).body.find((e) => e.deviceId === ID && e.kind === 'on' && e.ts >= cible);
  check('journal de l\'équipement : le scénario est nommé', /scénario « Lampe du soir »/.test(ev?.detail), ev);
} finally {
  for (const id of ids.filter(Boolean)) await call(A, 'DELETE', `/scenarios/${id}`);
  await call(A, 'POST', `/devices/${ID}/switch`, { on: depart });
  if (annexe) await annexe.retirer();
  check('banc remis en l\'état', (await etat()) === depart && !(await call(A, 'GET', '/scenarios')).body.scenarios.some((s) => ids.includes(s.id)));
}
fin();

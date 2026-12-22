// Objectif de consommation du mois : droits, valeurs refusées, lecture, journal ; le banc est remis en l'état. Les alertes,
// qui demandent des kWh de mesures, sont essayées par tests/unite/objectif.mjs.
import { call, check, fin, login, sansIp, sansSecret } from './outils.mjs';

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
const titres = async () => (await call(admin, 'GET', '/alerts')).body.map((a) => a.title).filter((t) => t.includes('Objectif'));

let r = await call(null, 'POST', '/settings', { objectiveKwh: 100 });
check('sans session : 401', r.status === 401, r.status);
r = await call(oper, 'POST', '/settings', { objectiveKwh: 100 });
check('opérateur : 403', r.status === 403, r.status);
r = await call(gest, 'POST', '/settings', { objectiveKwh: 100 }, { origine: 'http://ailleurs.example' });
check('autre origine : 403', r.status === 403, r.status);
for (const v of [0, 0.5, -5, 'beaucoup', 2e7]) {
  r = await call(gest, 'POST', '/settings', { objectiveKwh: v });
  check(`valeur refusée : ${v}`, r.status === 400, r.status);
}
r = await call(gest, 'POST', '/settings', { objectiveKwh: 100000 });
check('gestionnaire : enregistré', r.status === 200 && r.body.objectiveKwh === 100000 && r.body.sites[0].objectiveKwh === 100000, r.body?.objectiveKwh);
r = await call(null, 'GET', '/energy/history?period=month');
check('lu par la supervision', r.body.objective?.targetWh === 100000000 && sansSecret(r) && sansIp(r), r.body.objective);
check('loin de l’objectif : pas d’alerte', (await titres()).length === 0, await titres());
r = await call(admin, 'GET', '/savings');
check('bilan du mois', r.body.objective?.targetWh === 100000000, r.body.objective);
r = await call(admin, 'GET', '/events');
check('journal : objectif modifié avec l’auteur', r.body.some((x) => /objectif du mois/.test(x.detail || '') && x.by), r.body.slice?.(0, 2));
r = await call(gest, 'POST', '/settings', { objectiveKwh: null });
check('retiré', r.status === 200 && r.body.objectiveKwh === null, r.body?.objectiveKwh);
r = await call(null, 'GET', '/energy/history?period=month');
check('plus d’objectif affiché', r.body.objective === null, r.body.objective);

fin();

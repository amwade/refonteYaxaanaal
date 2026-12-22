// Groupe électrogène : rôles, réglages, détection par l'entrée d'un module simulé, marche et arrêt, heures, entretien, carburant.
import { login, call, check, attendre, sansIp, fin } from './outils.mjs';

const SIM = 'http://127.0.0.1:8081';
const contact = (on) => fetch(`${SIM}/sim/input?id=0&state=${on ? 1 : 0}`).then((r) => r.json());
async function jusqua(fn, ms) { const f = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > f) return null; await attendre(2000); } }
const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
try {
  await contact(false);
  let r = await call(null, 'GET', '/generator');
  check('sans session : état réduit, groupe non configuré', r.status === 200 && r.body.configured === false && r.body.state === 'off' && !('settings' in r.body), r.text);
  const lampe = (await call(admin, 'GET', '/devices')).body.find((d) => d.id === 'lampe-hall');
  check('module du banc présent', Boolean(lampe));
  for (const [nom, s] of [['opérateur', oper], ['sans session', null]]) {
    r = await call(s, 'POST', '/generator/settings', { enabled: true });
    check(`${nom} : réglage refusé`, r.status === (s ? 403 : 401), r.status);
  }
  r = await call(gest, 'POST', '/generator/settings', { enabled: true, deviceId: 'lampe-hall' }, { origine: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', r.status === 403, r.status);
  r = await call(gest, 'POST', '/generator/settings', { enabled: true, deviceId: 'inconnu' });
  check('équipement inconnu : 400', r.status === 400, r.text);
  r = await call(gest, 'POST', '/generator/settings', { enabled: true });
  check('activation sans module : 400', r.status === 400, r.text);
  r = await call(gest, 'POST', '/generator/settings', { inputId: 9 });
  check('entrée hors limites : 400', r.status === 400, r.text);
  r = await call(gest, 'POST', '/generator/refill', { levelL: 50 });
  check('niveau sans capacité ni consommation : 400', r.status === 400, r.text);
  r = await call(gest, 'POST', '/generator/settings', { enabled: true, deviceId: 'lampe-hall', inputId: 0, closedIsRunning: true, offGridMin: 30, everyH: 250, initialH: 100, tankL: 200, lph: 10, warnH: 5 });
  check('gestionnaire : groupe réglé', r.status === 200 && r.body.settings.deviceName === 'Lampe hall' && r.body.settings.everyH === 250 && r.body.hours.total >= 100, r.text.slice(0, 300));
  r = await call(gest, 'POST', '/generator/refill', { levelL: 150 });
  check('niveau de carburant saisi : estimation à 15 h', r.status === 200 && r.body.fuel.leftL === 150 && r.body.fuel.leftH === 15, r.text.slice(0, 300));
  r = await call(gest, 'POST', '/generator/refill', { levelL: 500 });
  check('niveau au-dessus du réservoir : 400', r.status === 400, r.text);

  const etat = await jusqua(async () => { const x = await call(admin, 'GET', '/generator'); return x.body.state === 'stop' ? x.body : null; }, 40000);
  check('contact ouvert : groupe à l\'arrêt', Boolean(etat), 'pas d\'état stable');
  await contact(true);
  const run = await jusqua(async () => { const x = await call(null, 'GET', '/generator'); return x.body.state === 'run' ? x.body : null; }, 40000);
  check('contact fermé : groupe en marche (vue sans session)', Boolean(run) && typeof run.since === 'number', JSON.stringify(run));
  r = await call(null, 'GET', '/generator');
  check('vue sans session : ni réglage ni module ni adresse', !('settings' in r.body) && !('runs' in r.body) && sansIp(r), r.text);
  r = await call(admin, 'GET', '/generator?vue=supervision');
  check('vue de supervision d\'une session : réduite', !('settings' in r.body) && r.body.state === 'run', r.text);
  r = await call(admin, 'GET', '/generator');
  check('vue complète : marche en cours dans le tableau', r.body.runs[0]?.open === true && r.body.hours.month >= 0 && !/127\.0\.0\.1|lampe-hall/.test(JSON.stringify(r.body.runs)), r.text.slice(0, 300));
  r = await call(admin, 'GET', '/events');
  check('journal : démarrage inscrit', r.body.some((e) => /Groupe électrogène en marche/.test(e.text)), r.text.slice(0, 200));
  r = await call(null, 'GET', '/events');
  check('sans session : journal fermé', r.status === 401, r.status);

  await contact(false);
  const fin1 = await jusqua(async () => { const x = await call(admin, 'GET', '/generator'); return x.body.state === 'stop' && x.body.runs.length >= 1 && !x.body.runs[0].open ? x.body : null; }, 40000);
  check('contact rouvert : marche close avec sa durée', Boolean(fin1) && fin1.runs[0].end > fin1.runs[0].start, JSON.stringify(fin1?.runs?.[0]));
  r = await call(admin, 'GET', '/events');
  check('journal : arrêt inscrit avec ses heures', r.body.some((e) => /Groupe électrogène arrêté/.test(e.text)), r.text.slice(0, 200));

  r = await call(oper, 'POST', '/generator/serviced', {});
  check('opérateur : entretien refusé (403)', r.status === 403, r.status);
  r = await call(gest, 'POST', '/generator/serviced', {});
  check('entretien fait : intervalle entier de nouveau devant', r.status === 200 && r.body.maintenance.remainingH > 249, r.text.slice(0, 300));
  r = await call(gest, 'POST', '/generator/settings', { everyH: 100 });
  check('intervalle modifié, heures depuis l\'entretien gardées', r.status === 200 && r.body.maintenance.remainingH > 99, r.text.slice(0, 200));
  r = await call(gest, 'POST', '/generator/settings', { everyH: 10 });
  await attendre(100);
  r = await call(admin, 'GET', '/alerts');
  check('entretien dans moins de 20 h : alerte dans À traiter', r.body.some((a) => /Entretien du groupe/.test(a.title)), r.text.slice(0, 300));
  r = await call(admin, 'GET', '/alerts?vue=supervision');
  check('alerte sans adresse sur la vue réduite', sansIp(r));
  r = await call(gest, 'POST', '/generator/settings', { enabled: false });
  check('groupe désactivé : état « off »', r.status === 200 && r.body.state === 'off', r.text.slice(0, 120));
} finally {
  await contact(false).catch(() => {});
  await call(gest, 'POST', '/generator/settings', { enabled: false, everyH: null, initialH: 0, tankL: null, lph: null, warnH: null }).catch(() => {});
}
fin();

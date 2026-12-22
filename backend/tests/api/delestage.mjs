// Délestage : rôles, réglages, équipements désignés, simulation, coupure et rallumage réels sur simulateurs.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { B, login, call, check, attendre, sansIp, fin } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const enfants = [];
const sim = (port) => { const p = spawn(process.execPath, ['tools/mock-shelly.js', String(port), '', '3em'], { cwd: RACINE, stdio: 'ignore' }); enfants.push(p); return p; };
const arreter = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode !== null) return r(); p.once('exit', r); p.kill(); });
async function jusqua(fn, ms) {
  const f = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > f) return null; await attendre(2000); }
}
const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
let id = null, dev = null;
try {
  sim(8295); await attendre(800);
  let r = await call(admin, 'POST', '/meters', { name: 'Compteur délestage', host: '127.0.0.1:8295' });
  id = r.body?.id;
  check('compteur ajouté, mode simulation par défaut', r.status === 201 && r.body.shed?.mode === 'sim' && r.body.shed.count === 0, r.text);
  r = await call(oper, 'GET', `/meters/${id}/shed`);
  check('opérateur : lecture refusée (403)', r.status === 403, r.status);
  r = await call(null, 'GET', `/meters/${id}/shed`);
  check('sans session : 401', r.status === 401, r.status);
  r = await call(gest, 'GET', `/meters/${id}/shed`);
  check('gestionnaire : vue du délestage', r.status === 200 && r.body.mode === 'sim' && r.body.startPct === 95 && r.body.backPct === 80 && r.body.holdMin === 2 && r.body.pauseSec === 60 && Array.isArray(r.body.items) && r.body.limits.cutsPerHour === 3, r.text);
  r = await call(gest, 'POST', `/meters/${id}/shed`, { mode: 'auto' });
  check('mode inconnu : 400', r.status === 400, r.text);
  r = await call(gest, 'POST', `/meters/${id}/shed`, { startPct: 70, backPct: 75 });
  check('retour au-dessus de la coupure : 400', r.status === 400, r.text);
  r = await call(oper, 'POST', `/meters/${id}/shed`, { mode: 'off' });
  check('opérateur : réglage refusé (403)', r.status === 403, r.status);
  r = await call(gest, 'POST', `/meters/${id}/shed`, { mode: 'sim' }, { origine: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', r.status === 403, r.status);

  const devs = (await call(admin, 'GET', '/devices')).body;
  dev = devs.find((d) => d.id === 'lampe-hall') || devs.find((d) => d.relay && d.status?.output);
  r = await call(gest, 'POST', `/devices/${dev.id}/settings`, { shed: { priority: 7 } });
  check('priorité invalide : 400', r.status === 400, r.text);
  r = await call(oper, 'POST', `/devices/${dev.id}/settings`, { shed: { priority: 1 } });
  check('opérateur : désignation refusée (403)', r.status === 403, r.status);
  r = await call(gest, 'POST', `/devices/${dev.id}/settings`, { shed: { priority: 1 } });
  check('équipement désigné délestable', r.status === 200 && r.body.shed?.priority === 1, r.text);
  r = await call(gest, 'GET', `/meters/${id}/shed`);
  check('la vue liste l\'équipement avec sa priorité, sans adresse IP', r.body.items.some((i) => i.id === dev.id && i.priority === 1) && sansIp(r), r.text);

  // puissance souscrite proche de la puissance appelée (30 kW sur 31) : 97 %, au-dessus de 95 %
  r = await call(gest, 'POST', `/meters/${id}/contract`, { subscribedKw: 31 });
  check('abonnement réglé', r.status === 200, r.text);
  // simulation : décision notée, relais intact
  r = await call(gest, 'POST', `/meters/${id}/shed`, { mode: 'sim', holdMin: 1, pauseSec: 15 });
  check('réglages enregistrés', r.status === 200 && r.body.holdMin === 1 && r.body.pauseSec === 15, r.text);
  const vue = await jusqua(async () => { const x = await call(gest, 'GET', `/meters/${id}/shed`); return x.body.decisions.length ? x.body : null; }, 150000);
  check('simulation : une coupure simulée notée', Boolean(vue) && vue.decisions[0].sim === true && vue.decisions[0].kind === 'cut' && vue.decisions[0].deviceId === dev.id, JSON.stringify(vue?.decisions));
  r = await call(admin, 'GET', `/devices/${dev.id}`).catch(() => null);
  const now1 = (await call(admin, 'GET', '/devices')).body.find((d) => d.id === dev.id);
  check('simulation : le relais n\'a pas bougé', now1.status.output === true, JSON.stringify(now1.status));
  const ev = (await call(admin, 'GET', '/events')).body;
  check('journal : ligne de simulation', ev.some((e) => e.kind === 'shed' && /Simulation/.test(e.text)));

  // actif : le relais est coupé, puis rallumé en quittant le mode
  r = await call(gest, 'POST', `/meters/${id}/shed`, { mode: 'on' });
  check('mode actif', r.status === 200 && r.body.mode === 'on', r.text);
  const cut = await jusqua(async () => { const x = (await call(admin, 'GET', '/devices')).body.find((d) => d.id === dev.id); return x.status.output === false ? x : null; }, 150000);
  check('actif : relais coupé par le délestage', Boolean(cut));
  r = await call(gest, 'GET', `/meters/${id}/shed`);
  check('vue : équipement coupé, une coupure réelle notée', r.body.shedCount === 1 && r.body.decisions[0].sim === false, r.text);
  const ev2 = (await call(admin, 'GET', '/events')).body;
  check('journal : coupure par le délestage', ev2.some((e) => e.kind === 'off' && /délestage/i.test(e.detail || '')) || ev2.some((e) => e.kind === 'shed' && /coupé par le délestage/.test(e.text)));
  const eco = (await call(admin, 'GET', '/savings')).body;
  check('économies : la coupure n\'est pas comptée', !JSON.stringify(eco).includes('délestage'));
  r = await call(gest, 'POST', `/meters/${id}/shed`, { mode: 'off' });
  check('mode désactivé', r.status === 200 && r.body.mode === 'off', r.text);
  const back = (await call(admin, 'GET', '/devices')).body.find((d) => d.id === dev.id);
  check('désactivation : le relais est rallumé', back.status.output === true, JSON.stringify(back.status));
  r = await call(gest, 'GET', `/meters/${id}/shed`);
  check('plus rien de coupé', r.body.shedCount === 0);
  r = await call(null, 'GET', '/meters');
  check('supervision : mode et nombre seulement', Array.isArray(r.body) && r.body.every((m) => m.shed === null || (m.shed && Object.keys(m.shed).sort().join() === 'count,mode')) && sansIp(r));
} finally {
  if (dev) await call(gest, 'POST', `/devices/${dev.id}/settings`, { shed: null }).catch(() => {});
  if (id) await call(admin, 'DELETE', `/meters/${id}`).catch(() => {});
  for (const p of enfants) await arreter(p);
}
fin();

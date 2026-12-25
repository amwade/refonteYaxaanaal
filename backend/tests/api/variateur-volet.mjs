// Variateur et volet : ajout, intensité, interrupteur, minuterie, arrêt quotidien, scénario, code de commande, refus propres à un variateur,
// commandes du volet (calibré ou non), droits, vue réduite, liaison par Internet, relais inchangé.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { B, login, call, check, attendre, sansSecret, sansIp, fin } from './outils.mjs';
import { simuler, arreterTout, jusqua, adresse } from '../outils/simulateurs.mjs';

const dossier = mkdtempSync(join(tmpdir(), 'yax-variateur-'));
const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
const ids = [];
let scenario = null;
const lire = async (id, qui = admin) => (await call(qui, 'GET', `/devices/${id}`)).body;
const poste = (id, action, corps, qui = oper, opts) => call(qui, 'POST', `/devices/${id}/${action}`, corps, opts);
const ajouter = async (corps) => { const r = await call(admin, 'POST', '/devices', corps); for (const d of r.body?.added || []) ids.push(d.id); return r; };
try {
  const lum = await simuler(8430, 'dimmer'), vol = await simuler(8431, 'cover', { MOCK_COURSE: '6' }), brut = await simuler(8432, 'cover', { MOCK_CALIBRE: '0', MOCK_COURSE: '4' });
  const temoin = (await call(admin, 'GET', '/devices')).body.find((d) => d.relay && d.online);
  check('relais existant : ni intensité ni volet', temoin.control === null && temoin.level === null && !('cover' in temoin) && !('comp' in temoin), temoin);

  // ---------- Variateur ----------
  let r = await ajouter({ host: adresse(8430), name: 'Salon', type: 'light' });
  const L = r.body?.id;
  check('variateur ajouté', r.status === 201 && r.body.control === 'brightness' && r.body.level === 60 && r.body.relay === true && r.body.status.output === true && r.body.status.apower === 24 && !('comp' in r.body) && sansSecret(r), r.text);
  r = await call(null, 'GET', `/devices/${L}`);
  check('vue réduite : intensité, sans adresse', r.body.level === 60 && r.body.control === 'brightness' && !('host' in r.body) && sansIp(r), r.text);
  r = await call(admin, 'POST', '/devices', { host: adresse(8430), name: 'x' });
  check('déjà enregistré : 409', r.status === 409, r.text);
  check('intensité, sans session : 401', (await poste(L, 'level', { brightness: 30 }, null)).status === 401);
  check('intensité, autre origine : 403', (await poste(L, 'level', { brightness: 30 }, oper, { origine: 'http://ailleurs.exemple' })).status === 403);
  for (const v of [0, 101, 12.5, '', null, true, 'fort', undefined]) check(`intensité ${JSON.stringify(v)} : 400`, (await poste(L, 'level', { brightness: v })).status === 400);
  r = await poste(L, 'level', { brightness: 30 });
  check('opérateur : intensité réglée, reste allumé', r.status === 200 && r.body.level === 30 && r.body.status.output === true && r.body.status.apower === 12, r.text);
  r = await poste(L, 'switch', { on: false });
  check('éteint comme un relais, intensité gardée', r.status === 200 && r.body.status.output === false && r.body.level === 30 && r.body.status.apower === 0, r.text);
  r = await poste(L, 'level', { brightness: 80 });
  check('intensité réglée sans allumer', r.status === 200 && r.body.level === 80 && r.body.status.output === false, r.text);
  r = await poste(L, 'switch', {});
  check('bascule', r.status === 200 && r.body.status.output === true, r.text);
  // L'auteur d'un réglage d'intensité ne signe pas un changement fait ensuite à l'interrupteur mural
  await poste(L, 'level', { brightness: 50 });
  await lum.sim('mural?on=0');
  await jusqua(async () => (await lire(L)).status.output === false, 8000);
  let ev = (await call(admin, 'GET', '/events?limit=50')).body.filter((e) => e.deviceId === L);
  check('interrupteur mural : sans auteur', ev.find((e) => e.kind === 'off')?.detail === 'interrupteur mural' && !ev.find((e) => e.kind === 'off').by, ev[0]);
  check('journal : intensité avec son auteur', ev.some((e) => e.kind === 'level' && /80 %/.test(e.text) && /Opérateur/.test(e.by)), ev);

  await poste(L, 'switch', { on: true });
  r = await poste(L, 'timer', { minutes: 0.05 });
  check('minuterie posée', r.status === 200 && r.body.status.timerEndsAt > Date.now(), r.text);
  check('minuterie : éteint par le module', Boolean(await jusqua(async () => (await lire(L)).status.output === false, 10000)));
  r = await poste(L, 'planning', { planning: { mode: 'site', offAfter: 10, on: false }, copyOffs: false }, gest);
  check('planning accepté', r.status === 200 && r.body.planning && r.body.nextAction, r.text);
  r = await poste(L, 'planning', { planning: r.body.planning, copyOffs: true }, gest);
  check('copie des arrêts dans le module : 409', r.status === 409 && /variateur/.test(r.body.error), r.text);
  await poste(L, 'planning', { planning: null }, gest);
  r = await poste(L, 'settings', { restartAfterCut: true }, gest);
  check('redémarrage échelonné : 409', r.status === 409 && /variateur/.test(r.body.error), r.text);
  r = await call(gest, 'POST', '/power/restart', { ids: [L], on: true });
  check('redémarrage échelonné en groupe : refusé avec la raison', r.status === 200 && r.body.done.length === 0 && /variateur/.test(r.body.failed[0]?.error), r.text);
  check('absent de la liste du redémarrage échelonné', !JSON.stringify((await call(admin, 'GET', '/power')).body.restart).includes(L));
  r = await poste(L, 'settings', { shed: { priority: 2 } }, gest);
  check('désigné au délestage', r.status === 200 && r.body.shed?.priority === 2, r.text);
  await poste(L, 'settings', { shed: null }, gest);
  check('intensité d\'un relais : 409', (await poste(temoin.id, 'level', { brightness: 50 })).status === 409);
  check('volet sur un variateur : 409', (await poste(L, 'cover', { action: 'open' })).status === 409);

  // Scénario et arrêt quotidien : mêmes commandes que pour un relais
  await poste(L, 'switch', { on: true });
  check('proposé dans les scénarios', (await call(admin, 'GET', '/scenarios')).body.options.devices.some((d) => d.id === L));
  r = await call(gest, 'POST', '/scenarios', { name: 'Essai variateur', enabled: true, when: { kind: 'offhours-on', minutes: 240 }, then: { devices: [L] } });
  scenario = (r.body?.scenarios || []).find((s) => s.name === 'Essai variateur')?.id || r.body?.id;
  check('scénario enregistré', r.status < 300 && Boolean(scenario), r.text.slice(0, 300));
  r = await call(gest, 'POST', `/scenarios/${scenario}/run`, {});
  check('scénario : variateur éteint', r.status === 200 && (await lire(L)).status.output === false, r.text.slice(0, 300));
  await poste(L, 'switch', { on: true });
  const d = new Date(Date.now() + 60000), h = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  r = await poste(L, 'settings', { autoOffAt: h }, gest);
  check('arrêt quotidien accepté', r.status === 200 && r.body.autoOffAt === h, r.text);
  check('arrêt quotidien : variateur éteint à l\'heure', Boolean(await jusqua(async () => (await lire(L)).status.output === false, 110000)));
  await poste(L, 'settings', { autoOffAt: null }, gest);

  // Code de commande
  await poste(L, 'settings', { controlCode: '4821' }, admin);
  r = await poste(L, 'level', { brightness: 20 });
  check('code demandé pour l\'intensité', r.status === 403 && r.body.reason === 'code' && (await lire(L)).level === 50, r.text);
  r = await poste(L, 'level', { brightness: 20, code: '4821' });
  check('intensité avec le code', r.status === 200 && r.body.level === 20 && !/(?<![\d.])4821(?!\d)/.test(r.text), r.text);
  await poste(L, 'settings', { controlCode: null }, admin);

  // ---------- Volet ----------
  r = await ajouter({ host: adresse(8431), name: 'Volet du salon' });
  const V = r.body?.id;
  check('volet ajouté : pas un relais', r.status === 201 && r.body.control === 'cover' && r.body.relay === false && r.body.level === null && r.body.status.output === null && JSON.stringify(r.body.cover) === '{"state":"open","position":100,"canPosition":true}' && !r.body.nextAction, r.text);
  check('volet, sans session : 401', (await poste(V, 'cover', { action: 'close' }, null)).status === 401);
  for (const c of [{}, { action: 'casser' }, { action: 'toString' }, { position: 101 }, { position: '' }, { position: true }, { action: 'open', position: 5 }]) check(`commande ${JSON.stringify(c)} : 400`, (await poste(V, 'cover', c)).status === 400);
  r = await poste(V, 'cover', { action: 'close' });
  check('fermeture lancée', r.status === 200 && r.body.cover.state === 'closing', r.text);
  await attendre(1500);
  r = await poste(V, 'cover', { action: 'stop' });
  check('arrêt en route', r.status === 200 && r.body.cover.state === 'stopped' && r.body.cover.position > 0 && r.body.cover.position < 100, r.text);
  r = await poste(V, 'cover', { position: 40 });
  check('position demandée', r.status === 200, r.text);
  let v = await jusqua(async () => { const x = await lire(V); return x.cover.state === 'stopped' && x.cover.position === 40 ? x : null; }, 12000);
  check('position atteinte', Boolean(v), (await lire(V)).cover);
  for (const [a, c] of [['switch', { on: true }], ['timer', { minutes: 5 }], ['planning', { planning: { mode: 'site', offAfter: 10, on: false } }], ['settings', { autoOffAt: '18:00' }], ['settings', { shed: { priority: 1 } }], ['settings', { restartAfterCut: true }]]) {
    r = await poste(V, a, c, admin);
    check(`${a} ${Object.keys(c)[0]} sur un volet : 409`, r.status === 409 && /volet/.test(r.body.error), r.text);
  }
  check('absent des scénarios', !(await call(admin, 'GET', '/scenarios')).body.options.devices.some((x) => x.id === V));
  r = await poste(V, 'settings', { controlCode: '4821' }, admin);
  check('code de commande possible pour un volet', r.status === 200 && r.body.codeLock === true, r.text);
  check('volet sans le code : 403', (await poste(V, 'cover', { action: 'open' })).body.reason === 'code' && (await lire(V)).cover.position === 40);
  r = await poste(V, 'cover', { action: 'open', code: '4821' });
  check('volet avec le code', r.status === 200 && r.body.cover.state === 'opening', r.text);
  ev = (await call(admin, 'GET', '/events?limit=80')).body.filter((e) => e.deviceId === V);
  check('journal : commandes du volet avec leur auteur, jamais allumé ni éteint', ev.some((e) => e.kind === 'cover' && /40 %/.test(e.text) && e.by) && !ev.some((e) => ['on', 'off'].includes(e.kind)), ev);
  r = await call(null, 'GET', '/events');
  check('journal fermé sans session', r.status === 401);

  r = await ajouter({ host: adresse(8432), name: 'Volet neuf' });
  const N = r.body?.id;
  check('volet non calibré : position inconnue', r.status === 201 && r.body.cover.position === null && r.body.cover.canPosition === false, r.text);
  r = await poste(N, 'cover', { position: 50 });
  check('position demandée : 409', r.status === 409 && /calibr/.test(r.body.error), r.text);
  r = await poste(N, 'cover', { action: 'close' });
  check('ouvrir et fermer restent possibles', r.status === 200 && r.body.cover.state === 'closing', r.text);
  await brut.arreter();
  r = await poste(N, 'cover', { action: 'open' });
  check('module éteint : 502, une seule tentative', r.status === 502, r.text);

  // ---------- Par Internet : reconnu à la première connexion ----------
  r = await ajouter({ internet: true, name: 'Variateur distant', type: 'light' });
  const I = r.body?.id, ca = join(dossier, 'ca.crt');
  check('en attente : rien de supposé', r.status === 201 && r.body.control === null, r.text);
  writeFileSync(ca, Buffer.from(await (await fetch(`${B}/certificat/yaxaanaal-autorite.crt`)).arrayBuffer()));
  await simuler(8433, 'dimmer', { MOCK_LIEN: r.body.linkUrl, MOCK_LIEN_CA: ca });
  v = await jusqua(async () => { const x = await lire(I); return x.control === 'brightness' ? x : null; });
  check('variateur reconnu', v?.level === 60 && v.relay === true, v);
  r = await poste(I, 'level', { brightness: 10 });
  check('intensité par la liaison', r.status === 200 && r.body.level === 10, r.text);
  r = await poste(I, 'switch', { on: false });
  ev = (await call(admin, 'GET', '/events?limit=50')).body.find((e) => e.deviceId === I && e.kind === 'off');
  check('extinction par la liaison, auteur noté', r.status === 200 && r.body.status.output === false && /Opérateur/.test(ev?.by || ''), ev);
  r = await ajouter({ internet: true, name: 'Volet distant' });
  const J = r.body?.id;
  await simuler(8434, 'cover', { MOCK_LIEN: r.body.linkUrl, MOCK_LIEN_CA: ca });
  v = await jusqua(async () => { const x = await lire(J); return x.control === 'cover' ? x : null; });
  r = await poste(J, 'cover', { position: 90 });
  check('volet par la liaison : reconnu et commandé', v && r.status === 200 && r.body.cover.state === 'closing', r.text);
} finally {
  if (scenario) await call(admin, 'DELETE', `/scenarios/${scenario}`);
  for (const id of ids) await call(admin, 'DELETE', `/devices/${id}`);
  await arreterTout();
  rmSync(dossier, { recursive: true, force: true });
}
check('banc remis en l\'état', !(await call(admin, 'GET', '/devices')).body.some((d) => ids.includes(d.id)));
fin();

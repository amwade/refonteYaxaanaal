// Modules raccordés par Internet (lib/liens.js), sur 127.0.0.1 seulement, avec de faux modules : jeton jamais gardé en
// clair, identité retenue puis exigée, liste fermée des méthodes, réponses et erreurs, délais, nouvelle adresse, retrait,
// jetons inconnus limités, débit borné. Le HTTPS obligatoire est vérifié par l'essai d'API (tests/api/liens.mjs).
import { createRequire } from 'node:module';
import http from 'node:http';

const require = createRequire(import.meta.url);
const { LinkHub, allowed } = require('../../modules/energie/adapter/liens.js');
const { connectWebSocket } = require('../../core/websocket.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await wait(10); } return fn(); };
const rejects = (p) => p.then(() => null, (e) => e);

const links = [];
let saves = 0;
const ev = { up: [], down: [], refused: [], notify: [] };
const hub = new LinkHub({
  links: () => links, save: () => saves++,
  onUp: (id, o) => ev.up.push({ id, ...o }), onDown: (id) => ev.down.push(id), onRefused: (id) => ev.refused.push(id), onNotify: (id, m) => ev.notify.push(m.method)
});
const server = http.createServer((q, s) => { s.writeHead(404); s.end(); });
server.on('upgrade', (req, socket, head) => hub.accept(req, socket, head, req.url.slice(3), `ip-${req.headers['x-essai'] || 'a'}`));
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `ws://127.0.0.1:${server.address().port}/m/`;

// Faux module : répond aux demandes ; behave(method) → { result } | { error } | 'mute'
async function fakeModule(token, src, behave = () => ({ result: { ok: true } })) {
  const ws = await connectWebSocket(base + token);
  const m = { ws, src, seen: [], closed: null };
  ws.on('message', (t) => {
    const q = JSON.parse(t); m.seen.push(q.method);
    const r = q.method === 'Shelly.GetDeviceInfo' ? { result: { id: src, gen: 3, app: 'S1PMG3' } } : behave(q.method);
    if (r !== 'mute') ws.send(JSON.stringify({ id: q.id, src, dst: q.src, ...r }));
  });
  ws.on('close', (code) => { m.closed = code; });
  return m;
}
const refusedStatus = (token, ip = 'a') => connectWebSocket(base + token).then(() => 101, (e) => e.status);

try {
  // ---------- Liste fermée ----------
  check('méthodes permises : relevés et relais', ['Shelly.GetStatus', 'Shelly.GetDeviceInfo', 'Shelly.GetComponents', 'Switch.Set', 'Switch.Toggle', 'Switch.GetConfig'].every((m) => allowed(m, {})));
  check('réglage de démarrage seul permis', allowed('Switch.SetConfig', { id: 0, config: { initial_state: 'off' } }));
  check('autre réglage du relais refusé', !allowed('Switch.SetConfig', { id: 0, config: { initial_state: 'off', auto_off: true } }) && !allowed('Switch.SetConfig', { id: 0, config: {} }));
  check('Wi-Fi, mise à jour, scripts, liaison, réinitialisation refusés',
    ['Sys.SetConfig', 'WiFi.SetConfig', 'Shelly.Update', 'Script.Create', 'Ws.SetConfig', 'Shelly.FactoryReset', 'Shelly.Reboot', 'Schedule.Create'].every((m) => !allowed(m, {})));

  // ---------- Création ----------
  const a = hub.create();
  check('jeton de 32 signes (base64url)', /^[A-Za-z0-9_-]{32}$/.test(a.token), a.token);
  check('jeton jamais gardé en clair', !JSON.stringify(links).includes(a.token) && /^[0-9a-f]{64}$/.test(links[0].tokenHash));
  check('raccordement enregistré (configuration écrite)', saves === 1 && hub.state(a.id).state === 'waiting');
  let e = await rejects(hub.request(a.id, 'Shelly.GetStatus'));
  check('demande avant raccordement : refus clair', /pas encore raccordé/.test(e?.message || ''), e?.message);

  // ---------- Connexion ----------
  const m1 = await fakeModule(a.token, 'shelly1pmg3-aaa', (meth) => (meth === 'Shelly.GetStatus' ? { result: { 'switch:0': { output: true } } } : meth === 'Switch.Toggle' ? { error: { code: -103, message: 'Invalid argument' } } : 'mute'));
  await until(() => ev.up.length === 1);
  check('module identifié : première connexion signalée', ev.up[0]?.first === true && links[0].shellyId === 'shelly1pmg3-aaa', ev.up);
  check('état « connecté »', hub.state(a.id).state === 'connected');
  const st = await hub.client(a.id).getStatus();
  check('demande et réponse par la liaison', st['switch:0']?.output === true, st);
  e = await rejects(hub.client(a.id).toggle(0));
  check('erreur du module rendue avec son code', /erreur du module \(-103\)/.test(e?.message || ''), e?.message);
  const n = m1.seen.length;
  e = await rejects(hub.client(a.id).call('Sys.SetConfig', { config: {} }));
  await wait(50);
  check('méthode hors liste : refusée sans rien envoyer au module', /non permise/.test(e?.message || '') && m1.seen.length === n, { e: e?.message, seen: m1.seen });
  e = await rejects(hub.request(a.id, 'Switch.GetConfig', { id: 0 }, 200));
  check('module muet : délai dépassé', /Pas de réponse/.test(e?.message || ''), e?.message);
  m1.ws.send(JSON.stringify({ src: 'shelly1pmg3-aaa', method: 'NotifyStatus', params: {} }));
  await until(() => ev.notify.length);
  check('notification du module transmise', ev.notify[0] === 'NotifyStatus');

  // ---------- Autre module avec le même jeton ----------
  const intrus = await fakeModule(a.token, 'shelly1pmg3-zzz');
  await until(() => intrus.closed !== null);
  check('autre module avec la même adresse : refusé (4003)', intrus.closed === 4003 && ev.refused.length === 1, intrus.closed);
  check('le bon module reste connecté', hub.state(a.id).state === 'connected' && m1.closed === null);

  // ---------- Même module qui se reconnecte ----------
  const m1b = await fakeModule(a.token, 'shelly1pmg3-aaa', () => ({ result: { again: true } }));
  await until(() => m1.closed !== null);
  check('reconnexion du même module : ancienne liaison fermée (4000)', m1.closed === 4000 && ev.up.at(-1)?.first === false, m1.closed);
  check('demandes sur la nouvelle liaison', (await hub.client(a.id).getStatus()).again === true);

  // ---------- Coupure ----------
  const pend = rejects(hub.request(a.id, 'Switch.GetConfig', { id: 0 }, 5000));
  m1b.ws.terminate();
  await until(() => ev.down.length === 1);
  check('liaison coupée : signalée, état « coupée »', ev.down[0] === a.id && hub.state(a.id).state === 'disconnected');
  e = await pend;
  check('demande en cours : rejetée à la coupure', /coupée/.test(e?.message || ''), e?.message);
  e = await rejects(hub.request(a.id, 'Shelly.GetStatus'));
  check('demande pendant la coupure : refus clair', /Liaison par Internet coupée/.test(e?.message || ''), e?.message);

  // ---------- Nouvelle adresse ----------
  const m2 = await fakeModule(a.token, 'shelly1pmg3-aaa');
  await until(() => hub.state(a.id).state === 'connected');
  const t2 = hub.renew(a.id);
  await until(() => m2.closed !== null);
  check('nouvelle adresse : liaison en cours fermée (4001)', m2.closed === 4001, m2.closed);
  check('ancienne adresse refusée (404)', await refusedStatus(a.token) === 404);
  check('nouvelle adresse : de nouveau « en attente » (pas une panne)', hub.state(a.id).state === 'waiting', hub.state(a.id));
  const m3 = await fakeModule(t2, 'shelly1pmg3-bbb');
  await until(() => hub.state(a.id).state === 'connected');
  check('nouvelle adresse : un autre module peut prendre la place', links[0].shellyId === 'shelly1pmg3-bbb' && ev.up.at(-1)?.first === true);

  // ---------- Retrait ----------
  hub.remove(a.id);
  await until(() => m3.closed !== null);
  check('retrait : liaison fermée et raccordement effacé', m3.closed === 4004 && links.length === 0, { c: m3.closed, n: links.length });
  check('retrait : adresse refusée (404)', await refusedStatus(t2) === 404);

  // ---------- Débit ----------
  const b = hub.create();
  const m4 = await fakeModule(b.token, 'shelly1pmg3-ccc');
  await until(() => hub.state(b.id).state === 'connected');
  for (let i = 0; i < 450; i++) m4.ws.send(JSON.stringify({ src: 'shelly1pmg3-ccc', method: 'NotifyStatus', params: {} }));
  await until(() => m4.closed !== null);
  check('trop de messages : liaison fermée (4008)', m4.closed === 4008, m4.closed);

  // ---------- Jetons inconnus ----------
  hub.bad.clear(); // les refus précédents de cet essai viennent de la même adresse
  const statuses = [];
  for (let i = 0; i < 21; i++) statuses.push(await refusedStatus('X'.repeat(32)));
  check('jeton inconnu : 404, puis 429 après 20 essais de la même adresse', statuses.slice(0, 20).every((s) => s === 404) && statuses[20] === 429, statuses.slice(18));
  check('jeton à la mauvaise forme : refusé', await refusedStatus('court') === 429); // même adresse, déjà bloquée
  const c = hub.create();
  const m5 = await fakeModule(c.token, 'shelly1pmg3-ddd').catch((e) => ({ refused: e.status }));
  check('jeton valide accepté depuis une adresse bloquée (modules du même site)', !m5.refused && await until(() => hub.state(c.id).state === 'connected') && m5.closed === null, m5.refused || hub.state(c.id));
} finally {
  hub.stop();
  server.close();
}
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

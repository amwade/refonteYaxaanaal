// Compteur lu par le service en ligne de son fabricant : signature, refus, tranches faites d'envois datés, énergie conservée, reprise.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const A = require('../../modules/energie/adapter/service-en-ligne.js');
const D = require('../../modules/energie/service/compteur-differe.js');
const { Meters } = require('../../modules/energie/service/compteurs.js');
const { Shedder } = require('../../modules/energie/service/delestage.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)?.slice(0, 500)}`}`); };
const proche = (a, b, e = 0.05) => Math.abs(a - b) <= e, somme = (l, k = 'wh') => l.reduce((n, w) => n + w[k], 0);
const MIN = 60000, H = 60 * MIN;

// ---------- Signature : exemples publiés par le fabricant ----------
const doc = { id: '1KAD46OrT9HafiKdsXeg', secret: '4OHBOnWOqaEC1mWXOpVL3yV50s0qGSRC', t: '1588925778000', nonce: '5138cc3a9033d69856923fd07b491173', entetes: [['area_id', '29a33e8796834b1efa6'], ['call_id', '8afdb70ab2ed11eb85290242ac130003']] };
check('signature du jeton', A.signer({ ...doc, url: '/v1.0/token?grant_type=1' }) === '9E48A3E93B302EEECC803C7241985D0A34EB944F40FB573C7B5C2A82158AF13E');
check('signature d\'une lecture', A.signer({ ...doc, jeton: '3f4eda2bdec17232f67c0b188af3eec1', url: '/v2.0/apps/schema/users?page_no=1&page_size=50' }) === 'AE4481C692AA80B25F3A7E12C3A5FD9BBF6251539DD78E565A1A72A508A88784');

// ---------- Adaptateur, avec un faux service ----------
const vus = []; let reponse = null, perdus = 0;
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); vus.push(q.url);
  const rep = (o) => r.end(typeof o === 'string' ? o : JSON.stringify(o));
  if (reponse) return rep(reponse);
  if (u.pathname === '/v1.0/token') return rep({ success: true, result: { access_token: `j${vus.length}`, expire_time: 7200 } });
  if (perdus) { perdus--; return rep({ success: false, code: 1010, msg: 'token invalid' }); }
  if (u.pathname.endsWith('/report-logs')) {
    const k = Number((u.searchParams.get('last_row_key') || 'k=0').split('=')[1]), de = Number(u.searchParams.get('start_time'));
    return rep({ success: true, result: { has_more: k < 2, last_row_key: `k=${k + 1}`, logs: [{ code: 'cur_power', value: '1234', event_time: de + (3 - k) * 1000 }, { code: 'add_ele', value: '75', event_time: de + (3 - k) * 1000 }, { code: 'fault', value: '9', event_time: de + 1 }, { code: 'cur_voltage', value: '', event_time: de + 2 }] } });
  }
  return rep({ success: true, result: { properties: [{ code: 'cur_power', value: 1628 }, { code: 'cur_current', value: 761 }, { code: 'cur_voltage', value: 2314 }, { code: 'add_ele', value: 75 }] } });
});
await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
process.env.YAX_SERVICE_COMPTEUR_API = `http://127.0.0.1:${srv.address().port}`;
const acces = { centre: 'us-ouest', accessId: 'monaccessid', secret: 'monsecretbiencache', deviceId: 'appareil0001' };
const c = new A.OnlineClient(acces);
const em = (await c.call('Shelly.GetStatus'))['em1:0'];
check('dernières valeurs : unités, valeurs calculées dites telles', em.act_power === 162.8 && em.voltage === 231.4 && em.current === 0.761 && proche(em.aprt_power, 176.1) && proche(em.pf, 0.92, 0.01) && em.calculated.join() === 'kva,pf', em);
const lus = await c.sent(1.79e12, 1.79e12 + 10000);
check('historique : toutes les pages, dans l\'ordre, mesures inconnues ou vides écartées', lus.length === 6 && lus[0].ts === 1.79e12 + 1000 && lus.filter((x) => x.k === 'w').every((x) => x.x === 123.4) && lus.filter((x) => x.k === 'e').every((x) => x.x === 75), lus);
check('historique : les quatre mesures en un seul appel', vus.some((u) => u.includes('codes=cur_voltage,cur_current,cur_power,add_ele&')), vus);
check('un seul jeton pour plusieurs lectures', vus.filter((u) => u.startsWith('/v1.0/token')).length === 1);
perdus = 1; await c.call('Shelly.GetStatus'); check('jeton remplacé entre-temps : redemandé une fois', vus.filter((u) => u.startsWith('/v1.0/token')).length === 2);
const echec = (p) => p.then(() => null, (e) => e);
check('aucune commande possible', /ne reçoit aucune commande/.test((await echec(c.call('Switch.Set')))?.message));
for (const [code, motif, pause] of [[1004, /Access Secret refusé/, 5], [2007, /autre région/, 60], [28841002, /essai.*terminé/, 60], [28841004, /épuisé/, 60], [9999, /Refus du service en ligne/, 5]]) {
  reponse = { success: false, code, msg: 'Tuya : no permissions from 10.1.2.3, Smart Life' };
  const e = await echec(new A.OnlineClient(acces).call('Shelly.GetStatus'));
  check(`refus ${code} : raison en clair, pause, ni marque, ni adresse, ni accès`, motif.test(e.message) && e.refused && e.pauseMs === pause * MIN && !/tuya|smart|10\.1|monsecret|monaccess|appareil0001/i.test(e.message), e?.message);
}
reponse = '<html>'; let e = await echec(new A.OnlineClient(acces).call('Shelly.GetStatus'));
check('page web à la place du service : dit, pas un refus', /réponse illisible/.test(e.message) && !e.refused, e.message);
reponse = { success: true, result: { access_token: 'x', expire_time: 7200, properties: [{ code: 'switch_1', value: true }] } }; e = await echec(new A.OnlineClient(acces).call('Shelly.GetStatus'));
check('autre appareil : mesures reçues nommées', e.unknown && /switch_1/.test(e.message), e.message);
srv.close(); srv.closeAllConnections?.();
delete process.env.YAX_SERVICE_COMPTEUR_API;

// ---------- Tranches ----------
const J = new Date(2026, 11, 20).getTime(), at = (h, m = 0) => J + h * H + m * MIN, hors = () => 0;
const mesure = (ts, w, v = 230) => [{ ts, k: 'v', x: v }, { ts, k: 'a', x: Math.abs(w) / 207 }, { ts, k: 'w', x: w }], ajout = (ts, x) => ({ ts, k: 'e', x });
const neuf = (h) => ({ dev: 'x', until: at(h), addTs: null, rest: null, last: null });
let s = neuf(8), env = [...mesure(at(8), 600), ...mesure(at(8, 15), 1200), ajout(at(8), 0), ajout(at(8, 30), 450)];
let t = D.build(s, env, at(8, 30), 10 * MIN, hors);
check('puissance gardée d\'un envoi au suivant', t.length === 3 && t[0].avgW === 600 && t[1].avgW === 900 && t[2].avgW === 1200 && t[1].maxW === 1200 && t.every((w) => w.ms === 10 * MIN && w.span === 10 * MIN), t);
check('énergie du compteur : total exact, répartie d\'après la puissance', proche(somme(t), 450) && proche(t[0].wh, 100) && proche(t[1].wh, 150) && proche(t[2].wh, 200), t);
check('tension, courant et puissance apparente de la tranche', t[0].ph[0].join() === '0.6,230,2.9' && proche(t[0].va, 667, 1), t[0]);
t = D.build({ ...neuf(8), addTs: at(8) }, [ajout(at(8, 30), 90)], at(8, 30), 10 * MIN, hors);
check('énergie sans puissance connue : répartie à parts égales, tranches sans durée mesurée', proche(somme(t), 90) && t.every((w) => proche(w.wh, 30) && w.ms === 0 && !w.ph), t);
t = D.build(neuf(8), [...mesure(at(8), 500), ...mesure(at(11), 500)], at(11, 10), 10 * MIN, hors);
check('silence de plus d\'une heure : mesure absente, rien de supposé', proche(somme(t, 'ms'), 70 * MIN, 1) && !t.some((w) => w.ts >= at(9) && w.ts < at(11)), t.map((w) => new Date(w.ts).toLocaleTimeString()));
t = D.build(neuf(8), [ajout(at(8, 20), 500), ajout(at(8, 40), 100)], at(9), 10 * MIN, hors);
check('premier envoi d\'énergie écarté : le début de sa période est inconnu', proche(somme(t), 100), t);
t = D.build({ ...neuf(18), addTs: at(18, 30) }, [...mesure(at(18), 1000), ajout(at(19, 30), 1000)], at(19, 30), 10 * MIN, (a, b) => (a >= at(19) ? 1 : b <= at(19) ? 0 : 0.5));
check('envoi à cheval sur le début de la pointe : part de pointe', proche(somme(t), 1000) && proche(somme(t, 'peakWh'), 500), [somme(t), somme(t, 'peakWh')]);

// Lecture en continu (toutes les 5 min, tranches fermées au fur et à mesure) = lecture d'un seul coup
let graine = 7; const alea = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
const jour = []; let total = 0;
for (let x = at(0); x < at(20); x += Math.round((2 + alea() * 14) * MIN)) if (!(x > at(5) && x < at(7, 30))) jour.push(...mesure(x, Math.round(alea() * 3000)));
for (let x = at(0, 7); x < at(20); x += Math.round((15 + alea() * 50) * MIN)) { const wh = Math.round(alea() * 900); jour.push(ajout(x, wh)); total += wh; }
jour.sort((a, b) => a.ts - b.ts);
const premier = jour.find((x) => x.k === 'e').x, dernier = jour.filter((x) => x.k === 'e').pop().ts;
for (const size of [10 * MIN, 5 * MIN]) {
  let suivi = neuf(0), recus = [], ferme = [];
  for (let now = at(0, 3); now <= at(21); now += 5 * MIN) {
    recus = D.merge(recus, jour.filter((x) => x.ts >= suivi.until && x.ts <= now));
    const f = D.close(suivi, recus, now, hors);
    if (f) { ferme.push(...(size === 10 * MIN ? f.ten : f.fine)); suivi = JSON.parse(JSON.stringify(f.next)); recus = f.sent; }
  }
  const fin = [...ferme, ...D.build(suivi, recus, at(21), size, hors)], dun = D.build(neuf(0), jour, at(21), size, hors);
  check(`tranches de ${size / MIN} min : aucune en double`, new Set(fin.map((w) => w.ts)).size === fin.length, fin.length);
  check(`tranches de ${size / MIN} min : énergie du compteur conservée`, proche(somme(fin), total - premier, 2) && proche(somme(dun), total - premier, 2), [somme(fin), somme(dun), total - premier]);
  check(`tranches de ${size / MIN} min : mêmes qu'en une seule lecture`, fin.length === dun.length && fin.every((w, i) => w.ts === dun[i].ts && w.avgW === dun[i].avgW && w.ms === dun[i].ms && proche(w.wh, dun[i].wh, 0.1)), fin.filter((w, i) => !dun[i] || !proche(w.wh, dun[i].wh, 0.1) || w.avgW !== dun[i].avgW).slice(0, 3));
}
check('envoi d\'énergie très tardif : compté en entier après les tranches fermées', (() => {
  const l = [...mesure(at(0), 100), ajout(at(0, 5), 10), ajout(at(9), 900)], f = D.close(neuf(0), l.slice(0, 4), at(8), hors);
  return f.until === at(2) && proche(somme(D.build(f.next, [...f.sent, l[4]], at(9), 10 * MIN, hors)), 900, 0.5);
})());
check('reprise après plus de 7 jours : le suivi repart, sans énergie inventée', (() => { const r = D.resume({ ...neuf(0), addTs: at(0) }, at(24 * 10)); return r.until === at(24 * 3) && r.addTs === null && r.last === null; })());

// ---------- Compteur ----------
const dir = mkdtempSync(join(tmpdir(), 'yax-en-ligne-'));
try {
  const N = Math.floor(Date.now() / (10 * MIN)) * 10 * MIN; // les tranches de plus de 400 jours seraient écartées : dates proches
  const flux = []; for (let x = N - 40 * H; x <= N + 20 * H; x += 5 * MIN) { flux.push(...mesure(x, 1200)); if (x % (30 * MIN) === 0) flux.push(ajout(x, 600)); }
  let panne = null, muetDepuis = Infinity, enLigne = true, lectures = [], fiches = 0;
  const faux = () => ({ delayed: true, status: A.etat, call: async () => ({ id: 'x' }), online: async () => { fiches++; return enLigne; },
    sent: async (a, b) => { if (panne) throw panne; lectures.push([a, b]); return flux.filter((x) => x.ts >= a && x.ts <= b && x.ts <= muetDepuis); } });
  const config = { meters: [] }, mk = () => new Meters({ config, save: () => {}, dataDir: dir, client: faux, fine: true });
  let M = mk(); M.add({ id: 'c', name: 'Compteur principal', host: 'en-ligne:x', deviceId: 'x', phases: 1, contract: { subscribedKw: 1, peakPrice: 200, offPrice: 100, peakStart: '19:00', peakEnd: '23:00' } });
  let now = N + 2 * MIN; await M.poll('c', now);
  let v = M.view('c', now);
  check('ajout : dernière mesure et son heure, lecture différée dite', v.online && v.state === 'ok' && v.powerKw === 1.2 && v.lastSeen === N && v.delayed && v.countedTo <= N && v.phases[0].v === 230, v);
  check('ajout : la journée écoulée est relue', proche(M.period(M.get('c'), now - 24 * H, now, now).kwh, 28.2, 0.7) && lectures.length === 5, [M.period(M.get('c'), now - 24 * H, now, now), lectures.length]);
  check('énergie comptée par le compteur, pas calculée', !v.extra.calculated.includes('kwh') && v.extra.calculated.includes('pf'), v.extra);
  lectures = []; await M.poll('c', now + 10000); await M.poll('c', now + 4 * MIN);
  check('entre deux lectures : aucun appel', lectures.length === 0, lectures);
  await M.poll('c', now + 5 * MIN); check('lecture toutes les 5 min, en un appel', lectures.length === 1 && lectures[0][1] === now + 5 * MIN && lectures[0][1] - lectures[0][0] <= 40 * MIN, lectures.map((l) => (l[1] - l[0]) / MIN));

  // Coupure d'Internet, refus, reprise
  panne = new Error('Service en ligne du compteur : pas de connexion à Internet'); now += 10 * MIN; await M.poll('c', now);
  check('coupure passagère : la dernière mesure reste, avec son heure', M.view('c', now).online && M.alerts(now).every((a) => !/injoignable/.test(a.title)), M.view('c', now));
  now += 16 * MIN; await M.poll('c', now); v = M.view('c', now);
  check('coupure qui dure : hors ligne, raison dite', !v.online && v.state === 'offline' && v.powerKw === null && /injoignable/.test(M.alerts(now)[0].title), [v.state, M.alerts(now)]);
  panne = Object.assign(new Error('Le nombre d\'appels gratuits du mois est épuisé'), { refused: true, pauseMs: H }); now += MIN; await M.poll('c', now);
  check('refus du service : alerte à part', M.alerts(now)[0].title === 'Lecture de Compteur principal refusée' && /épuisé/.test(M.alerts(now)[0].text), M.alerts(now));
  panne = null; lectures = []; await M.poll('c', now + 59 * MIN); check('après un refus : plus aucun appel pendant une heure', lectures.length === 0);

  // Arrêt de la plateforme de 9 h : tout est rattrapé, comme si elle ne s'était pas arrêtée
  const avant = JSON.parse(readFileSync(join(dir, 'compteurs.json'), 'utf8')).c;
  check('suivi gardé sans aucun accès', avant.follow.dev === 'x' && Object.keys(avant).join() === 'follow', avant);
  M = mk(); now = N + 12 * H + 2 * MIN; lectures = []; await M.poll('c', now); let m = M.get('c');
  const tout = [...m.windows, ...m.pending], attendu = (tout[tout.length - 1].ts - tout[0].ts) / (10 * MIN) + 1;
  check('après un arrêt : aucune tranche manquante ni en double', tout.length === attendu && new Set(tout.map((w) => w.ts)).size === attendu, [tout.length, attendu]);
  const p = M.period(m, N - 10 * H, N + 12 * H, now);
  check('après un arrêt : énergie et part mesurée complètes', proche(p.kwh, 26.4, 0.7) && p.coverage >= 99 && p.maxKw === 1.2 && proche(p.pf, 0.9, 0.01), p);
  const lignes = readFileSync(join(dir, 'compteurs', 'c.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  check('fichier : tranches fermées, une ligne chacune, 5 min à part', lignes.length === m.windows.length && readFileSync(join(dir, 'compteurs', 'c.5min.jsonl'), 'utf8').trim().split('\n').length === 2 * lignes.length, lignes.length);
  check('courbe : tranches ouvertes comprises', M.curve(m, now - H, now, now).filter((x) => x.avgKw === 1.2).length >= 5, M.curve(m, now - H, now, now));

  // Puissance souscrite dépassée : l'alerte dit l'heure de la mesure
  const al = M.alerts(now).find((a) => /dépassée/.test(a.title));
  check('dépassement : heure de la mesure, pas « la dernière minute »', /à la mesure de \d\d:\d\d/.test(al?.text) && !/dernière minute/.test(al.text), al);

  // Délestage : jamais sur des mesures en retard
  const Sh = new Shedder({ file: join(dir, 'd.json'), devices: () => new Map([['a', { cfg: { id: 'a', name: 'Clim', shed: { priority: 1 } }, online: true, status: { output: true, apower: 900 } }]]), meters: M, sites: { of: () => 'principal' }, hasRelay: () => true, switchDevice: async () => { throw new Error('commande'); } });
  M.cfg('c').shed = { mode: 'on', holdMin: 1 };
  for (let i = 0; i < 12; i++) await Sh.tick(now + i * 15000);
  check('délestage : aucune décision, indisponible et dit', Sh.view('c', now).decisions.length === 0 && Sh.view('c', now).mode === 'off' && /retard/.test(Sh.view('c', now).unavailable), Sh.view('c', now));
  check('délestage : réglage refusé', (await echec(Sh.setSettings('c', { mode: 'on' })))?.status === 409);

  // Compteur qui se tait, puis remplacé
  muetDepuis = now; enLigne = false; now += 50 * MIN; await M.poll('c', now);
  check('silence de moins d\'une heure : encore en ligne, sans appel de plus', M.view('c', now).online && fiches === 0, fiches);
  now += 20 * MIN; await M.poll('c', now);
  check('silence de plus d\'une heure : hors ligne, alimentation et Wi-Fi à vérifier', !M.view('c', now).online && /Wi-Fi/.test(M.view('c', now).lastError) && fiches === 1, M.view('c', now).lastError);
  muetDepuis = Infinity; config.meters[0].deviceId = 'y'; M.reconnect('c'); await M.poll('c', now); m = M.get('c');
  check('autre appareil : le suivi repart après la dernière tranche', m.follow.dev === 'y' && M.view('c', now).online && new Set(m.windows.map((w) => w.ts)).size === m.windows.length, m.follow);
  M.remove('c'); check('retrait : suivi oublié', !('c' in JSON.parse(readFileSync(join(dir, 'compteurs.json'), 'utf8'))));
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

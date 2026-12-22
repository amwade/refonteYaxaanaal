// Outil de raccordement (lib/raccordement.js), sur 127.0.0.1 seulement : code de raccordement (forme, refus, localhost),
// plateforme vérifiée par l'empreinte de son autorité avant tout contact avec le module, aucune écriture dans le module
// tant qu'une vérification échoue (MQTT, autre serveur, mot de passe refusé, mot de passe trop court), ordre des
// écritures, ancien réglage gardé sans jeton ni mot de passe, nouveau raccordement, rétablissement.
// Fausse plateforme en HTTPS (autorité créée par lib/tls.js dans un dossier temporaire) et faux module en HTTP.
import { createRequire } from 'node:module';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const R = require('../../modules/energie/adapter/raccordement.js');
const { TlsManager } = require('../../modules/systeme/service/tls.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)?.slice(0, 300)}`}`); };
const rejects = (p) => p.then(() => null, (e) => e);
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---------- Code de raccordement ----------
const TOKEN = crypto.randomBytes(24).toString('base64url');
const FP = crypto.createHash('sha256').update('autorite').digest('base64url');
const code = R.makeCode({ url: `wss://plateforme.exemple:3443/m/${TOKEN}`, fp: FP, name: 'Climatiseur bureau' });
const c = R.readCode(code);
check('code : relu (adresse, empreinte, nom)', c.url.endsWith(TOKEN) && c.fp === FP && c.name === 'Climatiseur bureau' && c.host === 'plateforme.exemple:3443' && c.origin === 'https://plateforme.exemple:3443', c);
check('code : espaces et retours à la ligne ignorés', R.readCode(` ${code.slice(0, 20)}\n${code.slice(20)} `).token === TOKEN);
check('code : empreinte absente permise (certificat reconnu partout)', R.readCode(R.makeCode({ url: `wss://p.exemple/m/${TOKEN}` })).fp === null);
const enc = (o) => R.PREFIX + Buffer.from(JSON.stringify(o)).toString('base64url');
const bad = [
  ['autre préfixe', `YAX1-${code.slice(6)}`],
  ['contenu illisible', 'YAXM1-%%%'],
  ['adresse ws:// (sans TLS)', enc({ u: `ws://p.exemple/m/${TOKEN}`, f: FP })],
  ['autre chemin', enc({ u: `wss://p.exemple/api/${TOKEN}`, f: FP })],
  ['jeton trop court', enc({ u: 'wss://p.exemple/m/abc', f: FP })],
  ['identifiants dans l\'adresse', enc({ u: `wss://moi:secret@p.exemple/m/${TOKEN}`, f: FP })],
  ['empreinte mal formée', enc({ u: `wss://p.exemple/m/${TOKEN}`, f: 'abc' })],
  ['trop long', `${code}${'A'.repeat(800)}`]
];
for (const [nom, s] of bad) { const e = (() => { try { R.readCode(s); return null; } catch (x) { return x; } })(); check(`code refusé : ${nom}`, e && e.status === 400 && /Code de raccordement invalide/.test(e.message), e?.message); }
const local = R.makeCode({ url: `wss://127.0.0.1:3444/m/${TOKEN}`, fp: FP });
const eLocal = (() => { try { R.readCode(local); return null; } catch (x) { return x; } })();
check('code « localhost » refusé (un module ne peut pas joindre le PC de la plateforme)', eLocal && /localhost/.test(eLocal.message));
check('code « localhost » permis en mode essai', R.readCode(local, { loopback: true }).host === '127.0.0.1:3444');
check('ha1 : sha256(admin:identifiant:mot de passe)', R.ha1('m-1', 'abc') === sha256('admin:m-1:abc'));

// ---------- Fausse plateforme HTTPS (autorité locale, certificat pour 127.0.0.1) ----------
const dir = mkdtempSync(join(tmpdir(), 'yax-raccordement-'));
const tlsm = new TlsManager({ dataDir: dir, logEvent: () => {} });
const st = tlsm.ensure();
const caDer = tlsm.caDer();
const platHits = [];
const plat = https.createServer({ key: st.key, cert: st.cert }, (q, s) => {
  platHits.push(q.url);
  if (q.url === '/certificat/yaxaanaal-autorite.crt') { s.writeHead(200); return s.end(caDer); }
  if (q.url === '/certificat/info.json') { s.writeHead(200, { 'Content-Type': 'application/json' }); return s.end('{}'); }
  s.writeHead(404); s.end();
});
await new Promise((r) => plat.listen(0, '127.0.0.1', r));
const platUrl = `wss://127.0.0.1:${plat.address().port}/m/${TOKEN}`;
const goodCode = R.makeCode({ url: platUrl, fp: crypto.createHash('sha256').update(caDer).digest('base64url'), name: 'Prise essai' });

// ---------- Faux module (réseau local, digest SHA-256 comme un vrai module) ----------
function fakeModule({ id = 'module-essai-1', password = '', ws = { enable: false, server: null, ssl_ca: 'ca.pem' }, mqtt = null, emptyOk = true, refusApres = 0 } = {}) {
  const m = { id, ha1: password ? sha256(`admin:${id}:${password}`) : null, ws: { ...ws }, wsOn: { ...ws }, userCa: null, calls: [], authTries: 0, up: Date.now() - 3600e3, down: 0, nonces: new Set(), refus: 0 };
  m.server = http.createServer((q, s) => {
    if (Date.now() < m.down) return s.destroy();
    const chunks = [];
    q.on('data', (x) => chunks.push(x));
    q.on('end', () => {
      if (q.url === '/shelly') { s.writeHead(200); return s.end(JSON.stringify({ id, mac: 'AABBCC000001', gen: 3, app: 'S1PMG3', auth_en: Boolean(m.ha1), auth_domain: m.ha1 ? id : null })); }
      if (q.method !== 'POST' || q.url !== '/rpc') { s.writeHead(404); return s.end('{}'); }
      const f = JSON.parse(Buffer.concat(chunks).toString());
      const h = q.headers.authorization || '';
      if (m.ha1) {
        const p = {}; h.replace(/(\w+)=("([^"]*)"|[^,\s]+)/g, (_, k, v, qq) => { p[k] = qq !== undefined ? qq : v; });
        if (h) m.authTries++;
        // Heure réglée pendant l'échange, après un redémarrage : le défi en cours ne vaut plus rien (vrai module, 12 déc. 2026)
        if (h && m.refus > 0) { m.refus--; m.nonces.clear(); }
        const good = h && m.nonces.has(p.nonce) && p.response === sha256(`${m.ha1}:${p.nonce}:${p.nc}:${p.cnonce}:${p.qop}:${sha256(`POST:${p.uri}`)}`);
        if (!good) { const n = crypto.randomBytes(4).toString('hex'); m.nonces.add(n); s.writeHead(401, { 'WWW-Authenticate': `Digest qop="auth", realm="${id}", nonce="${n}", algorithm=SHA-256` }); return s.end(); }
      }
      m.calls.push(f.method);
      const P = f.params || {};
      const res = (result) => { s.writeHead(200); s.end(JSON.stringify({ id: f.id, src: id, result })); };
      switch (f.method) {
        case 'Ws.GetConfig': return res({ ...m.ws });
        case 'Mqtt.GetConfig': return mqtt ? res(mqtt) : (s.writeHead(200), s.end(JSON.stringify({ id: f.id, src: id, error: { code: 404, message: 'No handler' } })));
        case 'Shelly.SetAuth': m.setAuth = P; m.ha1 = P.ha1; return res(null);
        case 'Shelly.PutUserCA': m.userCa = P.data; m.append = P.append; return res({ len: P.data.length });
        case 'Ws.SetConfig':
          if ('server' in P.config && (typeof P.config.server !== 'string' || (!emptyOk && P.config.server === ''))) { m.calls.push('refus server'); s.writeHead(200); return s.end(JSON.stringify({ id: f.id, src: id, error: { code: -103, message: "Invalid argument 'server': string is expected!" } })); }
          Object.assign(m.ws, P.config); if (m.ws.server === '') m.ws.server = null; return res({ restart_required: true });
        case 'Shelly.GetStatus': return res({ sys: { uptime: Math.floor((Date.now() - m.up) / 1000) } });
        case 'Shelly.Reboot': setTimeout(() => { m.down = Date.now() + 300; m.up = Date.now() + 300; m.wsOn = { ...m.ws }; m.refus = refusApres; m.nonces.clear(); }, 50); return res(null);
        case 'Ws.GetStatus': return res({ connected: Boolean(m.wsOn.enable && m.wsOn.server === platUrl && m.userCa) });
        default: s.writeHead(200); return s.end(JSON.stringify({ id: f.id, src: id, error: { code: 404, message: 'No handler' } }));
      }
    });
  });
  return new Promise((r) => m.server.listen(0, '127.0.0.1', () => { m.address = `127.0.0.1:${m.server.address().port}`; r(m); }));
}
const WRITES = ['Shelly.SetAuth', 'Shelly.PutUserCA', 'Ws.SetConfig', 'Shelly.Reboot'];
const wrote = (m) => m.calls.filter((x) => WRITES.includes(x));
const memStore = () => { const o = {}; return { o, get: (id) => o[id] || null, put: (id, r) => { o[id] = JSON.parse(JSON.stringify(r)); }, drop: (id) => { delete o[id]; } }; };
const ui = () => { const s = []; return { s, start: (k) => s.push(`+${k}`), done: (k) => s.push(`=${k}`), skip: (k) => s.push(`-${k}`) }; };
const T = { restartMs: 5000, connectMs: 3000, pollMs: 100, refusMs: 100 };
const run = (o) => R.raccorder({ loopback: true, timing: T, ...o }, ui());
const PW = crypto.randomBytes(9).toString('base64url');

try {
  // Plateforme d'abord : empreinte fausse → rien n'est demandé au module
  let m = await fakeModule();
  let store = memStore();
  const wrongFp = R.makeCode({ url: platUrl, fp: FP });
  let e = await rejects(run({ address: m.address, code: wrongFp, newPassword: PW, store }));
  check('empreinte fausse : refus', e && /ne correspond pas au code/.test(e.message), e?.message);
  check('empreinte fausse : module jamais contacté', m.calls.length === 0 && Object.keys(store.o).length === 0, m.calls);
  e = await rejects(run({ address: m.address, code: R.makeCode({ url: platUrl }), newPassword: PW, store }));
  check('sans empreinte : certificat local non reconnu par les autorités du système', e && /Certificat de la plateforme non reconnu/.test(e.message), e?.message);
  e = await rejects(run({ address: m.address, code: goodCode, newPassword: 'court', store }));
  check('module sans mot de passe : mot de passe trop court refusé, rien écrit', e && e.needPassword && wrote(m).length === 0, e?.message);

  // MQTT déjà réglé avec l'autorité déposée : arrêt avant toute écriture
  const mq = await fakeModule({ id: 'module-essai-mqtt', mqtt: { enable: true, ssl_ca: 'user_ca.pem' } });
  e = await rejects(run({ address: mq.address, code: goodCode, newPassword: PW, store }));
  check('MQTT avec autorité déposée : arrêt, rien écrit, rien gardé', e && /MQTT/.test(e.message) && wrote(mq).length === 0 && !store.get('module-essai-mqtt'), mq.calls);
  mq.server.close();

  // Autre serveur déjà réglé : confirmation demandée
  const other = await fakeModule({ id: 'module-essai-autre', password: PW, ws: { enable: true, server: 'wss://autre.exemple/x', ssl_ca: 'ca.pem' } });
  e = await rejects(run({ address: other.address, code: goodCode, password: PW, store }));
  check('autre serveur : confirmation demandée (needReplace), rien écrit', e && e.needReplace === 'autre.exemple' && wrote(other).length === 0, e?.message);

  // Mot de passe refusé : un seul essai authentifié, rien écrit
  const tries0 = other.authTries;
  e = await rejects(run({ address: other.address, code: goodCode, password: `${PW}x`, replace: true, store }));
  check('mot de passe refusé : message clair', e && e.status === 403 && /refusé/.test(e.message), e?.message);
  check('mot de passe refusé : un seul essai, rien écrit', other.authTries - tries0 === 1 && wrote(other).length === 0, { tries: other.authTries - tries0, calls: other.calls });

  // Raccordement complet d'un module sans mot de passe
  const u = ui();
  const r = await R.raccorder({ address: m.address, code: goodCode, newPassword: PW, newPassword2: PW, store, loopback: true, timing: T }, u);
  check('raccordé : résultat', r && r.name === 'Prise essai' && r.label === '1PM Gen3', r);
  check('ordre : lectures, mot de passe, autorité, adresse, redémarrage', JSON.stringify(wrote(m)) === JSON.stringify(WRITES) && m.calls.indexOf('Ws.GetConfig') < m.calls.indexOf('Shelly.SetAuth'), m.calls);
  check('mot de passe défini (ha1 du module, utilisateur admin)', m.setAuth?.user === 'admin' && m.setAuth?.realm === 'module-essai-1' && m.setAuth?.ha1 === sha256(`admin:module-essai-1:${PW}`));
  check('autorité déposée en une fois : celle de la plateforme', m.userCa === tlsm.caPem() && m.append === false);
  check('adresse écrite avec l\'autorité déposée', m.ws.enable === true && m.ws.server === platUrl && m.ws.ssl_ca === 'user_ca.pem', m.ws);
  check('étapes toutes faites', ['plateforme', 'module', 'motdepasse', 'autorite', 'adresse', 'redemarrage', 'connexion'].every((k) => u.s.includes(`=${k}`)), u.s);
  const rec = store.get('module-essai-1');
  check('ancien réglage gardé (désactivé) et connexion datée', rec && rec.ws.enable === false && rec.passwordAdded === true && rec.linkedAt > 0 && rec.platform === `127.0.0.1:${plat.address().port}`, rec);
  check('réglage gardé : ni jeton, ni mot de passe, ni code', !JSON.stringify(store.o).includes(TOKEN) && !JSON.stringify(store.o).includes(PW) && !JSON.stringify(store.o).includes('YAXM1'));

  // Nouveau raccordement (nouvelle adresse) : l'ancien réglage d'origine reste
  const calls0 = m.calls.length;
  await R.raccorder({ address: m.address, code: goodCode, password: PW, store, loopback: true, timing: T }, ui());
  check('nouveau raccordement : mot de passe utilisé, pas redéfini', !m.calls.slice(calls0).includes('Shelly.SetAuth'), m.calls.slice(calls0));
  check('nouveau raccordement : réglage d\'origine gardé', store.get('module-essai-1').ws.enable === false && store.get('module-essai-1').passwordAdded === true);

  // Rétablissement
  const calls1 = m.calls.length;
  const back = await R.retablir({ address: m.address, password: PW, store, loopback: true, timing: T }, ui());
  check('rétabli : liaison désactivée, adresse vidée (null refusé comme par un vrai module), redémarrage', back && m.ws.enable === false && m.ws.server === null && !m.calls.slice(calls1).includes('refus server') && m.calls.slice(calls1).includes('Shelly.Reboot'), m.ws);
  const after = m.calls.slice(calls1);
  check('rétabli : mot de passe défini par l\'outil retiré, entre le réglage et le redémarrage', m.ha1 === null && m.setAuth?.ha1 === null
    && after.indexOf('Ws.SetConfig') < after.indexOf('Shelly.SetAuth') && after.indexOf('Shelly.SetAuth') < after.indexOf('Shelly.Reboot'), after);
  check('rétabli : réglage gardé oublié', !store.get('module-essai-1'));
  e = await rejects(R.retablir({ address: m.address, password: PW, store, loopback: true, timing: T }, ui()));
  check('rétablir sans réglage gardé : refus clair', e && e.status === 404, e?.message);

  // Module qui refuserait aussi la chaîne vide : liaison désactivée, adresse laissée
  const strict = await fakeModule({ id: 'module-essai-strict', emptyOk: false });
  await run({ address: strict.address, code: goodCode, newPassword: PW, store });
  await R.retablir({ address: strict.address, password: PW, store, loopback: true, timing: T }, ui());
  check('rétabli sans adresse vide possible : liaison désactivée quand même', strict.ws.enable === false && strict.ha1 === null && strict.calls.indexOf('refus server') > 0 && strict.calls.slice(strict.calls.indexOf('refus server')).filter((x) => x === 'Ws.SetConfig').length === 1, strict.calls);
  strict.server.close();

  // Module qui avait déjà un mot de passe : le rétablissement le laisse
  const ha1Before = other.ha1;
  await run({ address: other.address, code: goodCode, password: PW, replace: true, store });
  const calls2 = other.calls.length;
  await R.retablir({ address: other.address, password: PW, store, loopback: true, timing: T }, ui());
  check('rétabli : mot de passe d\'origine laissé', other.ha1 === ha1Before && !other.calls.slice(calls2).includes('Shelly.SetAuth') && other.ws.server === 'wss://autre.exemple/x', other.calls.slice(calls2));

  // Redémarrage : le module refuse un mot de passe juste tant que son heure n'est pas réglée
  const horloge = await fakeModule({ id: 'module-essai-horloge', refusApres: 3 });
  const uh = ui();
  const rh = await R.raccorder({ address: horloge.address, code: goodCode, newPassword: PW, newPassword2: PW, store, loopback: true, timing: T }, uh).catch((x) => x);
  check('refus passagers après le redémarrage : raccordement terminé', rh && rh.name === 'Prise essai' && uh.s.includes('=connexion'), rh?.message || uh.s);
  horloge.server.close();
  // Refus qui durent : arrêt, jamais de boucle
  const bloque = await fakeModule({ id: 'module-essai-bloque', refusApres: 1000 });
  e = await rejects(run({ address: bloque.address, code: goodCode, newPassword: PW, store }));
  const refusFaits = 1000 - bloque.refus;
  check('refus qui durent après le redémarrage : arrêt après quelques essais', e && e.status === 403 && /redémarr/.test(e.message) && refusFaits > 2 && refusFaits <= 12, { refusFaits, m: e?.message });
  bloque.server.close();

  // Module injoignable
  e = await rejects(run({ address: '127.0.0.1:1', code: goodCode, newPassword: PW, store }));
  check('module injoignable : message', e && /Aucun module ne répond/.test(e.message), e?.message);

  // Adresse du module : réseau local seulement (mot de passe et adresse de raccordement passent en HTTP simple)
  e = await rejects(R.readModule('8.8.8.8'));
  check('adresse publique du module refusée', e && /pas sur un réseau local/.test(e.message), e?.message);
  e = await rejects(R.readModule('127.0.0.1:1'));
  check('127.0.0.1 refusé hors mode essai', e && /pas sur un réseau local/.test(e.message), e?.message);
  e = await rejects(R.readModule('[2001:4860::8888]:80'));
  check('adresse IPv6 publique refusée', e && /pas sur un réseau local/.test(e.message), e?.message);
  check('adresses privées reconnues', ['10.1.2.3', '172.20.0.1', '192.168.1.42', '169.254.1.1', 'fe80::1', 'fd00::1'].every((ip) => R.localIp(ip, false))
    && !['172.32.0.1', '100.64.0.1', '8.8.8.8', '127.0.0.1', '::1'].some((ip) => R.localIp(ip, false)));
  const mr = await R.readModule(m.address, { loopback: true }).catch((x) => x);
  check('module du banc lu en mode essai', mr && mr.address === m.address && mr.gen >= 2, mr?.message || mr);
  m.server.close(); other.server.close();
} finally {
  plat.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

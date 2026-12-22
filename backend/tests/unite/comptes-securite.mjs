// Briques des lots 1 et 2 de la vente en SaaS, sans réseau : écritures sûres, code de mise en service (blocages), TOTP
// (vecteurs de la RFC 6238), codes à recopier, QR code (structure), accès support échu, sauvegarde sans le code du boîtier.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, statSync, readdirSync, appendFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { writeAtomic, readJsonLines } = require('../../core/repository/fichiers.js');
const totp = require('../../modules/comptes/service/totp.js');
const codes = require('../../modules/comptes/service/codes.js');
const { encode, toSvg } = require('../../modules/comptes/service/qr.js');
const { SetupCode } = require('../../modules/comptes/service/mise-en-service.js');
const { AuthManager } = require('../../modules/comptes/service/auth.js');
const { collect } = require('../../modules/systeme/service/sauvegarde.js');

// Signature de la matrice du QR de l'essai, relue par CoreImage (macOS) le 11 déc. 2026 : version 7, masque 2
const QR_SIG = '8610c6e6f17dce2b';
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const throws = (fn) => { try { fn(); return null; } catch (e) { return e; } };
const dir = mkdtempSync(join(tmpdir(), 'yax-saas-'));
const isWin = process.platform === 'win32';

try {
  // ---------- Écritures sûres ----------
  const f = join(dir, 'etat.json');
  writeAtomic(f, '{"a":1}', { mode: 0o600 });
  check('écriture sûre : contenu écrit', readFileSync(f, 'utf8') === '{"a":1}');
  check('écriture sûre : droits 0600', isWin || (statSync(f).mode & 0o777) === 0o600, (statSync(f).mode & 0o777).toString(8));
  writeAtomic(f, '{"a":2}');
  check('écriture sûre : droits du fichier existant gardés', isWin || (statSync(f).mode & 0o777) === 0o600);
  check('écriture sûre : aucun fichier temporaire laissé', !readdirSync(dir).some((n) => n.endsWith('.tmp')), readdirSync(dir));
  writeFileSync(join(dir, 'reste.tmp'), 'tronqué'); // reste d'une coupure pendant une écriture précédente
  writeAtomic(join(dir, 'reste'), 'entier');
  check('écriture sûre : un temporaire abandonné est remplacé', readFileSync(join(dir, 'reste'), 'utf8') === 'entier' && !existsSync(join(dir, 'reste.tmp')));
  const jl = join(dir, 'journal.jsonl');
  writeFileSync(jl, '{"ts":1}\n{"ts":2}\n');
  appendFileSync(jl, '{"ts":3,"te'); // coupure au milieu d'un ajout
  const lines = readJsonLines(jl);
  check('journal : ligne coupée ignorée, les autres gardées', lines.length === 2 && lines[1].ts === 2, lines);

  // ---------- Code de mise en service ----------
  const logs = [];
  const sc = new SetupCode({ dataDir: dir, logEvent: (...a) => logs.push(a) });
  const code = sc.ensure();
  check('mise en service : code de 12 signes sans caractère ambigu', /^[A-HJKMNP-Z2-9]{12}$/.test(code), code);
  check('mise en service : fichier 0600', isWin || (statSync(join(dir, 'mise-en-service.json')).mode & 0o777) === 0o600);
  check('mise en service : même code au redémarrage', sc.ensure() === code);
  check('mise en service : saisie avec tirets et minuscules acceptée', sc.check(codes.formatCode(code).toLowerCase(), 'p1', 'poste p1') === true);
  check('mise en service : code vide refusé (400)', throws(() => sc.check('  ', 'p1', ''))?.status === 400);
  let last = null;
  for (let i = 0; i < 4; i++) last = throws(() => sc.check('ABCD-EFGH-JKMN', 'p2', 'poste p2'));
  check('mise en service : 4e code faux → 403 avec essais restants', last?.status === 403 && /encore 1 essai/.test(last.message), last?.message);
  last = throws(() => sc.check('ABCD-EFGH-JKMN', 'p2', 'poste p2'));
  check('mise en service : 5e code faux → poste bloqué (423)', last?.status === 423, last?.message);
  check('mise en service : bon code refusé pendant le blocage', throws(() => sc.check(code, 'p2', ''))?.status === 423);
  check('mise en service : un autre poste n\'est pas bloqué', sc.check(code, 'p3', '') === true);
  check('mise en service : blocage inscrit au journal, sans le code', logs.length === 1 && !JSON.stringify(logs).includes(code), logs);
  for (let i = 0; i < 15; i++) throws(() => sc.check('XXXX-XXXX-XXXX', `q${i % 4}`, ''));
  last = throws(() => sc.check(code, 'p9', ''));
  check('mise en service : 20 codes faux en tout → tous les postes bloqués 15 min', last?.status === 423 && /boîtier/.test(logs.at(-1)?.[2] || '') === false && sc.lockedUntil > Date.now() + 14 * 60000, [last?.message, sc.lockedUntil - Date.now()]);
  const renewed = sc.renew();
  check('mise en service : nouveau code, l\'ancien ne vaut plus', renewed !== code && sc.read().code === renewed);
  sc.clear();
  check('mise en service : code effacé', !existsSync(join(dir, 'mise-en-service.json')));

  // ---------- TOTP (RFC 6238, annexe B, SHA-1, 6 derniers chiffres) ----------
  const key = Buffer.from('12345678901234567890');
  const secret = totp.base32(key);
  check('base32 : clé de la RFC', secret === 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', secret);
  check('base32 : aller-retour', totp.unbase32(secret).equals(key));
  const vectors = [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']];
  check('TOTP : vecteurs de la RFC 6238', vectors.every(([t, c]) => totp.hotp(key, Math.floor(t / 30)) === c), vectors.map(([t]) => totp.hotp(key, Math.floor(t / 30))));
  const now = 1111111111 * 1000, step = Math.floor(now / 30000);
  check('TOTP : code du moment accepté', totp.verify(secret, '050471', { now }) === step);
  check('TOTP : période précédente acceptée (horloge décalée)', totp.verify(secret, totp.hotp(key, step - 1), { now }) === step - 1);
  check('TOTP : deux périodes d\'écart refusées', totp.verify(secret, totp.hotp(key, step - 2), { now }) === null);
  check('TOTP : code déjà utilisé refusé (rejeu)', totp.verify(secret, '050471', { now, lastStep: step }) === null);
  check('TOTP : saisie avec espace acceptée, lettres refusées', totp.verify(secret, '050 471', { now }) === step && totp.verify(secret, '05O471', { now }) === null);
  check('TOTP : clé neuve de 160 bits', totp.unbase32(totp.newSecret()).length === 20);
  const uri = totp.otpauthUri('JBSWY3DPEHPK3PXP', 'awa · CPGE');
  check('TOTP : adresse otpauth', uri === 'otpauth://totp/Yaxaanaal:awa%20%C2%B7%20CPGE?secret=JBSWY3DPEHPK3PXP&issuer=Yaxaanaal&algorithm=SHA1&digits=6&period=30', uri);

  // ---------- Codes à recopier ----------
  const c10 = codes.randomCode(10);
  check('codes : format par groupes de 5 pour 10 signes', /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(codes.formatCode(c10)));
  check('codes : empreinte et comparaison sans tenir compte des tirets', codes.matchHash(codes.formatCode(c10).toLowerCase(), codes.hashCode(c10)) && !codes.matchHash('AAAAA-AAAAA', codes.hashCode(c10)));

  // ---------- QR code ----------
  const q = encode(uri);
  const finder = (x, y) => [0, 6].every((d) => q.modules[y][x + d] && q.modules[y + d][x]) && !q.modules[y + 1][x + 1] && q.modules[y + 3][x + 3];
  check('QR : taille cohérente avec la version', q.size === q.version * 4 + 17 && q.version >= 5 && q.version <= 8, [q.version, q.size]);
  check('QR : trois repères en coin', finder(0, 0) && finder(q.size - 7, 0) && finder(0, q.size - 7));
  check('QR : module toujours foncé', q.modules[q.size - 8][8] === true);
  // Matrice relue par le lecteur de macOS (CoreImage) le 11 déc. 2026 : toute modification de lib/qr.js doit la redonner
  const sig = (await import('node:crypto')).createHash('sha256').update(q.modules.map((r) => r.map((m) => (m ? 1 : 0)).join('')).join('\n')).digest('hex').slice(0, 16);
  check('QR : matrice identique à celle vérifiée au lecteur', sig === QR_SIG, sig);
  const svg = toSvg('Yaxaanaal', { title: 'Essai <x>' });
  check('QR : image SVG à fond transparent, couleur de la page', svg.startsWith('<svg') && svg.includes('fill="currentColor"') && !svg.includes('<x>'));

  // ---------- Accès support échu ----------
  const adir = mkdtempSync(join(tmpdir(), 'yax-auth-'));
  const ev = [];
  const auth = new AuthManager({ dataDir: adir, logEvent: (...a) => ev.push(a) });
  await auth.setup({ username: 'awa', name: 'Awa Ndiaye', password: 'motdepasse-1' }, 'local', true, 'PC', false);
  const by = { username: 'awa', name: 'Awa Ndiaye', actor: 'Awa Ndiaye · PC' };
  const sup = await auth.openSupport({ days: 1, role: 'manager' }, by);
  check('support : mot de passe de 16 signes montré une fois', /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/.test(sup.password) && !JSON.stringify(auth.list()).includes(sup.password));
  const r1 = await auth.login({ username: 'support', password: sup.password.replace(/-/g, '').toLowerCase() }, 'p1', 'poste p1');
  check('support : connexion avec le mot de passe sans tirets', Boolean(r1.cookie));
  const token = r1.cookie.split('=')[1].split(';')[0];
  const fakeReq = { headers: { cookie: `yax_session=${token}` }, socket: {} };
  check('support : session valable avant l\'échéance', auth.session(fakeReq, 'p1')?.support === true);
  auth.find('support').expiresAt = Date.now() - 1000;
  check('support : session refusée après l\'échéance', auth.session(fakeReq, 'p1') === null);
  const e = await auth.login({ username: 'support', password: sup.password }, 'p1', 'poste p1').catch((x) => x);
  check('support : connexion refusée après l\'échéance', e?.status === 403, e?.message);
  auth.sweep();
  check('support : compte retiré par le ménage, inscrit au journal', !auth.find('support') && ev.some((x) => /échéance/.test(x[2])), ev.map((x) => x[2]));
  check('support : identifiant réservé', throws(() => auth.checkNew({ username: 'support', name: 'X', password: 'motdepasse-2' }))?.status === 400);

  // ---------- Adresse Internet qui change pendant la session (serveur en ligne) ----------
  auth.accounts.push({ username: 'fatou', name: 'Fatou Sarr', role: 'manager' });
  const vu = (secure, cookie) => ({ headers: { cookie: cookie.split(';')[0] }, socket: { encrypted: secure } });
  const fatou = auth.find('fatou');
  const s1 = auth.open(fatou, '198.51.100.1', true).cookie, s2 = auth.open(fatou, '198.51.100.1', false).cookie;
  check('passerelle de site : session HTTPS refusée depuis une autre adresse', auth.session(vu(true, s1), '198.51.100.2') === null);
  auth.roaming = true;
  const moves = () => ev.filter((x) => /autre adresse/.test(x[2])).length;
  check('serveur en ligne : session HTTPS acceptée depuis une autre adresse', auth.session(vu(true, s1), '198.51.100.2')?.username === 'fatou');
  for (let i = 0; i < 5; i++) { auth.session(vu(true, s1), '198.51.100.1'); auth.session(vu(true, s1), '198.51.100.2'); }
  check('serveur en ligne : une seule ligne au journal par nouvelle adresse', moves() === 1 && ev.some((x) => x[1] === 'login' && x[3] === 'poste 198.51.100.2'), moves());
  for (let i = 0; i < 60; i++) auth.session(vu(true, s1), `203.0.113.${i}`);
  check('serveur en ligne : journal borné quand l\'adresse change sans cesse', moves() < 20 && auth.session(vu(true, s1), '203.0.113.200')?.username === 'fatou', moves());
  check('serveur en ligne : session ouverte en HTTP (tunnel) refusée depuis une autre adresse', auth.session(vu(false, s2), '198.51.100.2') === null && auth.session(vu(false, s2), '198.51.100.1')?.username === 'fatou');
  const s2https = s2.replace('yax_session=', '__Host-yax_session=');
  check('serveur en ligne : même jeton HTTP présenté en HTTPS d\'ailleurs, refusé', auth.session(vu(true, s2https), '198.51.100.2') === null);
  auth.tickets.set('t-essai', { username: 'fatou', ip: '198.51.100.1', secure: true, until: Date.now() + 60000, tries: 0 });
  fatou.totp = { secret: totp.newSecret(), since: Date.now(), lastStep: -1, backup: [] };
  const bon = totp.hotp(totp.unbase32(fatou.totp.secret), Math.floor(Date.now() / 30000));
  auth.roaming = false;
  const t1 = await auth.login2({ ticket: 't-essai', code: bon }, '198.51.100.3', 'poste 198.51.100.3', true).catch((x) => x);
  check('passerelle de site : ticket de double authentification refusé ailleurs (401)', t1?.status === 401, t1?.message);
  auth.tickets.set('t-essai', { username: 'fatou', ip: '198.51.100.1', secure: true, until: Date.now() + 60000, tries: 0 });
  auth.roaming = true;
  const t2 = await auth.login2({ ticket: 't-essai', code: bon }, '198.51.100.3', 'poste 198.51.100.3', true).catch((x) => x);
  check('serveur en ligne : code de double authentification accepté après un changement d\'adresse', /^__Host-yax_session=/.test(t2?.cookie || ''), t2?.message);
  rmSync(adir, { recursive: true, force: true });

  // ---------- Sauvegarde : le code du boîtier n'en fait pas partie ----------
  const bdir = mkdtempSync(join(tmpdir(), 'yax-bk-'));
  writeFileSync(join(bdir, 'config.json'), '{}');
  writeFileSync(join(bdir, 'mise-en-service.json'), '{"code":"ABCDEFGHJKMN"}');
  writeFileSync(join(bdir, 'events.jsonl'), '');
  const files = collect(join(bdir, 'config.json'), bdir).map((x) => x.path);
  check('sauvegarde : mise-en-service.json exclu', files.includes('data/events.jsonl') && !files.some((p) => p.includes('mise-en-service')), files);
  rmSync(bdir, { recursive: true, force: true });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

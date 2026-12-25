// Essai du stockage PostgreSQL + S3 (hors de tests/lancer.mjs : il demande les deux services).
//   YAX_STOCKAGE_ESSAIS=<stockage.json d'essai> node tests/base/persistance.mjs <dossier neuf>
// Utiliser une base et un compartiment réservés aux essais. La passerelle du banc est arrêtée, ses fichiers de données
// effacés, puis relancée : tout doit revenir de la base.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, openSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { B, attendre, call, check, fin, login } from '../api/outils.mjs';

const require = createRequire(import.meta.url);
const P = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BANC = resolve(P, '../.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs');
const DIR = resolve(process.argv[2]), DATA = join(DIR, 'data');
const reglage = JSON.parse(readFileSync(process.env.YAX_STOCKAGE_ESSAIS, 'utf8'));
if (!/essais/.test(reglage.postgres.database)) throw new Error('La base d’essai doit contenir « essais » dans son nom');
delete process.env.YAX_STOCKAGE; delete process.env.YAX_STOCKAGE_MIROIR;

// Relais TCP devant PostgreSQL, pour couper la base sans toucher au service
const vraiPort = reglage.postgres.port, liaisons = new Set();
const relais = net.createServer((a) => {
  const b = net.connect(vraiPort, '127.0.0.1');
  for (const s of [a, b]) { liaisons.add(s); s.on('error', () => {}); s.on('close', () => { a.destroy(); b.destroy(); }); }
  a.pipe(b); b.pipe(a);
});
const ouvrirRelais = () => new Promise((ok) => relais.listen(15432, '127.0.0.1', ok));
const couperRelais = () => { relais.close(); liaisons.forEach((s) => s.destroy()); liaisons.clear(); };

const enfants = [];
const lancer = (args, env = {}) => new Promise((ok, ko) => {
  const c = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: 'ignore' });
  c.on('exit', (code) => (code ? ko(new Error(`${args.join(' ')} : code ${code}`)) : ok()));
});
let passerelle = null;
const demarrer = async () => {
  const log = openSync(join(DIR, 'passerelle.log'), 'a');
  passerelle = spawn(process.execPath, ['server.js'], { cwd: P, env: { ...process.env, YAX_CONFIG: join(DIR, 'config.json'), PORT: '3001', HTTPS_PORT: '3444', YAX_SUPERVISED: '1' }, stdio: ['ignore', log, log] });
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`${B}/api/auth/me`)).ok) return; } catch {} await attendre(250); }
  throw new Error(`passerelle non démarrée : voir ${join(DIR, 'passerelle.log')}`);
};
const sortie = () => new Promise((ok) => (passerelle.exitCode !== null ? ok() : passerelle.once('exit', ok)));
const arreter = async () => { passerelle.kill('SIGTERM'); await sortie(); };

const { Client } = require(join(P, 'node_modules/pg'));
const secret = (f) => readFileSync(f, 'utf8').trim();
const sql = async (q, p) => {
  const c = new Client({ ...reglage.postgres, port: vraiPort, password: secret(reglage.postgres.passwordFile) });
  await c.connect();
  try { return (await c.query(q, p)).rows; } finally { await c.end(); }
};

try {
  await ouvrirRelais();
  await lancer([BANC, 'preparer', DIR]);
  writeFileSync(join(DIR, 'stockage.json'), JSON.stringify({ ...reglage, postgres: { ...reglage.postgres, port: 15432 } }));
  // Historique présent avant la première mise en base : il doit être importé
  mkdirSync(DATA, { recursive: true });
  const t0 = Math.floor(Date.now() / 300000) * 300000 - 3600000;
  writeFileSync(join(DATA, 'lampe-hall.jsonl'), Array.from({ length: 10 }, (_, i) => JSON.stringify({ ts: t0 + i * 300000, avgPower: 40 + i, maxPower: 60, energyWh: 3.5, voltage: 230, current: 0.2, tempC: 31, samples: 30 })).join('\n') + '\n');
  writeFileSync(join(DATA, 'events.jsonl'), JSON.stringify({ ts: t0, deviceId: 'lampe-hall', kind: 'info', text: 'Événement importé', detail: '' }) + '\n');
  // Compteur principal et production solaire mesurés il y a 90 jours : gardés 400 jours, donc encore là après un redémarrage
  const vieux = Math.floor(Date.now() / 3600000) * 3600000 - 90 * 86400000;
  const tranches = (pas) => Array.from({ length: 60 / pas }, (_, i) => JSON.stringify({ ts: vieux + i * pas * 60000, avgW: 6000, maxW: 6500, wh: 100 * pas, peakWh: 0, span: pas * 60000 - 10000 })).join('\n') + '\n';
  mkdirSync(join(DATA, 'compteurs')); mkdirSync(join(DATA, 'solaire'));
  writeFileSync(join(DATA, 'compteurs', 'compteur-essai.jsonl'), tranches(10));
  writeFileSync(join(DATA, 'compteurs', 'compteur-essai.5min.jsonl'), tranches(5));
  writeFileSync(join(DATA, 'solaire', 'solaire-essai.jsonl'), tranches(10));
  writeFileSync(join(DATA, 'climatiseur-salle-1.jsonl'), JSON.stringify({ ts: vieux, avgPower: 900, maxPower: 950, energyWh: 75, samples: 30 }) + '\n');
  const conf = JSON.parse(readFileSync(join(DIR, 'config.json'), 'utf8'));
  conf.meters = [{ id: 'compteur-essai', name: 'Compteur essai', host: '127.0.0.1:9', phases: 1, addedAt: vieux }]; // port fermé : seul l'historique compte
  writeFileSync(join(DIR, 'config.json'), JSON.stringify(conf));
  for (const [profil, port] of [['lampe', 8081], ['clim', 8084]]) enfants.push(spawn(process.execPath, [join(P, 'tools/mock-shelly.js'), String(port), '', profil], { env: { ...process.env, MOCK_HOST: '127.0.0.1' }, stdio: 'ignore' }));
  enfants.push(spawn(process.execPath, [join(P, 'tools/mock-access.js'), 'hikvision', '8096', 'admin', 'demo1234'], { env: { ...process.env, MOCK_HOST: '127.0.0.1' }, stdio: 'ignore' }));
  await attendre(800);
  await demarrer();
  await lancer([BANC, 'comptes', DIR]);
  const admin = await login('admin');

  // ---------- écritures ----------
  let r = await call(admin, 'POST', '/settings', { siteName: 'Site en base' });
  check('réglage du site', r.status === 200, r.body);
  r = await call(admin, 'POST', '/scenarios', { name: 'Essai base', when: { kind: 'offhours-on', minutes: 30 }, then: { switch: 'off', types: ['light'] } });
  check('scénario créé', r.status === 201, r.body);
  r = await call(admin, 'POST', '/devices/lampe-hall/switch', { on: true });
  check('commande de relais', r.status === 200, r.body);
  r = await call(admin, 'POST', '/access/terminals', { brand: 'hikvision', name: 'Entrée', host: '127.0.0.1:8096', username: 'admin', password: 'demo1234' });
  check('terminal ajouté', r.status === 201, r.body);
  const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7), Buffer.from([0xff, 0xd9])]);
  r = await call(admin, 'POST', '/access/users', { name: 'Personne Essai', pin: '481516', card: '778899', photo: photo.toString('base64') });
  check('personne avec photo et code', r.status === 201, r.body);
  const uid = r.body?.id;
  r = await call(admin, 'POST', '/access/users', { name: 'À Retirer', photo: photo.toString('base64') });
  const retiree = r.body?.id;
  r = await call(admin, 'DELETE', `/access/users/${retiree}`);
  check('seconde personne retirée', r.status === 200, r.body);
  await attendre(4000);
  await fetch('http://127.0.0.1:8096/simulateur/action', { method: 'POST', body: JSON.stringify({ action: 'face', user: uid }) });
  let passages = [];
  for (let i = 0; i < 30 && !passages.length; i++) { await attendre(500); passages = (await call(admin, 'GET', '/access/events')).body || []; }
  check('passage relevé sur le terminal', passages.length > 0, passages);

  const face = async (cookie) => Buffer.from(await (await fetch(`${B}/api/access/users/${uid}/face`, { headers: { Cookie: cookie } })).arrayBuffer());
  const vue = async (cookie) => ({
    site: (await call(cookie, 'GET', '/config')).body.siteName,
    scenarios: (await call(cookie, 'GET', '/scenarios')).body.scenarios.map((s) => s.name),
    personnes: JSON.stringify((await call(cookie, 'GET', '/access/users')).body).replace(/"(sync|terminals)":[^}\]]*[}\]]/g, ''),
    photo: (await face(cookie)).equals(photo),
    comptes: (await call(cookie, 'GET', '/auth/accounts')).body.accounts.map((a) => `${a.username}:${a.role}`).join(),
    mesures: JSON.stringify((await call(cookie, 'GET', '/devices/lampe-hall/history?hours=24')).body).match(/"ts":\d+/g)?.slice(0, 10).join(),
    journal: (await call(cookie, 'GET', '/events')).text,
    passages: JSON.stringify(((await call(cookie, 'GET', '/access/events')).body || []).map((e) => [e.ts, e.type, e.userName || e.name]))
  });
  const donnees = async (cookie, pas) => (await call(cookie, 'GET', `/meters/compteur-essai/export.csv?from=${vieux}&to=${vieux + 3600000}&step=${pas}`)).text;
  const avant = await vue(admin);
  check('photo relue à l’identique', avant.photo);
  const compteurAvant = { h: await donnees(admin, 60), m5: await donnees(admin, 5) };
  check('compteur principal : données d’il y a 90 jours, à 1 h et à 5 min', compteurAvant.h.trim().split('\n').length === 2 && compteurAvant.m5.trim().split('\n').length === 13, compteurAvant);
  check('historique et journal importés visibles', avant.mesures?.includes(String(t0)) && avant.journal.includes('Événement importé'), avant.mesures);

  // ---------- base coupée ----------
  couperRelais();
  r = await call(admin, 'POST', '/settings', { siteName: 'Modifié base coupée' });
  check('base coupée : la passerelle répond et accepte le réglage', r.status === 200, r.status);
  await attendre(1500);
  check('base coupée : la passerelle tourne toujours', passerelle.exitCode === null);
  await ouvrirRelais();
  let lu = null;
  for (let i = 0; i < 90 && lu !== 'Modifié base coupée'; i++) { await attendre(500); lu = (await sql("SELECT contenu->>'siteName' AS n FROM sites.documents WHERE chemin = 'config.json' ORDER BY maj DESC LIMIT 1"))[0]?.n; }
  check('base revenue : réglage écrit après coup', lu === 'Modifié base coupée', lu);

  // ---------- redémarrage sans aucun fichier de données ----------
  await arreter();
  const espace = secret(join(DATA, 'stockage.id'));
  for (const f of readdirSync(DATA)) if (!['stockage.id', 'tls', 'acces'].includes(f)) rmSync(join(DATA, f), { recursive: true, force: true });
  for (const f of readdirSync(join(DATA, 'acces'))) if (f !== 'cle.bin') rmSync(join(DATA, 'acces', f), { recursive: true, force: true });
  writeFileSync(join(DIR, 'config.json'), '{}\n');
  couperRelais(); // la base répond après la passerelle
  const plusTard = attendre(5000).then(ouvrirRelais);
  await demarrer();
  await plusTard;
  check('base en retard au démarrage : la passerelle l’attend', passerelle.exitCode === null);
  const admin2 = await login('admin');
  const apres = await vue(admin2);
  check('après redémarrage : nom du site', apres.site === 'Modifié base coupée', apres.site);
  check('après redémarrage : scénarios', apres.scenarios.join() === 'Essai base', apres.scenarios);
  check('après redémarrage : comptes et rôles', apres.comptes === avant.comptes && apres.comptes.split(',').length === 3, apres.comptes);
  check('après redémarrage : personne (et pas la retirée)', apres.personnes.includes('Personne Essai') && !apres.personnes.includes('À Retirer'), apres.personnes);
  check('après redémarrage : photo identique', apres.photo);
  check('après redémarrage : mesures', apres.mesures === avant.mesures, apres.mesures);
  check('après redémarrage : compteur principal d’il y a 90 jours, à 1 h', await donnees(admin2, 60) === compteurAvant.h, await donnees(admin2, 60));
  check('après redémarrage : compteur principal d’il y a 90 jours, à 5 min', await donnees(admin2, 5) === compteurAvant.m5, await donnees(admin2, 5));
  check('après redémarrage : journal', apres.journal.includes('Événement importé') && apres.journal.includes('Scénario') === avant.journal.includes('Scénario'), apres.journal.slice(0, 200));
  check('après redémarrage : passages du contrôle d’accès', apres.passages !== '[]' && apres.passages.includes(avant.passages.slice(2, -2)), apres.passages);
  check('aucun fichier de données réécrit sur le disque', !existsSync(join(DATA, 'comptes.json')) && !existsSync(join(DATA, 'events.jsonl')) && !existsSync(join(DATA, 'acces', 'utilisateurs.json')));

  // ---------- contenu des bases ----------
  const n = async (t) => Number((await sql(`SELECT count(*) AS n FROM ${t} WHERE espace = $1`, [espace]))[0].n);
  const comptes = {};
  for (const t of ['comptes.comptes', 'acces.personnes', 'acces.terminaux', 'energie.equipements', 'alertes.scenarios', 'mesures.releves', 'journal.evenements', 'acces.passages', 'acces.fichiers', 'sites.espaces']) comptes[t] = await n(t);
  console.log('    lignes :', JSON.stringify(comptes));
  check('lignes : comptes, personne, terminal, équipements, scénario', comptes['comptes.comptes'] === 3 && comptes['acces.personnes'] === 1 && comptes['acces.terminaux'] === 1 && comptes['energie.equipements'] === 2 && comptes['alertes.scenarios'] === 1, comptes);
  check('lignes : mesures, journal, photo, espace', comptes['mesures.releves'] >= 10 && comptes['journal.evenements'] >= 3 && comptes['acces.fichiers'] === 1 && comptes['acces.passages'] >= 1 && comptes['sites.espaces'] === 1, comptes);
  const dump = (await sql('SELECT donnees::text AS d FROM acces.personnes WHERE espace = $1', [espace])).map((x) => x.d).join();
  check('code personnel jamais en clair dans la base', !dump.includes('481516') && dump.includes('Personne Essai'));
  const mdp = (await sql('SELECT donnees::text AS d FROM comptes.comptes WHERE espace = $1', [espace])).map((x) => x.d).join();
  check('mots de passe des comptes jamais en clair', !/Essai-Caméra|Gestion-Banc|Operateur-Banc/.test(mdp));
  const { S3 } = require(join(P, 'core/repository/s3.js'));
  const s3 = new S3({ ...reglage.s3, accessKey: secret(reglage.s3.accessKeyFile), secretKey: secret(reglage.s3.secretKeyFile) });
  const cle = `${espace}/data/acces/biometrie/${uid}/visage.jpg`;
  const objet = await s3.lire(cle).catch((e) => e);
  check('S3 : photo présente et chiffrée', Buffer.isBuffer(objet) && objet.length === photo.length + 28 && !objet.includes(Buffer.alloc(64, 7)), objet.message || objet.length);
  const parti = await s3.lire(`${espace}/data/acces/biometrie/${retiree}/visage.jpg`).catch((e) => e);
  check('S3 : photo de la personne retirée effacée', !Buffer.isBuffer(parti) && /404/.test(parti.message), parti.message || 'présente');

  // ---------- sauvegarde et restauration ----------
  const phrase = 'baobab piment girafe soleil kora';
  r = await call(admin2, 'POST', '/backup/key', { passphrase: phrase });
  check('sauvegarde : phrase choisie', r.status === 200, r.body);
  let rep = await fetch(`${B}/api/backup/download`, { method: 'POST', headers: { Cookie: admin2, Origin: B, 'Content-Type': 'application/json' }, body: '{}' });
  const fichier = Buffer.from(await rep.arrayBuffer());
  check('sauvegarde téléchargée', rep.status === 200 && fichier.subarray(0, 8).toString() === 'YAXSAVE1', rep.status);
  await call(admin2, 'POST', '/settings', { siteName: 'Après la sauvegarde' });
  await call(admin2, 'DELETE', `/access/users/${uid}`);
  rep = await fetch(`${B}/api/backup/inspect`, { method: 'POST', headers: { Cookie: admin2, Origin: B, 'X-Yax-Phrase': encodeURIComponent(phrase) }, body: fichier });
  const vu = await rep.json();
  check('sauvegarde : contenu pris dans la base (1 personne, 3 comptes, 2 équipements)', vu.summary?.people === 1 && vu.summary.accounts === 3 && vu.summary.devices === 2, vu.summary || vu);
  r = await call(admin2, 'POST', '/backup/restore', { token: vu.token });
  check('restauration lancée', r.status === 202, r.body);
  await sortie();
  await demarrer();
  const admin3 = await login('admin');
  const rendu = await vue(admin3);
  check('restauration : site, personne et photo revenus', rendu.site === 'Modifié base coupée' && rendu.personnes.includes('Personne Essai') && rendu.photo, rendu.site);
  check('restauration : compteur principal d’il y a 90 jours', await donnees(admin3, 60) === compteurAvant.h && await donnees(admin3, 5) === compteurAvant.m5);
  check('restauration : base mise à jour', await n('acces.personnes') === 1 && await n('acces.fichiers') === 1);
  await arreter();
} catch (e) {
  check('essai mené jusqu’au bout', false, e.stack || String(e));
} finally {
  passerelle?.kill('SIGTERM');
  enfants.forEach((c) => c.kill('SIGTERM'));
  couperRelais();
  fin();
}

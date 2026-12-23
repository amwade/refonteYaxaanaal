// Comptes limités à certains sites de la passerelle : « local:<site> » dans la liste des sites d'un compte. Listes filtrées (modules,
// caméras, centrales, terminaux, alertes, journal, sites, réglages), fiches et commandes d'un autre site refusées (403), ?site= forcé,
// réglages et rattachements limités, exports, console, retrait du site. Lance une caméra, une centrale et un terminal simulés par site
// (ports du banc + 7010). L'essai remet le banc dans l'état où il l'a trouvé.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { B, call, check, fin, login, sansIp, sansSecret, attendre } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const base = Number(new URL(B).port) + 7010;
const lancer = (args) => spawn(process.execPath, args, { cwd: RACINE, stdio: 'ignore', env: { ...process.env, MOCK_HOST: '127.0.0.1' } });
const sims = [
  lancer(['tools/mock-camera.js', String(base), String(base + 1), 'admin', 'demo1234', 'onvif']),
  lancer(['tools/mock-camera.js', String(base + 2), String(base + 3), 'admin', 'demo1234', 'onvif']),
  lancer(['tools/mock-alarm.js', String(base + 4), 'admin', 'demo1234', '2']),
  lancer(['tools/mock-access.js', 'hikvision', String(base + 5), 'admin', 'demo1234']),
  lancer(['tools/mock-access.js', 'hikvision', String(base + 6), 'admin', 'demo1234'])
];
process.on('exit', () => sims.forEach((s) => s.kill()));
await attendre(1200);

const A = await login('admin'), G = await login('manager');
const T = { username: `limite.${Math.random().toString(36).slice(2, 8)}`, name: 'Compte limité', password: 'motdepasse-limite-1' };
const ids = {};
let siteB = null;
const ids0 = (await call(A, 'GET', '/local-sites')).body.items.filter((x) => x.kind === 'device').map((x) => [x.id, x.site]);
try {
  // ---------- Mise en place : deux sites, un module, une caméra, une centrale et un terminal dans chacun ----------
  let r = await call(A, 'POST', '/local-sites', { name: 'Annexe limitée', hours: 'same' });
  siteB = r.body.added;
  check('second site ajouté', r.status === 201 && Boolean(siteB), r.body);
  const siteA = 'principal';
  r = await call(A, 'POST', `/local-sites/${siteB}/attach`, { ids: ['clim-salle-1'] });
  check('module de la climatisation rattaché au second site', r.status === 200, r.body);
  const nouveau = async (chemin, corps) => (await call(A, 'POST', chemin, corps)).body?.id;
  ids.camA = await nouveau('/cameras', { host: `127.0.0.1:${base}`, rtspPort: base + 1, username: 'admin', password: 'demo1234', name: 'Cam principal', site: siteA });
  ids.camB = await nouveau('/cameras', { host: `127.0.0.1:${base + 2}`, rtspPort: base + 3, username: 'admin', password: 'demo1234', name: 'Cam annexe', site: siteB });
  ids.al = await nouveau('/alarms', { host: `127.0.0.1:${base + 4}`, username: 'admin', password: 'demo1234', name: 'Centrale annexe', code: '1234', site: siteB });
  ids.tA = await nouveau('/access/terminals', { brand: 'auto', host: `127.0.0.1:${base + 5}`, username: 'admin', password: 'demo1234', name: 'Porte principal', site: siteA });
  ids.tB = await nouveau('/access/terminals', { brand: 'auto', host: `127.0.0.1:${base + 6}`, username: 'admin', password: 'demo1234', name: 'Porte annexe', site: siteB });
  check('appareils simulés ajoutés', Object.values(ids).every(Boolean), ids);

  // ---------- Compte limité ----------
  r = await call(A, 'POST', '/auth/accounts', { ...T, role: 'manager' });
  check('compte gestionnaire créé', r.status === 201, r.body);
  r = await call(A, 'POST', `/auth/accounts/${T.username}/sites`, { sites: ['local:nulle-part'] });
  check('site de la passerelle inconnu refusé (400)', r.status === 400, r.body);
  r = await call(A, 'POST', `/auth/accounts/${T.username}/sites`, { sites: ['local', `local:${siteB}`] });
  check('« local » avec un site : tous les sites de la passerelle', r.status === 200 && JSON.stringify(r.body.sites) === '["local"]', r.body);
  r = await call(A, 'POST', `/auth/accounts/${T.username}/sites`, { sites: [`local:${siteB}`] });
  check('compte limité au second site', r.status === 200 && JSON.stringify(r.body.sites) === JSON.stringify([`local:${siteB}`]), r.body);
  const login2 = await fetch(`${B}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B }, body: JSON.stringify({ username: T.username, password: T.password }) });
  const L = login2.headers.get('set-cookie')?.split(';')[0];
  check('connexion du compte limité', login2.ok && Boolean(L));
  const me = (await call(L, 'GET', '/auth/me')).body;
  check('session : sites permis lus', JSON.stringify(me.user?.sites) === JSON.stringify([`local:${siteB}`]), me.user);

  const noms = (x) => (Array.isArray(x) ? x : []).map((i) => i.id).sort();
  // ---------- Listes filtrées ----------
  r = await call(L, 'GET', '/devices');
  check('modules : seul celui du second site', r.status === 200 && JSON.stringify(noms(r.body)) === '["clim-salle-1"]', noms(r.body));
  check('administrateur : tous les modules', noms((await call(A, 'GET', '/devices')).body).length >= 2);
  r = await call(L, 'GET', '/cameras');
  check('caméras : seulement celle du second site', JSON.stringify(noms(r.body)) === JSON.stringify([ids.camB]), noms(r.body));
  r = await call(L, 'GET', '/alarms');
  check('centrales : celle du second site', JSON.stringify(noms(r.body)) === JSON.stringify([ids.al]), noms(r.body));
  r = await call(L, 'GET', '/access');
  check('terminaux : seulement celui du second site, ni recherche ni adresse de réception', JSON.stringify(noms(r.body.terminals)) === JSON.stringify([ids.tB]) && !r.body.detected?.length && !r.body.adms, r.body);
  r = await call(L, 'GET', '/local-sites');
  check('sites : seulement le second et ses appareils', JSON.stringify(r.body.sites.map((s) => s.id)) === JSON.stringify([siteB]) && r.body.items.every((x) => x.site === siteB) && r.body.items.some((x) => x.id === ids.camB) && !r.body.items.some((x) => x.id === 'lampe-hall'), r.body);
  r = await call(L, 'GET', '/config');
  check('configuration : un seul site listé, nom et tarif du site permis (pas ceux du premier)', r.body.sites.length === 1 && r.body.sites[0].id === siteB && r.body.siteName === 'Annexe limitée', { n: r.body.sites?.length, nom: r.body.siteName });
  const ev = await call(L, 'GET', '/events?limit=300');
  const horsSite = (Array.isArray(ev.body) ? ev.body : []).filter((e) => !['clim-salle-1', ids.camB, ids.al, ids.tB].includes(e.deviceId));
  check('journal : seulement les appareils du second site', ev.status === 200 && horsSite.length === 0, horsSite.slice(0, 3));
  const al = await call(L, 'GET', '/alerts');
  check('alertes : seulement celles du second site', al.status === 200 && (al.body || []).every((a) => a.siteId === siteB), al.body);
  r = await call(L, 'GET', '/sites');
  check('console : la ligne « ce site » (toute la passerelle) n\'est pas montrée', r.status === 200 && !r.body.local, r.body);

  // ---------- Fiches et commandes d'un autre site ----------
  for (const [nom, m, chemin, corps] of [
    ['fiche d\'un module du premier site', 'GET', '/devices/lampe-hall'], ['commande d\'un relais du premier site', 'POST', '/devices/lampe-hall/switch', { on: false }],
    ['historique d\'un module du premier site', 'GET', '/devices/lampe-hall/history?hours=1'], ['minuterie du premier site', 'POST', '/devices/lampe-hall/timer', { minutes: 1 }],
    ['image d\'une caméra du premier site', 'GET', `/cameras/${ids.camA}/snapshot`], ['fiche d\'une caméra du premier site', 'GET', `/cameras/${ids.camA}`],
    ['ouverture d\'une porte du premier site', 'POST', `/access/terminals/${ids.tA}/open`, { door: 1 }]
  ]) check(`${nom} : 403`, (await call(L, m, chemin, corps)).status === 403, `${m} ${chemin}`);
  check('fiche d\'un module de son site : permise', (await call(L, 'GET', '/devices/clim-salle-1')).status === 200);
  check('image d\'une caméra de son site : permise', [200, 404, 502, 503].includes((await call(L, 'GET', `/cameras/${ids.camB}/snapshot`)).status));
  // Personnes, pointage, exports du contrôle d'accès : base commune à tous les sites
  for (const chemin of ['/access/users', '/access/attendance?date=2026-01-01', '/access/attendance/month?ym=2026-01']) check(`contrôle d'accès ${chemin.split('?')[0]} : 403`, (await call(L, 'GET', chemin)).status === 403, chemin);
  // Routes sans limite possible par site
  for (const chemin of ['/scenarios', '/detection', '/boxes', '/notifications', '/backup', '/internet-access', '/https']) check(`${chemin} : 403`, (await call(L, 'GET', chemin)).status === 403, chemin);
  check('redémarrage échelonné (plusieurs équipements) : 403', (await call(L, 'POST', '/power/restart', { ids: ['clim-salle-1'], on: true })).status === 403);

  // ---------- ?site= forcé ----------
  const a1 = (await call(L, 'GET', '/energy/today')).body, a2 = (await call(A, 'GET', `/energy/today?site=${siteB}`)).body;
  check('énergie du jour sans ?site= : celle du site permis, pas celle de la passerelle', JSON.stringify(a1.hours) === JSON.stringify(a2.hours) && a1.wh === a2.wh, { a1: a1.wh, a2: a2.wh });
  for (const chemin of [`/energy/today?site=${siteA}`, `/savings?site=${siteA}`, `/savings/summary?site=${siteA}`, `/power?site=${siteA}`, `/calendar?site=${siteA}`, `/energy/history?period=month&site=${siteA}`, `/recharges/summary?site=${siteA}`])
    check(`${chemin.split('?')[0]} du premier site : 403`, (await call(L, 'GET', chemin)).status === 403, chemin);
  check('bilan sans ?site= : le site permis', (await call(L, 'GET', '/savings')).body.site === siteB, (await call(L, 'GET', '/savings')).body.site);
  check('calendrier sans ?site= : le site permis', (await call(L, 'GET', '/calendar')).body.site === siteB);
  check('courant sans ?site= : le site permis', (await call(L, 'GET', '/power')).status === 200);

  // ---------- Réglages et rattachements ----------
  r = await call(L, 'POST', '/settings', { siteName: 'Autre nom' });
  check('réglages sans site alors que le premier site n\'est pas permis : 400', r.status === 400, r.body);
  r = await call(L, 'POST', '/settings', { site: siteA, siteName: 'Autre nom' });
  check('réglages du premier site : 403', r.status === 403, r.body);
  r = await call(L, 'POST', '/devices/clim-salle-1/settings', { site: siteA });
  check('envoyer un module de son site vers un autre : 403', r.status === 403, r.body);
  r = await call(L, 'POST', `/local-sites/${siteA}/attach`, { ids: ['clim-salle-1'] });
  check('rattachement vers le premier site : 403', r.status === 403, r.body);
  r = await call(L, 'POST', `/local-sites/${siteB}/attach`, { ids: ['lampe-hall'] });
  check('rattacher à son site un module d\'un autre site : 403', r.status === 403, r.body);
  r = await call(L, 'POST', '/local-sites', { name: 'Autre', hours: 'same' });
  check('ajout d\'un site : 403', r.status === 403, r.body);
  r = await call(L, 'POST', '/settings', { site: siteB });
  check('réponse des réglages : le site permis seulement', r.status === 200 && r.body.sites.length === 1 && r.body.sites[0].id === siteB && r.body.siteName === 'Annexe limitée', r.body);
  r = await call(L, 'POST', `/local-sites/${siteB}/attach`, { ids: ['clim-salle-1'] });
  check('réponse d\'un rattachement : le site permis seulement', r.status === 200 && r.body.sites.every((s) => s.id === siteB) && r.body.items.length > 0 && r.body.items.every((x) => x.site === siteB), r.body);

  // ---------- Exports ----------
  r = await call(L, 'GET', '/export.xlsx?devices=lampe-hall');
  check('export d\'un module du premier site : 403', r.status === 403, r.status);
  const ex = await fetch(`${B}/api/export.csv`, { headers: { Cookie: L, Origin: B } });
  const csv = await ex.text();
  check('export sans choix : les modules du site permis seulement', ex.status === 200 && !/Lampe hall/i.test(csv), ex.status);

  // ---------- Contournements relevés à la relecture ----------
  const brut = async (chemin, type, corps) => { const x = await fetch(`${B}/api${chemin}`, { method: 'POST', headers: { Cookie: L, Origin: B, 'Content-Type': type }, body: corps }); return x.status; };
  check('réglages du premier site avec un type « text/plain » : 403', await brut('/settings', 'text/plain', JSON.stringify({ site: siteA, tariffPerKwh: 1 })) === 403);
  check('rattachement hors périmètre avec un type « text/plain » : 403', await brut(`/local-sites/${siteB}/attach`, 'text/plain', JSON.stringify({ ids: ['lampe-hall'] })) === 403);
  check('changement de site avec un type « text/plain » : 403', await brut('/devices/clim-salle-1/settings', 'text/plain', JSON.stringify({ site: siteA })) === 403);
  check('site cité sous forme de tableau : 400', (await call(L, 'POST', '/settings', { site: [siteA], tariffPerKwh: 1 })).status === 400);
  check('site cité sous forme de nombre : 400', (await call(L, 'POST', '/devices/clim-salle-1/settings', { site: 5 })).status === 400);
  check('corps qui n\'est pas du JSON : 400', await brut('/settings', 'application/json', '{pas du json') === 400);
  check('monnaie et seuils du courant (toute la passerelle) : 403', (await call(L, 'POST', '/settings', { site: siteB, currency: 'EUR' })).status === 403 && (await call(L, 'POST', '/settings', { site: siteB, power: { lowV: 150 } })).status === 403);
  check('bilan envoyé à tous les sites : 403', (await call(L, 'POST', '/savings/report/send', { month: '2026-01' })).status === 403);
  check('appareil inconnu : même réponse (403) que pour un autre site', (await call(L, 'GET', '/devices/inconnu-xyz')).status === 403 && (await call(L, 'GET', '/cameras/inconnu-xyz')).status === 403);
  check('adresse mal encodée : 400, pas 500', (await call(L, 'GET', '/devices/%E0%A4%A')).status === 400);
  r = await call(L, 'GET', '/access');
  check('contrôle d\'accès : pas de totaux de la base des personnes', r.body.counts === null, r.body.counts);
  // Recharges : sans ?site=, le premier site permis (et non celui de la passerelle)
  await call(A, 'POST', '/settings', { site: siteB, tariffPlan: { code: 'DPP', meter: 'woyofal', tranche: 1 } });
  r = await call(L, 'GET', '/recharges/summary');
  check('recharges : sans ?site=, le site permis', r.body.active === true && r.body.site === siteB, r.body);
  check('recharges du premier site : 403', (await call(L, 'GET', `/recharges?site=${siteA}`)).status === 403);
  r = await call(L, 'GET', '/recharges');
  check('journal des recharges sans ?site= : le site permis', r.status === 200 && r.body.site === siteB, r.body.site);
  await call(A, 'POST', '/settings', { site: siteB, tariffPlan: null });

  // ---------- Fuites ----------
  // « token » (nom d'une sortie relais) et « pin » (capacité du terminal) sont des champs publics : on cherche seulement les vrais secrets
for (const chemin of ['/devices', '/cameras', '/access', '/local-sites']) { const x = await call(L, 'GET', chemin); check(`${chemin} sans secret (la vue du back-office garde les adresses des appareils de son site)`, !/"(password|passwordHash|salt|codeHash|codeSalt|tokenHash|sealed)"\s*:/.test(x.text), chemin); }
check('supervision d\'un compte limité : aucune adresse', sansIp(await call(L, 'GET', '/devices?vue=supervision')) && sansIp(await call(L, 'GET', '/cameras?vue=supervision')));

  // ---------- Retrait du site : le compte ne voit plus rien du tout, jamais tous les sites ----------
  await call(A, 'POST', `/local-sites/${siteA}/attach`, { ids: ['clim-salle-1', ids.camB, ids.al, ids.tB] });
  r = await call(A, 'DELETE', `/local-sites/${siteB}`);
  check('site retiré', r.status === 200, r.body);
  siteB = null;
  const L2 = await fetch(`${B}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B }, body: JSON.stringify({ username: T.username, password: T.password }) });
  const L3 = L2.headers.get('set-cookie')?.split(';')[0];
  r = await call(L3, 'GET', '/devices');
  check('compte dont le seul site a été retiré : plus aucun accès aux modules (jamais tous les sites)', r.status === 403, r.status);
  r = await call(A, 'GET', '/auth/accounts');
  check('sa liste de sites est vide, pas absente', JSON.stringify(r.body.accounts.find((x) => x.username === T.username).sites) === '[]', r.body.accounts.find((x) => x.username === T.username));
} finally {
  // ---------- Remise en état ----------
  for (const id of [ids.camA, ids.camB].filter(Boolean)) await call(A, 'DELETE', `/cameras/${id}`);
  if (ids.al) await call(A, 'DELETE', `/alarms/${ids.al}`, { code: '1234' });
  for (const id of [ids.tA, ids.tB].filter(Boolean)) await call(A, 'DELETE', `/access/terminals/${id}`);
  await call(A, 'DELETE', `/auth/accounts/${T.username}`);
  for (const [id, site] of ids0) if (site !== 'principal') await call(A, 'POST', `/local-sites/${site}/attach`, { ids: [id] }); else await call(A, 'POST', '/local-sites/principal/attach', { ids: [id] });
  if (siteB) { await call(A, 'POST', '/local-sites/principal/attach', { ids: ['clim-salle-1'] }); await call(A, 'DELETE', `/local-sites/${siteB}`); }
}
fin();
// Les simulateurs lancés plus haut gardent le processus en vie : sans cet arrêt, l'essai ne se termine pas (délai dépassé sur la CI)
sims.forEach((x) => x.kill());

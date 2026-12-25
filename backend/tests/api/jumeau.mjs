// Jumeau numérique des pièces : habilitation par compte et par site, chaque ressource fermée sans elle (modèle, photos, miniatures,
// exports), import et remplacement d'un modèle, positions, import de repères, accès depuis Internet, commandes inchangées.
// Pièce de synthèse seulement (tests/outils/piece.mjs).
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, COMPTES, attendre, call, check, fin, login, sansIp, sansSecret } from './outils.mjs';
import { DAMIER, avecExif, paquet, piece, reperes, scene } from '../outils/piece.mjs';
import { siteLimite } from '../outils/site-limite.mjs';

// Poste extérieur : HTTPS du banc, dont l'autorité est lue par NODE_EXTRA_CA_CERTS (d'où la relance)
if (!process.env.NODE_EXTRA_CA_CERTS) {
  const a = await login('admin'), dir = process.env.BANC_DOSSIER || dirname((await call(a, 'GET', '/backup')).body.auto.defaultDir);
  await call(a, 'POST', '/auth/logout', {});
  process.exit(spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env: { ...process.env, BANC_DOSSIER: dir, NODE_EXTRA_CA_CERTS: join(dir, 'data', 'tls', 'ca.crt') } }).status ?? 1);
}
const HTTPS = `https://127.0.0.1:${Number(process.env.BANC_HTTPS) || 3444}`, XFF = `198.18.${1 + Math.floor(Math.random() * 200)}.${1 + Math.floor(Math.random() * 200)}`;
const appel = async (base, cookie, M, chemin, corps, entetes = {}) => {
  const r = await fetch(`${base}/api${chemin}`, { method: M, redirect: 'manual', headers: { Origin: base, ...(cookie && { Cookie: cookie }), ...entetes }, body: corps });
  const octets = Buffer.from(await r.arrayBuffer()), text = octets.toString('latin1');
  let body = null; try { body = JSON.parse(octets.toString('utf8')); } catch { /* fichier */ }
  return { status: r.status, body, text, octets, entete: (n) => r.headers.get(n) };
};
const ext = (cookie, M, chemin, corps) => appel(HTTPS, cookie, M, chemin, corps === undefined ? undefined : JSON.stringify(corps), { 'X-Forwarded-For': XFF, ...(corps !== undefined && { 'Content-Type': 'application/json' }) });
const loginExt = async (role) => {
  const a = COMPTES.find((c) => c.role === role), r = await fetch(`${HTTPS}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: HTTPS, 'X-Forwarded-For': XFF }, body: JSON.stringify({ username: a.username, password: a.password }) });
  if (!r.ok) throw new Error(`connexion extérieure ${role} refusée (${r.status})`);
  return r.headers.get('set-cookie').split(';')[0];
};
const fichier = (cookie, chemin, buf, entetes) => appel(B, cookie, 'POST', chemin, buf, { 'Content-Type': 'model/gltf-binary', ...entetes });

const A = await login('admin'), G = await login('manager'), O = await login('operator'), nom = (role) => COMPTES.find((c) => c.role === role).username;
const habiliter = (role, sites) => call(A, 'POST', `/auth/accounts/${typeof role === 'string' && role.includes('.') ? role : nom(role)}/interiors`, { sites });
const plans = async (c, q = '') => (await call(c, 'GET', `/twins${q}`)).body;
let limite = null, id = null;
const nettoyer = async () => { await habiliter('admin', ['principal']); for (const t of (await plans(A)).items) await call(A, 'DELETE', `/twins/${t.id}`); };
try {
  await nettoyer(); // reste d'un essai interrompu
  for (const r of ['admin', 'manager', 'operator']) await habiliter(r, []);

  // ---------- Habilitation ----------
  check('sans session : 401 partout', (await Promise.all([['GET', '/twins'], ['GET', '/twins/x'], ['GET', '/twins/x/model'], ['GET', '/twins/x/photos/y/thumb'], ['POST', '/twins/x/marks'], ['POST', '/twins/package'], ['GET', '/twins/x/furnished'], ['GET', '/twins/x/package']].map(([m, p]) => call(null, m, p, m === 'POST' ? {} : undefined)))).every((r) => r.status === 401));
  check('aucun rôle n’a les plans d’office', (await Promise.all([A, G, O].map((c) => plans(c)))).every((r) => r.items.length === 0 && r.access.principal === 'grant'));
  let r = await fichier(A, '/twins?name=Salon', piece());
  check('administrateur non habilité : import refusé', r.status === 403, r.text);
  check('habilitation : réservée aux administrateurs', (await call(G, 'POST', `/auth/accounts/${nom('manager')}/interiors`, { sites: ['principal'] })).status === 403 && (await call(null, 'POST', `/auth/accounts/${nom('manager')}/interiors`, { sites: ['principal'] })).status === 401);
  check('habilitation : site inconnu refusé', (await habiliter('manager', ['ailleurs'])).status === 400 && (await habiliter('manager', 'principal')).status === 400);
  r = await habiliter('manager', ['principal']);
  check('habilitation donnée, visible sur le compte', r.status === 200 && r.body.interieurs.join() === 'principal' && (await call(G, 'GET', '/auth/me')).body.user.interieurs.join() === 'principal');
  check('valable tout de suite, sans nouvelle connexion', (await plans(G)).access.principal === null);

  // ---------- Import ----------
  const q = `?site=principal&name=${encodeURIComponent('Salon')}&rooms=${encodeURIComponent('[]')}&scan=${encodeURIComponent('Scan 260101-0900.glb')}`;
  r = await fichier(G, `/twins${q}&check=1`, piece());
  check('scan seul : aperçu avant import, rien d’écrit', r.status === 200 && r.body.existing === null && r.body.model.parts.length > 0 && r.body.model.floor.area === 10 && (await plans(G)).items.length === 0, r.text.slice(0, 200));
  r = await fichier(G, `/twins${q}`, piece());
  id = r.body?.id; const T = `/twins/${id}`;
  check('modèle importé : 201 et fiche', r.status === 201 && r.body.model.scan === '260101-0900' && r.body.model.floor.area === 10 && r.body.model.floor.overlap === true && r.body.model.floor.fixed === false && r.body.versions.length === 1, r.text.slice(0, 300));
  check('ni secret, ni adresse, ni chemin du disque', sansSecret(r) && sansIp(r) && !/source\.glb|sha256|\/data\//.test(r.text));
  r = await fichier(G, `/twins${q}`, piece());
  check('même scan une seconde fois : 200, déjà là, une seule pièce', r.status === 200 && r.body.already === true && r.body.restored === 0 && r.body.id === id && (await plans(G)).items.length === 1, r.text.slice(0, 200));
  await habiliter('operator', ['principal']);
  check('brouillon : invisible de l’opérateur et de la supervision', (await call(O, 'GET', T)).status === 403 && (await plans(O)).items.length === 0 && (await call(G, 'GET', `${T}?vue=supervision`)).status === 403);
  check('publication : réservée au gestionnaire habilité', (await call(O, 'POST', `${T}/publish`, { v: 1 })).status === 403 && (await call(G, 'POST', `${T}/publish`, {})).status === 400 && (await call(G, 'POST', `${T}/publish`, { v: 1 })).body.published === 1 && (await plans(O)).items.length === 1);
  check('opérateur même habilité : pas d’import', (await habiliter('operator', ['principal'])).status === 200 && (await fichier(O, `/twins${q}`, piece())).status === 403);
  for (const [quoi, buf, code] of [['fichier quelconque', Buffer.from('bonjour'), 400], ['référence externe', piece({ modifier: (j) => { j.images[0].uri = 'http://127.0.0.1/x.jpg'; } }), 400], ['fichier vide', Buffer.alloc(0), 400]]) {
    r = await fichier(G, `/twins${q}`, buf); check(`${quoi} : ${code} et un message`, r.status === code && r.body?.error, `${r.status} ${r.text}`);
  }
  r = await fichier(G, `/twins${q}`, Buffer.alloc(41e6));
  check('modèle trop lourd : 413, dit avant l’envoi complet', r.status === 413 && /40 Mo/.test(r.body.error), `${r.status} ${r.text}`);
  check('aucun plan de plus après les refus', (await plans(G)).items.length === 1);
  check('autre origine : 403', (await appel(B, G, 'POST', `/twins${q}`, piece(), { Origin: 'http://ailleurs.exemple' })).status === 403);
  check('site inconnu : 400', (await fichier(G, '/twins?site=ailleurs&name=X', piece())).status === 400);

  // ---------- Chaque ressource passe par l'habilitation ----------
  await call(G, 'POST', `${T}/photos`, { title: 'Vue de la porte', image: avecExif(DAMIER, 6).toString('base64'), thumb: avecExif(DAMIER, 6).toString('base64') });
  const fiche = (await call(G, 'GET', T)).body, photo = fiche.photos[0]?.id;
  const ressources = [T, `${T}/model`, `${T}/model?source=1`, `${T}/photos/${photo}`, `${T}/photos/${photo}/thumb`, `${T}/marks/export`, `${T}/package`];
  const codes = async (c, suite = '') => Promise.all(ressources.map(async (p) => (await appel(B, c, 'GET', `${p}${suite && (p.includes('?') ? '&' : '?') + suite}`)).status));
  check('gestionnaire habilité : tout s’ouvre', (await codes(G)).every((s) => s === 200), await codes(G));
  check('administrateur non habilité : tout est fermé', (await codes(A)).every((s) => s === 403), await codes(A));
  check('sans session : tout est fermé', (await codes(null)).every((s) => s === 401), await codes(null));
  check('opérateur habilité : modèle et photos, ni scan reçu ni export', (await codes(O)).join() === '200,200,403,200,200,403,403', await codes(O));
  check('supervision avec session : lecture seule, sans scan reçu ni export', (await codes(G, 'vue=supervision')).join() === '200,200,403,200,200,403,403', await codes(G, 'vue=supervision'));
  check('plan inconnu et plan fermé : même réponse', (await call(A, 'GET', T)).text === (await call(A, 'GET', '/twins/inconnu')).text);
  r = await appel(B, G, 'GET', `${T}/model`);
  check('modèle servi : jamais mis en cache, sans métadonnées', /no-store/.test(r.entete('cache-control')) && r.entete('content-type') === 'model/gltf-binary' && r.entete('x-content-type-options') === 'nosniff' && r.text.startsWith('glTF') && !/GPSFICTIF|TelephoneEssai|EXTRASECRET/.test(r.text));
  const vues = await Promise.all([appel(B, G, 'GET', `${T}/photos/${photo}`), appel(B, G, 'GET', `${T}/photos/${photo}/thumb`)]);
  check('photo et miniature : sans position ni appareil, jamais en cache', vues.every((x) => x.entete('content-type') === 'image/jpeg' && /no-store/.test(x.entete('cache-control')) && !/GPS|Telephone/.test(x.text)));
  check('chemin détourné : refusé', (await Promise.all(['..%2F..%2Fjumeaux', '..%2Fv1%2Fsource', '%E0%A4%A'].map((x) => appel(B, G, 'GET', `${T}/photos/${x}`)))).every((x) => x.status >= 400 && x.status < 500));

  // ---------- Repères ----------
  const lampe = 'lampe-hall', poser = (c, corps, suite = '') => call(c, 'POST', `${T}/marks${suite}`, corps);
  r = await poser(G, { deviceId: lampe, xyz: [1.2345, 2, 1], version: 1 });
  check('repère ajouté, associé et relu', r.status === 200 && JSON.stringify((await call(G, 'GET', T)).body.marks.map((p) => [p.id, p.deviceId, p.xyz, p.state])) === JSON.stringify([['r1', lampe, [1.235, 2, 1], 'ok']]), r.text.slice(0, 300));
  check('opérateur et supervision : pas de modification', (await poser(O, { deviceId: lampe, xyz: [1, 1, 1], version: 1 })).status === 403 && (await poser(G, { version: 1, rev: 1, xyz: [1, 1, 1] }, '/r1?vue=supervision')).status === 403);
  check('hors du modèle, valeur nulle, équipement inconnu, ancienne version : refusés', (await poser(G, { label: 'X', xyz: [90, 1, 1], version: 1 })).status === 400 && (await poser(G, { label: 'X', xyz: [null, 1, 1], version: 1 })).status === 400 && (await poser(G, { deviceId: 'rien', xyz: [1, 1, 1], version: 1 })).status === 409 && (await poser(G, { label: 'X', xyz: [1, 1, 1], version: 7 })).status === 409);
  r = await Promise.all([[2, 1, 1], [1, 1, 2]].map((xyz) => poser(G, { version: 1, rev: 1, xyz }, '/r1')));
  check('deux postes déplacent le même repère : un seul passe, l’autre l’apprend', r.map((x) => x.status).sort().join() === '200,409' && r.find((x) => x.status === 409).body.conflict === true, r.map((x) => x.text.slice(0, 120)));
  const autre = (await call(G, 'GET', '/devices')).body.find((d) => d.id !== lampe);
  r = await poser(G, { version: 1, data: reperes('260101-0900', [{ id: 1, label: autre.name, xyz: [2, 1, 3.5] }]) }, '/import');
  check('import de repères : contrôle seul, rien de rattaché par le nom', r.status === 200 && r.body.marks.length === 1 && r.body.twin.marks.length === 1, r.text.slice(0, 200));
  r = await poser(G, { version: 1, data: reperes('260101-0900', [{ id: 1, label: 'Prise', xyz: [2, 1, 3.5] }]), links: { 1: '+' } }, '/import');
  check('import de repères : nouveau repère, sans équipement', r.status === 200 && r.body.placed === 1 && r.body.twin.marks[1].state === 'free', r.text.slice(0, 200));
  check('repère associé ensuite à la main', (await poser(G, { version: 1, rev: 1, deviceId: autre.id }, '/r2')).body.marks?.[1].state === 'ok');
  check('import de repères : autre scan refusé', (await poser(G, { version: 1, data: reperes('991231-0000', [{ id: 1, xyz: [1, 1, 1] }]) }, '/import')).status === 409);
  r = await appel(B, G, 'GET', `${T}/marks/export`);
  check('export au format de la maquette, sans identifiant ni adresse', r.status === 200 && /attachment/.test(r.entete('content-disposition')) && JSON.stringify(Object.keys(r.body)) === '["scan","unit","axis","devices"]' && r.body.devices.length === 2 && !r.text.includes(lampe) && sansIp(r), r.text);

  // ---------- Sol, remplacement, versions ----------
  r = await call(G, 'POST', `${T}/floor`, { correct: true });
  check('sol corrigé dans une copie, scan reçu inchangé', r.status === 200 && r.body.model.floor.fixed && !r.body.model.floor.overlap && (await appel(B, G, 'GET', `${T}/model?source=1`)).octets.equals(piece()), r.text.slice(0, 200));
  r = await fichier(G, `${T}/model?scan=260202-1000`, piece({ solBon: true }));
  check('nouveau scan : en brouillon, positions à contrôler', r.status === 200 && r.body.model.v === 2 && r.body.published === 1 && r.body.marks.length === 2 && r.body.marks.every((p) => p.state === 'check'), r.text.slice(0, 200));
  check('en attendant, les autres comptes gardent la version publiée', (await call(G, 'GET', `${T}?vue=supervision`)).body.model.v === 1 && (await call(O, 'GET', T)).body.model.v === 1 && (await appel(B, O, 'GET', `${T}/model?v=2`)).octets.equals((await appel(B, G, 'GET', `${T}/model?v=1`)).octets));
  for (const m of r.body.marks) r = await poser(G, { version: 2, rev: m.rev, confirm: true }, `/${m.id}`);
  check('positions contrôlées', r.status === 200 && r.body.marks.every((p) => p.state === 'ok'), r.text.slice(0, 200));
  check('version publiée, puis retour arrière, puis de nouveau', (await call(G, 'POST', `${T}/publish`, { v: 2 })).body.published === 2 && (await call(G, 'POST', `${T}/publish`, { v: 1 })).body.model.v === 1 && (await call(G, 'POST', `${T}/publish`, { v: 2 })).body.model.v === 2);
  check('sol sans défaut : correction refusée', (await call(G, 'POST', `${T}/floor`, { correct: true })).status === 400);
  check('version affichée gardée, ancienne supprimée', (await call(G, 'DELETE', `${T}/versions/2`)).status === 409 && (await call(G, 'DELETE', `${T}/versions/1`)).body.versions.length === 1);
  r = await call(G, 'POST', `${T}/views`, { name: 'Coin repas', version: 2, view: { yaw: 1, pitch: 0.6, target: [1, 1, 2], width: 5, height: 4 } });
  check('point de vue enregistré puis retiré', r.body.views?.length === 1 && (await call(G, 'DELETE', `${T}/views/${r.body.views[0].id}`)).body.views.length === 0, r.text.slice(0, 200));

  // ---------- Paquet complet, réfrigérateur ----------
  const colis = (c, suite, buf = paquet()) => appel(B, c, 'POST', `/twins/package?site=principal${suite}`, buf, { 'Content-Type': 'application/json' });
  r = await colis(G, '&check=1');
  check('paquet : bilan sans rien écrire', r.status === 200 && r.body.marks.length === 3 && r.body.photos === 2 && r.body.existing === null && (await plans(G)).items.length === 1, r.text.slice(0, 200));
  check('paquet : fermé à l’opérateur et au compte non habilité', (await colis(O, '&check=1')).status === 403 && (await colis(A, '&check=1')).status === 403);
  check('paquet abîmé ou scène piégée : 400, rien d’écrit', (await colis(G, '', Buffer.from('{}'))).status === 400 && (await colis(G, '', paquet({ sc: scene({ floor: '../..' }) }))).status === 400 && (await plans(G)).items.length === 1);
  r = await colis(G, '&name=Coin%20cuisine');
  const P = `/twins/${r.body?.twin?.id}`;
  check('paquet importé : 201, brouillon, trois repères à associer', r.status === 201 && r.body.twin.published === 0 && r.body.twin.marks.every((m) => m.state === 'free') && r.body.twin.scene.views.length === 3, r.text.slice(0, 200));
  check('même paquet : 200, déjà là', await colis(G, '').then((x) => x.status === 200 && x.body.already && x.body.restored === 0 && x.body.twin.id === r.body.twin.id) && (await plans(G)).items.length === 2);
  check('rendu aménagé servi au gestionnaire, pas avant publication aux autres', (await appel(B, G, 'GET', `${P}/furnished`)).text.startsWith('glTF') && (await appel(B, O, 'GET', `${P}/furnished`)).status === 403 && (await appel(B, A, 'GET', `${P}/furnished`)).status === 403);
  await call(G, 'DELETE', `${T}/marks/r2`); // libère l'équipement
  const frigo = (c, corps) => call(c, 'POST', `${P}/marks/frigo`, { version: 1, rev: 1, ...corps });
  r = await frigo(G, { deviceId: autre.id });
  const etatDe = async (x) => (await call(G, 'GET', '/devices')).body.find((d) => d.id === x);
  check('réfrigérateur associé : protégé d’office contre les arrêts', r.status === 200 && r.body.marks.find((m) => m.id === 'frigo').state === 'ok' && (await etatDe(autre.id)).guarded === true, r.text.slice(0, 200));
  await call(G, 'POST', `/devices/${autre.id}/switch`, { on: true });
  check('réfrigérateur : le gestionnaire qui l’a associé ne peut pas l’éteindre', (await call(G, 'POST', `/devices/${autre.id}/switch`, { on: false, confirm: true })).body.reason === 'guard' && (await etatDe(autre.id)).status.output === true);
  check('dissocier ne retire pas la protection', (await call(G, 'POST', `${P}/marks/frigo`, { version: 1, rev: 2, deviceId: null })).body.marks[0].state === 'free' && (await etatDe(autre.id)).guarded === true);
  await call(A, 'POST', `/devices/${autre.id}/guard`, { on: false });
  r = await appel(B, G, 'GET', `${P}/package`);
  check('paquet exporté : sans équipement ni adresse, relisible', r.status === 200 && /attachment/.test(r.entete('content-disposition')) && !r.text.includes(autre.id) && (await colis(G, '&check=1', r.octets)).body.existing?.id === P.split('/').pop());
  check('archivé : plus affiché, non publiable, puis restauré', (await call(G, 'POST', `${P}/archive`, { archived: true })).body.archived > 0 && (await call(G, 'POST', `${P}/publish`, { v: 1 })).status === 409 && (await call(G, 'POST', `${P}/archive`, { archived: false })).body.archived === null);
  check('import annulé : la pièce importée disparaît', (await call(G, 'POST', `${P}/undo`, {})).body.removed === true && (await plans(G)).items.length === 1);
  await poser(G, { deviceId: autre.id, xyz: [2, 1, 3.5], version: 2 });

  // ---------- Autres sites ----------
  limite = await siteLimite(A, { appareils: [autre.id] });
  await habiliter(limite.username, ['principal']);
  check('compte d’un autre site, même habilité ici : fermé', (await codes(limite.cookie)).every((s) => s === 403) && (await plans(limite.cookie)).items.length === 0 && !('principal' in (await plans(limite.cookie)).access), await codes(limite.cookie));
  await habiliter(limite.username, [limite.site]);
  r = await fichier(limite.cookie, `/twins?site=${limite.site}&name=Bureau`, piece({ decale: 1, modifier: (j) => { j.extras = { bourrage: 'x'.repeat(150000) }; } }));
  const T2 = `/twins/${r.body?.id}`;
  check('compte limité et habilité : son site s’ouvre (modèle de plus de 100 Ko compris)', r.status === 201 && (await plans(limite.cookie)).items.length === 1, r.text.slice(0, 200));
  check('un site ne sert pas les plans d’un autre', (await call(G, 'GET', T2)).status === 403 && (await appel(B, G, 'GET', `${T2}/model`)).status === 403 && (await call(limite.cookie, 'GET', T)).status === 403);
  check('équipement d’un autre site : refusé', (await call(limite.cookie, 'POST', `${T2}/marks`, { deviceId: lampe, xyz: [2, 1, 1], version: 1 })).status === 409 && (await call(limite.cookie, 'POST', `${T2}/marks`, { label: 'Prise', xyz: [2, 1, 1], version: 1 })).status === 200);
  check('équipement passé à un autre site : retiré de l’affichage, signalé au gestionnaire', (await call(G, 'GET', T)).body.marks.find((p) => p.deviceId === autre.id).state === 'site' && !(await call(O, 'GET', T)).text.includes(autre.id));
  await call(A, 'POST', '/local-sites/principal/attach', { ids: [autre.id] });
  check('un site qui a des plans ne se retire pas', (await call(A, 'DELETE', `/local-sites/${limite.site}`)).status === 409);
  check('plan supprimé par le gestionnaire du site', (await call(limite.cookie, 'DELETE', T2)).status === 200);

  // ---------- Depuis Internet ----------
  const xG = await loginExt('manager');
  check('depuis Internet : ouvert au compte habilité tant que rien n’est coupé', (await ext(xG, 'GET', T)).status === 200);
  r = await call(A, 'POST', '/internet-access', { site: 'principal', module: 'interieurs', role: 'manager', allowed: false });
  check('réglage par rôle accepté', r.status === 200 && r.body.modules.some((m) => m.id === 'interieurs'), r.text.slice(0, 200));
  check('coupé depuis Internet : modèle, photo, miniature et export fermés', (await Promise.all(ressources.map((p) => ext(xG, 'GET', p)))).every((x) => x.status === 403) && (await ext(xG, 'GET', '/twins')).body.access.principal === 'internet');
  check('le réseau local n’est pas limité', (await call(G, 'GET', T)).status === 200);
  await call(A, 'POST', `/auth/accounts/${nom('manager')}/internet`, { interieurs: 'allow' });
  check('exception par compte', (await ext(xG, 'GET', T)).status === 200);
  await call(A, 'POST', `/auth/accounts/${nom('manager')}/internet`, { interieurs: 'role' });
  await call(A, 'POST', '/internet-access', { site: 'principal', module: 'interieurs', role: 'manager', allowed: true });
  check('sans session depuis Internet : 401', (await ext(null, 'GET', `${T}/photos/${photo}/thumb`)).status === 401);

  // ---------- Accès support ----------
  const s = await call(A, 'POST', '/auth/support', { days: 1, role: 'admin' });
  check('accès support : jamais habilité', s.status === 201 && (await habiliter('support.', ['principal'])).status === 404 && (await call(A, 'POST', '/auth/accounts/support/interiors', { sites: ['principal'] })).status === 409, s.status);
  await call(A, 'DELETE', '/auth/support');

  // ---------- Commandes et retrait ----------
  const etat = async () => (await call(G, 'GET', '/devices')).body.find((d) => d.id === lampe).status.output, avant = await etat();
  r = await call(G, 'POST', `/devices/${lampe}/switch`, { on: !avant });
  await attendre(300);
  check('commande d’un équipement placé : même route qu’avant, état relu', r.status === 200 && await etat() === !avant, r.text.slice(0, 200));
  await call(G, 'POST', `/devices/${lampe}/switch`, { on: avant });
  const journal = (await call(A, 'GET', '/events?limit=200')).body, lignes = (Array.isArray(journal) ? journal : journal.events || []).filter((e) => e.deviceId === 'jumeaux');
  check('journal : ajout, positions et suppression avec l’auteur', lignes.some((e) => /Jumeau numérique ajouté/.test(e.text) && e.by) && lignes.every((e) => e.kind === 'admin'), lignes.length);
  check('journal de la supervision : rien des plans', !(await call(G, 'GET', '/events?vue=supervision')).text.includes('jumeaux'));
  await habiliter('manager', []);
  check('habilitation retirée : fermé tout de suite', (await codes(G)).every((x) => x === 403));
  await habiliter('manager', ['principal']);
  check('photo retirée', (await call(G, 'DELETE', `${T}/photos/${photo}`)).body.photos.length === 0 && (await appel(B, G, 'GET', `${T}/photos/${photo}`)).status === 404);
  check('plan supprimé', (await call(G, 'DELETE', T)).status === 200 && (await call(G, 'GET', T)).status === 403 && (await plans(G)).items.length === 0);
} finally {
  await nettoyer();
  if (limite) check('second site et compte d’essai retirés', await limite.retirer());
  for (const role of ['admin', 'manager', 'operator']) await habiliter(role, []);
}
fin();

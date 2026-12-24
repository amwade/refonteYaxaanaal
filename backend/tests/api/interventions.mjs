// Interventions : réservées aux administrateurs, ajout, modification, retrait, filtre par site, noms gardés après le retrait d'un
// appareil et d'un site, journal privé avec l'auteur.
import { B, call, check, fin, login, sansIp, sansSecret } from './outils.mjs';
import { siteLimite } from '../outils/site-limite.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const base = { title: 'Contrôle du compteur principal', date: '2026-12-28' };
const poses = [];
const ajouter = async (corps) => { const r = await call(A, 'POST', '/interventions', corps); if (r.body?.id) poses.push(r.body.id); return r; };
const liste = async (q = '') => (await call(A, 'GET', `/interventions${q}`)).body.list;
let annexe = null, module = null;
try {
  // ---------- Droits ----------
  for (const [m, p] of [['GET', ''], ['POST', ''], ['POST', '/x'], ['DELETE', '/x']]) {
    const corps = m === 'POST' ? base : undefined;
    check(`${m} /interventions${p} : 401 sans session, 403 pour un gestionnaire et un opérateur`, (await call(null, m, `/interventions${p}`, corps)).status === 401
      && (await call(G, m, `/interventions${p}`, corps)).status === 403 && (await call(O, m, `/interventions${p}`, corps)).status === 403);
  }
  check('autre origine : 403', (await call(A, 'POST', '/interventions', base, { origine: 'http://ailleurs.exemple' })).status === 403);

  // ---------- Ajout et modification ----------
  let r = await ajouter({ ...base, deviceId: 'lampe-hall', note: 'Badge à demander à l\'accueil' });
  const x = r.body;
  check('ajout : 201, forme du contrat', r.status === 201 && x.status === 'todo' && x.statusLabel === 'À planifier' && x.site === 'principal' && x.siteName && x.deviceId === 'lampe-hall' && x.deviceName && x.createdBy && x.createdAt > 0 && x.doneAt === null, r.text);
  check('ni secret ni adresse, l\'auteur sans son poste', sansSecret(r) && sansIp(r) && !/poste|PC de la passerelle/.test(x.createdBy), r.text);
  r = await call(A, 'GET', '/interventions');
  check('liste et statuts', r.status === 200 && r.body.list.some((i) => i.id === x.id) && r.body.statuses.map((s) => s.id).join() === 'todo,planned,doing,done,cancelled', r.text);
  check('vue de la supervision : sans nom d\'auteur', (await liste('?vue=supervision')).every((i) => !('createdBy' in i)));
  for (const [nom, corps] of [['titre vide', { ...base, title: '' }], ['date impossible', { ...base, date: '2026-02-30' }], ['statut inconnu', { ...base, status: 'fini' }], ['appareil inconnu', { ...base, deviceId: 'rien' }],
    ['site inconnu', { ...base, site: 'ailleurs' }], ['note trop longue', { ...base, note: 'n'.repeat(501) }], ['corps qui n\'est pas un objet', [base]]]) {
    r = await ajouter(corps);
    check(`${nom} : 400 avec un message`, r.status === 400 && r.body.error, r.text);
  }
  const brut = await fetch(`${B}/api/interventions`, { method: 'POST', headers: { Origin: B, Cookie: A, 'Content-Type': 'application/json' }, body: '{' });
  check('JSON invalide : 400', brut.status === 400);
  r = await call(A, 'POST', `/interventions/${x.id}`, { status: 'done', date: '2026-12-29' });
  check('modification : terminée, avec l\'heure', r.status === 200 && r.body.status === 'done' && r.body.statusLabel === 'Terminée' && r.body.doneAt > 0 && r.body.date === '2026-12-29' && r.body.title === x.title, r.text);
  r = await call(A, 'POST', `/interventions/${x.id}`, { status: 'planned' });
  check('rouverte : plus d\'heure de fin', r.body.doneAt === null, r.text);
  check('modification refusée : 400, rien de changé', (await call(A, 'POST', `/interventions/${x.id}`, { title: 'Autre', status: 'x' })).status === 400 && (await liste()).find((i) => i.id === x.id).title === x.title);
  check('inconnue : 404', (await call(A, 'POST', '/interventions/rien', {})).status === 404 && (await call(A, 'DELETE', '/interventions/rien')).status === 404);
  check('sous-route inconnue : 404', (await call(A, 'GET', `/interventions/${x.id}/rien`)).status === 404);

  // ---------- Deuxième site, appareil puis site retirés ----------
  annexe = await siteLimite(A);
  r = await call(annexe.cookie, 'GET', '/interventions');
  check('compte limité à un site : 403', r.status === 403 && r.body.restricted === true, r.text);
  module = (await call(A, 'POST', '/devices', { internet: true, name: 'Pompe du jardin', type: 'pump', site: annexe.site })).body;
  const appareil = module.id;
  check('appareil d\'un autre site : 400', (await ajouter({ ...base, deviceId: appareil })).status === 400);
  r = await ajouter({ title: 'Remplacer la pompe', date: '2026-12-24', site: annexe.site, deviceId: appareil });
  const y = r.body;
  check('appareil du site : permis', r.status === 201 && y.deviceName === 'Pompe du jardin' && y.siteName === annexe.nom, r.text);
  check('filtre par site', (await liste(`?site=${annexe.site}`)).map((i) => i.id).join() === y.id && !(await liste('?site=principal')).some((i) => i.id === y.id) && (await call(A, 'GET', '/interventions?site=ailleurs')).status === 400);
  const ordre = (await liste()).map((i) => i.id);
  check('ordre : la date la plus proche d\'abord', ordre.indexOf(y.id) < ordre.indexOf(x.id), ordre);
  check('appareil retiré', (await call(A, 'DELETE', `/devices/${appareil}`)).status === 200);
  module = null;
  check('site retiré avec ses interventions', await annexe.retirer());
  const nomSite = annexe.nom; annexe = null;
  const reste = (await liste()).find((i) => i.id === y.id);
  check('derniers noms gardés', reste?.deviceName === 'Pompe du jardin' && reste.siteName === nomSite, reste);

  // ---------- Journal ----------
  const lignes = (await call(A, 'GET', '/events?limit=100')).body.filter((e) => e.deviceId === 'interventions');
  check('journal : ajout et modification, avec l\'auteur', lignes.some((e) => /ajoutée : Contrôle du compteur/.test(e.text) && e.by) && lignes.some((e) => /modifiée/.test(e.text) && e.by) && lignes.every((e) => e.kind === 'admin'), lignes.slice(0, 3));
  check('la note n\'est pas au journal', !JSON.stringify(lignes).includes('Badge'));
  check('rien de tout cela sur la supervision', !(await call(A, 'GET', '/events?limit=100&vue=supervision')).body.some((e) => e.deviceId === 'interventions'));
} finally {
  for (const id of poses) await call(A, 'DELETE', `/interventions/${id}`);
  if (module?.id) await call(A, 'DELETE', `/devices/${module.id}`);
  if (annexe) await annexe.retirer();
  const ids = (await liste()).map((i) => i.id);
  check('banc remis en l\'état', !poses.some((id) => ids.includes(id)));
}
fin();

// Ville et type d'un site, interface par défaut des postes : rôles, limites, chaque site a les siens, lecture libre dans
// GET /api/config, refus sans rien écrire, compte limité à un site, journal avec l'auteur.
import { call, check, fin, login, sansIp, sansSecret } from './outils.mjs';
import { siteLimite } from '../outils/site-limite.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const config = async (c, q = '') => (await call(c, 'GET', `/config${q}`)).body;
const lieu = (cfg, id = 'principal') => { const s = cfg.sites.find((x) => x.id === id) || {}; return [s.city, s.kind, s.kindLabel]; };
const regler = (c, corps, opts) => call(c, 'POST', '/settings', corps, opts);
let annexe = null;
try {
  let c = await config(A);
  check('au départ : ville vide, type et interface non choisis', JSON.stringify(lieu(c)) === '["",null,null]' && c.ui === null, [lieu(c), c.ui]);

  // ---------- Droits ----------
  check('sans session : 401', (await regler(null, { city: 'Dakar' })).status === 401);
  check('opérateur : 403', (await regler(O, { city: 'Dakar' })).status === 403);
  check('autre origine : 403', (await regler(G, { city: 'Dakar' }, { origine: 'http://ailleurs.exemple' })).status === 403);

  // ---------- Premier site ----------
  let r = await regler(G, { city: '  Dakar   Plateau ', kind: 'public' });
  check('gestionnaire : ville et type enregistrés, espaces rangés', r.status === 200 && JSON.stringify(lieu(r.body)) === JSON.stringify(['Dakar Plateau', 'public', 'Établissement public']), r.text.slice(0, 200));
  c = await config(null);
  check('lecture libre : ville et type, sans adresse, téléphone ni logo', JSON.stringify(lieu(c)) === JSON.stringify(['Dakar Plateau', 'public', 'Établissement public']) && !['address', 'phone', 'hasLogo'].some((k) => k in c.sites[0]), c.sites[0]);
  for (const [kind, label] of [['residential', 'Résidentiel'], ['professional', 'Professionnel']]) check(`type « ${label} »`, lieu((await regler(G, { site: 'principal', kind })).body)[2] === label);
  for (const [nom, corps] of [['ville de 61 caractères', { city: 'x'.repeat(61) }], ['ville qui n\'est pas un texte', { city: { a: 1 } }], ['type inconnu', { kind: 'usine' }], ['type « constructor »', { kind: 'constructor' }], ['type sous forme de liste', { kind: ['public'] }], ['site inconnu', { site: 'nulle-part', city: 'Thiès' }]]) {
    r = await regler(G, corps);
    check(`${nom} : 400`, r.status === 400 && Boolean(r.body.error), r.text);
  }
  r = await regler(G, { city: 'Thiès', kind: 'usine' });
  check('un champ refusé : rien n\'est écrit', r.status === 400 && lieu(await config(A))[0] === 'Dakar Plateau', lieu(await config(A)));
  check('ville de 60 caractères acceptée', (await regler(G, { city: 'x'.repeat(60) })).status === 200);

  // ---------- Second site ----------
  annexe = await siteLimite(A);
  check('nouveau site : ni ville ni type repris du premier', JSON.stringify(lieu(await config(A), annexe.site)) === '["",null,null]', lieu(await config(A), annexe.site));
  r = await regler(annexe.cookie, { site: annexe.site, city: 'Saint-Louis', kind: 'residential' });
  check('compte limité : règle son site', r.status === 200, r.text.slice(0, 200));
  check('compte limité : premier site refusé (403)', (await regler(annexe.cookie, { site: 'principal', city: 'Thiès' })).status === 403);
  c = await config(A);
  check('chaque site garde sa ville et son type', JSON.stringify(lieu(c, annexe.site)) === JSON.stringify(['Saint-Louis', 'residential', 'Résidentiel']) && lieu(c)[1] === 'professional', [lieu(c), lieu(c, annexe.site)]);
  r = await call(A, 'GET', '/local-sites');
  check('page des sites : ville et type aussi', r.body.sites.find((s) => s.id === annexe.site)?.city === 'Saint-Louis', r.text.slice(0, 200));

  // ---------- Interface par défaut ----------
  check('interface par défaut : gestionnaire refusé (403)', (await regler(G, { ui: 'home' })).status === 403);
  check('compte limité à un site : refusé (403)', (await regler(annexe.cookie, { site: annexe.site, ui: 'home' })).status === 403);
  r = await regler(G, { city: 'Kaolack', ui: 'home' });
  check('mêlée à la ville par un gestionnaire : 403, la ville n\'est pas écrite', r.status === 403 && lieu(await config(A))[0] !== 'Kaolack');
  for (const ui of ['home', 'nexus', 'business']) { r = await regler(A, { ui }); check(`administrateur : « ${ui} »`, r.status === 200 && r.body.ui === ui && (await config(null)).ui === ui, r.body.ui); }
  for (const ui of ['autre', '', 5, ['home']]) check(`interface ${JSON.stringify(ui)} : 400`, (await regler(A, { ui })).status === 400);
  check('les refus n\'ont rien changé', (await config(A)).ui === 'business');
  r = await regler(A, { ui: null });
  check('interface non choisie de nouveau', r.status === 200 && r.body.ui === null, r.body.ui);

  // ---------- Effacement, journal ----------
  r = await regler(G, { city: '', kind: null });
  check('ville et type effacés', JSON.stringify(lieu(r.body)) === '["",null,null]', lieu(r.body));
  const ev = (await call(A, 'GET', '/events?limit=100')).body.filter((e) => e.kind === 'site');
  check('journal : ville, type et interface, avec l\'auteur', [/ville/, /type du site/, /interface par défaut/].every((re) => ev.some((e) => re.test(e.detail) && e.by)), ev.slice(0, 3));
  const prive = await call(A, 'GET', '/events?vue=supervision');
  check('journal de la supervision : pas de réglage de site', !/type du site|interface par défaut/.test(prive.text));
  r = await call(null, 'GET', '/config');
  check('configuration libre : ni adresse IP ni secret', sansIp(r) && sansSecret(r));
} finally {
  await regler(A, { city: '', kind: null, ui: null });
  if (annexe) check('banc remis en l\'état', await annexe.retirer());
}
fin();

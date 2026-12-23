// Événements lus : heure de la dernière lecture du journal, par compte. Rôles, origine, un compte ne change pas la lecture d'un
// autre, compte limité à un site, le journal lui-même reste inchangé.
import { attendre, call, check, fin, login } from './outils.mjs';
import { siteLimite } from '../outils/site-limite.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const lu = async (c) => (await call(c, 'GET', '/events/read')).body;
let annexe = null;
try {
  check('sans session : 401 en lecture et en écriture', (await call(null, 'GET', '/events/read')).status === 401 && (await call(null, 'POST', '/events/read')).status === 401);
  check('autre origine : 403', (await call(O, 'POST', '/events/read', {}, { origine: 'http://ailleurs.exemple' })).status === 403);

  annexe = await siteLimite(A);
  const L = annexe.cookie;
  let r = await call(L, 'GET', '/events/read');
  check('jamais lu : null, y compris pour un compte limité à un site', r.status === 200 && JSON.stringify(r.body) === '{"at":null}', r.text);
  const avant = Date.now();
  r = await call(L, 'POST', '/events/read');
  check('compte limité à un site : lecture enregistrée', r.status === 200 && r.body.at >= avant && r.body.at <= Date.now() + 1000, r.text);
  check('relue telle quelle', (await lu(L)).at === r.body.at);
  check('compte limité : le reste du journal en écriture reste fermé (403)', (await call(L, 'POST', '/events')).status === 403 && (await call(L, 'POST', '/events/autre')).status === 403 && (await call(L, 'POST', '/events/read/1')).status === 403);

  // ---------- Un compte ne change pas la lecture d'un autre ----------
  const g0 = (await lu(G)).at, o0 = (await lu(O)).at;
  await attendre(20);
  r = await call(G, 'POST', '/events/read', {});
  check('gestionnaire : la lecture avance', r.status === 200 && r.body.at > (g0 || 0), [g0, r.body]);
  check('opérateur : sa lecture n\'a pas bougé', (await lu(O)).at === o0, [o0, await lu(O)]);
  r = await call(O, 'POST', '/events/read');
  check('opérateur : permis', r.status === 200 && r.body.at > 0, r.text);

  // ---------- Nouveau : ts > at ----------
  const at = (await call(A, 'POST', '/events/read')).body.at;
  await attendre(20);
  await call(A, 'POST', '/settings', { city: 'Essai de lecture' }); // une ligne de journal après la lecture
  await call(A, 'POST', '/settings', { city: '' });
  let ev = (await call(A, 'GET', '/events?limit=100')).body;
  check('un événement arrivé après la lecture est nouveau, les autres non', ev.filter((e) => e.ts > at).length >= 2 && ev.some((e) => e.ts <= at), ev.slice(0, 3));
  const at2 = (await call(A, 'POST', '/events/read')).body.at;
  ev = (await call(A, 'GET', '/events?limit=100')).body;
  check('après lecture : plus rien de nouveau', !ev.some((e) => e.kind === 'site' && e.ts > at2), ev.slice(0, 2));
  check('la lecture n\'écrit rien au journal et ne donne aucun identifiant', !ev.some((e) => /lecture du journal/i.test(e.text)) && !/limite\.|gest|oper/.test((await call(A, 'GET', '/events/read')).text));
  r = await call(A, 'GET', '/events?limit=5');
  check('le journal répond comme avant', r.status === 200 && Array.isArray(r.body) && r.body.length === 5);
  check('vue de la supervision : même heure', (await call(A, 'GET', '/events/read?vue=supervision')).body.at === at2);
} finally {
  if (annexe) check('banc remis en l\'état', await annexe.retirer());
}
fin();

// Règles de base : supervision sans session ni secret, À traiter réservé aux sessions, rôles, autre origine, poste
// extérieur, journal avec l'auteur. Point de départ pour un nouvel essai : copier ce fichier en tests/api/<sujet>.mjs.
import { call, check, fin, login, sansSecret } from './outils.mjs';

const A = await login('admin');
const G = await login('manager');
const O = await login('operator');

let r = await call(null, 'GET', '/devices');
check('supervision sans session : équipements lus', r.status === 200 && Array.isArray(r.body));
check('supervision : aucun mot de passe ni jeton', sansSecret(r), r.text);

r = await call(null, 'GET', '/alerts');
check('À traiter sans session : 401', r.status === 401, r.status);

r = await call(O, 'POST', '/devices/clim-salle-1/settings', { room: 'Ailleurs' });
check('opérateur : fiche refusée (403)', r.status === 403, r.status);

r = await call(G, 'POST', '/devices/clim-salle-1/settings', { room: 'Salle 2' });
check('gestionnaire : fiche enregistrée', r.status === 200 && r.body.room === 'Salle 2', r.body);
await call(G, 'POST', '/devices/clim-salle-1/settings', { room: 'Salle 1' });

r = await call(A, 'POST', '/devices/clim-salle-1/settings', { room: 'Salle 1' }, { origine: 'http://ailleurs.example' });
check("requête d'une autre origine : 403", r.status === 403, r.status);

r = await call(null, 'GET', '/devices', undefined, { exterieur: true });
check('poste extérieur sans session : rien de libre', r.status === 401 || r.status === 302 || r.status === 403, r.status);

const ev = await call(A, 'GET', '/events?limit=20');
check('journal : modification inscrite avec son auteur', ev.body?.some?.((e) => e.kind === 'settings' && /Gestion du banc/.test(e.by || '')), ev.body?.slice?.(0, 3));

fin();

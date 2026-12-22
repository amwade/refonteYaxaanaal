// Aucun en-tête CORS : une page d'un autre site ne peut lire aucune réponse de la passerelle (état des équipements,
// consommation, horaires, contrôle d'accès), avec ou sans session. Les requêtes d'écriture d'une autre origine restent refusées.
import { B, call, check, fin, login } from './outils.mjs';

const AUTRE = 'https://autre-site.example';
const LIBRES = ['/config', '/devices', '/energy/today', '/power', '/savings/summary', '/sensors', '/alarms', '/cameras', '/meters', '/video', '/auth/me', '/access'];

async function entetes(cookie, method, path, extra = {}) {
  const r = await fetch(`${B}/api${path}`, { method, headers: { Origin: AUTRE, ...(cookie && { Cookie: cookie }), ...extra }, redirect: 'manual' });
  await r.text();
  return r;
}
const cors = (r) => [...r.headers.keys()].filter((k) => k.startsWith('access-control-'));

const admin = await login('admin');
for (const [nom, cookie] of [['sans session', null], ['avec session', admin]]) {
  for (const p of LIBRES) {
    const r = await entetes(cookie, 'GET', p);
    check(`GET ${p} ${nom} : aucun en-tête CORS (${r.status})`, cors(r).length === 0, cors(r));
  }
}
for (const p of ['/alerts', '/events', '/nexiste-pas']) {
  const r = await entetes(null, 'GET', p);
  check(`GET ${p} refusé ou inconnu : aucun en-tête CORS (${r.status})`, cors(r).length === 0, cors(r));
}
// Réponse au préalable d'un navigateur : rien d'autorisé
const pre = await entetes(null, 'OPTIONS', '/devices/x/switch', { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' });
check('préalable OPTIONS : aucun en-tête CORS', cors(pre).length === 0, cors(pre));
// Même origine : la page de la passerelle fonctionne toujours
const ici = await call(null, 'GET', '/config');
check('même origine : /config lisible', ici.status === 200 && ici.body && 'siteName' in ici.body, ici.status);
// Écriture d'une autre origine : toujours 403, même avec une session
const w = await call(admin, 'POST', '/settings', { siteName: 'x' }, { origine: AUTRE });
check('POST d\'une autre origine avec session : 403', w.status === 403, w.status);
const x = await fetch(`${B}/api/settings`, { method: 'POST', headers: { Origin: AUTRE, 'Content-Type': 'text/plain' }, body: '{}' });
check('POST text/plain d\'une autre origine sans session : 403', x.status === 403, x.status);
await call(admin, 'POST', '/auth/logout', {});
fin();

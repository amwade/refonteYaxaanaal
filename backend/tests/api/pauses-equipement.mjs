// Arrêts propres à un équipement en plus des horaires du site : enregistrement par POST /devices/:id/planning, rôles,
// aperçu, fiche, retrait.
import { call, check, fin, login } from './outils.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const dev = (await call(A, 'GET', '/devices')).body.find((d) => d.relay);
const id = dev.id;
const pl = (c, planning) => call(c, 'POST', `/devices/${id}/planning`, { planning });
const sem = (r) => Array.from({ length: 7 }, () => r);
const base = { mode: 'site', offAfter: 0, on: false, onBefore: 0 };

let r = await pl(null, { ...base, pauses: sem([['13:00', '14:30']]) });
check('sans session : 401', r.status === 401, r.status);
r = await pl(O, { ...base, pauses: sem([['13:00', '14:30']]) });
check('opérateur : 403', r.status === 403, r.status);
r = await pl(A, { ...base, pauses: sem([]) });
check('pauses vides : 400', r.status === 400, r.body);
r = await pl(A, { ...base, pauses: sem([['14:30', '13:00']]) });
check('plage inversée : 400', r.status === 400, r.body);
r = await pl(G, { ...base, pauses: sem([['13:00', '14:30']]), pausesOn: true });
check('gestionnaire : enregistré', r.status === 200, r);
const f = (await call(A, 'GET', `/devices/${id}`)).body;
check('fiche : pauses et rallumage gardés', f.planning?.pauses?.[3]?.[0]?.[0] === '13:00' && f.planning.pausesOn === true, f.planning);
r = await call(A, 'POST', '/plannings/preview', { planning: { ...base, pauses: sem([['13:00', '14:30']]), pausesOn: true }, site: undefined });
check('aperçu accepté', r.status === 200 && Array.isArray(r.body.next), r.body);
r = await pl(A, base);
check('retour au mode site : pauses retirées', (await call(A, 'GET', `/devices/${id}`)).body.planning?.pauses === undefined);
await pl(A, null);
check('planning retiré', (await call(A, 'GET', `/devices/${id}`)).body.planning == null);
fin();

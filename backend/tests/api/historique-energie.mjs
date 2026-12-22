// Historique d'énergie : lecture libre pour la supervision (sans secret ni adresse), fermée à l'extérieur, paramètres vérifiés.
import { call, check, fin, sansIp, sansSecret } from './outils.mjs';

let r = await call(null, 'GET', '/energy/history');
check('sans session : 30 jours par défaut', r.status === 200 && r.body.period === '30d' && r.body.buckets.length === 30, r.status);
check('équipements avec nom et lieu', r.body.devices?.every((d) => d.name && 'building' in d && 'room' in d), r.body.devices);
check('aucun secret ni adresse', sansSecret(r) && sansIp(r) && !/host|password|mac/i.test(r.text), r.text.slice(0, 300));
r = await call(null, 'GET', '/energy/history?period=7d');
check('7 jours', r.body.buckets?.length === 7, r.body);
r = await call(null, 'GET', '/energy/history?period=1d');
check('1 jour : une barre par heure commencée, hier en regard', r.status === 200 && r.body.buckets?.length === new Date().getHours() + 1 && r.body.previous?.length === r.body.buckets.length && sansIp(r), r.body);
r = await call(null, 'GET', '/energy/history?period=12m');
check('12 mois', r.body.buckets?.length === 12 && r.body.devices.every((d) => d.cmp === null), r.body);
r = await call(null, 'GET', '/energy/history?period=month');
check('mois en cours', r.status === 200 && r.body.buckets?.length === new Date().getDate(), r.body);
r = await call(null, 'GET', '/energy/history?period=2y');
check('période inconnue : 400', r.status === 400, r.status);
r = await call(null, 'GET', '/energy/history?site=nulle-part');
check('site inconnu : 400', r.status === 400, r.status);
r = await call(null, 'GET', '/energy/history', undefined, { exterieur: true });
check('poste extérieur sans session : refusé', r.status === 401 || r.status === 302 || r.status === 403, r.status);
r = await call(null, 'POST', '/energy/history', {});
check('écriture impossible', r.status === 401 || r.status === 404, r.status);

fin();

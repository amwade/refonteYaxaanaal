// Abonnement Senelec : réglage par le back-office, prix retenu dans la configuration et les économies, rôles.
import { call, check, fin, login, sansSecret } from './outils.mjs';

const A = await login('admin');
const O = await login('operator');
const avant = (await call(A, 'GET', '/config')).body;
const plan = (tariffPlan) => call(A, 'POST', '/settings', { tariffPlan });

check('catalogue des abonnements donné', avant.tariffCatalog?.some((c) => c.code === 'DPP') && avant.tariffPlan === null);
let r = await call(O, 'POST', '/settings', { tariffPlan: { code: 'DPP' } });
check('opérateur : refusé (403)', r.status === 403, r.status);
r = await call(null, 'POST', '/settings', { tariffPlan: { code: 'DPP' } });
check('sans session : 401', r.status === 401, r.status);
r = await plan({ code: 'ZZZ' });
check('abonnement inconnu : 400', r.status === 400, r.status);

r = await plan({ code: 'DPP', tranche: 2 });
check('abonnement enregistré : prix de la tranche 2', r.status === 200 && r.body.tariffPerKwh === 136.49 && r.body.tariffInfo.tranche === 2, r.body.tariffInfo);
check('prix saisi gardé à part', r.body.manualTariff === avant.manualTariff, [r.body.manualTariff, avant.manualTariff]);
check('aucun secret', sansSecret(r));
r = await call(null, 'GET', '/savings/summary');
check('économies de la supervision au prix de l’abonnement', r.body.tariff === 136.49, r.body);

r = await call(A, 'POST', '/settings', { siteName: avant.siteName });
check('autre réglage : abonnement gardé', r.body.tariffPlan?.code === 'DPP');
r = await plan({ code: 'TG' });
check('pointe et hors pointe : prix entre les deux', r.body.tariffPerKwh >= 111.91 && r.body.tariffPerKwh <= 184.65, r.body.tariffPerKwh);
r = await plan(null);
check('abonnement retiré : retour au prix saisi', r.body.tariffPlan === null && r.body.tariffPerKwh === avant.manualTariff, r.body.tariffPerKwh);

fin();

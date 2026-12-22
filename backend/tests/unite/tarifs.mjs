// Abonnements Senelec, sans réseau : prix retenu selon la tranche ou la part en pointe, Woyofal, refus, sites.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { checkPlan, effective, describe } = require('../../modules/energie/service/tarifs.js');
const { LocalSites } = require('../../modules/sites/service/sites-locaux.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const refus = (f) => { try { f(); return 0; } catch (e) { return e.status; } };

const dpp = checkPlan({ code: 'DPP' });
check('DPP : prix de la grille par défaut', JSON.stringify(dpp.prices) === '[82,136.49,159.36]' && dpp.tranche === 1 && dpp.vat === 18 && dpp.meter === 'facture', dpp);
check('sans mesure : la tranche indiquée', effective(dpp).price === 82 && effective({ ...dpp, tranche: 2 }).price === 136.49);
check('tranche 3 : TVA ajoutée', effective({ ...dpp, tranche: 3 }).price === 188.04, effective({ ...dpp, tranche: 3 }));
check('seuils : 150 et 250 kWh compris dans la tranche', effective(dpp, { prevKwh: 150 }).tranche === 1 && effective(dpp, { prevKwh: 250 }).tranche === 2 && effective(dpp, { prevKwh: 251 }).tranche === 3);
check('mois précédent mesuré : il remplace la tranche indiquée', effective({ ...dpp, tranche: 3 }, { prevKwh: 90 }).price === 82);
check('mois en cours déjà plus haut : tranche montée', effective(dpp, { prevKwh: 90, monthKwh: 300 }).tranche === 3);

const woy = checkPlan({ code: 'DPP', meter: 'woyofal', prices: [82, 140, 999], vat: 18 });
check('Woyofal : pas de tranche 3 ni de TVA', woy.prices[2] === 140 && woy.vat === 0 && effective({ ...woy, tranche: 3 }).price === 140, woy);

const tg = checkPlan({ code: 'TG', off: '100', peak: '200' });
check('pointe : moyenne selon la part mesurée', effective(tg, { peakShare: 0.25 }).price === 125, effective(tg, { peakShare: 0.25 }));
check('pointe sans mesure : prix hors pointe', effective(tg).price === 100 && /hors pointe/.test(describe(tg, effective(tg))));

check('sans code : prix unique', checkPlan(null) === null && checkPlan({ code: '' }) === null);
check('refus : code, prix, tranche, TVA', [() => checkPlan({ code: 'XYZ' }), () => checkPlan({ code: 'DPP', prices: [-1] }), () => checkPlan({ code: 'DPP', tranche: 4 }),
  () => checkPlan({ code: 'DPP', vat: 200 }), () => checkPlan({ code: 'TG', peak: 'abc' })].every((f) => refus(f) === 400));

const config = { tariffPerKwh: 100, localSites: [{ id: 'maison', name: 'Maison', tariffPerKwh: 90 }] };
const sites = new LocalSites({ config, calendar: { cal: { week: [], holidays: [], periods: [] } } });
check('sans abonnement : prix saisi', sites.tariff('principal') === 100 && sites.tariff('maison') === 90);
config.tariffPlan = { ...dpp, tranche: 2 };
check('abonnement : il remplace le prix saisi, sur son site seulement', sites.tariff('principal') === 136.49 && sites.tariff('maison') === 90 && sites.manualTariff('principal') === 100);
sites.measure = (id) => (id === 'principal' ? { prevKwh: 400 } : {});
check('consommation du site prise en compte', sites.tariff('principal') === 188.04 && sites.tariffInfo('principal').text === 'Domestique petite puissance, tranche 3', sites.tariffInfo('principal'));

console.log(`${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

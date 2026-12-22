import { comparer, page } from './ecrans.mjs';

const info = (o) => ({ 'certificat/info.json': [[200, o]] });
const autorite = { enabled: true, mode: 'local', port: 3443, ca: { name: 'Yaxaanaal - autorité locale', validTo: 2100000000000, fingerprint: 'AB:CD' } };
const scenarios = {
  'autorité locale, en HTTP': { api: info(autorite) },
  'autorité locale, en HTTPS': { protocol: 'https:', api: info(autorite) },
  'certificat fourni': { api: info({ enabled: true, mode: 'custom', port: 3443 }) },
  'HTTPS coupé': { api: info({ enabled: false }) },
  'passerelle injoignable': { api: {} }
};
const { ancienne, nouvelle } = page('certificat');
let echecs = 0;
for (const [nom, scenario] of Object.entries(scenarios)) if (!(await comparer(nom, ancienne, nouvelle, scenario))) echecs += 1;
console.log(`\n${Object.keys(scenarios).length - echecs} identiques, ${echecs} différent(s)`);
process.exit(echecs ? 1 : 0);

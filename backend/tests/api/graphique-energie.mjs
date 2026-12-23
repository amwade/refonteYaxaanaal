// Graphique de consommation : lecture libre, périodes, choix de la source (compteur général d'abord), solaire à part, sites, valeurs absentes.
import { login, call, check, sansIp, sansSecret, fin } from './outils.mjs';
import { simuler, arreterTout, jusqua, adresse } from '../outils/simulateurs.mjs';

const admin = await login('admin');
const lire = (q = '') => call(null, 'GET', `/energy/chart${q}`);
let compteur = null, siteB = null;
const CHAMPS = ['period', 'source', 'name', 'from', 'to', 'bars', 'kwh', 'coverage', 'since', 'previous', 'cmpPct', 'cost', 'currency'];
try {
  let r = await lire();
  check('sans session : jour, équipements suivis', r.status === 200 && r.body.period === 'day' && r.body.source === 'devices' && r.body.name === 'Équipements suivis', r.text);
  check('forme de la réponse', CHAMPS.every((k) => k in r.body) && Object.keys(r.body).length === CHAMPS.length && ['ts', 'end', 'kwh', 'offKwh', 'peakKwh', 'future'].every((k) => k in r.body.bars[0]), Object.keys(r.body));
  check('12 barres de 2 h, à venir sans valeur', r.body.bars.length === 12 && r.body.bars.every((b) => b.end - b.ts === 7200000 && b.future === (b.ts > Date.now()) && (!b.future || b.kwh === null)), r.body.bars);
  check('réponse sans adresse ni secret', sansIp(r) && sansSecret(r));
  r = await lire('?period=week');
  check('semaine : 7 barres depuis lundi', r.body.bars.length === 7 && new Date(r.body.from).getDay() === 1, r.text);
  r = await lire('?period=month');
  const d = new Date();
  check('mois : une barre par jour', r.body.bars.length === new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() && new Date(r.body.from).getDate() === 1, r.body.bars.length);
  for (const q of ['?period=an', '?source=vent', '?site=nulle-part']) check(`${q} : 400`, (await lire(q)).status === 400);
  for (const s of ['meter', 'solar']) check(`source ${s} absente : 404`, (await lire(`?source=${s}`)).status === 404);

  const reseau = await simuler(8420, 'em1', { MOCK_KW: '1' }), pv = await simuler(8421, 'em1', { MOCK_KW: '0.5' });
  compteur = (await call(admin, 'POST', '/meters', { host: adresse(8420), phases: 1, name: 'Compteur essai' })).body?.id;
  await reseau.sim('meter?addKwh=4');
  await jusqua(async () => (await call(admin, 'GET', '/meters')).body[0].today.kwh >= 4, 8000);
  r = await lire('?source=auto');
  const barre = r.body.bars.find((b) => b.ts <= Date.now() && b.end > Date.now());
  check('auto : le compteur général dès qu\'il existe', r.body.source === 'meter' && r.body.name === 'Compteur essai' && r.body.kwh >= 4 && r.body.kwh < 4.2 && barre.kwh === r.body.kwh, r.text);
  check('compteur : hors horaires null, pointe donnée, coût d\'après le prix du site', barre.offKwh === null && barre.peakKwh !== null && Math.abs(r.body.cost - r.body.kwh * 100) < 2, r.text);
  check('mesuré depuis l\'ajout : dit, pas d\'écart', r.body.cmpPct === null && r.body.previous.kwh === null && (r.body.since > r.body.from || Date.now() - r.body.from < 1200000), r.text);
  r = await lire('?source=devices');
  check('équipements : toujours lisibles, sans l\'énergie du compteur', r.body.source === 'devices' && (r.body.kwh === null || r.body.kwh < 4), r.text);

  await call(admin, 'POST', '/solar', { site: 'principal', host: adresse(8421), phases: 1 });
  await pv.sim('meter?addKwh=2');
  await jusqua(async () => (await call(admin, 'GET', '/solar')).body.todayKwh >= 2, 8000);
  r = await lire('?source=solar');
  check('production solaire', r.body.source === 'solar' && r.body.kwh >= 2 && r.body.kwh < 2.2 && r.body.cost === null && r.body.name === 'Production solaire', r.text);
  siteB = (await call(admin, 'POST', '/local-sites', { name: 'Annexe graphique', hours: 'same' })).body.added;
  r = await lire(`?site=${siteB}`);
  check('autre site, sans mesure : null, pas 0', r.body.source === 'devices' && r.body.kwh === null && r.body.coverage === 0 && r.body.cost === null, r.text);
} finally {
  await call(admin, 'DELETE', '/solar/principal');
  if (compteur) await call(admin, 'DELETE', `/meters/${compteur}`);
  if (siteB) await call(admin, 'DELETE', `/local-sites/${siteB}`);
  await arreterTout();
}
check('compteur retiré : retour aux équipements', (await lire('?source=auto')).body.source === 'devices');
fin();

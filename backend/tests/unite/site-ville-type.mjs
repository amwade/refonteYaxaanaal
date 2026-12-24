// Ville, type d'un site et interface par défaut : vue des sites, valeurs inconnues dans la configuration, réglages sans réseau.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { LocalSites, SITE_KINDS } = require('../../modules/sites/service/sites-locaux.js');
const { Calendar } = require('../../modules/energie/service/calendrier.js');
const reglages = require('../../modules/sites/service/reglages.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };

const config = { siteName: 'EPT', occupancy: { start: '08:00', end: '18:00', days: [1, 2, 3, 4, 5] }, localSites: [{ id: 'maison', name: 'Maison', calendar: { week: [[], [], [], [], [], [], []], holidays: [], periods: [] } }] };
const journal = [];
let ecritures = 0;
const app = { config, HOSTED: false, BUCKET_MIN: 5, logEvent: (...a) => journal.push(a), saveConfig: () => { ecritures += 1; }, power: null, economies: { updateObjectives() {} }, historyCache: new Map(),
  httpError: (status, message) => Object.assign(new Error(message), { status }) };
app.calendar = new Calendar(config);
app.localSites = new LocalSites({ config, calendar: app.calendar });
reglages.fonctions(app); reglages.demarrer(app);
const lieu = (id = 'principal') => { const s = app.siteConfig().sites.find((x) => x.id === id); return [s.city, s.kind, s.kindLabel]; };
const regler = (b) => { try { app.applySiteSettings(b, 'Awa · essai'); return 200; } catch (e) { return e.status || 500; } };

check('trois types, dans les mots du contrat', JSON.stringify(SITE_KINDS) === JSON.stringify({ residential: 'Résidentiel', professional: 'Professionnel', public: 'Établissement public' }), SITE_KINDS);
check('rien de choisi : ville vide, type null, interface null', JSON.stringify(lieu()) === '["",null,null]' && JSON.stringify(lieu('maison')) === '["",null,null]' && app.siteConfig().ui === null);
check('réglage du premier site', regler({ city: ' Thiès ', kind: 'public' }) === 200 && JSON.stringify(lieu()) === JSON.stringify(['Thiès', 'public', 'Établissement public']), lieu());
check('le second site n\'hérite de rien', JSON.stringify(lieu('maison')) === '["",null,null]');
check('réglage du second site, monnaie et interface à part', regler({ site: 'maison', city: 'Mbour', kind: 'residential', ui: 'nexus' }) === 200 && lieu('maison')[0] === 'Mbour' && lieu()[0] === 'Thiès' && app.siteConfig().ui === 'nexus' && config.ui === 'nexus', lieu('maison'));
check('journal : un changement par ligne, avec l\'auteur', journal.some((j) => /ville, type du site/.test(j[3]) && j[4] === 'Awa · essai') && journal.some((j) => j[3] === 'interface par défaut'), journal);
const n = ecritures, l = journal.length;
check('mêmes valeurs : ni écriture ni ligne de journal', regler({ city: 'Thiès', kind: 'public', ui: 'nexus' }) === 200 && regler({ site: 'maison', city: 'Mbour', kind: 'residential' }) === 200 && ecritures === n && journal.length === l, [ecritures - n, journal.length - l]);
for (const b of [{ kind: 'toString' }, { kind: 0 }, { city: 12 }, { city: 'x'.repeat(61) }, { ui: 'Home' }, { site: 'maison', city: 'Dakar', kind: 'x' }, { site: 'maison', city: 'Dakar', ui: 'x' }]) check(`refusé (400) : ${JSON.stringify(b).slice(0, 60)}`, regler(b) === 400);
check('après les refus, rien n\'a changé', ecritures === n && lieu()[0] === 'Thiès' && lieu('maison')[0] === 'Mbour' && app.siteConfig().ui === 'nexus');
check('ville null ou vide : effacée ; type vide : retiré', regler({ city: null, kind: '' }) === 200 && JSON.stringify(lieu()) === '["",null,null]', lieu());
config.ui = 'inconnue'; config.siteKind = 'inconnu';
check('valeurs inconnues écrites à la main dans la configuration : comme non choisies', app.siteConfig().ui === null && lieu()[1] === null && lieu()[2] === null, [app.siteConfig().ui, lieu()]);
check('l\'en-tête des rapports : ID client, adresse, téléphone et logo, sans la ville', JSON.stringify(Object.keys(app.localSites.identity('maison'))) === '["clientId","address","phone","logo"]');
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

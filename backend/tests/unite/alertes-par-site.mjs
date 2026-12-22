// Destinataires des alertes limités à certains sites de la passerelle, sans réseau : Notifier.matches, dispatch, checkRecipient,
// notifyEvent, sendImages, forgetLocalSite. Valeurs de test uniquement.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Notifier } = require('../../modules/alertes/service/notifications.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`); };
const refus = (f) => { try { f(); return null; } catch (e) { return e.status; } };

const IDS = ['principal', 'maison', 'atelier'];
const journal = [];
const cfg = { notifications: { enabled: true, telegram: { token: 't' }, email: {}, recipients: [] } };
const n = new Notifier({ config: cfg, save: () => {}, logEvent: (...a) => journal.push(a), getAlerts: () => [], moduleOf: () => 'energie', stateFile: null, siteName: () => 'Essai', siteIds: () => IDS });
const envois = [];
n.enqueue = (r, msg) => envois.push({ id: r.id, subject: msg.subject });
n.deliverImages = async () => {};

const tg = (to, extra = {}) => n.addRecipient({ channel: 'telegram', to, level: 'info', ...extra }, 'essai');
const tous = tg('111'), maison = tg('222', { localSites: ['maison'] }), deux = tg('333', { localSites: ['maison', 'atelier'] });
check('sans limite : liste vide, tous les sites', JSON.stringify(tous.localSites) === '[]' || tous.localSites === undefined || !tous.localSites.length);
check('limite enregistrée', JSON.stringify(maison.localSites) === '["maison"]' && deux.localSites.length === 2);
check('site inconnu refusé', refus(() => tg('444', { localSites: ['nulle-part'] })) === 400);
check('liste qui n\'est pas un tableau refusée', refus(() => tg('445', { localSites: 'maison' })) === 400);
const tout = tg('555', { localSites: IDS });
check('tous les sites cochés = aucune limite', !tout.localSites.length);

const alerte = (siteId, titre = 'Équipement hors ligne') => ({ key: titre, a: { level: 'warning', title: titre, text: 'x', siteId }, module: 'energie' });
const qui = (x) => [tous, maison, deux, tout].filter((r) => n.matches(r, x)).map((r) => r.to);
check('alerte du site maison : destinataires limités à maison, à deux sites et sans limite', JSON.stringify(qui(alerte('maison'))) === '["111","222","333","555"]', qui(alerte('maison')));
check('alerte du site principal : seuls les destinataires sans limite', JSON.stringify(qui(alerte('principal'))) === '["111","555"]', qui(alerte('principal')));
check('alerte de l\'atelier : sans limite et deux sites', JSON.stringify(qui(alerte('atelier'))) === '["111","333","555"]', qui(alerte('atelier')));
check('alerte sans site connu : tous la reçoivent', qui(alerte(undefined)).length === 4);
check('alerte d\'un autre site (console) : toujours soumise à « autres sites »', !n.matches(tous, { a: { level: 'warning', remote: true }, module: 'energie' }));

envois.length = 0;
n.dispatch([alerte('maison')], [], Date.now());
check('dispatch : quatre destinataires pour le site maison', envois.length === 4, envois);
envois.length = 0;
n.dispatch([alerte('principal')], [], Date.now());
check('dispatch : deux destinataires pour le site principal', envois.length === 2, envois);
envois.length = 0;
n.dispatch([], [{ ...alerte('principal'), since: Date.now() - 120000 }], Date.now());
check('« Rétabli » suit la même limite', envois.length === 2, envois);

envois.length = 0;
check('événement d\'un site : même limite', n.notifyEvent({ title: 'Courant rétabli', text: 'x', module: 'energie', siteId: 'principal' }) === 2 && envois.length === 2);
check('événement sans site : tous', n.notifyEvent({ title: 'Essai', text: 'x', module: 'energie' }) === 4);
const imgs = await n.sendImages({ title: 'Intrusion', scenario: 'S', module: 'video', siteId: 'maison', images: [], missing: [] });
check('images d\'un site : seuls ses destinataires', imgs.recipients === 4, imgs);
const imgs2 = await n.sendImages({ title: 'Intrusion', scenario: 'S', module: 'video', siteId: 'atelier', images: [], missing: [] });
check('images de l\'atelier : sans limite et deux sites', imgs2.recipients === 3, imgs2);

const multi = await n.sendImages({ title: 'Intrusion', scenario: 'S', module: 'video', allSites: true, images: [], missing: [] });
check('images de plusieurs sites : seuls les destinataires sans limite', multi.recipients === 2, multi);
tous.report = true; maison.report = true; deux.report = true;
check('bilan de tous les sites : jamais à un destinataire limité', JSON.stringify(n.reportRecipients().map((r) => r.to).sort()) === '["111","555"]' || n.reportRecipients().every((r) => !r.localSites?.length), n.reportRecipients().map((r) => r.to));

const vue = n.publicView().recipients.find((r) => r.id === maison.id);
check('vue publique : liste des sites du destinataire', JSON.stringify(vue.localSites) === '["maison"]');
n.updateRecipient(maison.id, { localSites: ['atelier'] }, 'essai');
check('modification des sites', JSON.stringify(maison.localSites) === '["atelier"]');
n.updateRecipient(maison.id, { level: 'critical' }, 'essai');
check('une modification sans les sites garde la limite', JSON.stringify(maison.localSites) === '["atelier"]');

// Site retiré
n.forgetLocalSite('maison', 'essai');
check('site retiré : il sort de la liste', JSON.stringify(deux.localSites) === '["atelier"]' && deux.enabled !== false);
n.forgetLocalSite('atelier', 'essai');
check('site retiré : un destinataire qui n\'avait que lui est suspendu, pas élargi à tous', maison.enabled === false && maison.localSites.length === 0 && deux.enabled === false);
check('le destinataire suspendu n\'a rien reçu de plus', (() => { envois.length = 0; n.dispatch([alerte('principal')], [], Date.now()); return envois.every((e) => e.id !== maison.id && e.id !== deux.id); })());
check('suspension écrite au journal', journal.some((j) => /suspendu/.test(j[2])), journal.map((j) => j[2]));

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

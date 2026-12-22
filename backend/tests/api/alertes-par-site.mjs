// Destinataires des alertes limités à certains sites de la passerelle : réglage par l'API, rôles, validation, vue publique,
// retrait d'un site (le destinataire qui n'avait que lui est suspendu). L'essai remet le banc dans l'état où il l'a trouvé.
import { call, check, fin, login, sansSecret } from './outils.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const NOM = "Annexe d'essai (alertes)";
const avant = (await call(A, 'GET', '/notifications')).body;
const mailAvant = avant.email;

// Une messagerie fictive suffit : aucun envoi n'est fait pendant l'essai
let r = await call(A, 'POST', '/notifications/email', { host: 'smtp.essai.invalid', port: 587, secure: 'starttls', username: '', fromAddress: 'alertes@essai.invalid' });
check('messagerie fictive enregistrée', r.status === 200, r.body);
r = await call(A, 'POST', '/local-sites', { name: NOM, hours: 'same' });
const site = r.body.added;
check('site d\'essai ajouté', r.status === 201 && Boolean(site), r.body);
const ids = (await call(A, 'GET', '/local-sites')).body.sites.map((s) => s.id);

const ajout = (to, extra = {}) => call(A, 'POST', '/notifications/recipients', { channel: 'email', to, level: 'info', ...extra });
const tous = await ajout('tous@essai.invalid');
check('destinataire sans limite : aucun site listé', tous.status === 201 && (tous.body.recipients.find((x) => x.to === 'tous@essai.invalid').localSites || []).length === 0, tous.body);
const un = await ajout('annexe@essai.invalid', { localSites: [site] });
const idUn = un.body.recipients?.find((x) => x.to === 'annexe@essai.invalid')?.id;
check('destinataire limité à l\'annexe', un.status === 201 && JSON.stringify(un.body.recipients.find((x) => x.id === idUn).localSites) === JSON.stringify([site]), un.body);
check('vue publique : sans secret', sansSecret(un));
check('site inconnu : 400', (await ajout('x1@essai.invalid', { localSites: ['nulle-part'] })).status === 400);
check('liste invalide : 400', (await ajout('x2@essai.invalid', { localSites: 'principal' })).status === 400);
const complet = await ajout('complet@essai.invalid', { localSites: ids });
check('tous les sites cochés : aucune limite enregistrée', complet.status === 201 && !(complet.body.recipients.find((x) => x.to === 'complet@essai.invalid').localSites || []).length);

check('gestionnaire : réglage refusé', (await call(G, 'POST', `/notifications/recipients/${idUn}`, { localSites: [] })).status === 403);
check('opérateur : lecture refusée', (await call(O, 'GET', '/notifications')).status === 403);
r = await call(A, 'POST', `/notifications/recipients/${idUn}`, { level: 'critical' });
check('une modification sans « localSites » garde la limite', r.status === 200 && JSON.stringify(r.body.recipients.find((x) => x.id === idUn).localSites) === JSON.stringify([site]), r.body);
r = await call(A, 'POST', `/notifications/recipients/${idUn}`, { localSites: [] });
check('limite retirée (liste vide : tous les sites)', r.status === 200 && !(r.body.recipients.find((x) => x.id === idUn).localSites || []).length);
await call(A, 'POST', `/notifications/recipients/${idUn}`, { localSites: [site] });

// Retrait du site : le destinataire qui n'avait que lui est suspendu, jamais élargi à tous les sites
r = await call(A, 'DELETE', `/local-sites/${encodeURIComponent(site)}`);
check('site retiré', r.status === 200, r.body);
const apres = (await call(A, 'GET', '/notifications')).body.recipients.find((x) => x.id === idUn);
check('destinataire du seul site retiré : suspendu et sans site', apres.enabled === false && !(apres.localSites || []).length, apres);
const jr = (await call(A, 'GET', '/events')).body;
check('suspension écrite au journal', (Array.isArray(jr) ? jr : jr.events || []).some((e) => /suspendu/.test(e.text || '')), 'journal');

// Remise en état
for (const to of ['tous@essai.invalid', 'annexe@essai.invalid', 'complet@essai.invalid']) {
  const x = (await call(A, 'GET', '/notifications')).body.recipients.find((y) => y.to === to);
  if (x) await call(A, 'DELETE', `/notifications/recipients/${x.id}`);
}
await call(A, 'POST', '/notifications/email', mailAvant?.configured ? { host: mailAvant.host, port: mailAvant.port, secure: mailAvant.secure, username: mailAvant.username, fromAddress: mailAvant.fromAddress } : { host: '' });
fin();

// Console de l'éditeur, règles commerciales sans réseau : départ à vide, formules, quotas, clients, factures (numéros, montant
// figé), règlements, tickets, passerelles, journal d'audit, registre (écriture refusée, fichier abîmé, second programme).
import { createRequire } from 'node:module';
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { creerConsole } = require('../../saas/console.js');
const { Audit } = require('../../saas/service/audit.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); } };
const refus = (nom, statut, motif, f) => { let e = null; try { f(); } catch (x) { e = x; } check(`${nom} : ${statut}`, e?.status === statut && motif.test(e.message), e ? `${e.status} ${e.message}` : 'accepté'); };

const JOUR = 86400000, dossiers = [];
const neuf = () => { const d = mkdtempSync(join(tmpdir(), 'yax-saas-')); dossiers.push(d); return d; };
const dossier = neuf();
let t = Date.parse('2026-12-23T10:00:00Z');
const ouvrir = (d = dossier) => creerConsole({ dossier: d, horloge: () => t });
let c = ouvrir(), g = c.gestion;
const awa = 'Awa Ndiaye', registre = () => readFileSync(join(dossier, 'registre.json'), 'utf8');
const dernier = () => c.audit.page().entries[0];

// ---------- Départ à vide ----------
let e = g.etat();
check('départ : aucun client, facture, ticket ni ligne d\'audit', !e.clients.length && !e.invoices.length && !e.tickets.length && c.audit.page().total === 0);
check('départ : Home, Business et Entreprise sans prix ni quota', e.plans.map((p) => p.name).join() === 'Home,Business,Entreprise' && e.plans.every((p) => p.price === null && p.sites === null && p.devices === null && !p.ready));
check('départ : chiffres à zéro', e.summary.mrr === 0 && e.summary.due === 0 && e.summary.active === 0 && e.today === '2026-12-23', e.summary);
const client = (o = {}) => ({ name: 'Résidence Test', email: 'contact@exemple.sn', plan: 'home', status: 'Actif', renew: '2027-01-06', ...o });
refus('formule non configurée jamais attribuée', 409, /n’est pas configurée/, () => g.creerClient(client(), awa));

// ---------- Formules ----------
for (const [nom, corps] of [['prix à zéro', { price: 0, sites: 1, devices: 1 }], ['prix à virgule', { price: 10.5, sites: 1, devices: 1 }], ['prix en texte', { price: '5000', sites: 1, devices: 1 }], ['quota absent', { price: 5000, sites: 1 }], ['prix trop grand', { price: 1e9, sites: 1, devices: 1 }]]) refus(`formule, ${nom}`, 400, /nombre entier de 1 à/, () => g.configurer('home', corps, awa));
refus('formule, champ inconnu', 400, /Champ inconnu : gratuit/, () => g.configurer('home', { price: 1, sites: 1, devices: 1, gratuit: true }, awa));
refus('formule inconnue', 404, /Formule inconnue/, () => g.configurer('or', { price: 1, sites: 1, devices: 1 }, awa));
let r = g.configurer('home', { price: 5000, sites: 1, devices: 20 }, awa);
check('formule configurée', r.message === 'Offre mise à jour · Home' && r.plan.ready && r.plan.price === 5000 && r.journal === undefined, r);
check('audit : auteur, date et valeurs', dernier().by === awa && dernier().ts === t && /^Offre mise à jour · Home · 5\s000 FCFA par mois, sites 1, équipements 20$/.test(dernier().text), dernier());
g.configurer('business', { price: 35000, sites: 5, devices: 150 }, awa);
check('audit : valeurs d\'avant et d\'après', g.configurer('business', { price: 30000, sites: 5, devices: 150 }, awa) && /35\s000 FCFA .* → 30\s000 FCFA/.test(dernier().text), dernier().text);

// ---------- Clients ----------
for (const [nom, o, motif] of [['nom vide', { name: '   ' }, /Indiquez un nom/], ['nom trop long', { name: 'a'.repeat(96) }, /95 caractères/], ['nom qui n\'est pas du texte', { name: { a: 1 } }, /Indiquez un nom/], ['e-mail invalide', { email: 'pas une adresse' }, /e-mail invalide/],
  ['état inconnu', { status: 'Gratuit' }, /Actif, Essai ou Suspendu/], ['date impossible', { renew: '2027-02-30' }, /date invalide/], ['date en toutes lettres', { renew: '6 janvier' }, /date invalide/], ['champ inconnu', { devices: 3 }, /Champ inconnu/]]) refus(`client, ${nom}`, 400, motif, () => g.creerClient(client(o), awa));
refus('client, formule inconnue', 404, /Formule inconnue/, () => g.creerClient(client({ plan: 'or' }), awa));
for (const champ of ['name', 'plan', 'status', 'renew']) refus(`client, « ${champ} » absent`, 400, /Indiquez|Choisissez/, () => { const x = client(); delete x[champ]; g.creerClient(x, awa); });
r = g.creerClient(client({ name: '  Résidence\n  Test\u202e ' }), awa);
check('client créé, texte nettoyé, usages à zéro', r.message === 'Client créé · Résidence Test · Actif' && r.client.id === 'c1' && r.client.sites === 0 && r.client.devices === 0 && r.client.gateways.length === 0, r);
r = g.creerClient(client({ name: 'Villa Essai', email: '', status: 'Essai' }), awa);
check('e-mail facultatif', r.client.email === '' && r.client.id === 'c2');
r = g.modifierClient('c1', { plan: 'business', renew: '2027-02-01' }, awa);
check('formule et échéance modifiées, reste gardé', r.client.plan === 'business' && r.client.renew === '2027-02-01' && r.client.name === 'Résidence Test' && r.message === 'Compte modifié · Résidence Test · Actif', r);
check('audit : changements dits, sans l\'adresse e-mail', /formule Home → Business, échéance 06\/01\/2027 → 01\/02\/2027$/.test(dernier().text) && !/@/.test(dernier().text), dernier().text);
g.modifierClient('c1', { email: 'autre@exemple.sn' }, awa);
check('audit : e-mail changé, adresse non recopiée', /· e-mail$/.test(dernier().text), dernier().text);
refus('client inconnu', 404, /Client inconnu/, () => g.modifierClient('c9', { status: 'Actif' }, awa));
refus('aucun changement', 400, /Aucun changement/, () => g.modifierClient('c1', {}, awa));
refus('abonnement : le nom ne se change pas par cette route', 400, /Champ inconnu : name/, () => g.modifierClient('c1', { name: 'X' }, awa, ['plan', 'status', 'renew']));
refus('changement vers une formule non configurée', 409, /Entreprise n’est pas configurée/, () => g.modifierClient('c1', { plan: 'entreprise' }, awa));
e = g.etat();
check('revenu mensuel : abonnements actifs seulement', e.summary.mrr === 30000 && e.summary.active === 1 && e.summary.byPlan.find((p) => p.id === 'business').active === 1, e.summary);

// ---------- Passerelles et quotas ----------
r = g.raccorder('c1', { name: 'Passerelle 1' }, awa);
const cle = r.key, p1 = r.gateway.id;
check('clé de 256 bits rendue une fois', /^YAXS1-[\w-]{43}$/.test(cle) && r.gateway.state === 'En attente', r);
check('registre : empreinte seulement', !registre().includes(cle) && !registre().includes(cle.slice(6)) && /"keyHash": "[0-9a-f]{64}"/.test(registre()));
check('ni clé ni empreinte dans l\'état et l\'audit', !JSON.stringify(g.etat()).includes('keyHash') && !JSON.stringify(g.etat()).includes(cle) && !readFileSync(join(dossier, 'audit.jsonl'), 'utf8').includes(cle.slice(6)));
check('passerelle jamais entendue : ni en ligne ni hors ligne', g.etat().summary.online === 0 && g.etat().summary.offline === 0);
refus('même nom de passerelle chez ce client', 409, /déjà une passerelle/, () => g.raccorder('c1', { name: 'passerelle 1' }, awa));
refus('nom de passerelle vide', 400, /nom de la passerelle/, () => g.raccorder('c1', { name: '' }, awa));
const releve = (o = {}) => ({ v: 1, version: '1.0.0', sites: 2, devices: 30, devicesOnline: 28, ...o });
c.usage.recevoir(cle, releve(), '203.0.113.5');
const deux = g.raccorder('c1', { name: 'Passerelle 2' }, awa);
c.usage.recevoir(deux.key, releve({ sites: 1, devices: 12, devicesOnline: 12 }), '203.0.113.5');
let x = g.client('c1');
check('usages d\'un client : somme de ses passerelles', x.sites === 3 && x.devices === 42 && x.online === 2 && x.offline === 0, x);
refus('formule trop petite pour les usages', 409, /usages dépassent les quotas/, () => g.modifierClient('c1', { plan: 'home' }, awa));
refus('quota baissé sous un client', 409, /Un client dépasse ces quotas : Résidence Test/, () => g.configurer('business', { price: 30000, sites: 5, devices: 40 }, awa));
refus('quota de sites baissé sous un client', 409, /Un client dépasse ces quotas/, () => g.configurer('business', { price: 30000, sites: 2, devices: 150 }, awa));
check('quota ramené juste à l\'usage : accepté', g.configurer('business', { price: 30000, sites: 3, devices: 42 }, awa).plan.devices === 42);
t += 61000;
c.usage.recevoir(cle, releve({ devices: 90, devicesOnline: 90 }), '203.0.113.5');
check('client au-dessus de son quota : suspension possible', g.modifierClient('c1', { status: 'Suspendu' }, awa).client.status === 'Suspendu' && g.client('c1').devices === 102);
check('client au-dessus de son quota : le prix se change encore', g.configurer('business', { price: 35000, sites: 3, devices: 42 }, awa).plan.price === 35000);
check('occupation du quota au-delà de 100 %', g.infrastructure()[0].usedPct === 243, g.infrastructure()[0]);
g.configurer('business', { price: 35000, sites: 5, devices: 150 }, awa);
t += 15 * 60000;
x = g.client('c1');
check('sans relevé depuis 15 min : hors ligne, derniers nombres gardés', x.online === 0 && x.offline === 2 && x.devices === 102 && g.etat().summary.offline === 2, x);
r = g.retirerPasserelle('c1', deux.gateway.id, awa);
check('passerelle retirée : ses nombres disparaissent', r.message === 'Passerelle retirée · Résidence Test · Passerelle 2' && g.client('c1').devices === 90 && g.client('c1').offline === 1);
refus('passerelle d\'un autre client', 404, /Passerelle inconnue/, () => g.retirerPasserelle('c2', p1, awa));
check('numéro de passerelle jamais resservi', g.raccorder('c1', { name: 'Passerelle 2' }, awa).gateway.id === 'p3');

// ---------- Factures ----------
refus('facture d\'un abonnement suspendu', 409, /en essai ou suspendu/, () => g.facturer({ client: 'c1', due: '2027-01-10' }, awa));
refus('facture d\'un essai', 409, /en essai ou suspendu/, () => g.facturer({ client: 'c2', due: '2027-01-10' }, awa));
g.modifierClient('c1', { status: 'Actif' }, awa);
refus('échéance passée', 400, /antérieure à la date d’émission/, () => g.facturer({ client: 'c1', due: '2026-12-22' }, awa));
refus('échéance invalide', 400, /date invalide/, () => g.facturer({ client: 'c1', due: '' }, awa));
refus('facture d\'un client inconnu', 404, /Client inconnu/, () => g.facturer({ client: 'c9', due: '2027-01-10' }, awa));
refus('montant imposé par l\'écran', 400, /Champ inconnu : amount/, () => g.facturer({ client: 'c1', due: '2027-01-10', amount: 1 }, awa));
r = g.facturer({ client: 'c1', due: '2026-12-23' }, awa);
check('première facture : FAC-0001, prix et formule du jour, échéance du jour permise', r.invoice.ref === 'FAC-0001' && r.invoice.amount === 35000 && r.invoice.plan === 'Business' && r.invoice.issued === '2026-12-23' && r.invoice.state === 'En attente' && r.message === 'FAC-0001 créée · Résidence Test', r);
refus('seconde facture le même jour', 409, /déjà été créée aujourd’hui/, () => g.facturer({ client: 'c1', due: '2027-01-10' }, awa));
check('refus : aucun numéro consommé', JSON.parse(registre()).seq.facture === 1);
g.configurer('business', { price: 50000, sites: 5, devices: 150 }, awa); g.configurer('entreprise', { price: 95000, sites: 20, devices: 1000 }, awa); g.modifierClient('c1', { plan: 'entreprise' }, awa);
check('montant et formule figés à la création', g.facture('FAC-0001').amount === 35000 && g.facture('FAC-0001').plan === 'Business');
t += JOUR;
check('échéance dépassée : en retard', g.facture('FAC-0001').state === 'En retard' && g.etat().summary.late === 1 && g.etat().summary.due === 35000);
r = g.facturer({ client: 'c1', due: '2027-01-10' }, awa);
check('le lendemain : FAC-0002 au nouveau prix', r.invoice.ref === 'FAC-0002' && r.invoice.amount === 95000 && r.invoice.plan === 'Entreprise', r);
refus('facture inconnue', 404, /Facture inconnue/, () => g.facture('FAC-9'));

// ---------- Règlements ----------
refus('mode de règlement inconnu', 400, /Virement, Mobile Money, Carte ou Espèces/, () => g.regler({ invoice: 'FAC-0001', method: 'Chèque' }, awa));
refus('règlement d\'une facture inconnue', 404, /Facture inconnue/, () => g.regler({ invoice: 'FAC-0009', method: 'Virement' }, awa));
r = g.regler({ invoice: 'FAC-0001', method: 'Mobile Money' }, awa);
check('règlement du jour, saisi à la main', r.invoice.paid === '2026-12-24' && r.invoice.method === 'Mobile Money' && r.invoice.state === 'Payée' && /^FAC-0001 réglée · 35\s000 FCFA$/.test(r.message), r);
check('audit : montant et mode', /réglée · 35\s000 FCFA · Mobile Money$/.test(dernier().text), dernier().text);
refus('paiement déjà enregistré', 409, /déjà enregistré/, () => g.regler({ invoice: 'FAC-0001', method: 'Virement' }, awa));
check('paiements : total et reste à encaisser', g.paiements().total === 35000 && g.paiements().payments.length === 1 && g.etat().summary.due === 95000 && g.etat().summary.received === 35000 && g.etat().summary.late === 0);

// ---------- Tickets ----------
refus('ticket sans objet', 400, /Indiquez un objet/, () => g.ouvrirTicket({ client: 'c1', title: ' ' }, awa));
refus('ticket d\'un client inconnu', 404, /Client inconnu/, () => g.ouvrirTicket({ client: 'c9', title: 'Panne' }, awa));
r = g.ouvrirTicket({ client: 'c2', title: 'Compteur muet' }, awa);
check('ticket ouvert', r.message === 'Ticket #1 ouvert' && r.ticket.state === 'Ouvert' && r.ticket.next === 'En cours', r);
refus('ticket : étape sautée', 409, /ne peut passer qu’à « En cours »/, () => g.avancerTicket('1', { state: 'Résolu' }, awa));
g.avancerTicket('1', { state: 'En cours' }, awa);
refus('ticket : même clic deux fois', 409, /ne peut passer qu’à « Résolu »/, () => g.avancerTicket('1', { state: 'En cours' }, awa));
check('ticket résolu puis rouvert', g.avancerTicket('1', { state: 'Résolu' }, awa).message === 'Ticket #1 · Résolu' && g.etat().summary.tickets === 0 && g.avancerTicket('1', { state: 'Ouvert' }, awa).ticket.state === 'Ouvert' && g.etat().summary.tickets === 1);
refus('ticket inconnu', 404, /Ticket inconnu/, () => g.avancerTicket('7', { state: 'Ouvert' }, awa));

// ---------- Fichiers, relance ----------
c.fermer();
for (const f of ['registre.json', 'audit.jsonl', 'usage.json']) check(`${f} en 0600`, (statSync(join(dossier, f)).mode & 0o777) === 0o600);
const avant = JSON.stringify(g.etat()), lignes = c.audit.page().total;
c = ouvrir(); g = c.gestion;
check('relance : mêmes données et même journal', JSON.stringify(g.etat()) === avant && c.audit.page().total === lignes);
const autre = ouvrir();
g.configurer('home', { price: 6000, sites: 1, devices: 20 }, awa);
refus('second programme sur le même dossier : écriture refusée', 409, /autre programme/, () => autre.gestion.configurer('home', { price: 7000, sites: 1, devices: 20 }, awa));
check('rien d\'écrasé', JSON.parse(registre()).formules[0].price === 6000);
if (process.getuid?.() !== 0) {
  chmodSync(dossier, 0o500);
  let echec = null;
  try { g.facturer({ client: 'c1', due: '2027-02-10' }, awa); } catch (x2) { echec = x2; }
  t += JOUR;
  try { g.facturer({ client: 'c1', due: '2027-02-10' }, awa); } catch (x2) { echec = x2; }
  chmodSync(dossier, 0o700);
  check('disque en lecture seule : erreur, rien de changé en mémoire', Boolean(echec) && g.etat().invoices.length === 2, echec?.message);
  check('numéro suivant sans trou après l\'échec', g.facturer({ client: 'c1', due: '2027-02-10' }, awa).invoice.ref === 'FAC-0003');
}
c.fermer(); autre.fermer();

const abime = neuf();
writeFileSync(join(abime, 'registre.json'), '{"version":1,"clients":[');
let arret = null;
try { ouvrir(abime); } catch (x2) { arret = x2; }
check('registre abîmé : la console ne démarre pas à vide', /Registre illisible/.test(arret?.message) && readFileSync(join(abime, 'registre.json'), 'utf8') === '{"version":1,"clients":[', arret?.message);
const casse = neuf();
writeFileSync(join(casse, 'comptes.json'), 'abc');
arret = null;
try { ouvrir(casse); } catch (x2) { arret = x2; }
check('comptes abîmés : la création du premier compte ne se rouvre pas', /Comptes illisibles/.test(arret?.message), arret?.message);

// ---------- Journal d'audit ----------
const dj = neuf(), a = new Audit(dj, () => t);
for (let i = 1; i <= 450; i++) a.ajouter(`Action ${i}`, awa);
const un = a.page(), deuxieme = a.page(un.entries.at(-1).id), trois = a.page(deuxieme.entries.at(-1).id);
check('journal lu par pages de 200, les plus récentes d\'abord', un.entries.length === 200 && un.entries[0].text === 'Action 450' && un.more && deuxieme.entries[0].id === 250 && trois.entries.length === 50 && !trois.more && un.total === 450);
appendFileSync(join(dj, 'audit.jsonl'), '{"id":451,"ts":1,"te');
const b = new Audit(dj, () => t);
b.ajouter('Après la coupure', awa);
check('ligne coupée par un arrêt brutal : seule cette ligne est perdue', new Audit(dj).page().entries[0].text === 'Après la coupure' && new Audit(dj).page().total === 451);
check('aucune fonction ne modifie ni n\'efface le journal', Object.getOwnPropertyNames(Audit.prototype).sort().join() === 'ajouter,constructor,page,vider');

for (const d of dossiers) rmSync(d, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

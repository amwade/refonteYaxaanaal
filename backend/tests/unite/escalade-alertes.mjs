// Prise en charge, mise en sommeil et escalade des alertes, sans réseau : Notifier.tick, ack, snooze, escalate, decorate, checkRecipient.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Notifier } = require('../../modules/alertes/service/notifications.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`); };
const refus = (f) => { try { f(); return null; } catch (e) { return e.status; } };

let liste = [];
const journal = [], envois = [];
const MIN = 60000, t0 = Date.UTC(2026, 11, 22, 10, 0, 0);
const cfg = { notifications: { enabled: true, telegram: { token: 't' }, email: {}, recipients: [] } };
const n = new Notifier({ config: cfg, save: () => {}, logEvent: (...a) => journal.push(a), getAlerts: () => liste, moduleOf: (id) => (id === 'zone' ? 'alarme' : 'energie'), stateFile: null, siteName: () => 'Essai', siteIds: () => null });
n.enqueue = (r, msg) => envois.push({ to: r.to, subject: msg.subject, text: msg.text });
const premier = n.addRecipient({ channel: 'telegram', to: '111', level: 'info' }, 'essai');
const second = n.addRecipient({ channel: 'telegram', to: '222', level: 'info', escalateAfter: 10 }, 'essai');
const vers = (to) => envois.filter((e) => e.to === to);
const esc = () => envois.filter((e) => e.to === '222' && /Sans réponse/.test(e.subject)).length;

check('second niveau : délai enregistré', second.escalateAfter === 10 && premier.escalateAfter === null);
check('délai invalide refusé', refus(() => n.addRecipient({ channel: 'telegram', to: '333', escalateAfter: 241 }, 'e')) === 400 && refus(() => n.addRecipient({ channel: 'telegram', to: '334', escalateAfter: 'abc' }, 'e')) === 400);
check('vue publique : délai et portée', n.publicView().recipients.find((r) => r.id === second.id).escalateAfter === 10 && n.publicView().escalation.scope === 'security');
check('portée inconnue refusée', refus(() => n.setEscalationScope('tout', 'e')) === 400);

// ----- intrusion sans prise en charge -----
const intrusion = { level: 'critical', deviceId: 'zone', title: 'Intrusion : hall', text: 'Détection dans le hall', siteId: 'principal' };
liste = [intrusion];
n.tick(t0);
check('premier niveau prévenu tout de suite, pas le second', vers('111').length === 1 && vers('222').length === 0, envois);
n.tick(t0 + 5 * MIN);
check('5 min : pas d\'escalade', vers('222').length === 0);
n.tick(t0 + 10 * MIN + 5000);
check('10 min sans prise en charge : le second niveau est prévenu', vers('222').length === 1 && /Sans réponse/.test(vers('222')[0].subject) && /Sans réponse depuis 10 min/.test(vers('222')[0].text), vers('222'));
n.tick(t0 + 30 * MIN); n.tick(t0 + 60 * MIN);
check('une seule escalade, jamais de répétition', vers('222').length === 1 && vers('111').length === 1);
check('journal : escalade notée, sans destinataire nommé', journal.some((j) => j[1] === 'ack' && /escalade/.test(j[2])) && !JSON.stringify(journal.filter((j) => j[1] === 'ack')).includes('222'));
// l'alerte disparaît : « Rétabli » aussi pour le second niveau, car il a été prévenu
liste = [];
n.tick(t0 + 61 * MIN); n.tick(t0 + 63 * MIN);
check('rétablie : les deux niveaux reçoivent « Rétabli »', vers('111').some((e) => /Rétabli/.test(e.subject)) && vers('222').some((e) => /Rétabli/.test(e.subject)), envois.map((e) => e.to + e.subject));

// ----- prise en charge avant l'escalade -----
envois.length = 0; journal.length = 0;
const porte = { level: 'critical', deviceId: 'zone', title: 'Porte forcée : entrée', text: 'Porte ouverte sans badge', siteId: 'principal' };
liste = [porte]; const t1 = t0 + 100 * MIN;
n.tick(t1);
check('autre alerte : premier niveau seulement', vers('111').length === 1 && vers('222').length === 0);
const key = n.keyOf(porte);
check('clé inconnue : 404', refus(() => n.ack('inconnue', 'Awa', t1)) === 404);
n.tick(t1 + 3 * MIN);
const k = n.ack(key, 'Awa Diop · poste 1', t1 + 4 * MIN);
check('prise en charge enregistrée', k.kind === 'ack' && k.at === t1 + 4 * MIN);
check('message de prise en charge au premier niveau, sans nom de personne', vers('111').length === 2 && /Prise en charge/.test(vers('111')[1].subject) && !/Awa|Diop/.test(JSON.stringify(envois)), envois);
check('journal : prise en charge avec son auteur', journal.some((j) => j[1] === 'ack' && /prise en charge/.test(j[2]) && /Awa/.test(j[4])));
n.tick(t1 + 30 * MIN);
check('prise en charge : plus d\'escalade', vers('222').length === 0);
const dec = n.decorate([porte], false, t1 + 31 * MIN)[0], decNoms = n.decorate([porte], true, t1 + 31 * MIN)[0];
check('liste : clé, état, jamais l\'auteur sans les noms', dec.key === key && dec.ack.kind === 'ack' && !('by' in dec.ack) && decNoms.ack.by.startsWith('Awa'), [dec, decNoms]);
check('alarme critique : mise en sommeil non permise', dec.canSnooze === false && refus(() => n.snooze(key, 4, 'Awa', t1)) === 409);
n.unack(key, 'Awa');
check('prise en charge retirée', n.decorate([porte], false, t1 + 32 * MIN)[0].ack === null);
n.tick(t1 + 33 * MIN);
check('après retrait, l\'escalade reprend (délai compté depuis l\'envoi)', vers('222').length === 1, envois.length);

// ----- sommeil d'une alerte d'énergie critique, portée « critical » -----
envois.length = 0;
const panne = { level: 'critical', deviceId: 'clim', title: 'Climatiseur injoignable', text: 'Pas de réponse', siteId: 'principal' };
liste = [panne]; const t2 = t0 + 300 * MIN;
n.tick(t2); n.tick(t2 + 2 * MIN + 1000); // « injoignable » : délai de 2 min avant envoi
check('énergie critique : envoyée au premier niveau', vers('111').length === 1, envois);
n.tick(t2 + 30 * MIN);
check('portée par défaut (alarme et accès) : une panne d\'énergie n\'escalade pas', esc() === 0);
n.setEscalationScope('critical', 'Awa');
n.tick(t2 + 31 * MIN);
check('portée « toutes les critiques » : elle escalade', esc() === 1);
envois.length = 0;
n.setEscalationScope('off', 'Awa');
const hors = { level: 'critical', deviceId: 'zone', title: 'Intrusion : cave', text: 'x', siteId: 'principal' };
liste = [panne, hors]; const t3 = t0 + 500 * MIN;
n.tick(t3); n.tick(t3 + 20 * MIN);
check('escalade coupée : le second niveau ne reçoit rien', esc() === 0 && vers('111').length >= 1);
n.setEscalationScope('security', 'Awa');

// sommeil : une alerte d'avertissement, 4 h
const avert = { level: 'warning', deviceId: 'clim', title: 'Climatiseur en marche hors horaires', text: 'x', siteId: 'principal' };
liste = [avert]; const t4 = t0 + 800 * MIN;
n.tick(t4); n.tick(t4 + 2 * MIN);
const ka = n.keyOf(avert);
check('sommeil : durée inconnue refusée', refus(() => n.snooze(ka, 2, 'Awa', t4)) === 400);
const sn = n.snooze(ka, 4, 'Awa', t4 + 3 * MIN);
check('sommeil de 4 h enregistré', sn.kind === 'snooze' && sn.until === t4 + 3 * MIN + 4 * 3600000);
check('liste : en sommeil, puis plus après l\'échéance', n.decorate([avert], false, t4 + 4 * MIN)[0].ack?.kind === 'snooze' && n.decorate([avert], false, t4 + 5 * 3600000)[0].ack === null);
// l'avertissement n'escalade jamais
n.tick(t4 + 60 * MIN);
check('avertissement : aucune escalade', esc() === 0);

// événements et images : jamais au second niveau
envois.length = 0;
const nb = n.notifyEvent({ title: 'Anomalie', text: 'x', module: 'energie' });
check('événement : premier niveau seulement', nb === 1 && vers('222').length === 0 && vers('111').length === 1);
const im = await (async () => { n.deliverImages = async () => {}; return n.sendImages({ title: 'I', scenario: 'S', module: 'video', images: [], missing: [] }); })();
check('images : premier niveau seulement', im.recipients === 1, im);

// retirer le délai
n.updateRecipient(second.id, { escalateAfter: null }, 'essai');
check('délai retiré : redevient premier niveau', second.escalateAfter === null && n.publicView().recipients.find((r) => r.id === second.id).escalateAfter === null);
check('une modification sans délai garde le délai', (() => { n.updateRecipient(second.id, { escalateAfter: 15 }, 'e'); n.updateRecipient(second.id, { level: 'warning' }, 'e'); return second.escalateAfter === 15; })());
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

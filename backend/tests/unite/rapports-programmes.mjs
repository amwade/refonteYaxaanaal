// Rapports programmés : échéances, validation, une seule tentative par échéance, pas de rattrapage ancien, alertes (sans réseau)
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
const require = createRequire(import.meta.url);
const R = require('../../modules/alertes/service/rapports-programmes');
let ok = 0, ko = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d ?? ''); } };
const at = (y, m, d, h, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const ctx = { recipient: (id) => ['r1', 'r2'].includes(id), site: (id) => { if (id !== 'principal') { const e = new Error('Site inconnu'); e.status = 400; throw e; } }, meter: (id) => (id === 'm1' ? { id } : null) };
const body = (o = {}) => ({ kind: 'bilan', freq: 'monthly', day: 1, hour: 8, formats: ['pdf'], recipients: ['r1'], ...o });
const refuse = (b) => { try { R.checkProgram(b, ctx); return null; } catch (e) { return e.status === 400 ? e.message : `statut ${e.status}`; } };

check('rapport inconnu refusé', /inconnu/.test(refuse(body({ kind: 'x' }))));
check('hebdomadaire refusé pour un rapport de mois', /rapport de mois/.test(refuse(body({ freq: 'weekly', weekday: 1 }))));
check('hebdomadaire permis pour le contrôle d\'accès', refuse(body({ kind: 'acces', freq: 'weekly', weekday: 1 })) === null);
check('jour du mois 29 refusé', /1 à 28/.test(refuse(body({ day: 29 }))));
check('heure 24 refusée', /0 à 23/.test(refuse(body({ hour: 24 }))));
check('format absent refusé', /PDF/.test(refuse(body({ formats: [] }))));
check('destinataire absent refusé', /au moins un/.test(refuse(body({ recipients: [] }))));
check('destinataire inconnu refusé', /inconnu/.test(refuse(body({ recipients: ['zz'] }))));
check('site inconnu refusé', /Site inconnu/.test(refuse(body({ site: 'autre' }))));
check('compteur requis pour le rapport du compteur', /Compteur inconnu/.test(refuse(body({ kind: 'compteur' }))));
check('compteur valide accepté', R.checkProgram(body({ kind: 'compteur', meterId: 'm1' }), ctx).meterId === 'm1');

const mensuel = { freq: 'monthly', day: 1, hour: 8 }, hebdo = { freq: 'weekly', weekday: 1, hour: 7 };
check('mensuel : échéance du mois courant', R.lastSlot(mensuel, at(2026, 12, 10, 12)) === at(2026, 12, 1, 8));
check('mensuel : avant l\'heure, échéance du mois précédent', R.lastSlot(mensuel, at(2026, 12, 1, 7)) === at(2026, 11, 1, 8));
check('mensuel : prochaine échéance le mois suivant', R.nextSlot(mensuel, at(2026, 12, 10, 12)) === at(2027, 1, 1, 8));
check('mois précédent de janvier : décembre', R.prevMonth(at(2027, 1, 1, 8)) === '2026-12');
check('hebdomadaire : dernier lundi 7 h (21 déc. 2026 est un lundi)', R.lastSlot(hebdo, at(2026, 12, 23, 12)) === at(2026, 12, 21, 7));
check('hebdomadaire : lundi avant 7 h, lundi précédent', R.lastSlot(hebdo, at(2026, 12, 21, 6)) === at(2026, 12, 14, 7));
check('hebdomadaire : prochaine échéance', R.nextSlot(hebdo, at(2026, 12, 21, 8)) === at(2026, 12, 28, 7));

// ----- programmes -----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rapprog-'));
const file = path.join(dir, 'p.json');
let t = at(2026, 12, 10, 12), builds = 0, sends = [], mode = 'ok';
const logs = [];
const make = () => new R.ScheduledReports({ file, ctx, now: () => t, logEvent: (...a) => logs.push(a),
  build: async (p) => { builds++; if (mode === 'build') throw new Error('Mesures absentes'); return { title: 'Bilan', place: 'Site', siteId: null, files: [{ name: 'a.pdf', type: 'application/pdf', buffer: Buffer.from('x') }] }; },
  send: async (ids, siteId, msg) => { sends.push({ ids, msg }); return mode === 'none' ? { recipients: 1, sent: 0, failed: 1 } : { recipients: ids.length, sent: ids.length, failed: 0 }; } });
let s = make();
const p = s.add(body());
await s.tick(t);
check('création : aucune échéance passée rattrapée', builds === 0);
t = at(2027, 1, 1, 8, 1);
await s.tick(t); await s.tick(t);
check('échéance atteinte : un seul envoi', builds === 1 && sends.length === 1 && p.last.ok === true);
check('message sans adresse, avec le fichier', sends[0].msg.file.name === 'a.pdf' && /Rapport programmé/.test(sends[0].msg.text) && !/@|\d+\.\d+\.\d+\.\d+/.test(sends[0].msg.text));
check('journal privé (admin) avec l\'envoi', logs.some((l) => l[1] === 'admin' && /envoyé/.test(l[2])) && logs.every((l) => l[1] === 'admin'));
check('rechargé depuis le fichier, sans renvoi', await (async () => { const s2 = make(); await s2.tick(t); return builds === 1 && s2.programs.length === 1; })());
mode = 'none'; t = at(2027, 2, 1, 8, 1);
await s.tick(t);
check('échec d\'envoi : une seule tentative, alerte À traiter', p.last.ok === false && sends.length === 2 && s.alerts().length === 1 && s.alerts()[0].deviceId === `rapports:${p.id}`);
await s.tick(t + 60000);
check('pas de nouvel essai dans la même échéance', sends.length === 2);
mode = 'build'; t = at(2027, 3, 1, 8, 1);
await s.tick(t);
check('échec de fabrication : dit avec sa raison', p.last.ok === false && /Mesures absentes/.test(p.last.error) && /Mesures absentes/.test(s.alerts()[0].text));
mode = 'ok';
const r = await s.run(p, t, false, 'Ana · poste');
check('envoi à la demande : réussi, alerte disparue', r.ok === true && r.auto === false && s.alerts().length === 0);
// échéance manquée de plus de 24 h : abandonnée
const q = s.add(body({ day: 5 })), n = sends.length;
t = at(2027, 3, 8, 12);
await s.tick(t);
check('échéance manquée depuis plus de 24 h : abandonnée, pas rattrapée', sends.length === n && q.lastSlot === at(2027, 3, 5, 8));
s.update(q.id, { enabled: false });
t = at(2027, 4, 5, 9); await s.tick(t);
check('programme suspendu : rien ne part', sends.length === n && s.view(t).find((x) => x.id === q.id).next === null);
s.update(q.id, { day: 6, hour: 9 });
check('modification : prochaine échéance recalculée', q.day === 6 && q.hour === 9 && q.enabled === false);
s.forgetRecipient('r1');
check('destinataire supprimé : retiré des programmes', s.programs.every((x) => !x.recipients.includes('r1')));
s.forgetMeter('m1'); s.add(body({ kind: 'compteur', meterId: 'm1' })); s.forgetMeter('m1');
check('compteur retiré : ses programmes retirés', !s.programs.some((x) => x.meterId === 'm1'));
let e = null; try { s.find('zzz'); } catch (x) { e = x; }
check('programme inconnu : 404', e?.status === 404);
let full = make(); full.programs = []; let err = null;
try { for (let i = 0; i < 25; i++) full.add(body()); } catch (x) { err = x; }
check('20 programmes au plus', full.programs.length === 20 && /20/.test(err?.message));
console.log(`\n${ok} réussis, ${ko} échecs`);
process.exit(ko ? 1 : 0);

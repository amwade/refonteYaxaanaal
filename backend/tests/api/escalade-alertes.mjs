// Prise en charge, mise en sommeil et portée de l'escalade des alertes : rôles, origine, auteur, supervision, journal.
import { login, call, check, attendre, sansIp, fin } from './outils.mjs';

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
// Une alerte doit exister à toute heure : site fermé toute la semaine et lampe allumée (« hors horaires »), remis en l'état à la fin
const semaine = (await call(admin, 'GET', '/config')).body.calendar.week;
const lampe = (await call(admin, 'GET', '/devices')).body.find((d) => d.id === 'lampe-hall');
await call(admin, 'POST', '/settings', { week: [[], [], [], [], [], [], []] });
const allumage = await call(admin, 'POST', '/devices/lampe-hall/switch', { on: true });
const remettre = async () => { await call(admin, 'POST', '/devices/lampe-hall/switch', { on: Boolean(lampe.status?.output) }); await call(admin, 'POST', '/settings', { week: semaine }); };
await attendre(7000); // le suivi des alertes se met à jour toutes les 5 s
let r = await call(admin, 'GET', '/alerts');
const liste = r.body;
const a = liste.find((x) => x.level !== 'info' && x.key);
check('la liste d\'alertes porte une clé et un état de prise en charge', r.status === 200 && Boolean(a) && 'ack' in a && typeof a.canSnooze === 'boolean', r.text.slice(0, 300));
if (!a) {
  // Sans alerte, rien à essayer : dire dans quel état est la lampe, puis s'arrêter
  const l = (await call(admin, 'GET', '/devices')).body.find((d) => d.id === 'lampe-hall');
  console.log('allumage', allumage.status, allumage.text.slice(0, 200), '· lampe', JSON.stringify({ online: l?.online, output: l?.status?.output, apower: l?.status?.apower, offHoursNow: l?.offHoursNow, planning: l?.planning, codeLock: l?.codeLock, lastError: l?.lastError }));
  await remettre(); fin(); process.exit(1);
}
const key = a.key;
r = await call(null, 'POST', '/alerts/ack', { key });
check('sans session : 401', r.status === 401, r.status);
r = await call(oper, 'POST', '/alerts/ack', { key }, { origine: 'http://ailleurs.exemple' });
check('autre origine refusée (403)', r.status === 403, r.status);
r = await call(oper, 'POST', '/alerts/ack', { key: 'inconnue|x' });
check('alerte inconnue : 404', r.status === 404, r.text);
r = await call(oper, 'POST', '/alerts/snooze', { key, hours: 4 });
check('opérateur : mise en sommeil refusée (403)', r.status === 403, r.status);
r = await call(oper, 'POST', '/alerts/ack', { key });
check('opérateur : prise en charge acceptée', r.status === 200 && r.body.ack?.kind === 'ack', r.text);
r = await call(admin, 'GET', '/alerts');
let b = r.body.find((x) => x.key === key);
check('back-office : état et auteur visibles', b.ack?.kind === 'ack' && typeof b.ack.by === 'string' && b.ack.by.length > 0, b.ack);
r = await call(admin, 'GET', '/alerts?vue=supervision');
b = r.body.find((x) => x.key === key);
check('vue sans noms : état sans auteur', b.ack?.kind === 'ack' && !('by' in b.ack) && sansIp(r), b.ack);
r = await call(admin, 'GET', '/events');
check('journal : prise en charge notée avec son auteur', r.body.some((e) => e.kind === 'ack' && /prise en charge/.test(e.text) && e.by), r.text.slice(0, 200));
r = await call(null, 'GET', '/events');
check('sans session : journal fermé', r.status === 401, r.status);
r = await call(gest, 'POST', '/alerts/snooze', { key, hours: 2 });
check('durée de sommeil inconnue : 400', r.status === 400, r.text);
r = await call(gest, 'POST', '/alerts/snooze', { key, hours: 4 });
check(a.canSnooze ? 'gestionnaire : mise en sommeil de 4 h' : 'alerte critique de sécurité : sommeil refusé (409)', a.canSnooze ? r.status === 200 && r.body.ack?.kind === 'snooze' && r.body.ack.until > Date.now() : r.status === 409, r.text);
r = await call(oper, 'POST', '/alerts/unack', { key });
check('retrait de la prise en charge', r.status === 200 && r.body.ack === null, r.text);
r = await call(admin, 'GET', '/alerts');
check('l\'alerte n\'a plus d\'état', r.body.find((x) => x.key === key)?.ack === null);

// portée de l'escalade (administrateur)
r = await call(admin, 'GET', '/notifications');
check('portée de départ : alarme et contrôle d\'accès', r.status === 200 && r.body.escalation?.scope === 'security', r.text.slice(0, 200));
r = await call(gest, 'POST', '/notifications/escalation', { scope: 'off' });
check('gestionnaire : réglage refusé (403)', r.status === 403, r.status);
r = await call(admin, 'POST', '/notifications/escalation', { scope: 'tout' });
check('portée inconnue : 400', r.status === 400, r.text);
r = await call(admin, 'POST', '/notifications/escalation', { scope: 'critical' });
check('portée élargie', r.status === 200 && r.body.escalation.scope === 'critical', r.text);
r = await call(admin, 'POST', '/notifications/escalation', { scope: 'security' });
check('retour à la portée de départ', r.status === 200 && r.body.escalation.scope === 'security');
r = await call(admin, 'POST', '/notifications/recipients', { channel: 'email', to: 'essai@example.org', escalateAfter: 999 });
check('délai d\'escalade invalide : 400 (ou messagerie à régler d\'abord)', r.status === 400, r.text);
await remettre();
fin();

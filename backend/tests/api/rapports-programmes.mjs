// Rapports programmés : rôles, validation, création, envoi à la demande (envoi des alertes coupé sur le banc), alerte, retrait.
import { login, call, check, sansSecret, sansIp, fin } from './outils.mjs';

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
let rid = null, pid = null;
const mailAvant = (await call(admin, 'GET', '/notifications')).body?.email;
try {
  await call(admin, 'POST', '/notifications/email', { host: 'smtp.essai.invalid', port: 587, secure: 'starttls', username: '', fromAddress: 'alertes@essai.invalid' });
  let r = await call(admin, 'POST', '/notifications/recipients', { channel: 'email', to: 'essai-rapports@example.org', name: 'Essai rapports', level: 'critical' });
  rid = r.body?.recipients?.find((x) => x.name === 'Essai rapports')?.id;
  check('destinataire créé', r.status === 201 && rid, r.text.slice(0, 200));
  const B = { kind: 'bilan', freq: 'monthly', day: 1, hour: 8, formats: ['pdf', 'xlsx'], recipients: [rid] };
  r = await call(null, 'GET', '/scheduled-reports');
  check('sans session : 401', r.status === 401, r.status);
  r = await call(oper, 'GET', '/scheduled-reports');
  check('opérateur : 403', r.status === 403, r.status);
  r = await call(oper, 'POST', '/scheduled-reports', B);
  check('opérateur : création refusée', r.status === 403, r.status);
  r = await call(gest, 'POST', '/scheduled-reports', B, { origine: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', r.status === 403, r.status);
  r = await call(gest, 'GET', '/scheduled-reports');
  check('gestionnaire : options (rapports, destinataires, sites)', r.status === 200 && r.body.kinds.length === 4 && r.body.recipients.some((x) => x.id === rid) && r.body.sites.length >= 1 && Array.isArray(r.body.programs), r.text.slice(0, 300));
  check('options sans adresse de destinataire ni IP', !r.text.includes('essai-rapports@example.org') && sansIp(r) && sansSecret(r), r.text.slice(0, 200));
  for (const [nom, b] of [['rapport inconnu', { ...B, kind: 'x' }], ['hebdomadaire d\'un rapport de mois', { ...B, freq: 'weekly', weekday: 1 }], ['jour 31', { ...B, day: 31 }], ['sans destinataire', { ...B, recipients: [] }], ['destinataire inconnu', { ...B, recipients: ['zz'] }], ['site inconnu', { ...B, site: 'nulle-part' }], ['sans format', { ...B, formats: [] }]]) {
    r = await call(gest, 'POST', '/scheduled-reports', b);
    check(`${nom} : 400`, r.status === 400, r.text);
  }
  r = await call(gest, 'POST', '/scheduled-reports', B);
  pid = r.body?.programs?.[0]?.id;
  check('programme créé, prochaine échéance donnée', r.status === 201 && pid && r.body.programs[0].next > Date.now() && /mois écoulé/.test(r.body.programs[0].period) && r.body.programs[0].last === null, r.text.slice(0, 300));
  r = await call(gest, 'POST', '/scheduled-reports', { kind: 'acces', freq: 'weekly', weekday: 3, hour: 7, formats: ['pdf'], recipients: [rid] });
  check('contrôle d\'accès hebdomadaire accepté', r.status === 201 && r.body.programs.length === 2, r.text.slice(0, 200));
  const aid = r.body.programs.find((x) => x.kind === 'acces').id;
  r = await call(gest, 'POST', `/scheduled-reports/${pid}/run`);
  check('envoi à la demande : échec dit (envoi des alertes coupé ou sans destinataire joignable)', r.status === 200 && r.body.last.ok === false && r.body.last.error, r.text.slice(0, 300));
  r = await call(gest, 'GET', '/alerts');
  check('l\'échec apparaît dans À traiter', r.status === 200 && r.body.some((a) => a.deviceId === `rapports:${pid}`), r.text.slice(0, 200));
  r = await call(gest, 'POST', `/scheduled-reports/${pid}`, { enabled: false });
  check('suspension', r.status === 200 && r.body.programs.find((x) => x.id === pid).enabled === false && r.body.programs.find((x) => x.id === pid).next === null, r.text.slice(0, 200));
  r = await call(gest, 'GET', '/alerts');
  check('programme suspendu : plus d\'alerte', !r.body.some((a) => a.deviceId === `rapports:${pid}`));
  r = await call(gest, 'POST', `/scheduled-reports/inconnu/run`);
  check('programme inconnu : 404', r.status === 404, r.status);
  r = await call(oper, 'DELETE', `/scheduled-reports/${pid}`);
  check('opérateur : retrait refusé', r.status === 403, r.status);
  r = await call(admin, 'DELETE', `/notifications/recipients/${rid}`);
  rid = null;
  r = await call(gest, 'GET', '/scheduled-reports');
  check('destinataire supprimé : retiré des programmes', r.body.programs.every((x) => x.recipients.length === 0 || !x.recipients.includes('zz')) && r.body.programs.every((x) => x.recipients.length === 0), r.text.slice(0, 300));
  r = await call(gest, 'DELETE', `/scheduled-reports/${pid}`);
  check('retrait', r.status === 200 && !r.body.programs.some((x) => x.id === pid), r.text.slice(0, 200));
  await call(gest, 'DELETE', `/scheduled-reports/${aid}`); pid = null;
  r = await call(gest, 'GET', '/events?limit=100');
  check('journal : programmes notés', JSON.stringify(r.body).includes('Rapport programmé'), r.text.slice(0, 150));
} finally {
  await call(admin, 'POST', '/notifications/email', mailAvant?.configured ? { host: mailAvant.host, port: mailAvant.port, secure: mailAvant.secure, username: mailAvant.username, fromAddress: mailAvant.fromAddress } : { host: '' }).catch(() => {});
  if (rid) await call(admin, 'DELETE', `/notifications/recipients/${rid}`).catch(() => {});
  const l = await call(gest, 'GET', '/scheduled-reports').catch(() => null);
  for (const p of l?.body?.programs || []) await call(gest, 'DELETE', `/scheduled-reports/${p.id}`).catch(() => {});
}
fin();

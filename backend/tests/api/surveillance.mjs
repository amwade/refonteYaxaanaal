// Surveillance de la plateforme : rôles, état, seuils réglables, alerte de disque réelle, journal, absence d'adresse et de chemin.
import { login, call, check, attendre, sansIp, fin } from './outils.mjs';

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
let r = await call(null, 'GET', '/health');
check('sans session : 401', r.status === 401, r.status);
for (const [nom, s] of [['opérateur', oper], ['gestionnaire', gest]]) {
  r = await call(s, 'GET', '/health');
  check(`${nom} : état refusé (403)`, r.status === 403, r.status);
  r = await call(s, 'POST', '/health/settings', { diskWarnPct: 20 });
  check(`${nom} : réglage refusé (403)`, r.status === 403, r.status);
}
r = await call(admin, 'GET', '/health');
const v = r.body;
check('administrateur : état rendu', r.status === 200 && typeof v.startedAt === 'number' && typeof v.uptimeMin === 'number' && v.settings?.diskWarnPct === 15 && v.settings.diskCritPct === 5, r.text.slice(0, 300));
check('disque mesuré avec ses chiffres', v.disk && v.disk.freePct > 0 && v.disk.totalGb > 0, JSON.stringify(v.disk));
check('démarrages comptés', v.starts?.last?.length >= 1, JSON.stringify(v.starts));
check('aucune adresse ni chemin dans l\'état', sansIp(r) && !/\/(tmp|var|Users|home)\//.test(r.text), r.text.slice(0, 300));
r = await call(admin, 'POST', '/health/settings', { diskWarnPct: 0 }, { origine: 'http://ailleurs.exemple' });
check('autre origine refusée (403)', r.status === 403, r.status);
r = await call(admin, 'POST', '/health/settings', { diskWarnPct: 60 });
check('seuil hors limites : 400', r.status === 400, r.text);
r = await call(admin, 'POST', '/health/settings', { diskWarnPct: 10, diskCritPct: 10 });
check('critique non inférieur à l\'avertissement : 400', r.status === 400, r.text);

// Seuil au-dessus du disque réel : l'alerte apparaît dans À traiter, puis disparaît quand on le remet
const libre = v.disk?.freePct ?? 0;
if (libre > 0 && libre < 49) {
  r = await call(admin, 'POST', '/health/settings', { diskWarnPct: 50, diskCritPct: Math.max(1, Math.floor(libre) - 1) });
  check('seuil relevé au-dessus du disque réel', r.status === 200 && r.body.settings.diskWarnPct === 50, r.text);
  r = await call(admin, 'GET', '/alerts');
  const a = r.body.find((x) => /Espace disque/.test(x.title));
  check('alerte de disque dans À traiter, avec ses chiffres', Boolean(a) && a.level === 'warning' && /% libre/.test(a.text) && /Go sur/.test(a.text), r.text.slice(0, 200));
  r = await call(admin, 'GET', '/alerts?vue=supervision');
  check('vue de supervision : sans adresse', sansIp(r));
  r = await call(admin, 'GET', '/events');
  await attendre(16000);
  r = await call(admin, 'GET', '/events');
  check('journal : seuils modifiés avec leur auteur', r.body.some((e) => /Seuils de surveillance/.test(e.text) && e.by), r.text.slice(0, 200));
  check('journal : alerte de disque inscrite', r.body.some((e) => /Espace disque/.test(e.text)), r.text.slice(0, 200));
  r = await call(admin, 'POST', '/health/settings', { diskWarnPct: 15, diskCritPct: 5 });
  check('seuils remis', r.status === 200 && r.body.settings.diskWarnPct === 15, r.text);
  r = await call(admin, 'GET', '/alerts');
  check('plus d\'alerte de disque', !r.body.some((x) => /Espace disque/.test(x.title)), r.text.slice(0, 200));
} else check('disque du banc : mesure hors plage utilisable, essai de seuil sauté', true);
r = await call(null, 'GET', '/events');
check('sans session : journal fermé', r.status === 401, r.status);
fin();

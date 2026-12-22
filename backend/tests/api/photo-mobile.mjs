// Photo par téléphone : lien à usage unique d'une fiche, page sans session, droits, extérieur.
import { existsSync } from 'node:fs';
import { B, login, call, check, sansSecret, fin } from './outils.mjs';

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
const personne = '990002';
const photo = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(400).fill(1), 0xff, 0xd9]).toString('base64')}`;
const mobile = async (method, jeton, corps, entetes = {}) => {
  const r = await fetch(`${B}/api/photo`, { method, headers: { Origin: B, 'X-Yax-Lien': jeton, ...(corps && { 'Content-Type': 'application/json' }), ...entetes }, body: corps && JSON.stringify(corps), redirect: 'manual' });
  const text = await r.text();
  return { status: r.status, text };
};
try {
  let r = await call(gest, 'POST', '/access/users', { id: personne, name: 'Essai Photo', doors: 'all' });
  check('personne ajoutée', r.status === 201, r.text);
  for (const [nom, cookie, code] of [['sans session', null, 401], ['opérateur', oper, 403]]) {
    r = await call(cookie, 'POST', `/access/users/${personne}/face/link`, {});
    check(`${nom} : pas de lien (${code})`, r.status === code, r.status);
  }
  r = await call(gest, 'POST', '/access/users/424242/face/link', {});
  check('personne inconnue (404)', r.status === 404, r.status);
  r = await call(gest, 'POST', `/access/users/${personne}/face/link`, {});
  check('lien et QR code', r.status === 201 && r.body.url.includes('/photo#') && r.body.qr.startsWith('<svg'), r.text.slice(0, 200));
  const premier = r.body.url.split('#')[1];
  r = await call(gest, 'POST', `/access/users/${personne}/face/link`, {});
  const jeton = r.body.url.split('#')[1];
  let m = await mobile('GET', premier);
  check("un nouveau code remplace l'ancien (404)", m.status === 404, m.status);
  const local = {};
  m = await mobile('GET', jeton);
  check('sans session : le lien vaut, sans nom', m.status === 200 && !m.text.includes('Essai Photo'), m.status + m.text);
  m = await mobile('GET', jeton, null, { 'X-Forwarded-For': '8.8.8.8' });
  check("depuis l'extérieur en HTTP : renvoyé vers HTTPS", m.status === 302, m.status);
  m = await mobile('POST', 'jeton-invente', { photo }, local);
  check('jeton inventé (404)', m.status === 404, m.status);
  m = await mobile('POST', jeton, { photo }, { ...local, Origin: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', m.status === 403, m.status);
  m = await mobile('POST', jeton, { photo: 'data:image/jpeg;base64,AAAA' }, local);
  check('image invalide refusée (400), lien gardé', m.status === 400 && (await mobile('GET', jeton, null, local)).status === 200, m.status);
  m = await mobile('POST', jeton, { photo }, local);
  check('photo envoyée', m.status === 200 && !m.text.includes('Essai'), m.text);
  r = await call(gest, 'GET', '/access/users');
  const u = r.body.find((x) => x.id === personne);
  check('photo sur la fiche', Boolean(u?.face) && sansSecret(r), u);
  m = await mobile('POST', jeton, { photo }, local);
  check('une seule fois (404)', m.status === 404, m.status);
  r = await call(admin, 'GET', '/events');
  check('journal', (r.body?.events || r.body || []).some((e) => /Photo ajoutée depuis un téléphone/.test(e.text)), r.text.slice(0, 200));
  // La page est un écran Vue : sans construction (essais de la CI), il n'y a rien à servir
  if (existsSync(new URL('../../../frontend/dist/photo.html', import.meta.url))) {
    r = await fetch(`${B}/photo`);
    check('page ouverte sans session', r.status === 200, r.status);
  } else console.log('--  page ouverte sans session : sautée, écrans non construits');
} finally {
  await call(gest, 'DELETE', `/access/users/${personne}`);
}
fin();

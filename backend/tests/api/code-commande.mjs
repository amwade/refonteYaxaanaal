// Code de commande d'un équipement : posé par l'administrateur, exigé pour allumer ou éteindre à la main, 5 codes faux = blocage,
// jamais renvoyé, pas de blocage des arrêts automatiques (minuterie), retrait.
import { call, check, fin, login, sansSecret } from './outils.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const liste = (await call(A, 'GET', '/devices')).body;
const dev = liste.find((d) => d.relay && d.online) || liste.find((d) => d.relay);
const id = dev.id;
const sw = (c, body) => call(c, 'POST', `/devices/${id}/switch`, body);
const etat = async () => (await call(A, 'GET', `/devices/${id}`)).body;
const retirer = () => call(A, 'POST', `/devices/${id}/settings`, { controlCode: null });
await retirer();

let r = await sw(A, { on: true });
check('sans code posé : commande libre', r.status === 200, r.status);
r = await call(G, 'POST', `/devices/${id}/settings`, { controlCode: '4821' });
check('un gestionnaire ne pose pas de code : 403', r.status === 403, r.status);
r = await call(A, 'POST', `/devices/${id}/settings`, { controlCode: '12' });
check('code de 2 chiffres refusé : 400', r.status === 400, r.body);
r = await call(A, 'POST', `/devices/${id}/settings`, { controlCode: 'abcd' });
check('code non numérique refusé : 400', r.status === 400, r.body);
check('rien posé après les refus', (await etat()).codeLock === false);
r = await call(A, 'POST', `/devices/${id}/settings`, { controlCode: '4821' });
check('l\'administrateur pose le code', r.status === 200 && r.body.codeLock === true, r.body);
check('le code et son hachage ne sortent jamais', sansSecret(r) && !/codeHash|codeSalt|(?<![\d.])4821(?!\d)/.test(r.text), r.text.slice(0, 200));
for (const [nom, c] of [['administrateur', A], ['gestionnaire', G], ['opérateur', O]]) {
  const x = await sw(c, { on: false });
  check(`${nom} sans code : 403, raison « code »`, x.status === 403 && x.body.reason === 'code', x.body);
}
r = await call(null, 'GET', '/devices?vue=supervision');
check('supervision : l\'équipement est marqué protégé, sans secret', r.body.find((d) => d.id === id)?.codeLock === true && !/codeHash|codeSalt/.test(r.text));
r = await sw(O, { on: false, code: '4821' });
check('opérateur avec le bon code : commande acceptée', r.status === 200 && r.body.status?.output === false, r.body.status);
r = await sw(G, { on: true, code: '4821' });
check('gestionnaire avec le bon code : commande acceptée', r.status === 200 && r.body.status?.output === true, r.body.status);
r = await sw(A, { on: false, code: '0000' });
check('mauvais code : 403 et essais restants', r.status === 403 && /encore 4 essais/.test(r.body.error), r.body);
r = await call(A, 'POST', `/devices/${id}/timer`, { minutes: 30 });
check('programmer un arrêt ne demande pas le code', r.status === 200, r.status);
r = await call(A, 'POST', `/devices/${id}/timer`, { minutes: 0 });
for (let i = 0; i < 4; i++) r = await sw(A, { on: false, code: '1111' });
check('5e code faux : blocage 423', r.status === 423 && /bloquées jusqu'à/.test(r.body.error), r.body);
r = await sw(A, { on: false, code: '4821' });
check('bloqué : même le bon code est refusé', r.status === 423, r.status);
const ev = (await call(A, 'GET', '/events?limit=100')).body;
check('journal : blocage et pose du code, sans le code', ev.some((e) => /5 codes erronés/.test(e.text)) && ev.some((e) => /Code de commande de .* posé/.test(e.text)) && !/(?<![\d.])(4821|1111)(?!\d)/.test(JSON.stringify(ev)));
r = await retirer();
check('retrait du code (administrateur)', r.status === 200 && r.body.codeLock === false, r.body);
r = await sw(O, { on: true });
check('retiré : commande libre de nouveau', r.status === 200, r.status);
fin();

#!/usr/bin/env node
'use strict';
// Service en ligne simulé d'un fabricant de compteurs (modules/energie/adapter/service-en-ligne.js).
// Usage : node tools/mock-service-compteur.js <port>, puis YAX_SERVICE_COMPTEUR_API=http://127.0.0.1:<port> pour la plateforme.
//   MOCK_ID, MOCK_SECRET, MOCK_APPAREIL : accès attendus. Signature vérifiée à chaque demande, comme le vrai service.
// Le compteur simulé envoie ses mesures toutes les 5 min depuis 30 h (1 200 W), et l'énergie de chaque demi-heure (600 Wh).
// Commandes de l'essai : /sim/etat · /sim/kw?v=2.4 (envoi immédiat) · /sim/refus?code=28841002 (0 : fin) · /sim/muet?h=2 (plus aucun envoi
// depuis 2 h, 0 : fin) · /sim/panne?on=1 (réponse illisible) · /sim/jeton (jeton en cours oublié) · /sim/modele?autre=1 (autre appareil)
const http = require('http');
const { signer } = require('../modules/energie/adapter/service-en-ligne');

const port = Number(process.argv[2]), MIN = 60000;
if (!port) { console.error('Usage : node tools/mock-service-compteur.js <port>'); process.exit(1); }
const ID = process.env.MOCK_ID || 'accessidsimule01', SECRET = process.env.MOCK_SECRET || 'accesssecretsimule0123456789abcd', APPAREIL = process.env.MOCK_APPAREIL || 'bfsimulateur0000000009';
const etat = { appels: 0, jetons: 0, historiques: 0, fiches: 0, refusSignature: 0, ecritures: 0 };
let jeton = '', refus = 0, muet = 0, panne = false, autre = false;
const ajouts = []; // envois demandés par l'essai : { ts, w }

const depuis = Date.now() - 30 * 60 * MIN;
function envois() {
  const fin = Date.now() - muet * 60 * MIN, out = [], mesure = (ts, w) => out.push({ code: 'cur_voltage', value: '2310', ts }, { code: 'cur_current', value: String(Math.round(w / 231 * 1000)), ts }, { code: 'cur_power', value: String(Math.round(w * 10)), ts });
  for (let t = Math.ceil(depuis / (5 * MIN)) * 5 * MIN; t <= fin; t += 5 * MIN) { mesure(t, 1200); if (t % (30 * MIN) === 0) out.push({ code: 'add_ele', value: '600', ts: t }); }
  for (const a of ajouts) if (a.ts <= fin) mesure(a.ts, a.w);
  return out.sort((a, b) => b.ts - a.ts);
}

http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), rep = (o) => { r.setHeader('Content-Type', 'application/json'); r.end(typeof o === 'string' ? o : JSON.stringify(o)); };
  if (u.pathname.startsWith('/sim/')) {
    const p = u.searchParams, quoi = u.pathname.slice(5);
    if (quoi === 'kw') ajouts.push({ ts: Date.now(), w: Number(p.get('v')) * 1000 });
    if (quoi === 'refus') refus = Number(p.get('code')) || 0;
    if (quoi === 'muet') muet = Number(p.get('h')) || 0;
    if (quoi === 'panne') panne = p.get('on') === '1';
    if (quoi === 'jeton') jeton = '';
    if (quoi === 'modele') autre = p.get('autre') === '1';
    return rep(etat);
  }
  etat.appels++;
  if (q.method !== 'GET') etat.ecritures++;
  if (panne) return rep('<html>');
  const non = (code, msg) => rep({ success: false, code, msg, t: Date.now() }), oui = (result) => rep({ success: true, result, t: Date.now() }), h = q.headers;
  if (h.client_id !== ID) return non(1005, 'clientId is invalid');
  if (h.sign !== signer({ id: ID, secret: SECRET, jeton: h.access_token || '', t: h.t, nonce: h.nonce, url: q.url })) { etat.refusSignature++; return non(1004, 'sign invalid'); }
  if (refus) return non(refus, 'No permissions. Your subscription to cloud development plan has expired.');
  if (u.pathname === '/v1.0/token') { etat.jetons++; jeton = `jeton${etat.jetons}`; return oui({ access_token: jeton, expire_time: 7200, refresh_token: 'x', uid: 'y' }); }
  if (!jeton || h.access_token !== jeton) return non(1010, 'token invalid');
  const [, app, quoi = ''] = /^\/v2\.0\/cloud\/thing\/([^/]+)\/?(.*)$/.exec(u.pathname) || [];
  if (app !== APPAREIL) return non(1106, 'permission deny');
  if (!quoi) { etat.fiches++; return oui({ id: APPAREIL, is_online: !muet, name: 'Compteur', product_name: 'KE' }); }
  if (quoi === 'shadow/properties') {
    if (autre) return oui({ properties: [{ code: 'switch_1', value: true, time: Date.now() }, { code: 'countdown_1', value: 0, time: Date.now() }] });
    const l = envois();
    return oui({ properties: ['add_ele', 'cur_current', 'cur_power', 'cur_voltage'].map((code) => { const x = l.find((e) => e.code === code); return { code, value: Number(x.value), time: x.ts }; }) });
  }
  if (quoi === 'report-logs') {
    etat.historiques++;
    const p = u.searchParams, codes = p.get('codes').split(','), l = envois().filter((x) => codes.includes(x.code) && x.ts >= Number(p.get('start_time')) && x.ts <= Number(p.get('end_time')));
    const de = Number((p.get('last_row_key') || 'k=0').split('=')[1]), n = Number(p.get('size')), page = l.slice(de, de + n);
    return oui({ device_id: APPAREIL, has_more: de + n < l.length, last_row_key: `k=${de + n}`, total: l.length, logs: page.map((x) => ({ code: x.code, value: x.value, event_time: x.ts })) });
  }
  return non(1108, 'uri path invalid');
}).listen(port, process.env.MOCK_HOST || '127.0.0.1', () => console.log(`Service en ligne simulé sur le port ${port}`));

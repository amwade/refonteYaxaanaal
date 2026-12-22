#!/usr/bin/env node
// Modèle de test d'API pour le banc Yaxaanaal. Copier ce fichier dans le dossier du banc (scratchpad), le renommer
// (test-<sujet>.mjs), remplacer les exemples par les comportements de la fonctionnalité, puis : node test-<sujet>.mjs
// Règles : un check() par comportement attendu, y compris les refus (401, 403, 409, 423) et l'absence de secrets ;
// pour un défaut corrigé, un check qui échouerait sans la correction. Sortie : « N OK, M échec(s) », code 1 en cas d'échec.
// HTTPS : BANC_URL=https://127.0.0.1:3444 NODE_EXTRA_CA_CERTS=<dossier du banc>/data/tls/ca.crt node test-<sujet>.mjs
const B = process.env.BANC_URL || 'http://127.0.0.1:3001';
const COMPTES = { admin: ['testcam', 'Essai-Caméra-2026!'], gestionnaire: ['gest', 'Gestion-Banc-2026'], operateur: ['oper', 'Operateur-Banc-2026'] };

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => {
  if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 300)}`); }
};
const login = async (qui) => {
  const [username, password] = COMPTES[qui];
  const r = await fetch(`${B}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B }, body: JSON.stringify({ username, password }) });
  if (!r.ok) throw new Error(`connexion ${qui} refusée (${r.status}) : le banc a-t-il ses comptes ? (banc.mjs comptes)`);
  return r.headers.get('set-cookie').split(';')[0];
};
// opts.exterieur : poste hors du réseau local (en-tête de relais) · opts.origine : autre origine (refus 403 attendu)
const call = async (cookie, method, path, body, opts = {}) => {
  const headers = { Origin: opts.origine || B, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(opts.exterieur && { 'X-Forwarded-For': '8.8.8.8' }) };
  const r = await fetch(`${B}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch {}
  return { status: r.status, body: data, text };
};
// Secrets et données qui ne doivent jamais sortir de la passerelle
const SECRET = /"(password|passwordHash|hash|salt|codeHash|codeSalt|token|tokenHash|sealed|publicKey|invite|pin)"\s*:/i;
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}\b/;
const sansSecret = (r) => !SECRET.test(r.text);
const sansIp = (r) => !IP.test(r.text.replace(/127\.0\.0\.1/g, ''));

const A = await login('admin');
const G = await login('gestionnaire');
const O = await login('operateur');

// ---- Exemples à remplacer ----
let r = await call(null, 'GET', '/devices');
check('supervision sans session : équipements lus', r.status === 200 && Array.isArray(r.body));
check('supervision : aucun mot de passe ni jeton', sansSecret(r), r.text);

r = await call(null, 'GET', '/alerts');
check('À traiter sans session : 401', r.status === 401);

r = await call(O, 'POST', '/devices/clim-salle-1/settings', { room: 'Ailleurs' });
check('opérateur : fiche refusée (403)', r.status === 403);

r = await call(G, 'POST', '/devices/clim-salle-1/settings', { room: 'Salle 2' });
check('gestionnaire : fiche enregistrée', r.status === 200 && r.body.room === 'Salle 2', r.body);
await call(G, 'POST', '/devices/clim-salle-1/settings', { room: 'Salle 1' }); // remettre le banc en l'état

r = await call(A, 'POST', '/devices/clim-salle-1/settings', { room: 'Salle 1' }, { origine: 'http://ailleurs.example' });
check('requête d\'une autre origine : 403', r.status === 403);

r = await call(null, 'GET', '/devices', undefined, { exterieur: true });
check('poste extérieur sans session : rien de libre', r.status === 401 || r.status === 302 || r.status === 403, r.status);

const ev = await call(A, 'GET', '/events?limit=20');
check('journal : modification inscrite avec son auteur', ev.body.some((e) => e.kind === 'settings' && /Gestion du banc/.test(e.by || '')), ev.body.slice?.(0, 3));
// ---- Fin des exemples ----

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

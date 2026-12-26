// Outils communs des essais d'API sur le banc : adresse du banc, connexion des comptes de test, appels, contrôles et bilan.
// Les comptes sont lus dans banc.mjs (seule liste des comptes de test) ; jamais un vrai mot de passe.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BANC = fileURLToPath(new URL('../../../.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs', import.meta.url));
export const COMPTES = new Function(`return ${readFileSync(BANC, 'utf8').match(/export const COMPTES = (\[[\s\S]*?\n\]);/)[1]}`)();

export const B = process.env.BANC_URL || 'http://127.0.0.1:3001';
// Simulateurs du banc : un second banc a d'autres ports, un essai ne parle jamais à ceux d'un autre banc
export const SIM = { lampe: process.env.BANC_SIM_LAMPE || 'http://127.0.0.1:8081', clim: process.env.BANC_SIM_CLIM || 'http://127.0.0.1:8084', deux: process.env.BANC_SIM_2PM || 'http://127.0.0.1:8082' };

let ok = 0, ko = 0;
export const check = (nom, cond, detail = '') => {
  if (cond) { ok++; console.log(`OK  ${nom}`); return; }
  ko++;
  console.log(`ÉCHEC ${nom} ${typeof detail === 'string' ? detail : JSON.stringify(detail)?.slice(0, 300)}`);
};
export const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// role : admin, manager ou operator
export async function login(role) {
  const a = COMPTES.find((c) => c.role === role);
  const r = await fetch(`${B}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B }, body: JSON.stringify({ username: a.username, password: a.password }) });
  if (!r.ok) throw new Error(`connexion ${a.username} refusée (${r.status}) : le banc a-t-il ses comptes ? (banc.mjs comptes)`);
  return r.headers.get('set-cookie').split(';')[0];
}

// chemin relatif à /api · opts.exterieur : poste hors du réseau local (en-tête de relais) · opts.origine : autre origine
export async function call(cookie, method, path, body, opts = {}) {
  const headers = { Origin: opts.origine || B, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(opts.exterieur && { 'X-Forwarded-For': '8.8.8.8' }) };
  const r = await fetch(`${B}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch {}
  return { status: r.status, body: data, text };
}

// Secrets et données qui ne doivent jamais sortir de la passerelle
const SECRET = /"(password|passwordHash|hash|salt|codeHash|codeSalt|token|tokenHash|sealed|publicKey|invite|pin)"\s*:/i;
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}\b/;
export const sansSecret = (r) => !SECRET.test(r.text);
export const sansIp = (r) => !IP.test(r.text.replace(/127\.0\.0\.1/g, ''));

export function fin() {
  console.log(`\n${ok} OK, ${ko} échec(s)`);
  process.exitCode = ko ? 1 : 0;
}

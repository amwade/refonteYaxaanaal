// Relève sur un banc d'essai les réponses de lecture qui servent de données aux essais d'écran (tests/outils/releve.json).
// Usage : BANC_URL=http://127.0.0.1:3001 node tests/outils/relever.mjs. Jamais la vraie passerelle.
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url)), B = process.env.BANC_URL || 'http://127.0.0.1:3001';
if (/:(3000|3443)\b/.test(B)) throw new Error('Refusé : ce port est celui de la vraie passerelle');
const COMPTES = new Function(`return ${readFileSync(join(ICI, '../../../.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs'), 'utf8').match(/export const COMPTES = (\[[\s\S]*?\n\]);/)[1]}`)();
const a = COMPTES.find((c) => c.role === 'admin');
const r = await fetch(`${B}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B }, body: JSON.stringify(a) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const LIBRES = ['/config', '/devices', '/cameras', '/alarms', '/sensors', '/meters', '/generator', '/video', '/power', '/energy/today', '/energy/history?period=1d', '/energy/history?period=7d', '/energy/history?period=30d', '/energy/history?period=month', '/energy/history?period=12m',
  '/savings/summary', '/recharges/summary', '/access', '/access/events?limit=30', '/access/attendance-today', '/calendar'];
const SESSION = ['/auth/me', '/alerts', '/events?limit=100', '/anomalies', '/anomalies/count', '/sites', '/scenarios', '/savings', '/recharges', '/tariff-grid', '/notifications', '/scheduled-reports', '/local-sites', '/https', '/health', '/backup', '/boxes', '/auth/accounts', '/internet-access', '/detection', '/detection/events', '/intrusions', '/access/users', '/access/attendance', '/access/attendance/settings', '/export/info', '/calendar/suggest?year=2027'];
const releve = {};
const lire = async (chemin, session, cle = chemin) => { const x = await fetch(`${B}/api${chemin}`, { headers: session ? { Cookie: cookie } : {} }); if (x.ok) releve[`${session ? 'complet' : 'reduit'} ${cle}`] = await x.json(); else console.log(x.status, chemin); };
for (const c of LIBRES) { await lire(c, false); await lire(c, true); }
for (const c of SESSION) await lire(c, true);
const dev = releve['complet /devices'][0], sen = releve['complet /sensors'][0], met = releve['complet /meters'][0];
if (dev) await lire(`/devices/${dev.id}/history?hours=24`, false, '/devices/:id/history');
if (sen) await lire(`/sensors/${sen.id}/history?hours=24`, false, '/sensors/:id/history');
if (met) { await lire(`/meters/${met.id}/curve?hours=24`, false, '/meters/:id/curve'); await lire(`/meters/${met.id}/profile?days=30`, false, '/meters/:id/profile'); await lire(`/meters/${met.id}/shed`, true, '/meters/:id/shed'); await lire(`/meters/${met.id}/invoices`, true, '/meters/:id/invoices'); }
// Rien de ce poste dans le fichier : adresses, nom du PC, dossiers
const net = JSON.stringify({ a: Date.now(), ...releve }).replace(/\b(?!127\.0\.0\.1\b)\d{1,3}(?:\.\d{1,3}){3}\b/g, '192.0.2.10').replaceAll(hostname().replace(/\.local$/, ''), 'PC-essai').replaceAll(homedir(), '/home/essai').replace(/\/private\/tmp\/[^"]*?\/banc/g, '/home/essai/banc');
writeFileSync(join(ICI, 'releve.json'), `${net}\n`);
console.log(Object.keys(releve).length, 'réponses relevées');

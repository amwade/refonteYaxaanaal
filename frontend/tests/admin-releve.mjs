// Relève les réponses d'un banc d'essai (modules, caméra, centrale et terminal simulés) pour la comparaison du
// back-office : écrit admin-donnees.json. Banc démarré au préalable ; à relancer quand une réponse de l'API change de forme.
import { writeFileSync } from 'node:fs';
import { B, call, login } from '../../backend/tests/api/outils.mjs';

if (/:(3000|3443)\b/.test(B)) throw new Error('Jamais sur la vraie passerelle');
const admin = await login('admin');
const dire = async (m, p, b) => { const r = await call(admin, m, p, b); if (r.status >= 300) console.log(`${m} ${p} → ${r.status} ${r.body?.error || ''}`); return r.body; };

if ((await dire('GET', '/devices')).length < 3) {
  await dire('POST', '/devices', { name: 'Coffret', type: 'light', building: 'Bâtiment B', room: 'Couloir', host: '127.0.0.1:8082' });
  await dire('POST', '/devices', { internet: true, name: 'Préau', type: 'light', building: 'Bâtiment B', room: 'Cour' });
  await dire('POST', '/cameras', { host: '127.0.0.1:8090', username: 'admin', password: 'demo1234', name: 'Entrée', room: 'Hall', rtspPort: 9554 });
  await dire('POST', '/alarms', { name: 'Centrale', host: '127.0.0.1:8095', username: 'admin', password: 'demo1234', code: '1234', room: 'Accueil' });
  const t = await dire('POST', '/access/terminals', { brand: 'hikvision', host: '127.0.0.1:8096', username: 'admin', password: 'demo1234', name: 'Porte principale', location: 'Entrée' });
  console.log('terminal', t?.id);
  await dire('POST', '/access/users', { name: 'Awa Essai', department: 'Scolarité', card: '123456', status: 'active', doors: 'all' });
  const s = await dire('POST', '/sensors/discover', {});
  const c = s?.items?.[0] || s?.sensors?.[0];
  if (c) await dire('POST', '/sensors', { addr: c.addr, host: c.host, name: 'Température salle', building: 'Bâtiment A', room: 'Salle 1' });
  await dire('POST', '/scenarios', { name: 'Fermeture', when: { kind: 'armed', alarm: '', subsystem: 'all', mode: 'away' }, then: { switch: 'off', types: ['ac'], devices: [], cameras: [] } });
  await dire('POST', '/notifications/email', { host: 'smtp.exemple.test', secure: 'starttls', port: '587', username: 'alertes@exemple.test', fromAddress: 'alertes@exemple.test', fromName: '' });
  await dire('POST', '/notifications/recipients', { channel: 'email', to: 'gardien@exemple.test', name: 'Gardien', level: 'warning', modules: ['energie', 'alarme'], report: true });
  await new Promise((ok) => setTimeout(ok, 8000));
}

const mois = new Date().toISOString().slice(0, 7);
const routes = ['auth/me', 'config', 'devices', 'cameras', 'alerts', 'events?limit=100', 'alarms', 'video', 'sites', 'access', 'access/events?limit=200', 'access/users',
  'sensors', 'power', 'energy/today', 'savings/summary', `savings?month=${mois}`, 'export/info', 'calendar', `calendar/suggest?year=${mois.slice(0, 4)}`, 'local-sites', 'https',
  'notifications', 'scenarios', 'backup', 'auth/accounts'];
const donnees = {};
for (const r of routes) {
  const rep = await call(admin, 'GET', `/${r}`);
  const cle = r.split('?')[0];
  donnees[cle] = rep.status === 200 ? rep.body : { statut: rep.status, corps: rep.body };
  if (rep.status !== 200) console.log(`GET ${r} → ${rep.status}`);
}
for (const d of donnees.devices.slice(0, 1)) donnees['*history'] = (await call(admin, 'GET', `/devices/${d.id}/history?hours=24`)).body;
const texte = JSON.stringify(donnees, null, 1).replace(/\/(private\/)?tmp\/[^"]*?\/data/g, '/banc/data');
writeFileSync(new URL('./admin-donnees.json', import.meta.url), texte + '\n');
console.log(`${Object.keys(donnees).length} réponses relevées, ${Math.round(texte.length / 1024)} ko`);

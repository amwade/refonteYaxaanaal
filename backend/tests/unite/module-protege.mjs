// Module protégé par un mot de passe inconnu : message clair (y compris sur « 429 trop de demandes »), puis plus de demande
// pendant 5 min.
import { createRequire } from 'node:module';
import http from 'node:http';

const require = createRequire(import.meta.url);
const { ShellyClient } = require('../../modules/energie/adapter/shelly.js');
const releves = require('../../modules/energie/service/releves.js');
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };

let demandes = 0, statut = 401;
const srv = http.createServer((req, res) => { demandes += 1; res.writeHead(statut, { 'Content-Type': 'text/plain' }); res.end(statut === 429 ? 'Too Many Requests' : ''); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const host = `127.0.0.1:${srv.address().port}`;
const lire = (c) => c.getStatus().then(() => null, (e) => e);

let e = await lire(new ShellyClient({ host }));
check('401 sans mot de passe : mot de passe inconnu', e.auth && /mot de passe que la plateforme ne connaît pas/.test(e.message), e.message);
statut = 429;
e = await lire(new ShellyClient({ host }));
check('429 sans mot de passe : le même message, pas « page web »', e.auth && /mot de passe/.test(e.message) && !/page web|config\.json/.test(e.message), e.message);
e = await lire(new ShellyClient({ host, password: 'essai' }));
check('429 avec mot de passe : trop de demandes', e.busy && !e.auth && /trop de demandes/.test(e.message), e.message);

const app = { logEvent() {} };
releves.fonctions(app);
const dev = { cfg: { id: 'x', name: 'X' }, info: {}, client: new ShellyClient({ host }) };
demandes = 0;
await app.pollDevice(dev); await app.pollDevice(dev); await app.pollDevice(dev);
check('trois relevés : une seule demande au module', demandes === 1 && dev.online === false, String(demandes));
dev.retry.at = Date.now() - 1;
await app.pollDevice(dev);
check('après la pause : nouvel essai', demandes === 2, String(demandes));
dev.client = new ShellyClient({ host });
await app.pollDevice(dev);
check('client remplacé (nouvelle adresse) : essai tout de suite', demandes === 3, String(demandes));

srv.close();
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

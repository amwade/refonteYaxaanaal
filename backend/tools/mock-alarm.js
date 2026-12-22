// Simulateur de centrale d'alarme Hikvision AX PRO (API ISAPI) — pour tester le module Alarme sans matériel.
// Usage : node tools/mock-alarm.js [port] [identifiant] [motDePasse] [temporisation en s]
// Exemple : node tools/mock-alarm.js 8095 admin demo1234 10
// Puis : Alarme → Ajouter une centrale → adresse 127.0.0.1:8095
// Commandes du simulateur (déclencher une zone, sabotage, pile faible…) : http://127.0.0.1:8095/simulateur
//
// Reproduit : connexion par session (sel + défi SHA-256, cookie WebSession), compte verrouillé 5 min après 5 essais
// refusés, 2 partitions actives, temporisation de sortie et d'entrée, zones 24 h/24 (incendie, urgence), contournement,
// zones ignorées en armement partiel, autoprotection, pile faible, détecteur hors ligne, deux sorties relais
// (/status/outputStatus, /control/outputs/{id}).
// Les formes exactes des réponses d'erreur d'une vraie centrale peuvent différer (non vérifiées sur matériel).

'use strict';
const http = require('http');
const crypto = require('crypto');

const port = Number(process.argv[2]) || 8095;
const user = process.argv[3] || 'admin';
const password = process.argv[4] ?? 'demo1234';
const TEMPO = Number(process.argv[5]) || 10;

const H = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const now = () => Date.now();
let refused = 0;

// ---------- État de la centrale ----------
const SUBS = [
  { id: 1, name: 'Bureaux', enabled: true }, { id: 2, name: 'Entrepôt', enabled: true },
  { id: 3, name: 'Partition 3', enabled: false }, { id: 4, name: 'Partition 4', enabled: false }
].map((s) => ({ ...s, arming: 'disarm', alarm: false, exitTimer: null, entryTimer: null }));
const Z = (id, name, detectorType, zoneType, sub, extra = {}) => ({
  id, name, detectorType, zoneType, sub, stayAway: false, battery: 95, model: '', open: false, trig: false, trigTimer: null,
  tamper: false, offline: false, bypassed: false, alarm: false, ...extra
});
const ZONES = [
  Z(1, "Porte d'entrée", 'magneticContact', 'Delay', 1, { model: 'DS-PDMC-EG2-WE', battery: 92 }),
  Z(2, 'Couloir', 'passiveInfraredDetector', 'Follow', 1, { stayAway: true, model: 'DS-PDP15P-EG2-WE', battery: 88 }),
  Z(3, 'Bureau direction', 'passiveInfraredDetector', 'Instant', 1, { stayAway: true, model: 'DS-PDP15P-EG2-WE', battery: 76 }),
  Z(4, 'Fenêtre accueil', 'magneticContact', 'Instant', 1, { model: 'DS-PDMC-EG2-WE', battery: 99 }),
  Z(5, 'Porte entrepôt', 'magneticContact', 'Delay', 2, { model: 'DS-PDMC-EG2-WE', battery: 81 }),
  Z(6, 'Entrepôt', 'dualTechnologyPirDetector', 'Instant', 2, { model: 'DS-PDD12P-EG2-WE', battery: 18 }),
  Z(7, 'Fumée, cuisine', 'wirelessSmokeDetector', 'Fire', 1, { model: 'DS-PDSMK-S-WE', battery: 90 }),
  Z(8, "Bouton d'urgence accueil", 'panicButton', 'Emergency', 1, { model: 'DS-PDEB1-EG2-WE', battery: 97 })
];
const DEVICES = {
  SirenList: [{ Siren: { id: 1, name: 'Sirène intérieure', status: 'online', tamperEvident: false, charge: 'normal', chargeValue: 100, model: 'DS-PS1-I-WE' } }],
  KeypadList: [{ Keypad: { id: 1, name: 'Clavier entrée', status: 'online', tamperEvident: false, charge: 'normal', chargeValue: 84, model: 'DS-PK1-LT-WE' } }],
  RepeaterList: [{ Repeater: { id: 1, name: 'Répéteur entrepôt', status: 'online', tamperEvident: false, charge: 'normal', chargeValue: 100, model: 'DS-PR1-WE' } }]
};
const OUTPUTS = [{ id: 1, name: 'Gâche du portail', on: false }, { id: 2, name: 'Éclairage extérieur', on: false }];

const sub = (id) => SUBS.find((s) => s.id === id);
const ALWAYS = new Set(['Fire', 'Emergency', 'Medical', '24h', '24hNoSound', 'Gas']);
const isArmed = (s) => s.arming === 'away' || s.arming === 'stay' || s.arming === 'vacation';
const zoneArmed = (z) => { const s = sub(z.sub); return isArmed(s) && !z.bypassed && !(s.arming === 'stay' && z.stayAway); };
const log = (m) => console.log(`  ${new Date().toLocaleTimeString('fr-FR')} ${m}`);

function raise(z, why) {
  const s = sub(z.sub);
  if (!z.alarm) log(`ALARME zone ${z.id} « ${z.name} » (${why})`);
  z.alarm = true; s.alarm = true;
}
function evaluate(z) {
  if (z.offline || z.bypassed || z.zoneType === 'Non-Alarm') return;
  const s = sub(z.sub);
  if (ALWAYS.has(z.zoneType)) return raise(z, z.zoneType);
  if (!zoneArmed(z)) return;
  if (z.zoneType === 'Delay') {
    if (!s.entryTimer) {
      log(`temporisation d'entrée ${TEMPO} s (zone ${z.id})`);
      s.entryTimer = setTimeout(() => { s.entryTimer = null; if (isArmed(s)) raise(z, "fin de la temporisation d'entrée"); }, TEMPO * 1000);
    }
    return;
  }
  if (z.zoneType === 'Follow' && s.entryTimer) return;
  raise(z, z.zoneType);
}
function disarm(s) {
  clearTimeout(s.exitTimer); clearTimeout(s.entryTimer); s.exitTimer = s.entryTimer = null;
  s.arming = 'disarm'; s.alarm = false;
  ZONES.filter((z) => z.sub === s.id).forEach((z) => { z.alarm = false; });
}

// ---------- Connexion par session ----------
const SALT = crypto.randomBytes(16).toString('hex');
const pending = new Map(); // sessionID → défi
const sessions = new Set();
let fails = 0, lockedUntil = 0;
const ITER = 100;
function expected(challenge) {
  let r = H(H(user + SALT + password) + challenge);
  for (let i = 2; i < ITER; i++) r = H(r);
  return r;
}
const locked = () => now() < lockedUntil;
function authed(req) {
  const c = req.headers.cookie || '';
  return c.split(/;\s*/).some((kv) => sessions.has(kv.split('=').slice(1).join('=')));
}
const xmlStatus = (code, str, sub, extra = '') => '<?xml version="1.0" encoding="UTF-8"?><ResponseStatus version="2.0" xmlns="http://www.isapi.org/ver20/XMLSchema">' +
  `<statusCode>${code}</statusCode><statusString>${str}</statusString><subStatusCode>${sub}</subStatusCode>${extra}</ResponseStatus>`;

// ---------- Réponses ISAPI ----------
const zoneJson = (z) => ({
  id: z.id, name: z.name, status: z.offline ? 'offline' : (z.trig || z.open) ? 'trigger' : 'online',
  magnetOpenStatus: z.detectorType === 'magneticContact' ? z.open : undefined,
  tamperEvident: z.tamper, shielded: false, bypassed: z.bypassed, armed: zoneArmed(z), isArming: sub(z.sub).arming === 'arming',
  alarm: z.alarm, subSystemNo: z.sub, linkageSubSystem: [z.sub], detectorType: z.detectorType, stayAway: z.stayAway,
  zoneType: z.zoneType, zoneAttrib: 'wireless', deviceNo: z.id, abnormalOrNot: z.offline,
  charge: z.battery < 20 ? 'lowPower' : 'normal', chargeValue: z.battery, signal: 120, temperature: 27, model: z.model, version: 'V1.0.6'
});

function isapi(req, res, url, body) {
  const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(o)); };
  const xml = (code, s, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/xml; charset=utf-8', ...headers }); res.end(s); };
  const ok = () => json(200, { requestURL: url.pathname, statusCode: 1, statusString: 'OK', subStatusCode: 'ok' });
  const p = url.pathname;

  if (req.method === 'GET' && p === '/ISAPI/Security/sessionLogin/capabilities') {
    const sid = crypto.randomBytes(16).toString('hex'), challenge = crypto.randomBytes(16).toString('hex');
    pending.set(sid, challenge);
    setTimeout(() => pending.delete(sid), 60000);
    return xml(200, '<?xml version="1.0" encoding="UTF-8"?><SessionLoginCap version="2.0" xmlns="http://www.hikvision.com/ver20/XMLSchema">' +
      `<sessionID>${sid}</sessionID><challenge>${challenge}</challenge><iterations>${ITER}</iterations><isIrreversible>true</isIrreversible>` +
      `<salt>${SALT}</salt><salt2>${H(SALT)}</salt2><sessionIDVersion>2</sessionIDVersion>` +
      `<lockStatus>${locked() ? 'lock' : 'unlock'}</lockStatus><unlockTime>${locked() ? Math.ceil((lockedUntil - now()) / 1000) : 0}</unlockTime>` +
      `<retryLoginTime>${Math.max(0, 5 - fails)}</retryLoginTime></SessionLoginCap>`);
  }
  if (req.method === 'POST' && p === '/ISAPI/Security/sessionLogin') {
    const get = (n) => (body.match(new RegExp(`<${n}>([^<]*)</${n}>`)) || [])[1];
    const sid = get('sessionID'), challenge = pending.get(sid);
    pending.delete(sid);
    const good = !locked() && challenge && get('userName') === user && get('password') === expected(challenge);
    if (!good) {
      refused += 1;
      if (!locked()) { fails += 1; if (fails >= 5) { lockedUntil = now() + 5 * 60000; fails = 0; } }
      log(`essai de connexion refusé n° ${refused}${locked() ? ' — compte verrouillé 5 min' : ''}`);
      return xml(401, xmlStatus(4, 'Invalid Operation', 'badAuthorization',
        `<lockStatus>${locked() ? 'lock' : 'unlock'}</lockStatus><retryLoginTime>${locked() ? 0 : 5 - fails}</retryLoginTime>`));
    }
    fails = 0;
    const token = crypto.randomBytes(24).toString('hex');
    sessions.add(token);
    log('session ouverte');
    return xml(200, `<?xml version="1.0" encoding="UTF-8"?><SessionLogin><sessionID>${sid}</sessionID><sessionTag>${token.slice(0, 8)}</sessionTag></SessionLogin>`,
      { 'Set-Cookie': `WebSession_${SALT.slice(0, 10)}=${token}; path=/; HttpOnly` });
  }
  if (!authed(req)) return xml(401, xmlStatus(4, 'Invalid Operation', 'unauthorized'));

  if (req.method === 'PUT' && p === '/ISAPI/Security/sessionLogout') {
    (req.headers.cookie || '').split(/;\s*/).forEach((kv) => sessions.delete(kv.split('=').slice(1).join('=')));
    return ok();
  }
  if (req.method === 'GET' && p === '/ISAPI/System/deviceInfo') {
    return xml(200, '<?xml version="1.0" encoding="UTF-8"?><DeviceInfo version="2.0" xmlns="http://www.hikvision.com/ver20/XMLSchema">' +
      '<deviceName>AX PRO</deviceName><deviceID>1</deviceID><model>DS-PWA96-M-WE</model><serialNumber>Q12345678</serialNumber>' +
      '<macAddress>bc:9b:5e:00:00:01</macAddress><firmwareVersion>V1.2.9</firmwareVersion><firmwareReleasedDate>build 261207</firmwareReleasedDate>' +
      '<deviceType>AlarmHost</deviceType></DeviceInfo>');
  }
  if (req.method === 'GET' && p === '/ISAPI/SecurityCP/status/subSystems') {
    return json(200, { SubSysList: SUBS.map((s) => ({ SubSys: { id: s.id, name: s.name, arming: s.arming, alarm: s.alarm, enabled: s.enabled, delayTime: s.arming === 'arming' ? TEMPO : 0 } })) });
  }
  if (req.method === 'GET' && p === '/ISAPI/SecurityCP/status/zones') return json(200, { ZoneList: ZONES.map((z) => ({ Zone: zoneJson(z) })) });
  if (req.method === 'GET' && p === '/ISAPI/SecurityCP/status/exDevStatus') return json(200, { ExDevStatus: DEVICES });
  if (req.method === 'GET' && p === '/ISAPI/SecurityCP/status/outputStatus') {
    return json(200, { OutputList: OUTPUTS.map((o) => ({ Output: { id: o.id, name: o.name, status: o.on ? 'open' : 'close' } })) });
  }
  const mo = p.match(/^\/ISAPI\/SecurityCP\/control\/outputs\/(\d+)$/);
  if (req.method === 'PUT' && mo) {
    const o = OUTPUTS.find((x) => x.id === Number(mo[1]));
    let sw = null;
    try { sw = JSON.parse(body || '{}').OutputsCtrl?.switch; } catch { /* corps illisible */ }
    if (!o || !['open', 'close'].includes(sw)) return json(400, { requestURL: p, statusCode: 4, statusString: 'Invalid Operation', subStatusCode: 'badParameters' });
    o.on = sw === 'open';
    log(`sortie ${o.id} « ${o.name} » ${o.on ? 'activée' : 'désactivée'}`);
    return ok();
  }

  let m = p.match(/^\/ISAPI\/SecurityCP\/control\/(arm|disarm)\/(\w+)$/);
  if (req.method === 'PUT' && m) {
    const all = m[2] === '0xffffffff';
    const targets = SUBS.filter((s) => s.enabled && (all || s.id === Number(m[2])));
    if (!targets.length) return json(400, { requestURL: p, statusCode: 4, statusString: 'Invalid Operation', subStatusCode: 'badParameters', errorMsg: 'subSystem' });
    if (m[1] === 'disarm') { targets.forEach((s) => { disarm(s); log(`partition ${s.id} désarmée`); }); return ok(); }
    const mode = url.searchParams.get('ways') === 'stay' ? 'stay' : 'away';
    const blocking = ZONES.filter((z) => targets.some((s) => s.id === z.sub) && !z.bypassed && !ALWAYS.has(z.zoneType) &&
      !(mode === 'stay' && z.stayAway) && (z.open || z.trig || z.offline));
    if (blocking.length) {
      log(`armement refusé : zone ${blocking.map((z) => z.id).join(', ')} ouverte ou hors ligne`);
      return json(400, { requestURL: p, statusCode: 4, statusString: 'Invalid Operation', subStatusCode: 'invalidOperation', errorMsg: `zone ${blocking.map((z) => z.id).join(',')} open` });
    }
    targets.forEach((s) => {
      clearTimeout(s.exitTimer);
      s.arming = 'arming';
      log(`partition ${s.id} : armement ${mode === 'stay' ? 'partiel' : 'total'}, temporisation de sortie ${TEMPO} s`);
      s.exitTimer = setTimeout(() => { s.exitTimer = null; s.arming = mode; log(`partition ${s.id} armée (${mode})`); }, TEMPO * 1000);
    });
    return ok();
  }
  m = p.match(/^\/ISAPI\/SecurityCP\/control\/(bypass|Recoverbypass)\/(\d+)$/);
  if (req.method === 'PUT' && m) {
    const z = ZONES.find((x) => x.id === Number(m[2]));
    if (!z) return json(400, { requestURL: p, statusCode: 4, statusString: 'Invalid Operation', subStatusCode: 'badParameters' });
    z.bypassed = m[1] === 'bypass';
    log(`zone ${z.id} ${z.bypassed ? 'contournée' : 'rétablie'}`);
    return ok();
  }
  return xml(404, xmlStatus(4, 'Invalid Operation', 'notSupport'));
}

// ---------- Commandes du simulateur (sans authentification : outil de test) ----------
function simulator(req, res, url) {
  if (url.pathname === '/simulateur') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(PAGE);
  }
  if (url.pathname === '/simulateur/etat') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ subs: SUBS.filter((s) => s.enabled).map(({ id, name, arming, alarm, entryTimer }) => ({ id, name, arming, alarm, entry: !!entryTimer })),
      zones: ZONES.map(({ id, name, detectorType, zoneType, sub: s, open, trig, tamper, offline, bypassed, alarm, battery }) => ({ id, name, detectorType, zoneType, sub: s, open, trig, tamper, offline, bypassed, alarm, battery })),
      locked: locked(), refused, outputs: OUTPUTS }));
  }
  const m = url.pathname.match(/^\/simulateur\/zone\/(\d+)\/([\w-]+)$/);
  const z = m && ZONES.find((x) => x.id === Number(m[1]));
  const done = (code = 204) => { res.writeHead(code); res.end(); };
  if (req.method === 'POST' && url.pathname === '/simulateur/sessions/expirer') { sessions.clear(); log('sessions expirées'); return done(); }
  const so = url.pathname.match(/^\/simulateur\/sortie\/(\d+)$/);
  const o = so && OUTPUTS.find((x) => x.id === Number(so[1]));
  if (req.method === 'POST' && o) { o.on = !o.on; log(`sortie ${o.id} basculée depuis la centrale : ${o.on ? 'activée' : 'désactivée'}`); return done(); }
  if (req.method !== 'POST' || !z) return done(404);
  switch (m[2]) {
    case 'declencher':
      if (z.detectorType === 'magneticContact') { z.open = true; log(`zone ${z.id} ouverte`); }
      else { z.trig = true; clearTimeout(z.trigTimer); z.trigTimer = setTimeout(() => { z.trig = false; }, 3000); log(`zone ${z.id} déclenchée`); }
      evaluate(z); break;
    case 'fermer': z.open = false; z.trig = false; log(`zone ${z.id} fermée`); break;
    case 'sabotage': z.tamper = true; log(`zone ${z.id} : autoprotection`); if (zoneArmed(z)) raise(z, 'autoprotection'); break;
    case 'retablir': z.tamper = false; z.offline = false; log(`zone ${z.id} rétablie`); break;
    case 'hors-ligne': z.offline = true; log(`zone ${z.id} hors ligne`); break;
    case 'pile-faible': z.battery = 12; break;
    case 'pile-neuve': z.battery = 100; break;
    default: return done(404);
  }
  return done();
}

const PAGE = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Simulateur de centrale AX PRO</title>
<style>body{font:14px/1.45 system-ui,sans-serif;background:#0A1220;color:#E7EDF5;margin:24px}h1{font-size:18px}table{border-collapse:collapse;width:100%;max-width:980px}
td,th{border-bottom:1px solid #1A2840;padding:8px;text-align:left}th{color:#8C9CB2;font-weight:600}button{background:#13233A;color:#E7EDF5;border:1px solid #1A2840;border-radius:8px;padding:6px 10px;margin:2px;cursor:pointer}
.a{color:#F2B655;font-weight:700}.m{color:#8C9CB2}p{color:#A3B2C6;max-width:980px}</style></head><body>
<h1>Simulateur de centrale AX PRO</h1><p>Outil de test : ces commandes agissent comme un détecteur réel. Ouvrez le tableau de bord Yaxaanaal à côté pour suivre la centrale.</p>
<div id="subs"></div><table><thead><tr><th>Zone</th><th>Partition</th><th>Type</th><th>État</th><th>Pile</th><th>Commandes</th></tr></thead><tbody id="z"></tbody></table>
<p><button onclick="post('/simulateur/sessions/expirer')">Expirer les sessions (test de reconnexion)</button></p>
<script>
const post=(u)=>fetch(u,{method:'POST'}).then(load);
const L={disarm:'désarmée',away:'armée totale',stay:'armée partielle',arming:'armement en cours'};
async function load(){const s=await (await fetch('/simulateur/etat')).json();
document.getElementById('subs').innerHTML=s.subs.map(p=>'<p><b>'+p.name+'</b> : '+(L[p.arming]||p.arming)+(p.entry?' · temporisation d\\'entrée en cours':'')+(p.alarm?' <span class="a">ALARME</span>':'')+'</p>').join('')+(s.locked?'<p class="a">Compte verrouillé (trop d\\'essais refusés)</p>':'')+'<p>Sorties : '+s.outputs.map(o=>o.name+' <b>'+(o.on?'activée':'désactivée')+'</b> <button onclick="post(\\'/simulateur/sortie/'+o.id+'\\')">Basculer</button>').join(' · ')+'</p>';
document.getElementById('z').innerHTML=s.zones.map(z=>'<tr><td>'+z.id+'. '+z.name+'</td><td>'+z.sub+'</td><td class="m">'+z.zoneType+'</td><td>'+(z.alarm?'<span class="a">ALARME</span> ':'')+(z.offline?'hors ligne':z.open?'ouverte':z.trig?'déclenchée':'au repos')+(z.tamper?' · autoprotection':'')+(z.bypassed?' · contournée':'')+'</td><td>'+z.battery+' %</td><td>'+
['declencher:'+(z.detectorType==='magneticContact'?'Ouvrir':'Déclencher'),'fermer:Fermer','sabotage:Sabotage','hors-ligne:Hors ligne','retablir:Rétablir','pile-faible:Pile faible','pile-neuve:Pile neuve'].map(a=>{const[k,t]=a.split(':');return '<button onclick="post(\\'/simulateur/zone/'+z.id+'/'+k+'\\')">'+t+'</button>'}).join('')+'</td></tr>').join('')}
load();setInterval(load,1000);
</script></body></html>`;

http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/simulateur')) return simulator(req, res, url);
    if (url.pathname.startsWith('/ISAPI/')) return isapi(req, res, url, body);
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h1>Page introuvable</h1>');
  });
}).listen(port, process.env.MOCK_HOST || undefined, () => console.log(`Centrale AX PRO simulée sur ${process.env.MOCK_HOST || ''}:${port}, utilisateur « ${user} », temporisations ${TEMPO} s. Commandes : http://127.0.0.1:${port}/simulateur`));

// ---------- Recherche Hikvision SADP : répond en unicast aux sondes venant de ce PC, comme un vrai appareil ----------
{
  const dgram = require('dgram'), os = require('os');
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
  // Adresse annoncée : MOCK_IP, sinon MOCK_HOST (127.0.0.1 sur le banc), sinon l'adresse du PC sur le réseau local
  const ip = process.env.MOCK_IP || (/^\d+\.\d+\.\d+\.\d+$/.test(process.env.MOCK_HOST || '') ? process.env.MOCK_HOST : (lan[0] && lan[0].address) || '127.0.0.1');
  // Simulateur : ne répond qu'aux sondes venant de ce PC (pas aux autres logiciels du réseau)
  const fromThisPc = (a) => a === '127.0.0.1' || lan.some((i) => i.address === a);
  const sadp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  sadp.on('error', (e) => console.log(`  SADP indisponible : ${e.message}`));
  sadp.on('message', (msg, r) => {
    const s = msg.toString();
    if (!fromThisPc(r.address) || !/<Probe>/.test(s) || !/inquiry/.test(s)) return;
    const uuid = (s.match(/<Uuid>([^<]*)</) || [])[1] || '';
    sadp.send('<?xml version="1.0" encoding="UTF-8"?><ProbeMatch><Uuid>' + uuid + '</Uuid><Types>inquiry</Types>' +
      '<DeviceDescription>DS-PWA96-M-WE</DeviceDescription><DeviceSN>DS-PWA96-M-WE20240101Q12345678</DeviceSN><CommandPort>8000</CommandPort>' +
      `<HttpPort>${port}</HttpPort><MAC>bc-9b-5e-00-00-01</MAC><IPv4Address>${ip}</IPv4Address><IPv4SubnetMask>255.255.255.0</IPv4SubnetMask>` +
      '<IPv4Gateway>0.0.0.0</IPv4Gateway><DHCP>false</DHCP><SoftwareVersion>V1.2.9</SoftwareVersion><Activated>true</Activated></ProbeMatch>', r.port, r.address);
  });
  sadp.bind(37020, () => { for (const i of lan) { try { sadp.addMembership('239.255.255.250', i.address); } catch {} } });
}

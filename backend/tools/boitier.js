#!/usr/bin/env node
'use strict';
// Programme du boîtier de site : à laisser tourner sur un appareil du site (Raspberry Pi, petit PC). Il ouvre une liaison
// sortante vers la plateforme, qui joint à travers elle les caméras de ce réseau. Aucun port à ouvrir sur la box Internet.
//   node tools/boitier.js <code YAXB1-…>    la première fois (le code est gardé sur cet appareil)
//   node tools/boitier.js                   ensuite
// --enregistrer : vérifie la liaison, garde le code et s'arrête (installation du service). Code de sortie 3 : arrêt
// définitif (code invalide, retiré ou remplacé), à ne pas relancer.
// --essai : plateforme ou appareils sur ce PC même (banc d'essai seulement).
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const dns = require('dns').promises;
const { connectWebSocket } = require('../core/websocket');
const { Tunnel } = require('../core/tunnel');
const { writeAtomic } = require('../core/repository/fichiers');
const { checkPlatform } = require('../modules/energie/adapter/raccordement');
const { discoverModules, discoverSecurity } = require('../modules/recherche/adapter/decouverte-appareils');
const { discoverCameras, parseNetworks } = require('../modules/recherche/adapter/decouverte-cameras');

const args = process.argv.slice(2);
const ESSAI = args.includes('--essai');
const saisi = args.find((a) => !a.startsWith('--'));
const FICHIER = process.env.YAX_BOITIER_FICHIER || path.join(os.homedir(), '.yaxaanaal', 'boitier.json');
const URL_RE = /^wss:\/\/[^/\s?#@]+\/b\/[A-Za-z0-9_-]{32}$/;
const dire = (s) => console.log(`${new Date().toLocaleTimeString('fr-FR')}  ${s}`);
const arret = (s) => { console.error(s); process.exit(3); };
const isLoopback = (h) => h === 'localhost' || /^127\./.test(h) || h === '::1';

function lireCode(s) {
  const raw = String(s || '').replace(/\s+/g, '');
  let o;
  try { o = JSON.parse(Buffer.from(raw.slice(6), 'base64url').toString('utf8')); } catch { /* code tronqué */ }
  if (!raw.startsWith('YAXB1-') || !o || !URL_RE.test(o.u || '') || (o.f !== null && !/^[A-Za-z0-9_-]{43}$/.test(o.f || ''))) {
    arret('Code invalide : copiez-le en entier depuis l’espace client (il commence par YAXB1-).');
  }
  const u = new URL(o.u);
  if (!ESSAI && isLoopback(u.hostname)) arret("Ce code désigne le PC de la plateforme (« localhost ») : ouvrez l’espace client par son adresse publique, puis créez un nouveau code.");
  return { url: o.u, origin: `https://${u.host}`, host: u.host, fp: o.f, name: String(o.n || '').slice(0, 60) };
}

// Seules les adresses du réseau du site sont jointes, quoi que demande la plateforme
function reseauLocal(ip) {
  if (!net.isIPv4(ip)) return false;
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (ESSAI && a === 127);
}
async function joindre({ host, port }) {
  const refus = Object.assign(new Error('adresse refusée'), { code: 'ECONNREFUSED' });
  if (typeof host !== 'string' || !Number.isInteger(port) || port < 1 || port > 65535) throw refus;
  const ip = net.isIP(host) ? host : (await dns.lookup(host, 4)).address;
  if (!reseauLocal(ip)) { dire(`Refusé : ${ip} n'est pas sur un réseau privé`); throw refus; }
  return new Promise((resolve, reject) => {
    const s = net.connect({ host: ip, port });
    const t = setTimeout(() => { s.destroy(); reject(Object.assign(new Error('délai dépassé'), { code: 'ETIMEDOUT' })); }, 5000);
    s.once('connect', () => { clearTimeout(t); s.removeAllListeners('error'); s.on('error', () => {}); resolve(s); });
    s.once('error', (e) => { clearTimeout(t); reject(e); });
  });
}

// Recherche demandée par la plateforme : réseau du boîtier et autres réseaux privés saisis dans le back-office (VLAN routés,
// revérifiés ici : 1 024 adresses au plus), sans identifiants
let enCours = null;
function rechercher({ kind, networks = '' } = {}) {
  let sweep;
  try { sweep = parseNetworks(networks); } catch (e) { return Promise.reject(e); }
  const lancer = {
    modules: () => discoverModules(ESSAI ? { local: false, only: (ip) => ip.startsWith('127.') } : { sweep }),
    cameras: () => discoverCameras({ sweep }),
    alarm: () => discoverSecurity('alarm', { sweep }),
    access: () => discoverSecurity('access', { sweep })
  }[kind];
  if (!lancer) return Promise.reject(new Error('recherche inconnue'));
  const cle = `${kind} ${sweep.map((x) => x.text).join(' ')}`;
  if (!enCours) {
    dire(`Recherche sur le réseau du site : ${{ modules: 'modules', cameras: 'caméras', alarm: 'centrales', access: 'terminaux' }[kind]}${sweep.length ? ` · autres réseaux : ${sweep.map((x) => x.text).join(', ')}` : ''}`);
    // Essai sur un PC : seuls les modules simulés sont cherchés, pas les appareils du vrai réseau
    if (ESSAI && kind !== 'modules') return Promise.resolve({ at: Date.now(), networks: [], swept: [], scanned: 0, ignored: 0, cameras: [], items: [] });
    enCours = { cle, promise: lancer().finally(() => { enCours = null; }) };
  }
  const apres = () => rechercher({ kind, networks });
  return enCours.cle === cle ? enCours.promise : enCours.promise.then(apres, apres);
}

let code;
if (saisi) code = lireCode(saisi);
else {
  try { code = lireCode(JSON.parse(fs.readFileSync(FICHIER, 'utf8')).code); }
  catch { arret('Aucun code gardé sur cet appareil. Lancez : node tools/boitier.js <code donné par l’espace client>'); }
}

let delai = 2000, dit = '';
function reessayer(pourquoi) {
  if (pourquoi !== dit) { dire(`${pourquoi}. Nouvel essai automatique.`); dit = pourquoi; }
  setTimeout(raccorder, delai);
  delai = Math.min(delai * 2, 60000);
}

async function raccorder() {
  let ws;
  try {
    const { pem } = await checkPlatform(code);
    ws = await connectWebSocket(code.url, { ca: pem || undefined, binary: true, maxPayload: 256 * 1024 });
  } catch (e) {
    if (e.status === 404) arret('La plateforme ne reconnaît plus ce code : créez-en un nouveau dans l’espace client.');
    return reessayer(e.message);
  }
  delai = 2000; dit = '';
  if (saisi) {
    fs.mkdirSync(path.dirname(FICHIER), { recursive: true, mode: 0o700 });
    writeAtomic(FICHIER, JSON.stringify({ code: saisi.replace(/\s+/g, '') }), { mode: 0o600 });
  }
  if (args.includes('--enregistrer')) { dire(`Code vérifié et gardé : boîtier « ${code.name} »`); ws.close(); return setTimeout(() => process.exit(0), 300); }
  new Tunnel(ws, { connect: joindre, answer: rechercher });
  ws.keepAlive(20000, 60000);
  dire(`Boîtier « ${code.name} » raccordé à ${code.host}. Laissez ce programme ouvert.`);
  ws.on('close', (c) => {
    if (c === 4004) arret('Ce boîtier a été retiré dans l’espace client.');
    if (c === 4001) arret('Un nouveau code a été créé dans l’espace client : relancez le programme avec ce code.');
    if (c === 4000) arret('Un autre appareil utilise ce code : la liaison lui a été donnée.');
    reessayer('Liaison coupée');
  });
}
raccorder();

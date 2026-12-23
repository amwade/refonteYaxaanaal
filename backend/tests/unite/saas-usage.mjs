// Relevés d'usage des deux côtés : réception par la console (clé fausse, retirée, champs inconnus, bornes, débit, blocage,
// 15 min) et envoi par la passerelle (activation, refus, arrêt après un 401, clé jamais rendue). Ports 4102 et 4103.
import { createRequire } from 'node:module';
import http from 'node:http';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { creerConsole } = require('../../saas/console.js');
const { Abonnement, checkUrl, checkKey } = require('../../modules/systeme/service/abonnement.js');

const PORT = 4102, FAUX = 4103, URL_CONSOLE = `http://127.0.0.1:${PORT}`, dossier = mkdtempSync(join(tmpdir(), 'yax-saas-usage-'));
let ok = 0, ko = 0, maintenant = Date.parse('2026-12-22T10:00:00Z');
const check = (nom, cond, detail = '') => { if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); } };
const ecouter = (gerer, port) => new Promise((r) => { const s = http.createServer(gerer); s.listen(port, '127.0.0.1', () => r(s)); });
const fermer = (s) => { s.close(); s.closeAllConnections(); };
const echec = async (f) => { try { await f(); return null; } catch (e) { return e; } };

const app = creerConsole({ dossier, horloge: () => maintenant });
let serveur = await ecouter(app.gerer, PORT);
const RELEVE = { v: 1, version: '3.0.0', sites: 2, devices: 12, devicesOnline: 9 };
async function envoyer(cle, corps = RELEVE, { ip = '203.0.113.20', entete } = {}) {
  const r = await fetch(`${URL_CONSOLE}/api/usage`, { method: 'POST', body: JSON.stringify(corps),
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'X-Forwarded-Proto': 'https', ...(cle !== null && { Authorization: entete ?? `Bearer ${cle}` }) } });
  const text = await r.text();
  return { status: r.status, text, body: JSON.parse(text), apres: Number(r.headers.get('retry-after')) };
}
const plusTard = (min) => { maintenant += min * 60000; };
const lignes = () => app.audit.page(undefined, 200).entries.map((e) => e.text);

try {
  app.gestion.configurer('home', { price: 5000, sites: 3, devices: 50 }, 'Essai');
  app.gestion.creerClient({ name: 'Client Un', email: '', plan: 'home', status: 'Actif', renew: '2027-01-22' }, 'Essai');
  const id = app.gestion.etat().clients[0].id, client = () => app.gestion.client(id);
  const { gateway: p1, key } = app.gestion.raccorder(id, { name: 'Siège' }, 'Essai');
  const { gateway: p2, key: cle2 } = app.gestion.raccorder(id, { name: 'Annexe' }, 'Essai');

  // ---------- Console : réception ----------
  check('clé au format annoncé', /^YAXS1-[\w-]{43}$/.test(key) && key !== cle2);
  check('clé absente du registre, seule son empreinte est gardée', !readFileSync(join(dossier, 'registre.json'), 'utf8').includes(key.slice(6)) && /"keyHash":\s*"[0-9a-f]{64}"/.test(readFileSync(join(dossier, 'registre.json'), 'utf8')));
  check('avant le premier relevé : en attente, rien de compté', client().gateways[0].state === 'En attente' && client().sites === 0 && client().online === 0 && client().offline === 0, client());

  let r = await envoyer(key, { ...RELEVE, name: 'Hôtel secret', ip: '10.0.0.4', alarms: [1, 2], sites2: 9 });
  check('relevé accepté : { ok: true } seulement', r.status === 200 && r.text === '{"ok":true}', r.text);
  let g = client().gateways.find((x) => x.id === p1.id);
  check('nombres et version gardés', g.state === 'En ligne' && g.version === '3.0.0' && g.sites === 2 && g.devices === 12 && g.devicesOnline === 9, g);
  app.usage.vider();
  const garde = readFileSync(join(dossier, 'usage.json'), 'utf8');
  check('champs inconnus ignorés, jamais gardés', !/secret|10\.0\.0\.4|alarms|sites2/.test(garde) && Object.keys(JSON.parse(garde)[p1.id]).sort().join() === 'at,devices,devicesOnline,sites,version', garde);
  check('usage.json en 0600', (statSync(join(dossier, 'usage.json')).mode & 0o777) === 0o600);
  check('premier relevé inscrit au journal d\'audit, une fois', lignes().filter((t) => t === 'Premier relevé reçu · Client Un · Siège').length === 1, lignes());
  check('client : totaux du relevé', client().sites === 2 && client().devices === 12 && client().online === 1 && client().offline === 0);
  check('fiche du client sans clé ni empreinte', !/keyHash|YAXS1/.test(JSON.stringify(client()) + JSON.stringify(app.gestion.etat())));

  plusTard(1.1);
  for (const [nom, corps] of [
    ['version de relevé inconnue', { ...RELEVE, v: 2 }], ['nombre négatif', { ...RELEVE, sites: -1 }], ['nombre à virgule', { ...RELEVE, devices: 1.5 }],
    ['nombre en texte', { ...RELEVE, devices: '12' }], ['trop de sites', { ...RELEVE, sites: 1001 }]
  ]) check(`${nom} : 400`, (await envoyer(key, corps)).status === 400);
  plusTard(1.1);
  check('plus d\'équipements en ligne que d\'équipements : 400', (await envoyer(key, { ...RELEVE, devicesOnline: 13 })).status === 400);
  check('nombre manquant : 400', (await envoyer(key, { v: 1, sites: 1, devices: 1 })).status === 400);
  check('trop d\'équipements : 400', (await envoyer(key, { ...RELEVE, devices: 100001 })).status === 400);
  check('corps vide : 400', (await envoyer(key, null)).status === 400);
  await envoyer(key, { ...RELEVE, version: '<b>3.1</b> "x"' });
  check('version nettoyée', client().gateways.find((x) => x.id === p1.id).version === 'b3.1bx', client().gateways);
  check('refus : le relevé précédent reste', client().devices === 12);

  plusTard(1.1);
  const statuts = [];
  for (let i = 0; i < 7; i++) { r = await envoyer(key); statuts.push(r.status); }
  check('six relevés par minute, le septième refusé (429)', statuts.join() === '200,200,200,200,200,200,429' && r.apres > 0 && r.apres <= 60, statuts);
  check('l\'autre passerelle du client n\'est pas limitée', (await envoyer(cle2)).status === 200);
  check('deux passerelles : les nombres s\'ajoutent', client().sites === 4 && client().devices === 24 && client().online === 2);
  plusTard(1.1);
  check('une minute plus tard : accepté de nouveau', (await envoyer(key)).status === 200);

  plusTard(14.9);
  check('relevé de moins de 15 min : en ligne', client().gateways.find((x) => x.id === p1.id).state === 'En ligne');
  plusTard(0.2);
  check('relevé de plus de 15 min : hors ligne, derniers nombres gardés', client().offline === 2 && client().online === 0 && client().devices === 24, client());
  await envoyer(cle2);
  check('un nouveau relevé la remet en ligne', client().online === 1 && client().offline === 1);

  // Clés fausses et retirées
  const fausse = `YAXS1-${'A'.repeat(43)}`;
  check('sans clé : 401', (await envoyer(null)).status === 401);
  check('clé d\'une autre forme : 401', (await envoyer('bonjour')).status === 401);
  check('mot de passe à la place du jeton : 401', (await envoyer(key, RELEVE, { entete: `Basic ${key}` })).status === 401);
  for (let i = 0; i < 6; i++) await envoyer(fausse);
  r = await envoyer(fausse);
  check('dixième clé fausse encore 401', r.status === 401, r);
  r = await envoyer(fausse);
  check('puis adresse bloquée (429, délai annoncé)', r.status === 429 && r.apres > 800 && r.apres <= 900, r);
  check('blocage inscrit au journal d\'audit', lignes().some((t) => /203\.0\.113\.20 bloqué 15 min/.test(t)), lignes().slice(0, 3));
  check('une clé valide passe malgré le blocage de l\'adresse', (await envoyer(key)).status === 200);
  check('une autre adresse n\'est pas bloquée', (await envoyer(fausse, RELEVE, { ip: '203.0.113.21' })).status === 401);
  plusTard(15.1);
  check('blocage levé après 15 min', (await envoyer(fausse)).status === 401);

  // ---------- Passerelle : adresse et clé ----------
  for (const [nom, u] of [['http à distance', 'http://console.exemple'], ['sans protocole', 'console.exemple'], ['vide', ''], ['avec un chemin', 'https://console.exemple/api'],
    ['avec un identifiant', 'https://moi:mot@console.exemple'], ['autre protocole', 'ftp://console.exemple'], ['http vers localhost', 'http://localhost:4000'], ['avec une ancre', 'https://console.exemple/#x']]) {
    const e = await echec(() => checkUrl(u));
    check(`adresse refusée : ${nom}`, e?.status === 400, e?.message || checkUrl(u));
  }
  check('adresse acceptée et réduite à son origine', checkUrl(' https://Console.Exemple/ ') === 'https://console.exemple' && checkUrl('http://127.0.0.1:4102') === 'http://127.0.0.1:4102');
  check('clé : forme exigée, espaces du copier-coller retirés', (await echec(() => checkKey('YAX1-abc')))?.status === 400 && checkKey(` ${key}\n`) === key);

  // ---------- Passerelle : envoi ----------
  plusTard(2);
  const config = { siteName: 'Hôtel du Fleuve' }, journal = [];
  let nombres = { version: '3.0.0', sites: 1, devices: 5, devicesOnline: 4 }, gardes = 0;
  const lien = new Abonnement({ config, save: () => { gardes++; }, logEvent: (...a) => journal.push(a), releve: () => nombres, now: () => maintenant });
  check('désactivé par défaut', lien.view().enabled === false && JSON.stringify(lien.view().sent) === JSON.stringify({ v: 1, ...nombres }), lien.view());
  await lien.passage();
  check('désactivé : aucun envoi, aucune ligne', journal.length === 0 && gardes === 0);
  let e = await echec(() => lien.activer({ url: URL_CONSOLE, key: fausse }, 'Awa · 10.0.0.9'));
  check('clé fausse : activation refusée (400), rien de gardé', e?.status === 400 && /Clé refusée/.test(e.message) && !config.subscription && gardes === 0 && journal.length === 0, e?.message);
  check('corps vide : 400', (await echec(() => lien.activer(null)))?.status === 400);
  await lien.activer({ url: `${URL_CONSOLE}/`, key: ` ${key} ` }, 'Awa Ndiaye · 10.0.0.9');
  check('activé après un relevé accepté', config.subscription?.url === URL_CONSOLE && config.subscription.key === key && gardes === 1 && lien.view().lastSentAt === maintenant);
  g = client().gateways.find((x) => x.id === p1.id);
  check('la console a reçu les nombres de la passerelle', g.devices === 5 && g.devicesOnline === 4 && g.sites === 1 && g.state === 'En ligne', g);
  const vue = lien.view();
  check('vue : forme du contrat', Object.keys(vue).join() === 'enabled,url,linkedAt,linkedBy,stopped,stoppedAt,lastSentAt,lastError,everyMin,sent' && vue.enabled && !vue.stopped && vue.everyMin === 5 && vue.linkedBy === 'Awa Ndiaye', vue);
  check('clé absente de la vue et du journal', !JSON.stringify([vue, journal]).includes(key.slice(6)));
  check('activation au journal, avec l\'auteur', journal.length === 1 && journal[0][1] === 'admin' && journal[0][4] === 'Awa Ndiaye · 10.0.0.9', journal);

  // Ce qui part vraiment : lu par un faux serveur, qui imite aussi les pannes
  let recu = null, reponse = [200, '{"ok":true}'];
  const faux = await ecouter((q, s) => { let t = ''; q.on('data', (m) => { t += m; }); q.on('end', () => { recu = { url: q.url, corps: t, h: q.headers }; s.writeHead(reponse[0], reponse[2] || {}); s.end(reponse[1]); }); }, FAUX);
  try {
    const autre = `http://127.0.0.1:${FAUX}`, avant = JSON.stringify(config.subscription);
    nombres = { ...nombres, devices: 6 };
    const lien2 = new Abonnement({ config: {}, save() {}, logEvent() {}, releve: () => nombres });
    await lien2.activer({ url: autre, key });
    check('seules les cinq valeurs annoncées partent', recu.corps === '{"v":1,"version":"3.0.0","sites":1,"devices":6,"devicesOnline":4}' && !/Fleuve/.test(JSON.stringify(recu)), recu);
    for (const [nom, rep] of [['page web', [200, '<html>']], ['autre réponse JSON', [200, '{"status":"ok"}']], ['erreur 500', [500, '']], ['attente demandée (429)', [429, '{}']],
      ['redirection', [302, '', { Location: `${URL_CONSOLE}/api/usage` }]], ['réponse trop longue', [200, `{"ok":true,"x":"${'x'.repeat(5000)}"}`]]]) {
      reponse = rep;
      e = await echec(() => lien.activer({ url: autre, key }));
      check(`${nom} : activation refusée (502), ancien réglage gardé`, e?.status === 502 && JSON.stringify(config.subscription) === avant, e?.message);
      check(`${nom} : message sans adresse`, !/127\.0\.0\.1|\d+\.\d+\.\d+/.test(e?.message || 'x.1.2.3'), e?.message);
    }
  } finally { fermer(faux); }
  e = await echec(() => lien.activer({ url: `http://127.0.0.1:${FAUX}`, key }));
  check('console éteinte : 502, message sans détail technique', e?.status === 502 && e.message === 'Console injoignable', e?.message);

  // Panne passagère, puis clé retirée
  fermer(serveur);
  const envoyeA = lien.view().lastSentAt;
  plusTard(5);
  await lien.passage();
  check('console injoignable : erreur dite, réglage gardé, pas d\'arrêt', lien.view().lastError === 'Console injoignable' && !lien.view().stopped && lien.view().lastSentAt === envoyeA && journal.length === 1, lien.view());
  serveur = await ecouter(app.gerer, PORT);
  plusTard(5);
  await lien.passage();
  check('passage suivant : relevé reparti, erreur effacée', lien.view().lastError === null && lien.view().lastSentAt === maintenant);
  app.gestion.retirerPasserelle(id, p1.id, 'Essai');
  check('passerelle retirée : absente de la fiche et de usage.json', !client().gateways.some((x) => x.id === p1.id) && (app.usage.vider(), !readFileSync(join(dossier, 'usage.json'), 'utf8').includes(p1.id)));
  check('clé retirée : 401', (await envoyer(key)).status === 401);
  plusTard(5); gardes = 0;
  await lien.passage();
  check('401 : arrêt gardé et inscrit au journal', lien.view().stopped && lien.view().stoppedAt === maintenant && gardes === 1 && journal.length === 2 && /arrêté/.test(journal[1][2]), lien.view());
  const essais = app.usage.echecs.get('127.0.0.1')?.n;
  await lien.passage(); await lien.passage();
  check('après l\'arrêt : plus aucun envoi', app.usage.echecs.get('127.0.0.1')?.n === essais && essais >= 1 && journal.length === 2, String(essais));
  const relance = new Abonnement({ config: JSON.parse(JSON.stringify(config)), save() {}, logEvent() {}, releve: () => nombres });
  await relance.passage();
  check('arrêt gardé au redémarrage de la passerelle', relance.view().stopped && app.usage.echecs.get('127.0.0.1')?.n === essais);
  await lien.activer({ url: URL_CONSOLE, key: cle2 }, 'Awa Ndiaye · poste');
  check('nouvelle clé : l\'envoi reprend', !lien.view().stopped && config.subscription.key === cle2);
  lien.desactiver('Awa Ndiaye · poste');
  check('retrait : réglage effacé, inscrit au journal', !config.subscription && lien.view().enabled === false && /retiré/.test(journal.at(-1)[2]));
  check('second retrait : 404', (await echec(() => lien.desactiver('x')))?.status === 404);
  check('journal sans clé', !/YAXS1/.test(JSON.stringify(journal)));
  check('audit sans clé', !/YAXS1/.test(readFileSync(join(dossier, 'audit.jsonl'), 'utf8')));

  // Relance de la console : relevés gardés
  app.usage.vider();
  const deux = creerConsole({ dossier, horloge: () => maintenant });
  check('console relancée : derniers relevés gardés', deux.gestion.client(id).gateways.find((x) => x.id === p2.id).state === 'En ligne');
  deux.fermer();
} finally {
  fermer(serveur);
  app.fermer();
  rmSync(dossier, { recursive: true, force: true });
}
console.log(`\n${ok} OK, ${ko} échec${ko > 1 ? 's' : ''}`);
process.exit(ko ? 1 : 0);

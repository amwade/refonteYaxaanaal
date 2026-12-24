// Diagnostic à la demande : règles de chaque sorte d'appareil (signal, surchauffe, pile, pause après refus…), ordre des groupes,
// une seule exécution à la fois, groupe en erreur, résultat gardé et relu, auteur absent de la vue réduite.
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { SiteDiagnostic, GROUPS, deviceCheck, meterCheck, sensorCheck, securityCheck, gatewayChecks } = require('../../modules/systeme/service/diagnostic-site.js');
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); } };
const est = (nom, [status, text], attendu, motif) => check(nom, status === attendu && motif.test(text), `${status} · ${text}`);

// ---------- Équipements ----------
const S = { rssi: -52, overtemp: false, errors: [], updateAvailable: null, tempC: 41 };
const dev = (status, plus = {}) => deviceCheck({ paused: false, waiting: false, online: true, lastError: null, status: { ...S, ...status }, ...plus });
est('équipement joignable : signal donné', dev({}), 'ok', /^Joignable, signal -52 dBm$/);
est('signal inconnu : pas de valeur inventée', dev({ rssi: null }), 'ok', /^Joignable$/);
est('signal à -75 dBm : pas encore faible', dev({ rssi: -75 }), 'ok', /signal -75 dBm$/);
est('signal à -76 dBm : faible', dev({ rssi: -76 }), 'warn', /^Joignable, signal Wi-Fi faible \(-76 dBm\)$/);
est('mise à jour du module disponible', dev({ updateAvailable: '1.4.4' }), 'warn', /mise à jour 1\.4\.4 du module disponible/);
est('surchauffe : en défaut, avec la température', dev({ overtemp: true, errors: ['overtemp'], tempC: 91.5 }), 'bad', /surchauffe \(91,5 °C\)$/);
est('surchauffe sans température lue', dev({ overtemp: true, tempC: null }), 'bad', /surchauffe$/);
est('protection du module déclenchée', dev({ errors: ['overpower'] }), 'bad', /défaut signalé par le module : puissance trop forte/);
est('plusieurs défauts : le plus grave l\'emporte, tous sont dits', dev({ rssi: -80, overtemp: true, updateAvailable: '1.4.4' }), 'bad', /faible.*surchauffe.*mise à jour/);
est('injoignable : sans adresse', dev({}, { online: false, lastError: '10.0.0.7:80 : connexion refusée' }), 'bad', /^Injoignable : connexion refusée$/);
est('jamais relevé', deviceCheck({ online: false, lastError: null, status: null }), 'bad', /^Injoignable : pas de réponse$/);
est('en pause après un refus', dev({}, { paused: true, online: false, lastError: 'Mot de passe refusé' }), 'bad', /^En pause après un refus, non interrogé\. Mot de passe refusé$/);
est('module par Internet pas encore raccordé', dev({}, { waiting: true, online: false }), 'warn', /^En attente de raccordement/);

// ---------- Compteurs et capteurs ----------
est('compteur joignable : puissance', meterCheck({ state: 'ok', powerKw: 12.34 }), 'ok', /^Joignable, 12,3 kW$/);
est('compteur sans puissance lue', meterCheck({ state: 'ok', powerKw: null }), 'ok', /^Joignable$/);
est('compteur injoignable', meterCheck({ state: 'offline', lastError: '10.0.0.9 : délai dépassé' }), 'bad', /^Injoignable : délai dépassé$/);
est('compteur en attente, puis sans relevé', meterCheck({ state: 'waiting' }), 'warn', /raccordement/);
est('compteur pas encore relevé', meterCheck({ state: 'wait' }), 'warn', /Pas encore/);
const T = new Date(2026, 11, 20, 18, 30).getTime();
est('capteur : dernière mesure et pile', sensorCheck({ state: 'ok', heardAt: T, values: { battery: 80 } }), 'ok', /20 décembre 2026.*18:30, pile à 80 %$/);
est('pile à 20 % : pas encore faible', sensorCheck({ state: 'ok', heardAt: T, values: { battery: 20 } }), 'ok', /pile à 20 %$/);
est('pile faible', sensorCheck({ state: 'ok', heardAt: T, values: { battery: 12 } }), 'warn', /pile faible \(12 %\)$/);
est('capteur silencieux', sensorCheck({ state: 'silent', heardAt: T, values: { battery: null } }), 'warn', /aucune nouvelle depuis$/);
est('capteur jamais entendu', sensorCheck({ state: 'ok', heardAt: null, values: {} }), 'ok', /^Aucune mesure reçue/);
for (const [state, motif] of [['module', /relais est injoignable/], ['removed', /retiré de la plateforme/], ['missing', /plus associé/], ['error', /Lecture impossible : délai dépassé$/], ['wait', /Pas encore lu/]])
  est(`capteur « ${state} »`, sensorCheck({ state, error: '10.0.0.8 : délai dépassé' }), 'warn', motif);

// ---------- Alarme et contrôle d'accès ----------
const sec = (plus) => securityCheck({ paused: false, online: true, lastError: null, base: 'Joignable', alerts: [], ...plus });
est('centrale sans alerte', sec({}), 'ok', /^Joignable$/);
est('jamais jointe', sec({ online: null }), 'warn', /Pas encore de réponse/);
est('centrale injoignable', sec({ online: false, lastError: '10.0.0.3 : délai dépassé' }), 'bad', /^Injoignable : délai dépassé$/);
est('en pause après un refus : pas d\'autre jugement', sec({ paused: true, online: true, alerts: [{ level: 'critical', title: 'Intrusion' }] }), 'bad', /^En pause après un refus, non interrogé$/);
est('avertissement en cours', sec({ alerts: [{ level: 'warning', title: 'Pile faible : Hall' }] }), 'warn', /^Joignable\. À voir : Pile faible : Hall$/);
est('alerte critique', sec({ alerts: [{ level: 'warning', title: 'A' }, { level: 'critical', title: 'Porte forcée' }] }), 'bad', /A ; Porte forcée$/);
est('beaucoup d\'alertes : cinq titres au plus', sec({ alerts: Array.from({ length: 8 }, (_, i) => ({ level: 'info', title: `T${i}` })) }), 'warn', /T4 ; et 3 autres$/);

// ---------- Passerelle ----------
const sante = { disk: { freePct: 42.5, freeGb: 100, totalGb: 235, level: null }, base: null, cert: { validTo: T, days: 300, level: null } };
const sauv = { view: { key: { keyId: 'x' }, auto: { enabled: true, next: T }, lastManual: null, lastOk: T }, alerts: [] };
const gw = (plus = {}) => Object.fromEntries(gatewayChecks({ health: sante, backup: sauv, video: { installed: true, running: true }, cameras: 0, https: { wanted: true, error: null }, ...plus }).map((c) => [c.id, c]));
let g = gw();
check('passerelle saine : ni base (fichiers) ni vidéo (aucune caméra)', Object.keys(g).join() === 'gw:disque,gw:certificat,gw:sauvegarde' && Object.values(g).every((c) => c.status === 'ok' && c.deviceId === null), g);
check('disque : part et volume', g['gw:disque'].text === '42,5 % libre (100 Go sur 235 Go)', g['gw:disque'].text);
g = gw({ health: { disk: { ...sante.disk, freePct: 3, level: 'critical' }, base: { pending: 4, level: 'critical' }, cert: { validTo: T, days: -1, level: 'critical' } }, cameras: 2, video: { installed: true, running: false, error: 'arrêté (code 1)' } });
check('disque plein, base injoignable, certificat expiré : en défaut', ['disque', 'base', 'certificat'].every((k) => g[`gw:${k}`].status === 'bad') && /4 écritures en attente/.test(g['gw:base'].text) && /^Expiré/.test(g['gw:certificat'].text), g);
check('service vidéo arrêté : à voir', g['gw:video'].status === 'warn' && /code 1/.test(g['gw:video'].text), g['gw:video']);
g = gw({ health: { disk: null, base: { pending: 1, level: null }, cert: null }, cameras: 1, video: undefined, https: { wanted: false, error: null } });
check('mesure du disque absente : dite, pas supposée', g['gw:disque'].status === 'warn' && /impossible/.test(g['gw:disque'].text), g['gw:disque']);
check('une écriture en cours n\'est pas un défaut', g['gw:base'].status === 'ok' && /1 écriture en cours/.test(g['gw:base'].text), g['gw:base']);
check('HTTPS désactivé, vidéo non installée', g['gw:certificat'].status === 'warn' && /désactivé/.test(g['gw:certificat'].text) && /images fixes/.test(g['gw:video'].text), g);
check('HTTPS voulu mais indisponible : en défaut, avec la raison', /port 3443 déjà utilisé/.test(gw({ health: { ...sante, cert: null }, https: { wanted: true, error: 'port 3443 déjà utilisé' } })['gw:certificat'].text) && gw({ health: { ...sante, cert: null } })['gw:certificat'].status === 'bad');
const sv = (view, alerts = []) => gw({ backup: { view: { ...sauv.view, ...view }, alerts } })['gw:sauvegarde'];
check('sauvegarde : sans phrase, désactivée, jamais faite', [sv({ key: null }), sv({ auto: { enabled: false } }), sv({ lastOk: null })].every((c) => c.status === 'warn'), [sv({ key: null }), sv({ auto: { enabled: false } }), sv({ lastOk: null })]);
check('sauvegarde en échec : le texte de l\'alerte', /^Sauvegarde automatique en échec : disque plein/.test(sv({}, [{ title: 'Sauvegarde automatique en échec', text: 'disque plein' }]).text));

// ---------- Exécution ----------
const dir = mkdtempSync(path.join(os.tmpdir(), 'yax-diagnostic-')), file = path.join(dir, 'diagnostic.json');
const journal = [], ordre = [];
const un = (id, status = 'ok') => ({ id, name: id, status, text: 't', deviceId: id });
let bloque = null;
const probes = Object.fromEntries(Object.keys(GROUPS).map((k) => [k, async (site) => { if (k === 'equipements' && bloque) await bloque; ordre.push(`${k}:${site}`); return [un(k)]; }]));
const neuf = (p = probes) => new SiteDiagnostic({ file, probes: p, now: () => T, logEvent: (...a) => journal.push(a) });
try {
  const d = neuf();
  check('jamais lancé : forme du contrat', JSON.stringify(d.view()) === '{"at":null,"checks":[]}', d.view());
  let finir;
  bloque = new Promise((r) => { finir = r; });
  const premier = d.run({ site: 'principal', by: 'Awa · poste 10.0.0.4', name: 'Awa' });
  const second = await d.run({}).catch((e) => e);
  check('un seul à la fois : 409', second.status === 409 && /déjà en cours/.test(second.message), second);
  finir(); bloque = null;
  const r = await premier;
  check('groupes dans l\'ordre du contrat', r.checks.map((c) => c.group).join() === 'passerelle,compteurs,equipements,capteurs,cameras,alarme,acces' && r.checks[1].groupLabel === 'Compteurs', r.checks);
  check('capteurs lus après les équipements', ordre.at(-1) === 'capteurs:principal' && ordre.includes('equipements:principal'), ordre);
  check('chaque contrôle a les champs du contrat', r.checks.every((c) => Object.keys(c).join() === 'id,group,groupLabel,name,status,text,deviceId'), r.checks[0]);
  check('journal privé, avec l\'auteur et les nombres', journal.length === 1 && journal[0][1] === 'admin' && /7 contrôles : 7 sans défaut/.test(journal[0][3]) && journal[0][4] === 'Awa · poste 10.0.0.4', journal);
  check('fichier en 0600, sans le poste de l\'auteur', (statSync(file).mode & 0o777) === 0o600 && !/10\.0\.0\.4/.test(readFileSync(file, 'utf8')));
  const relu = neuf();
  check('relu après un redémarrage', JSON.stringify(relu.view()) === JSON.stringify(r));
  check('vue réduite : sans auteur, reste gardé', !('by' in relu.view(false)) && relu.view(false).checks.length === 7 && relu.view().by === 'Awa');

  const casse = neuf({ ...probes, cameras: async () => { throw new Error('10.0.0.5 : lecture impossible'); }, alarme: async () => [un('a', 'warn'), un('b', 'bad')] });
  const c = await casse.run({});
  check('un groupe en erreur n\'arrête pas les autres', c.checks.length === 8 && c.checks.find((x) => x.group === 'cameras').status === 'bad' && c.checks.find((x) => x.group === 'cameras').text === 'Contrôle impossible : lecture impossible', c.checks);
  check('nombres par état', JSON.stringify(c.counts) === '{"ok":5,"warn":1,"bad":2}', c.counts);
  check('après une erreur, un nouveau diagnostic est possible', (await casse.run({})).at === T);
  writeFileSync(file, '{"at":1,');
  check('fichier abîmé : comme jamais lancé', neuf().view().at === null);
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

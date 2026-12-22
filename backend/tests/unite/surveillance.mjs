// Surveillance de la plateforme : règles de seuil, tolérances, démarrages, réglages (sans réseau)
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
const require = createRequire(import.meta.url);
const S = require('../../modules/systeme/service/surveillance');
let ok = 0, ko = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d ?? ''); } };
const DAY = 86400000, MIN = 60000;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surv-'));

const sets = S.DEFAULTS;
check('disque : 20 % libre, rien', S.diskLevel(20, sets) === null);
check('disque : 14 % libre, avertissement', S.diskLevel(14, sets) === 'warning');
check('disque : 4 % libre, critique', S.diskLevel(4, sets) === 'critical');
check('disque : mesure absente, aucun jugement', S.diskLevel(null, sets) === null);
check('certificat : 30 jours, rien', S.certLevel(30) === null);
check('certificat : 13 jours, avertissement', S.certLevel(13) === 'warning');
check('certificat : 2 jours, critique', S.certLevel(2) === 'critical');
check('certificat : expiré, critique', S.certLevel(-1) === 'critical');
const t0 = 1800000000000;
check('démarrages : relances demandées non comptées', S.countStarts([{ ts: t0 - 1000, planned: true }, { ts: t0 - 2000 }], t0) === 1);
check('démarrages : au-delà de 24 h non comptés', S.countStarts([{ ts: t0 - 25 * 3600000 }], t0) === 0);

// Réglages
for (const [b, msg] of [[{ diskWarnPct: 0 }, 'sous 1'], [{ diskWarnPct: 60 }, 'au-dessus de 50'], [{ diskWarnPct: 'x' }, 'texte'], [{ diskCritPct: 20 }, 'critique au-dessus de l\'avertissement']]) {
  let e = null; try { S.checkSettings(b); } catch (x) { e = x; }
  check(`réglage refusé (${msg})`, e?.status === 400, e?.message);
}
check('réglage valide arrondi', S.checkSettings({ diskWarnPct: 20.4, diskCritPct: 8 }).diskWarnPct === 20);

// Instance avec sondes simulées
let t = t0;
const events = [];
const probe = { disk: { freePct: 50, freeGb: 100, totalGb: 200 }, base: { enBase: true, enAttente: 0 }, cert: { mode: 'local', validTo: t0 + 100 * DAY, days: 100 }, video: { expected: true, running: true }, delivery: [{ channel: 'telegram', total: 2, failing: 0 }] };
const mk = (file) => new S.Surveillance({ config: {}, file: path.join(dir, file), dataDir: dir, logEvent: (...a) => events.push(a), save() {}, now: () => t,
  probes: { disk: () => probe.disk, base: () => probe.base, cert: () => probe.cert, video: () => probe.video, delivery: () => probe.delivery } });
let s = mk('a.json');
s.measure(t);
check('tout va bien : aucune alerte', s.alerts(t).length === 0, JSON.stringify(s.alerts(t)));

probe.disk = { freePct: 3, freeGb: 6, totalGb: 200 };
let a = s.alerts(t);
check('disque à 3 % : alerte critique avec chiffres', a.length === 1 && a[0].level === 'critical' && /3 % libre.*6 Go sur 200 Go/.test(a[0].text), JSON.stringify(a));
probe.disk = { freePct: 50, freeGb: 100, totalGb: 200 };

probe.base = { enBase: true, enAttente: 4 };
s.measure(t);
check('base : écritures en attente depuis moins de 2 min, rien', s.alerts(t).length === 0);
t += 3 * MIN; s.measure(t);
a = s.alerts(t);
check('base : après 2 min, alerte critique avec le nombre', a.length === 1 && a[0].level === 'critical' && /4 écritures en attente depuis 3 min/.test(a[0].text), JSON.stringify(a));
check('base : alerte inscrite au journal', events.some((e) => /Base de données injoignable/.test(e[2])), JSON.stringify(events));
probe.base = { enBase: true, enAttente: 0 };
t += 15000; s.measure(t);
check('base : retour à la normale, plus d\'alerte', s.alerts(t).length === 0);
check('base : retour inscrit au journal', events.some((e) => /retour à la normale/.test(e[2])));
probe.base = { enBase: false, enAttente: 0 };
s.measure(t);
check('sans base de données (fichiers) : rien à surveiller', s.alerts(t).length === 0 && s.view(t).base === null);

probe.delivery = [{ channel: 'telegram', total: 2, failing: 1 }, { channel: 'email', total: 1, failing: 0 }];
s.measure(t);
check('envoi : échec récent, rien', s.alerts(t).length === 0);
t += 11 * MIN; s.measure(t);
a = s.alerts(t);
check('envoi : après 10 min, une alerte par canal', a.length === 1 && /Telegram/.test(a[0].title) && /1 destinataire sans réception depuis 11 min/.test(a[0].text), JSON.stringify(a));
check('envoi : ni nom ni adresse', !/@|\d+\.\d+\.\d+\.\d+/.test(JSON.stringify(a)));
probe.delivery = [{ channel: 'telegram', total: 2, failing: 0 }];
t += 15000; s.measure(t);
check('envoi : rétabli, alerte retirée', s.alerts(t).length === 0);

probe.cert = { mode: 'custom', validTo: t + 10 * DAY, days: 10 };
a = s.alerts(t);
check('certificat fourni à 10 jours : avertissement qui dit de le remplacer', a.length === 1 && a[0].level === 'warning' && /Remplacez/.test(a[0].text) && /10 jours/.test(a[0].text), JSON.stringify(a));
probe.cert = { mode: 'local', validTo: t + 2 * DAY, days: 2 };
a = s.alerts(t);
check('certificat local à 2 jours : critique, renouvellement en échec', a[0].level === 'critical' && /renouvellement automatique/.test(a[0].text));
probe.cert = null;
check('sans HTTPS : pas de jugement', s.alerts(t).length === 0);

probe.video = { expected: true, running: false, error: "go2rtc s'est arrêté (code 1)" };
s.measure(t);
check('vidéo arrêtée depuis moins de 2 min, rien', s.alerts(t).length === 0);
t += 3 * MIN; s.measure(t);
a = s.alerts(t);
check('vidéo arrêtée depuis 3 min : avertissement', a.length === 1 && a[0].level === 'warning' && /3 min/.test(a[0].text), JSON.stringify(a));
probe.video = { expected: false, running: false };
t += 15000; s.measure(t);
check('aucune caméra : vidéo non attendue', s.alerts(t).length === 0 && s.view(t).video === null);

// Démarrages : 4 démarrages en 24 h ouvrent l'alerte, une relance demandée ne compte pas
for (let i = 0; i < 4; i++) { t += 1000; s = mk('b.json'); }
a = s.alerts(t);
check('4 démarrages en 24 h : alerte', a.length === 1 && /4 démarrages en 24 h/.test(a[0].text), JSON.stringify(a));
s.planRestart(); t += 1000;
s = mk('b.json');
check('démarrage après une relance demandée : non compté', s.alerts(t)[0] && /4 démarrages/.test(s.alerts(t)[0].text) && s.view(t).starts.last.at(-1).planned === true, JSON.stringify(s.view(t).starts));
check('états conservés après redémarrage', JSON.parse(fs.readFileSync(path.join(dir, 'b.json'), 'utf8')).starts.length === 5);
check('la vue ne contient ni chemin ni adresse', !/\/tmp|\/var|127\.0\.0\.1/.test(JSON.stringify(s.view(t))));

// Réglages appliqués
const cfg = {}; const s2 = new S.Surveillance({ config: cfg, file: path.join(dir, 'c.json'), dataDir: dir, logEvent: (...x) => events.push(x), save() {}, now: () => t, probes: { disk: () => ({ freePct: 12, freeGb: 24, totalGb: 200 }), base: () => ({ enBase: false }), cert: () => null } });
check('12 % libre : avertissement avec le seuil de 15 % par défaut', s2.alerts(t)[0]?.level === 'warning');
s2.setSettings({ diskWarnPct: 10, diskCritPct: 3 }, 'admin · poste');
check('seuil abaissé à 10 % : plus d\'alerte à 12 %', s2.alerts(t).length === 0 && cfg.watch.diskWarnPct === 10);
check('modification inscrite avec son auteur', events.some((e) => e[1] === 'settings' && e[4] === 'admin · poste'));
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

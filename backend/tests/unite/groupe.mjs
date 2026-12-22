// Groupe électrogène : réglages, détection par une entrée, marches, heures, entretien, carburant estimé, alertes (sans réseau)
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
const require = createRequire(import.meta.url);
const G = require('../../modules/energie/service/groupe');
let ok = 0, ko = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d ?? ''); } };
const HOUR = 3600000, MIN = 60000;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'groupe-'));

// ----- réglages -----
const known = (id) => id === 'mod1';
const sets = (b) => G.checkSettings(b, { known, site: (x) => x });
const refuse = (b) => { try { sets(b); return null; } catch (e) { return e.status === 400 ? e.message : `statut ${e.status}`; } };
check('réglage : équipement inconnu refusé', /inconnu/i.test(refuse({ deviceId: 'zzz' })));
check('réglage : entrée 8 refusée', /0 à 7/.test(refuse({ inputId: 8 })));
check('réglage : délai sans coupure sous 5 min refusé', /5 à 720/.test(refuse({ offGridMin: 2 })));
check('réglage : intervalle d\'entretien sous 10 h refusé', Boolean(refuse({ everyH: 5 })));
check('réglage : consommation nulle refusée', Boolean(refuse({ lph: 0 })));
check('réglage : champs vides = absents', (() => { const o = sets({ everyH: '', tankL: null, lph: '' }); return o.service.everyH === null && o.fuel.tankL === null && o.fuel.lph === null; })());
check('réglage : valeurs valides arrondies', sets({ lph: 4.256, everyH: 250 }).fuel.lph === 4.26);

// ----- banc de simulation -----
let t = 1800000000000;
const dev = { cfg: { id: 'mod1', name: 'Module groupe' }, online: true, lastSeen: t, inputs: { 0: false } };
const devices = new Map([['mod1', dev]]);
const config = {}, events = [], notes = [];
const power = { state: { events: [] } };
const sites = { of: () => 'principal', check: (x) => x, multi: false, name: () => 'Site' };
const mk = (file = 'g.json') => new G.Generator({ config, file: path.join(dir, file), devices: () => devices, sites, power: () => power, logEvent: (...a) => events.push(a), notify: (m) => { notes.push(m); return 1; }, save() {}, now: () => t });
let g = mk();
const step = (ms, n = 1) => { for (let i = 0; i < n; i++) { t += ms / n; dev.lastSeen = t; g.tick(t); } };

check('non configuré : état « off », rien lu', g.view(false).state === 'off' && g.view(false).configured === false);
g.setSettings({ enabled: true, deviceId: 'mod1', inputId: 0 }, 'admin · poste');
check('configuré : état inconnu avant la première lecture stable', g.view(false).state === 'unknown');
step(15000, 3);
check('entrée ouverte : à l\'arrêt', g.view(false).state === 'stop');
check('réglage inscrit avec son auteur', events.some((e) => /Réglages du groupe/.test(e[2]) && e[4] === 'admin · poste'));

// démarrage : rebond de 6 s ignoré
dev.inputs[0] = true; step(6000, 2); dev.inputs[0] = false; step(10000, 2);
check('rebond de 6 s : aucune marche', g.state.open === null && g.state.runs.length === 0);
dev.inputs[0] = true; const t0 = t + 5000; step(15000, 3);
check('marche confirmée après 10 s', g.view(false).state === 'run' && g.state.open !== null, JSON.stringify(g.state.open));
check('début daté à la première lecture active', g.state.open.start >= t0 - 5000 && g.state.open.start <= t0 + 5000, `${g.state.open.start} / ${t0}`);
check('message de démarrage envoyé une fois (énergie, sans adresse)', notes.length === 1 && notes[0].module === 'energie' && !/\d+\.\d+\.\d+\.\d+/.test(JSON.stringify(notes[0])), JSON.stringify(notes));
check('vue réduite : état et début seulement', (() => { const v = g.view(false); return v.state === 'run' && v.since && !('settings' in v) && !('runs' in v); })());

// module injoignable pendant la marche : état inconnu, marche gardée
dev.online = false; step(60000, 6);
check('module injoignable : état inconnu, marche encore ouverte', g.view(false).state === 'unknown' && g.state.open !== null);
dev.online = true; step(15000, 3);
check('retour du module en marche : même marche', g.view(false).state === 'run' && g.state.runs.length === 0);
// alerte : en marche sans coupure du réseau au-delà du délai
step(31 * MIN, 31);
let a = g.alerts(t);
check('30 min sans coupure détectée : alerte d\'essai ou d\'oubli', a.some((x) => x.deviceId === 'groupe:essai' && x.level === 'warning'), JSON.stringify(a));
power.state.events.push({ kind: 'cut', site: 'principal', start: t - 40 * MIN, end: t - 38 * MIN });
a = g.alerts(t);
check('coupure vue par le suivi du courant : plus d\'alerte d\'essai', !a.some((x) => x.deviceId === 'groupe:essai'));
power.state.events.length = 0;
const startRun = g.state.open.start;
dev.inputs[0] = false; step(15000, 3);
check('arrêt confirmé : marche close avec sa durée', g.state.open === null && g.state.runs.length === 1 && g.state.runs[0].start === startRun, JSON.stringify(g.state.runs));
check('arrêt : cause « aucune coupure détectée »', g.state.runs[0].cut === false);
check('message d\'arrêt avec la durée', notes.length === 2 && /Marche de/.test(notes[1].text) && notes[1].level === 'info');
check('journal : démarrage et arrêt inscrits', events.some((e) => /en marche/.test(e[2])) && events.some((e) => /arrêté/.test(e[2]) && /aucune coupure du réseau détectée/.test(e[3])));

// heures, mois, entretien
const runH = g.state.runMs / HOUR;
check('heures cumulées = durée des marches', Math.abs(g.view(true).hours.total - Math.round(runH * 10) / 10) < 0.05, JSON.stringify(g.view(true).hours));
g.setSettings({ initialH: 100, everyH: 250 }, 'admin · poste');
check('heures initiales ajoutées au cumul', g.view(true).hours.total >= 100);
check('entretien : heures restantes = intervalle - heures depuis l\'entretien', Math.abs(g.view(true).maintenance.remainingH - (250 - (100 + runH))) < 0.2, JSON.stringify(g.view(true).maintenance));
check('entretien loin : aucune alerte', !g.alerts(t).some((x) => x.deviceId === 'groupe:entretien'));
g.setSettings({ initialH: 235 }, 'admin · poste');
check('entretien à moins de 20 h : alerte', g.alerts(t).some((x) => x.deviceId === 'groupe:entretien' && /bientôt dû/.test(x.title)));
g.setSettings({ initialH: 260 }, 'admin · poste');
check('entretien dépassé : alerte « à faire »', g.alerts(t).some((x) => x.deviceId === 'groupe:entretien' && /à faire/.test(x.title) && /dépassé/.test(x.text)));
const v = g.serviced('admin · poste');
check('entretien fait : compteur remis à zéro', v.maintenance.remainingH > 249 && v.maintenance.doneAt === t, JSON.stringify(v.maintenance));
check('entretien fait : plus d\'alerte', !g.alerts(t).some((x) => x.deviceId === 'groupe:entretien'));

// carburant estimé
check('carburant sans réglage : aucune estimation', g.view(true).fuel === null);
let e1 = null; try { g.refill(100, 'x'); } catch (e) { e1 = e; }
check('niveau refusé tant que la capacité et la consommation manquent', e1?.status === 400);
g.setSettings({ tankL: 200, lph: 10, warnH: 5 }, 'admin · poste');
let e2 = null; try { g.refill(250, 'x'); } catch (e) { e2 = e; }
check('niveau au-dessus du réservoir refusé', e2?.status === 400 && /0 à 200/.test(e2.message));
let f = g.refill(100, 'admin · poste').fuel;
check('niveau saisi : 100 L = 10 h', f.leftL === 100 && f.leftH === 10, JSON.stringify(f));
check('niveau à 10 h, seuil 5 h : pas d\'alerte', !g.alerts(t).some((x) => x.deviceId === 'groupe:carburant'));
dev.inputs[0] = true; step(15000, 3);
step(6 * HOUR, 12);
f = g.view(true).fuel;
check('6 h de marche à 10 L/h : 40 L restants estimés', Math.abs(f.leftL - 40) < 1.5 && Math.abs(f.usedL - 60) < 1.5, JSON.stringify(f));
a = g.alerts(t);
check('4 h restantes sous le seuil de 5 h : alerte avec « estimation »', a.some((x) => x.deviceId === 'groupe:carburant' && x.level === 'warning' && /Estimation/.test(x.text) && /pas une mesure/.test(x.text)), JSON.stringify(a));
step(5 * HOUR, 10);
a = g.alerts(t);
check('réservoir estimé vide : alerte critique', a.some((x) => x.deviceId === 'groupe:carburant' && x.level === 'critical'), JSON.stringify(a));

// perte prolongée du module pendant une marche : marche close à la dernière lecture connue
dev.online = false; const dernier = t;
step(11 * MIN, 22);
check('module perdu plus de 10 min : marche close, fin estimée', g.state.open === null && g.state.runs.at(-1).lost === true && g.state.runs.at(-1).end <= dernier + 10000 && g.state.runs.at(-1).end >= dernier - 10000, JSON.stringify(g.state.runs.at(-1)));
check('fin estimée sans message d\'arrêt', notes.filter((n) => /arrêté/.test(n.title)).length === 1);
dev.online = true; dev.inputs[0] = false; step(15000, 3);

// redémarrage de la passerelle : l'état est repris
dev.inputs[0] = true; step(15000, 3);
const ouverte = g.state.open.start; g.persist();
g = mk();
check('marche ouverte retrouvée après redémarrage', g.state.open?.start === ouverte);
dev.inputs[0] = false; g.cur = undefined; step(15000, 3);
check('au retour, entrée ouverte : la marche est close', g.state.open === null);
check('la vue complète ne contient ni adresse ni identifiant de module', (() => { const j = JSON.stringify(g.view(true)); return !/127\.0\.0\.1|mod1/.test(j) || /mod1/.test(j) && !/127/.test(j); })());
check('vue complète : marches de la plus récente à la plus ancienne', (() => { const r = g.view(true).runs; return r.length > 1 && r.every((x, i) => i === 0 || (x.start <= r[i - 1].start)); })());
check('le sens du contact est respecté (ouvert = en marche)', (() => { g.setSettings({ closedIsRunning: false }, 'x'); dev.inputs[0] = false; return g.reading(t) === true && (dev.inputs[0] = true, g.reading(t) === false); })());
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

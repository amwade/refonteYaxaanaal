#!/usr/bin/env node
'use strict';
// Essai en lecture seule : un compteur Wi-Fi à clé locale (Tuya, Smart Life) est-il lisible par le service en ligne de son fabricant,
// sans boîtier sur le site, et à quel rythme y envoie-t-il ses mesures ?
//   node backend/tools/essai-compteur-internet.js [--serveur <adresse>] [--acces-seul]
// --serveur : refait l'accès en sortant par ce serveur (tunnel ssh, rien n'y est installé), car ce service peut refuser un appel venu d'une autre région.
// --acces-seul : avec --serveur, vérifie seulement cet accès, sans refaire les mesures de rythme.
// Clés saisies au clavier, envoyées au seul service du fabricant, jamais écrites ni affichées. Environ 30 appels.
const net = require('net'), readline = require('readline');
const { spawn } = require('child_process');
const { CENTRES, OnlineClient, enMs } = require('../modules/energie/adapter/service-en-ligne');
const { steps } = require('../modules/energie/service/compteur-differe');

const MIN = 60000, HEURE = 60 * MIN, JOUR = 24 * HEURE;
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const nf = (x, d = 1) => x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

const duree = (ms) => (ms < 90000 ? `${Math.round(ms / 1000)} s` : ms < 90 * MIN ? `${Math.round(ms / MIN)} min` : `${(ms / 3600000).toFixed(1).replace('.', ',')} h`);
const quand = (ts) => new Date(ts).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function rythme(liste) {
  const t = [...new Set(liste.map((x) => x.ts))].sort((a, b) => a - b), e = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b);
  return e.length ? { n: t.length, median: e[Math.floor(e.length / 2)], p90: e[Math.floor(e.length * 0.9)], max: e[e.length - 1], de: t[0], a: t[t.length - 1] } : { n: t.length };
}

// Ce que la plateforme fera à chaque lecture : les quatre mesures en un seul appel, puis l'énergie du compteur face à la puissance
async function controle(client, dire, now = Date.now()) {
  const m = (await client.call('Shelly.GetStatus'))['em1:0'];
  dire(`Mesures reconnues : ${nf(m.act_power, 0)} W, ${nf(m.voltage)} V, ${nf(m.current, 2)} A.`);
  const sent = await client.sent(now - 6 * HEURE, now), n = (k) => sent.filter((e) => e.k === k).length;
  dire(`Historique groupé sur 6 h : ${n('w')} puissances, ${n('v')} tensions, ${n('a')} courants, ${n('e')} ajouts d'énergie.`);
  const e = sent.filter((x) => x.k === 'e'), de = e[0]?.ts, a = e[e.length - 1]?.ts;
  if (e.length < 3) { dire('Énergie : pas assez d\'envois sur 6 h pour la comparer à la puissance.'); return; }
  const compteur = e.slice(1).reduce((t, x) => t + x.x, 0) / 1000;
  const puissance = steps({ until: de, last: null }, sent.filter((x) => x.ts <= a), a).reduce((t, x) => t + Math.max(0, x.w) * (x.to - x.from), 0) / 3.6e9;
  dire(`Énergie sur ${duree(a - de)} : ${nf(compteur, 2)} kWh comptés par le compteur, ${nf(puissance, 2)} kWh d'après la puissance.`);
}

async function essai(client, dire, { pause = 20000, now = Date.now } = {}) {
  const s = client.service, app = client.deviceId;
  await s.ouvrir(); dire('Connexion au service : acceptée.');
  dire(`Compteur vu par le service : ${await client.online() ? 'en ligne' : 'hors ligne'}.`);
  const vues = [];
  for (let i = 0; i < 3; i++) { if (i) await attendre(pause); vues.push(await s.valeurs(app)); }
  dire('\nDernière mesure connue du service :');
  for (const p of vues[2].filter((x) => /^(cur_|add_ele)/.test(x.code))) dire(`  ${p.code} = ${p.value}, reçue il y a ${duree(now() - enMs(p.time))}`);
  const temps = vues.map((v) => Number(v.find((x) => x.code === 'cur_power')?.time)); dire(`  puissance renouvelée pendant l'essai (${duree(2 * pause)}) : ${new Set(temps).size > 1 ? 'oui' : 'non'}`);
  const fin = now(), lire = async (code, ms, pages) => { const r = await s.envois(app, [code], fin - ms, fin, pages); return { out: r.out.map((x) => ({ ts: x.ts, v: x.x })), complet: r.complet }; };
  const pw = await lire('cur_power', JOUR, 12), kwh = await lire('add_ele', 7 * JOUR, 6);
  dire('\nPuissance, envois gardés sur 24 h :');
  const r = rythme(pw.out);
  if (r.median) {
    dire(`  ${r.n} envois du ${quand(r.de)} au ${quand(r.a)}${pw.complet ? '' : ' (liste coupée, il y en a plus)'} ; écart habituel ${duree(r.median)}, 9 fois sur 10 sous ${duree(r.p90)}, le plus long ${duree(r.max)}`);
    const h = new Map(); for (const x of pw.out) { const k = new Date(x.ts).setMinutes(0, 0, 0); h.set(k, (h.get(k) || 0) + 1); }
    dire(`  par heure : ${[...h].sort((a, b) => a[0] - b[0]).map(([k, n]) => `${new Date(k).getHours()} h : ${n}`).join(' · ')}`);
  } else dire(`  ${r.n} envoi : le service n'a pas d'historique de puissance pour ce compteur.`);
  dire('\nÉnergie (somme des ajouts envoyés), envois gardés sur 7 jours :');
  const j = new Map(); for (const x of kwh.out) { const k = new Date(x.ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }); j.set(k, (j.get(k) || 0) + x.v / 1000); }
  dire(j.size ? `  ${[...j].reverse().map(([k, v]) => `${k} : ${nf(v)} kWh`).join(' · ')}` : '  aucun.');
}

function demander(question, cachee = false) {
  return new Promise((ok) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    if (cachee) { let pret = false; rl._writeToOutput = (x) => { if (!pret) process.stdout.write(x); pret = true; }; }
    rl.question(question, (x) => { rl.close(); if (cachee) process.stdout.write('\n'); ok(x.trim()); });
  });
}

// Tunnel ssh : la demande part de l'adresse du serveur ; ssh demande lui-même le mot de passe
async function parServeur(serveur, hote) {
  const port = await new Promise((ok) => { const n = net.createServer().listen(0, '127.0.0.1', () => { const p = n.address().port; n.close(() => ok(p)); }); });
  // ssh lit le mot de passe sur le terminal, pas sur l'entrée standard, qui reste aux questions de l'outil
  const p = spawn('ssh', ['-N', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=15', '-L', `127.0.0.1:${port}:${hote}:443`, `root@${serveur}`], { stdio: ['ignore', 'inherit', 'inherit'] });
  let fin = null; p.on('exit', (code) => { fin = `ssh s'est arrêté (code ${code ?? 'aucun'})`; }); p.on('error', (e) => { fin = `ssh introuvable (${e.code})`; });
  // Pas de délai : le temps de saisie appartient à l'utilisateur, ssh s'arrête seul si le serveur coupe
  while (!fin) {
    if (await new Promise((ok) => { const c = net.connect(port, '127.0.0.1', () => { c.destroy(); ok(true); }); c.on('error', () => ok(false)); })) return { port, fermer: () => p.kill() };
    await attendre(250);
  }
  throw new Error(`passage par le serveur non ouvert : ${fin}. Le message de ssh, juste au-dessus, donne la raison`);
}

async function principal() {
  const i = process.argv.indexOf('--serveur'), serveur = i > 0 ? process.argv[i + 1] || '' : '', accesSeul = process.argv.includes('--acces-seul');
  if (accesSeul && !serveur) throw new Error('--acces-seul demande --serveur <adresse>');
  if (serveur && !/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(serveur)) throw new Error('adresse du serveur invalide');
  if (!process.stdin.isTTY) throw new Error('à lancer dans un terminal : les clés se saisissent au clavier');
  console.log('Essai en lecture seule. Vos clés vont seulement au service du fabricant et ne sont pas gardées.\n');
  const codes = Object.keys(CENTRES); codes.forEach((c, k) => console.log(`  ${k + 1}. ${CENTRES[c][0]}`));
  const centre = codes[Number(await demander('Centre de données [1] : ') || 1) - 1]; if (!centre) throw new Error('centre de données inconnu');
  let t = null;
  if (serveur) { console.log(`\nPassage par le serveur ${serveur} : tapez son mot de passe root (rien ne s'affiche), puis Entrée.`); t = await parServeur(serveur, CENTRES[centre][1]); console.log('Passage par le serveur : ouvert.\n'); }
  try {
    const id = await demander('Access ID : '), secret = await demander('Access Secret (rien ne s\'affiche) : ', true), app = await demander('Identifiant du compteur (Device ID) : ');
    if (!id || !secret || !/^[A-Za-z0-9]{10,40}$/.test(app)) throw new Error('une valeur manque ou l\'identifiant du compteur est mal recopié');
    if (t) {
      const c = new OnlineClient({ centre, accessId: id, secret, deviceId: app }); c.service.connexion = t.port;
      console.log('\n== En sortant par le serveur');
      try { await c.service.ouvrir(); console.log('Accès depuis le serveur : accepté.'); await controle(c, console.log); } catch (e) { console.log(`Refusé. ${e.message}`); }
    }
    if (accesSeul) return;
    const c = new OnlineClient({ centre, accessId: id, secret, deviceId: app });
    console.log('\n== Depuis cet ordinateur (environ 1 minute)'); await essai(c, console.log); await controle(c, console.log); console.log(`\nAppels utilisés : ${c.service.appels}.`);
  } finally { t?.fermer(); }
}

module.exports = { controle, essai, rythme };
if (require.main === module) principal().catch((e) => { console.error(`\nEssai arrêté : ${e.message}`); process.exitCode = 1; });

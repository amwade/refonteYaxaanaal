#!/usr/bin/env node
// Sauvegarde chiffrée en ligne de commande (sans le navigateur), sur le PC de la passerelle :
//   node tools/sauvegarde.js lire <fichier.yaxsave>        vérifie le fichier avec la phrase et affiche son contenu (chiffres seulement)
//   node tools/sauvegarde.js restaurer <fichier.yaxsave>   pose la sauvegarde ; la passerelle doit être arrêtée
// La phrase est demandée au clavier (non affichée) ; lue sur l'entrée standard si elle n'est pas un terminal (scripts).
// YAX_CONFIG : autre fichier de configuration, comme pour server.js.
'use strict';
const fs = require('fs');
const net = require('net');
const path = require('path');
const S = require('../modules/systeme/service/sauvegarde');
const depot = require('../core/repository/stockage');

const CONFIG_PATH = process.env.YAX_CONFIG || path.join(__dirname, '..', 'config.json');
const fail = (msg) => { console.error(msg); process.exit(1); };

function askPhrase() {
  if (!process.stdin.isTTY) {
    return new Promise((ok) => { let d = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (c) => (d += c)); process.stdin.on('end', () => ok(d.replace(/\r?\n$/, ''))); });
  }
  return new Promise((ok) => {
    process.stdout.write('Phrase de sauvegarde : ');
    const stdin = process.stdin; let p = '';
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    const on = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', on); process.stdout.write('\n'); return ok(p); }
        if (c === '\u0003') { process.stdout.write('\n'); process.exit(130); }
        if (c === '\u007f' || c === '\b') p = p.slice(0, -1); else p += c;
      }
    };
    stdin.on('data', on);
  });
}
const portFree = (port) => new Promise((ok) => {
  const s = net.createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true)));
  s.listen(port, '0.0.0.0');
});

(async () => {
  const [cmd, file] = process.argv.slice(2);
  if (!['lire', 'restaurer'].includes(cmd) || !file) fail('Usage : node tools/sauvegarde.js lire|restaurer <fichier.yaxsave>');
  let buf; try { buf = fs.readFileSync(file); } catch (e) { fail(`Fichier illisible : ${e.message}`); }
  try { S.readHeader(buf); } catch (e) { fail(e.message); }
  let config; try { config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch { config = {}; }
  const dataDir = path.resolve(path.dirname(CONFIG_PATH), config.dataDir || 'data');
  if (cmd === 'restaurer') {
    const port = Number(process.env.PORT) || config.port || 3000;
    if (!(await portFree(port))) fail(`Le port ${port} est occupé : arrêtez d'abord la passerelle (ou restaurez depuis l’espace client, Administration → Système et sauvegardes).`);
  }
  const phrase = await askPhrase();
  let opened; try { opened = await S.open(buf, phrase); } catch (e) { fail(e.message); }
  const s = S.summarize(opened.archive, opened.header);
  console.log(`Sauvegarde du ${S.frDate(s.createdAt)} (${s.reason === 'auto' ? 'automatique' : 'manuelle'}) · site « ${s.site} » · clé n° ${s.keyId}`);
  console.log(`  ${s.devices} équipement(s), ${s.cameras} caméra(s), ${s.alarms} centrale(s), ${s.terminals} terminal(aux), ${s.people} personne(s), ${s.accounts} compte(s)`);
  console.log(`  ${s.scenarios} scénario(s), ${s.recipients} destinataire(s), certificat HTTPS ${s.https ? 'compris' : 'non compris'} · ${s.files} fichiers, ${S.size(s.bytes)}`);
  if (cmd === 'lire') return;
  await depot.ouvrir(CONFIG_PATH);
  depot.materialiser(); // la copie d'avant restauration contient les données de la base
  try {
    const r = S.applyRestore(opened.archive, { configPath: CONFIG_PATH, dataDir, by: 'ligne de commande' });
    console.log(`Sauvegarde restaurée. Données précédentes gardées dans ${path.join(dataDir, r.safety)}.`);
    if (depot.enBase()) await depot.importer();
    console.log('Démarrez la passerelle : node server.js');
    depot.fermer(() => {});
  } catch (e) { fail(`Restauration impossible, rien n'a été changé : ${e.message}`); }
})();

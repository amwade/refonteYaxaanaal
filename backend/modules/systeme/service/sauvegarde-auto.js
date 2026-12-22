'use strict';
// Sauvegardes automatiques
const { BackupManager } = require('./sauvegarde');

exports.demarrer = (app) => {
// ---------- Sauvegardes chiffrées et restauration (lib/sauvegarde.js) ----------
app.backup = new BackupManager({ config: app.config, save: app.saveConfig, configPath: app.CONFIG_PATH, dataDir: app.DATA_DIR, logEvent: app.logEvent, notifier: app.notifier });
app.backup.afterRestart();
 // restauration faite (ou refusée) au démarrage : inscrite au journal
app.backupTick = () => { try { app.backup.tick()?.catch((e) => console.error(`Sauvegarde automatique impossible : ${e.message}`)); } catch (e) { console.error(`Sauvegarde : ${e.message}`); } };
setTimeout(app.backupTick, 60000).unref();
 // créneau manqué pendant un arrêt : rattrapé une minute après le démarrage
setInterval(app.backupTick, 300000).unref();
};

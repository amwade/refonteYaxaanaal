'use strict';
// Redémarrage de la passerelle
const { spawn } = require('child_process');
const depot = require('../../../core/repository/stockage');

exports.fonctions = (app) => {
app.relaunch = function relaunch() {
  if (app.relaunching) return;
  app.relaunching = true;
  app.surveillance?.planRestart();
  console.log('Restauration déposée : la passerelle redémarre');
  depot.fermer(() => {
    if (!app.supervised()) {
      try {
        spawn(process.execPath, process.argv.slice(1), { cwd: process.cwd(), env: { ...process.env, YAX_RELAUNCH: '1' }, detached: true, stdio: 'inherit', windowsHide: true }).unref();
      } catch (e) { console.error(`Relance impossible (${e.message}) : relancez la passerelle (node server.js)`); }
    }
    process.exit(0);
  });
};
};

exports.demarrer = (app) => {
// Redémarrage après une restauration : systemd (Restart=always) ou pm2 relancent la passerelle ; sinon elle se relance elle-même
// (processus détaché, mêmes arguments), le nouveau processus attend que les ports se libèrent (YAX_RELAUNCH).
app.supervised = () => Boolean(process.env.INVOCATION_ID || process.env.pm_id !== undefined || process.env.YAX_SUPERVISED);
app.RELAUNCHED = process.env.YAX_RELAUNCH === '1';
app.relaunching = false;
};

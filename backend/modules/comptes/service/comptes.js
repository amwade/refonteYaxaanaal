'use strict';
// Comptes du back-office, sessions et premier démarrage
const { AuthManager } = require('./auth');
const { scrub: noIp } = require('../../sites/service/console');
const { SetupCode } = require('./mise-en-service');

exports.fonctions = (app) => {
// Code de réinitialisation du mot de passe : envoyé sans attendre (même délai de réponse que le compte existe ou non), par la
// messagerie de « Envoi des alertes ». Ni adresse IP ni nom de personne : seulement l'identifiant, à sa propre adresse.
app.sendResetCode = function sendResetCode(r) {
  const text = [`Code de réinitialisation du mot de passe du compte « ${r.username} » (back-office Yaxaanaal, ${app.config.siteName || 'Site principal'}) :`, '',
    r.code, '', "Il est valable 30 minutes et ne sert qu'une fois. Saisissez-le sur la page de connexion, rubrique « Mot de passe oublié ».",
    "Si vous n'avez rien demandé, ignorez ce message : votre mot de passe reste inchangé."].join('\n');
  app.notifier.sendDirect(r.email, 'Yaxaanaal · code de réinitialisation du mot de passe', text)
    .catch((e) => app.logEvent('back-office', 'admin', 'Code de réinitialisation du mot de passe non envoyé', noIp(e.message)));
};
};

exports.demarrer = (app) => {
// ---------- Comptes du back-office et sessions ----------
app.auth = new AuthManager({ dataDir: app.DATA_DIR, logEvent: app.logEvent });
app.auth.mailReady = () => Boolean(app.notifier?.mailReady);
app.auth.roaming = app.HOSTED;
app.auth.siteName = () => app.config.siteName || '';
// Code de mise en service (lib/mise-en-service.js) : premier compte depuis un poste du réseau local, boîtier sans écran
app.setupCode = new SetupCode({ dataDir: app.DATA_DIR, logEvent: app.logEvent });
if (app.auth.configured) app.setupCode.clear(); else app.setupCode.ensure();
// Premier compte ou restauration au premier démarrage : 'local' (PC de la passerelle, sans code), 'code' (poste du réseau local,
// code de mise en service exigé), null (extérieur, relais, ou un compte existe déjà)
app.firstRunAccess = (ip) => (app.auth.configured ? null : ip === 'local' ? 'local' : app.isLan(ip) ? 'code' : null);
};

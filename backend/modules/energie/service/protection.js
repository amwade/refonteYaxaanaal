'use strict';
// Équipement protégé contre les arrêts (cfg.guard = { allow: [comptes] }) : un réfrigérateur, un serveur. Il marche en continu.
//  - Rien ne l'éteint tout seul : scénario, scène, planning, arrêt quotidien, minuterie, délestage, console centrale, arrêt groupé.
//  - À la main : seulement un compte autorisé pour cet équipement (administrateur compris) et après confirmation.
//  - Posée d'office quand il est associé au repère d'un réfrigérateur (jumeaux numériques) ; seul un administrateur la retire.
const httpError = (status, message, reason) => Object.assign(new Error(message), { status, ...(reason && { extra: { reason } }) });
const isGuarded = (cfg) => Boolean(cfg?.guard);

exports.isGuarded = isGuarded;
exports.fonctions = (app) => {
  app.isGuarded = (dev) => isGuarded(dev.cfg);
  // Arrêt demandé par la plateforme elle-même : dernier barrage, commun à tous les moteurs
  app.refuseAutoOff = (dev) => { if (isGuarded(dev.cfg)) throw httpError(409, `${dev.cfg.name} est protégé contre les arrêts automatiques`); };
  app.mayCut = (dev, sess) => Boolean(sess && !sess.support && dev.cfg.guard?.allow.includes(sess.username));
  // Arrêt demandé à la main. null si la commande peut partir, sinon { status, body }.
  app.checkGuard = function checkGuard(dev, sess, confirm) {
    if (!isGuarded(dev.cfg)) return null;
    if (!app.mayCut(dev, sess)) return { status: 403, body: { error: `${dev.cfg.name} est protégé contre les arrêts : votre compte n'est pas autorisé à l'éteindre. Demandez à un administrateur`, reason: 'guard' } };
    return confirm === true ? null : { status: 409, body: { error: `${dev.cfg.name} est protégé contre les arrêts : confirmez l'arrêt`, reason: 'confirm' } };
  };
  // Réglage qui l'éteindrait plus tard, ou qui le laisserait éteint au retour du courant : à retirer avant de protéger
  app.guardConflict = function guardConflict(dev) {
    if (dev.cfg.restartAfterCut) return `${dev.cfg.name} attend la plateforme pour redémarrer après une coupure de courant : retirez le redémarrage échelonné de sa fiche, puis recommencez`;
    if (dev.timerByPlatform?.until > Date.now() && dev.status?.output) return `Une minuterie va éteindre ${dev.cfg.name} : annulez-la, puis recommencez`;
    return null;
  };
  const keep = (dev) => { const i = app.config.devices.findIndex((d) => d.id === dev.cfg.id); if (i >= 0) app.config.devices[i] = dev.cfg; app.saveConfig(); };
  app.guardDevice = function guardDevice(dev, actor, allow = null) {
    const why = !isGuarded(dev.cfg) && app.guardConflict(dev);
    if (why) throw httpError(409, why);
    if (allow === null && isGuarded(dev.cfg)) return; // déjà protégé : ses comptes autorisés ne changent pas
    const known = new Set(app.auth.accounts.filter((a) => !a.support).map((a) => a.username));
    allow ??= [];
    if (!Array.isArray(allow) || allow.some((u) => !known.has(u))) throw httpError(400, 'Compte inconnu');
    const next = [...new Set(allow)].sort(), was = dev.cfg.guard;
    if (was && JSON.stringify(was.allow) === JSON.stringify(next)) return;
    dev.cfg.guard = { allow: next };
    keep(dev);
    app.logEvent(dev.cfg.id, 'settings', was ? `${dev.cfg.name} : comptes autorisés à l'éteindre modifiés` : `${dev.cfg.name} protégé contre les arrêts`, next.length ? `arrêt permis à ${next.join(', ')}` : 'aucun compte autorisé à l’éteindre', actor);
    // Arrêts déjà copiés dans le module : retirés, sinon il s'éteindrait seul
    if (dev.cfg.moduleJobs?.length) setImmediate(() => app.moduleOffs.kick(dev, actor));
  };
  app.unguardDevice = function unguardDevice(dev, actor) {
    if (!isGuarded(dev.cfg)) return;
    delete dev.cfg.guard; keep(dev);
    app.logEvent(dev.cfg.id, 'settings', `${dev.cfg.name} : protection contre les arrêts retirée`, '', actor);
  };
  // Compte supprimé : son nom ne doit pas rouvrir l'arrêt à un futur compte du même nom
  app.forgetGuardAccount = function forgetGuardAccount(username) {
    const hit = [...app.devices.values()].filter((d) => d.cfg.guard?.allow.includes(username));
    for (const d of hit) { d.cfg.guard = { allow: d.cfg.guard.allow.filter((u) => u !== username) }; keep(d); }
  };
};

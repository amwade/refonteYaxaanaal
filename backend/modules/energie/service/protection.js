'use strict';
// Équipement protégé contre les arrêts (cfg.guard = { allow: [comptes], idleMin }) : un réfrigérateur, un serveur. Il marche en continu.
//  - Rien ne l'éteint tout seul : scénario, scène, planning, arrêt quotidien, minuterie, délestage, console centrale, arrêt groupé.
//  - À la main : seulement un compte autorisé pour cet équipement (administrateur compris) et après confirmation.
//  - Posée d'office quand il est associé au repère d'un réfrigérateur (jumeaux numériques) ; seul un administrateur la retire.
//  - Surveillé : alerte critique s'il est éteint, injoignable (liste.js) ou allumé sans consommer depuis idleMin minutes (0 : jamais).
const httpError = (status, message, reason) => Object.assign(new Error(message), { status, ...(reason && { extra: { reason } }) });
const isGuarded = (cfg) => Boolean(cfg?.guard);
const IDLE_MIN = 120;          // un réfrigérateur s'arrête de lui-même entre deux cycles : bien plus long que cette pause
const HAND_MS = 30 * 60000;    // arrêt voulu par un compte autorisé (nettoyage, déplacement) : délai avant l'alerte
const nf = (v) => Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const duration = (min) => (min < 60 ? `${min} min` : `${nf(min / 60)} h`);
const since = (ts, now) => { const d = new Date(ts), h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date(now).toDateString() ? `depuis ${h}` : `depuis le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${h}`; };
// Début de la période sans consommation, lu dans les tranches de mesure ; null s'il consomme. Un trou dans les mesures (module
// injoignable, passerelle arrêtée) coupe la période : on ne sait pas ce qui s'y est passé.
function idleSince(buckets, thr, bucketMs) {
  let start = null;
  for (let i = buckets.length - 1; i >= 0; i--) {
    const b = buckets[i];
    if (b.maxPower >= thr || (start !== null && start - b.ts > 2 * bucketMs)) break;
    start = b.ts;
  }
  return start;
}

Object.assign(exports, { isGuarded, idleSince, IDLE_MIN });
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
  app.guardDevice = function guardDevice(dev, actor, allow = null, idleMin = null) {
    const why = !isGuarded(dev.cfg) && app.guardConflict(dev);
    if (why) throw httpError(409, why);
    if (allow === null && idleMin === null && isGuarded(dev.cfg)) return; // déjà protégé : ses réglages ne changent pas
    const known = new Set(app.auth.accounts.filter((a) => !a.support).map((a) => a.username));
    const was = dev.cfg.guard;
    allow ??= was?.allow || [];
    idleMin ??= was?.idleMin ?? IDLE_MIN;
    if (!Number.isInteger(idleMin) || (idleMin !== 0 && (idleMin < 15 || idleMin > 1440))) throw httpError(400, 'Délai invalide : 0 (jamais), ou de 15 à 1440 minutes');
    if (!Array.isArray(allow) || allow.some((u) => !known.has(u))) throw httpError(400, 'Compte inconnu');
    const next = [...new Set(allow)].sort();
    if (was && JSON.stringify(was.allow) === JSON.stringify(next) && (was.idleMin ?? IDLE_MIN) === idleMin) return;
    dev.cfg.guard = { allow: next, idleMin };
    keep(dev);
    app.logEvent(dev.cfg.id, 'settings', was ? `${dev.cfg.name} : réglage de la protection contre les arrêts modifié` : `${dev.cfg.name} protégé contre les arrêts`,
      `${next.length ? `arrêt permis à ${next.join(', ')}` : 'aucun compte autorisé à l’éteindre'}, ${idleMin ? `alerte après ${duration(idleMin)} sans consommation` : 'pas d’alerte sans consommation'}`, actor);
    // Arrêts déjà copiés dans le module : retirés, sinon il s'éteindrait seul
    if (dev.cfg.moduleJobs?.length) setImmediate(() => app.moduleOffs.kick(dev, actor));
  };
  app.unguardDevice = function unguardDevice(dev, actor) {
    if (!isGuarded(dev.cfg)) return;
    delete dev.cfg.guard; keep(dev);
    app.notifier?.forget((k) => k.startsWith(`${dev.cfg.id}|`) && /(éteint|ne consomme plus)$/.test(k)); // plus surveillé : pas de faux « Rétabli »
    app.logEvent(dev.cfg.id, 'settings', `${dev.cfg.name} : protection contre les arrêts retirée`, '', actor);
  };
  // Alerte en cours d'un équipement protégé et joignable, sans nom de personne ; null si tout va bien
  app.guardAlert = function guardAlert(dev, now = Date.now()) {
    const { cfg, status: s } = dev;
    if (!isGuarded(cfg) || !dev.online || !s?.relay) return null;
    const alert = (state, text, action = null) => ({ level: 'critical', deviceId: cfg.id, title: `${cfg.name} ${state}`, text, action });
    if (!s.output) {
      const e = app.lastSwitch(cfg.id, false), at = e?.ts ?? dev.stateSince; // inconnue : éteint pendant que la passerelle était arrêtée
      if (e?.by && now - e.ts < HAND_MS) return null;
      return alert('éteint', `Équipement protégé, éteint ${at ? since(at, now) : 'depuis une heure inconnue'}${e?.detail ? ` (${e.detail})` : ''}. Rallumez-le ou vérifiez sur place.`, 'on');
    }
    const thr = cfg.onThresholdW ?? 3, wait = (cfg.guard.idleMin ?? IDLE_MIN) * 60000;
    if (!wait || s.apower >= thr) return null;
    const from = idleSince(app.store.history(cfg.id, now - 7 * 86400000), thr, app.store.bucketMs);
    if (from === null) return null;
    const start = Math.max(from, dev.stateSince ?? dev.seenSince ?? now); // rallumé depuis : le temps passé éteint ne compte pas
    if (now - start < wait) return null;
    return alert('ne consomme plus', `Équipement protégé, allumé mais sous ${nf(thr)} W ${since(start, now)}. Vérifiez sur place : prise, disjoncteur ou panne.`);
  };
  // Compte supprimé : son nom ne doit pas rouvrir l'arrêt à un futur compte du même nom
  app.forgetGuardAccount = function forgetGuardAccount(username) {
    const hit = [...app.devices.values()].filter((d) => d.cfg.guard?.allow.includes(username));
    for (const d of hit) { d.cfg.guard = { ...d.cfg.guard, allow: d.cfg.guard.allow.filter((u) => u !== username) }; keep(d); }
  };
};

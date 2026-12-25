// Équipement protégé contre les arrêts : rien ne l'éteint tout seul (planning, minuterie, scène, scénario, délestage) ; à la main, seulement un compte
// autorisé, après confirmation ; réglage réservé à l'administrateur. Équipements simulés du banc.
import { COMPTES, attendre, call, check, fin, login, sansSecret } from './outils.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator'), nom = (role) => COMPTES.find((c) => c.role === role).username;
const id = 'clim-salle-1', etat = async () => (await call(A, 'GET', `/devices/${id}`)).body, sw = (c, b) => call(c, 'POST', `/devices/${id}/switch`, b), garde = (c, b) => call(c, 'POST', `/devices/${id}/guard`, b);
await garde(A, { on: false }); await sw(A, { on: true });
let scene = null;
try {
  check('avant : non protégé', (await etat()).guarded === false && (await call(O, 'GET', `/devices/${id}/guard`)).body.mine === true);
  check('réglage : 401 sans session, 403 pour le gestionnaire et l’opérateur', (await garde(null, { on: true })).status === 401 && (await garde(G, { on: true })).status === 403 && (await garde(O, { on: true })).status === 403 && (await etat()).guarded === false);
  check('réglage : valeurs vérifiées', (await garde(A, {})).status === 400 && (await garde(A, { on: true, allow: ['personne'] })).status === 400 && (await garde(A, { on: true, allow: 'gest' })).status === 400);
  await call(A, 'POST', `/devices/${id}/timer`, { minutes: 60 });
  check('minuterie en cours : à annuler avant de protéger', (await garde(A, { on: true })).status === 409);
  await call(A, 'POST', `/devices/${id}/timer`, { minutes: 0 });
  await call(G, 'POST', `/devices/${id}/planning`, { planning: { mode: 'site', offAfter: 0, on: true, onBefore: 0 } });
  let r = await garde(A, { on: true });
  check('protégé par l’administrateur', r.status === 200 && r.body.on && r.body.mine === false && r.body.allow.length === 0 && r.body.accounts.some((a) => a.username === nom('manager')), r.text);
  r = await etat();
  check('fiche : protégé, sans la liste des comptes ; jamais « hors horaires »', r.guarded === true && r.guard === undefined && r.offHoursNow === false);
  check('planning déjà en place : ses arrêts ne partent plus, ses allumages restent', r.nextAction === null || r.nextAction.on === true, r.nextAction);
  check('liste des comptes : administrateur seulement', !('allow' in (await call(G, 'GET', `/devices/${id}/guard`)).body) && (await call(G, 'GET', `/devices/${id}/guard`)).body.mine === false);
  check('supervision : l’état protégé se voit, rien de plus', (await call(null, 'GET', '/devices?vue=supervision')).body.find((d) => d.id === id).guarded === true);
  for (const [qui, c] of [['administrateur', A], ['gestionnaire', G], ['opérateur', O]]) check(`${qui} non autorisé : arrêt refusé même confirmé`, await sw(c, { on: false, confirm: true }).then((x) => x.status === 403 && x.body.reason === 'guard'));
  check('commande sans sens (bascule) : refusée aussi', (await sw(A, {})).status === 403 && (await etat()).status.output === true);
  await garde(A, { on: true, allow: [nom('manager')] });
  check('compte autorisé : confirmation demandée', await sw(G, { on: false }).then((x) => x.status === 409 && x.body.reason === 'confirm') && await sw(G, { on: false, confirm: 'oui' }).then((x) => x.status === 409) && (await etat()).status.output === true);
  r = await sw(G, { on: false, confirm: true });
  check('compte autorisé et confirmation : éteint, puis rallumé sans confirmation', r.status === 200 && r.body.status.output === false && (await sw(O, { on: true })).body.status.output === true, r.text.slice(0, 200));
  // Alertes de l'équipement protégé : arrêt à la main, puis arrêt par l'interrupteur du mur (simulateur)
  const alertes = async (c = A) => (await call(c, 'GET', '/alerts')).body.filter((x) => x.deviceId === id && /éteint$/.test(x.title));
  await sw(G, { on: false, confirm: true });
  check('éteint à la main par un compte autorisé : pas d’alerte avant 30 min', (await etat()).status.output === false && (await alertes()).length === 0);
  await sw(O, { on: true });
  const mur = `http://${(await call(A, 'GET', `/devices/${id}`)).body.host}/sim/mural?on=0`;
  await fetch(mur); let al = []; for (let i = 0; i < 40 && !al.length; i++) { await attendre(500); al = await alertes(O); }
  check('éteint par l’interrupteur du mur : alerte critique, avec la cause et l’action « Rallumer »', al.length === 1 && al[0].level === 'critical' && al[0].action === 'on' && /interrupteur mural/.test(al[0].text), al);
  check('alertes : session exigée', (await call(null, 'GET', '/alerts')).status === 401);
  await sw(O, { on: true }); check('rallumé : alerte levée', (await alertes()).length === 0);
  const lire = async (c) => (await call(c, 'GET', `/devices/${id}/guard`)).body;
  check('délai sans consommation : 2 h d’office, administrateur seulement', (await lire(A)).idleMin === 120 && !('idleMin' in (await lire(G))));
  check('délai : enregistré sans toucher aux comptes, 0 accepté, valeurs refusées', (await garde(A, { on: true, idleMin: 60 })).body.idleMin === 60 && (await lire(A)).allow.join() === nom('manager') && (await garde(A, { on: true, idleMin: 0 })).body.idleMin === 0
    && (await Promise.all([5, 2000, '60', 30.5].map((v) => garde(A, { on: true, idleMin: v })))).every((x) => x.status === 400) && (await lire(A)).idleMin === 0);
  check('minuterie, planning, arrêt quotidien, délestage, redémarrage échelonné : refusés', (await Promise.all([['timer', { minutes: 5 }], ['planning', { planning: { mode: 'site', offAfter: 0, on: false, onBefore: 0 } }], ['settings', { autoOffAt: '18:30' }], ['settings', { shed: { priority: 1 } }], ['settings', { restartAfterCut: true }]].map(([x, b]) => call(A, 'POST', `/devices/${id}/${x}`, b)))).every((x) => x.status === 409 && /protégé/.test(x.body.error)));
  check('supprimer le planning reste possible', (await call(G, 'POST', `/devices/${id}/planning`, { planning: null })).status === 200);

  // Scénario et scène qui visent tous les climatiseurs
  r = await call(A, 'POST', '/scenarios', { name: 'Essai protection', enabled: true, when: { kind: 'offhours-on', minutes: 30 }, then: { switch: 'off', types: ['ac'], devices: [id], cameras: [] } });
  scene = r.body?.id || (await call(A, 'GET', '/scenarios')).body.scenarios?.find((x) => x.name === 'Essai protection')?.id;
  r = await call(A, 'POST', `/scenarios/${scene}/run`, {});
  check('scénario : laissé en marche, dit, sans échec ni nouvel essai', r.status === 200 && r.body.result?.ok === true && /protégé, laissé en marche/.test(r.body.result.result) && (await etat()).status.output === true, r.text.slice(0, 300));
  const avant = (await call(A, 'GET', '/scenes')).body?.scenes?.find((x) => x.id === 'away');
  await call(A, 'POST', '/scenes/away', { on: { types: [], devices: [] }, off: { types: ['ac'], devices: [] }, arm: null });
  r = await call(A, 'POST', '/scenes/away/run', {});
  check('scène « tout éteindre » : laissé en marche et signalé', r.status === 200 && r.body.skipped?.some((x) => x.id === id && /protégé/.test(x.reason)) && (await etat()).status.output === true, r.text.slice(0, 300));
  await call(A, 'POST', '/scenes/away', avant?.configured ? { on: avant.on, off: avant.off, arm: avant.arm } : { on: { types: [], devices: [] }, off: { types: [], devices: [] }, arm: null });

  // Compte supprimé puis recréé sous le même nom
  const neuf = { username: `garde.${Math.random().toString(36).slice(2, 7)}`, name: 'Compte gardien', password: 'Banc-garde-1234-A' };
  await call(A, 'POST', '/auth/accounts', { ...neuf, role: 'operator' });
  await garde(A, { on: true, allow: [neuf.username] }); await call(A, 'DELETE', `/auth/accounts/${neuf.username}`);
  check('compte supprimé : son autorisation part avec lui', (await call(A, 'GET', `/devices/${id}/guard`)).body.allow.length === 0);
  const ev = (await call(A, 'GET', '/events?limit=100')).body.filter((e) => e.deviceId === id && /protégé|arrêts|éteindre/.test(e.text));
  check('journal : protection posée et modifiée, avec l’auteur', ev.length >= 2 && ev.every((e) => e.by), ev);
  check('rien de secret dans les réponses', sansSecret(await call(A, 'GET', `/devices/${id}/guard`)));
} finally {
  if (scene) await call(A, 'DELETE', `/scenarios/${scene}`);
  await call(A, 'POST', `/devices/${id}/planning`, { planning: null });
  await garde(A, { on: false }); await attendre(200);
}
check('protection retirée : arrêt libre de nouveau', (await sw(O, { on: false })).status === 200 && (await sw(O, { on: true })).status === 200);
fin();

// Plusieurs sites, sans réseau (README § 19 ; reconstruit d'après l'essai du 9 déc. 2026) : lib/sites.js (console) et
// lib/rattachement.js (site), valeurs de test uniquement. Clé de rattachement (lecture, refus), état reçu nettoyé (adresses IP,
// types, champs inconnus), invitation, jeton, alertes relayées avec le nom du site, injoignable après 3 min, bilan du mois,
// commande remise à l'attente longue, retrait, 5 clés fausses → 423, refus côté site.
// Gardiens de corrections passées : forgetSite (site retiré ou détaché : ses alertes sont oubliées, aucun faux « Rétabli »,
// par SiteConsole.forget → Notifier.forgetSite) ; scrub de la console aligné sur celui de l'envoi des alertes.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { SiteConsole, makeInviteKey, parseInviteKey, cleanReport } = require('../../modules/sites/service/console.js');
const { CentralLink } = require('../../modules/sites/service/rattachement.js');
const { Notifier, scrub: scrubEnvoi } = require('../../modules/alertes/service/notifications.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`); };

const dir = mkdtempSync(join(tmpdir(), 'yax-sites-'));
const logs = [];
const FP = 'F'.repeat(43), URL_CONSOLE = 'https://10.0.0.5:3443';
const mk = (file = 'sites.json', extra = {}) => new SiteConsole({ config: {}, save: () => {}, file: join(dir, file), logEvent: (...a) => logs.push(a),
  caFingerprint: () => FP, consoleName: () => 'Siège', httpsReady: () => true, defaultUrl: () => URL_CONSOLE, ...extra });
const fakeReq = (t) => ({ headers: { authorization: `Bearer ${t}` } });
const rattacher = (c, name) => {
  const code = parseInviteKey(c.invite({ name }, { name: 'Admin', actor: 'Admin · PC' }).key).code;
  const en = c.enroll({ code, siteName: `${name} sur place` }, `poste-${name}`);
  return { en, s: c.find(en.siteId) };
};

try {
  // ---------- Clé de rattachement ----------
  const k = makeInviteKey({ url: URL_CONSOLE, code: 'a'.repeat(22), fp: FP, name: 'Siège' });
  const p = parseInviteKey(`  ${k.slice(0, 30)}\n${k.slice(30)}  `);
  check('clé lue malgré espaces et retours à la ligne', p.url === URL_CONSOLE && p.code === 'a'.repeat(22) && p.fp === FP, p);
  for (const [n, bad] of [['adresse http', makeInviteKey({ url: 'http://10.0.0.5:3000', code: 'a'.repeat(22), fp: null })],
    ['chemin après le port', makeInviteKey({ url: 'https://x:1/admin', code: 'a'.repeat(22), fp: null })],
    ['code court', makeInviteKey({ url: 'https://x:1', code: 'abc', fp: null })],
    ['empreinte illisible', makeInviteKey({ url: 'https://x:1', code: 'a'.repeat(22), fp: 'xyz' })]]) {
    let e = null; try { parseInviteKey(bad); } catch (x) { e = x; }
    check(`clé refusée (400) : ${n}`, e?.status === 400, e?.message);
  }

  // ---------- État reçu d'un site : tout est relu et borné ----------
  const r = cleanReport({ v: 1, name: 'Lycée 192.168.1.20', devices: [{ id: 'a', name: 'Clim 10.0.0.9:80', online: 'oui', on: true, relay: true, powerW: '12' }],
    alerts: [{ level: 'boom', title: 'X injoignable', text: 'Pas de réponse de 10.10.130.4', module: 'nucléaire' }],
    months: { '2026-12': { wh: 10 }, 'pas-un-mois': { wh: 1 } }, siteUrl: 'javascript:alert(1)', extra: { secret: 1 }, power: { state: 'boom' } });
  check('état : adresses IP retirées', !/\d+\.\d+\.\d+\.\d+/.test(JSON.stringify(r)), JSON.stringify(r).slice(0, 200));
  check('état : types imposés (booléens, nombres, niveau, module, courant)', r.devices[0].online === false && r.devices[0].powerW === null && r.alerts[0].level === 'info' && r.alerts[0].module === '' && r.power.state === 'normal', r);
  check('état : champs inconnus et adresse non http ignorés', !('extra' in r) && r.siteUrl === null && Object.keys(r.months).join() === '2026-12', r);
  {
  const p = cleanReport({ v: 1, parts: [{ id: 'a', name: 'Annexe 10.0.0.9', devices: '3', running: 2, alerts: 1, todayWh: 1500, extra: 'x', token: 'secret' }, { id: 5 }, null] }).parts;
  check('rapport : détail par site relu, borné, sans champ inconnu', p.length === 1 && p[0].devices === null && p[0].running === 2 && p[0].todayWh === 1500 && !('token' in p[0]) && !('extra' in p[0]), p);
  check('rapport : sans détail, liste vide', cleanReport({ v: 1 }).parts.length === 0);
}
let e = null; try { cleanReport({ v: 2 }); } catch (x) { e = x; }
  check('état : version inconnue refusée (400)', e?.status === 400, e?.message);
  // correction passée : la console retirait les adresses autrement que l'envoi des alertes (« … » au lieu du texte commun)
  const textes = ['127.0.0.1:8082 : connexion refusée', 'module 10.0.0.4 muet', 'Pas de réponse de 192.168.1.20:80'];
  const nettoyes = cleanReport({ v: 1, alerts: textes.map((t) => ({ title: 'X', text: t })) }).alerts.map((a) => a.text);
  check('état : adresses retirées comme dans les messages envoyés (scrub commun)', nettoyes.join('|') === textes.map(scrubEnvoi).join('|') && nettoyes[0] === 'connexion refusée', nettoyes);

  // ---------- Console : invitation, rattachement, alertes, injoignable ----------
  const c = mk();
  const inv = c.invite({ name: 'Lycée' }, { name: 'Admin', actor: 'Admin · PC' });
  const code = parseInviteKey(inv.key).code;
  check('invitation : adresse par défaut et empreinte de l\'autorité dans la clé', parseInviteKey(inv.key).url === URL_CONSOLE && parseInviteKey(inv.key).fp === FP);
  check('invitation : le code n\'est pas gardé en clair', !readFileSync(join(dir, 'sites.json'), 'utf8').includes(code));
  const en = c.enroll({ code, siteName: 'Lycée sur place' }, 'poste-1');
  const s = c.find(en.siteId);
  check('rattachement : jeton remis, site joignable, seule l\'empreinte du jeton gardée', en.token.length === 43 && c.state(s) === 'ok' && !readFileSync(join(dir, 'sites.json'), 'utf8').includes(en.token));
  check('jeton reconnu ; jeton faux ou absent refusé', c.bySiteToken(fakeReq(en.token)) === s && c.bySiteToken(fakeReq('Z'.repeat(43))) === null && c.bySiteToken({ headers: {} }) === null);
  c.report(s, { v: 1, name: 'Lycée sur place', alerts: [{ level: 'warning', title: 'Clim en marche hors horaires', text: '…', deviceId: 'clim', module: 'energie' }],
    months: { '2026-11': { wh: 5000, savedWh: 300, savedCost: 30, cuts: 2, currency: 'FCFA', complete: true } } });
  let al = c.notifyAlerts();
  check('alertes : relayées avec le nom du site, marquées « autre site »', al.length === 1 && al[0].remote && al[0].site === 'Lycée' && al[0].deviceId === `site:${s.id}:clim` && al[0].module === 'energie', al);
  const later = Date.now() + 4 * 60000;
  check('3 min sans nouvelles : injoignable', c.state(s, later) === 'down');
  al = c.notifyAlerts(later);
  check('injoignable : alerte urgente, dernières alertes du site gardées', al.length === 2 && al[0].level === 'critical' && /Lycée injoignable/.test(al[0].title) && !al[0].site && al[1].title.includes('hors horaires'), al);
  c.tick(later);
  const offline = () => logs.filter((l) => l[1] === 'offline').length;
  check('injoignable : inscrit au journal une seule fois', offline() === 1 && (c.tick(later), offline() === 1), logs);
  c.report(s, { v: 1, name: 'Lycée sur place' });
  check('retour : « de nouveau joignable » au journal', logs.some((l) => l[1] === 'online' && /de nouveau joignable/.test(l[2])), logs);
  const rows = c.monthRows('2026-11');
  check('bilan : chiffres du mois gardés par la console', rows.length === 1 && rows[0].month.savedCost === 30 && rows[0].name === 'Lycée', rows);

  // ---------- Commande : refusée sans permission du site, puis remise tout de suite à l'attente longue ----------
  e = null; try { await c.command(s.id, { deviceId: 'clim', on: false }, 'Awa'); } catch (x) { e = x; }
  check('commande refusée sans permission du site (409)', e?.status === 409, e?.message);
  s.report.commands = true; s.report.devices = [{ id: 'clim', name: 'Clim', relay: true }];
  const t0 = Date.now();
  const attente = c.wait(s, { on() {} });
  const cmdP = c.command(s.id, { deviceId: 'clim', on: false }, 'Awa');
  const got = await attente;
  check('commande remise tout de suite à l\'attente longue', got.commands.length === 1 && got.commands[0].on === false && Date.now() - t0 < 200, got);
  c.result(s, { id: got.commands[0].id, ok: true, device: { id: 'clim', on: false, online: true, powerW: 0 } });
  const done = await cmdP;
  check('résultat rendu au demandeur', done.ok && done.device.on === false, done);

  // ---------- Retrait : le jeton ne vaut plus rien ----------
  c.remove(s.id, { actor: 'Admin' });
  check('site retiré : jeton refusé', c.bySiteToken(fakeReq(en.token)) === null);

  // ---------- Clés fausses : blocage du poste ----------
  const c2 = mk('sites2.json');
  c2.invite({ name: 'B' }, { name: 'A', actor: 'A' });
  const st = [];
  for (let i = 0; i < 6; i++) { try { c2.enroll({ code: 'b'.repeat(22) }, 'poste-x'); } catch (x) { st.push(x.status); } }
  check('5 clés fausses puis 423', st.join() === '401,401,401,401,401,423', st.join());

  // ---------- Correction forgetSite : site retiré ou détaché, ses alertes sont oubliées sans « Rétabli » ----------
  // Chaîne réelle : SiteConsole.remove / detachBySite → forget(id) → Notifier.forgetSite(id). Notifier sans destinataire,
  // dispatch remplacé pour relever les « Rétabli » (gone) avant tout filtre.
  let notifier = null;
  const c3 = mk('sites3.json', { forget: (id) => notifier.forgetSite(id) });
  const retire = rattacher(c3, 'Retiré'), detache = rattacher(c3, 'Détaché'), temoin = rattacher(c3, 'Témoin');
  for (const x of [retire, detache, temoin]) c3.report(x.s, { v: 1, name: x.s.siteName, alerts: [{ level: 'warning', title: 'Température haute', text: '', deviceId: 'sonde', module: 'energie' }] });
  const locale = { level: 'warning', deviceId: 'lampe', title: 'Lampe en marche hors horaires', text: '' };
  notifier = new Notifier({ config: { notifications: { enabled: true, recipients: [] } }, save: () => {}, logEvent: () => {}, getAlerts: () => [...c3.notifyAlerts(), locale],
    moduleOf: () => 'energie', stateFile: join(dir, 'notifications.json'), siteName: () => 'Siège' });
  const retablis = [];
  notifier.dispatch = (fresh, gone) => retablis.push(...gone.map((x) => x.key));
  const envoyees = (id) => [...notifier.sent.keys()].filter((k) => k.startsWith(`site:${id}:`)).length;
  let t = Date.now() + 10 * 60000;
  notifier.tick(t); notifier.tick(t += 6 * 60000);
  check('alertes des trois sites et alerte locale marquées envoyées', envoyees(retire.s.id) === 1 && envoyees(detache.s.id) === 1 && envoyees(temoin.s.id) === 1 && notifier.sent.has('lampe|Lampe en marche hors horaires'), [...notifier.sent.keys()]);
  c3.remove(retire.s.id, { actor: 'Admin' });
  check('site retiré : ses alertes oubliées (actives et envoyées)', envoyees(retire.s.id) === 0 && ![...notifier.active.keys()].some((k) => k.startsWith(`site:${retire.s.id}:`)), [...notifier.active.keys()]);
  notifier.tick(t += 60000); notifier.tick(t += 2 * 60000);
  check('site retiré : aucun « Rétabli » envoyé, autres alertes gardées', !retablis.some((k) => k.startsWith(`site:${retire.s.id}:`)) && envoyees(detache.s.id) === 1 && notifier.sent.has('lampe|Lampe en marche hors horaires'), retablis);
  c3.detachBySite(detache.s);
  notifier.tick(t += 60000); notifier.tick(t += 2 * 60000);
  check('site détaché par lui-même : aucun « Rétabli » envoyé, alerte locale gardée', !retablis.some((k) => k.startsWith(`site:${detache.s.id}:`)) && envoyees(detache.s.id) === 0 && notifier.sent.has('lampe|Lampe en marche hors horaires'), retablis);
  // témoin : une alerte vraiment résolue sur un site encore rattaché donne bien un « Rétabli » (le contrôle ci-dessus le verrait)
  c3.report(temoin.s, { v: 1, name: temoin.s.siteName, alerts: [] });
  notifier.tick(t += 60000); notifier.tick(t += 2 * 60000);
  check('témoin : alerte résolue sur un site rattaché → « Rétabli »', retablis.filter((k) => k.startsWith(`site:${temoin.s.id}:`)).length === 1, retablis);

  // ---------- Côté site : commande refusée tant que non permise, alerte « retiré » ----------
  const cfg = { central: { url: URL_CONSOLE, token: 'T'.repeat(43), consoleName: 'Siège', linkedAt: Date.now(), commands: false } };
  let ran = 0; const sent = [];
  const L = new CentralLink({ config: cfg, save: () => {}, logEvent: () => {}, buildReport: () => ({ v: 1 }), runCommand: async () => { ran++; return {}; }, isConsole: () => false, siteName: () => 'Lycée', version: 'essai' });
  L.call = async (o) => { sent.push(o); return { status: 200, body: {} }; };
  await L.execute({ id: 'c1', kind: 'switch', deviceId: 'clim', on: true, by: 'Awa' });
  check('site : commande refusée sans permission (rien exécuté)', ran === 0 && sent[0]?.body.ok === false && /n'accepte pas/.test(sent[0].body.error), sent[0]);
  cfg.central.commands = true;
  await L.execute({ id: 'c2', kind: 'reboot', deviceId: 'x' });
  check('site : commande inconnue refusée', ran === 0 && sent[1]?.body.ok === false, sent[1]);
  await L.execute({ id: 'c3', kind: 'switch', deviceId: 'clim', on: true, by: 'Awa' });
  check('site : commande permise exécutée', ran === 1 && sent[2]?.body.ok === true, sent[2]);
  L.revoke();
  check('site retiré par la console : alerte, plus aucun envoi', L.alerts()[0]?.title.includes('retiré') && (await L.push(), sent.length === 3), L.alerts());
} catch (err) {
  check('essai mené jusqu\'au bout', false, err.stack);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

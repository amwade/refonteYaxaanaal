// Contrat de l'API : pour chaque vue (sans session, supervision, opérateur, gestionnaire, administrateur), code de réponse et
// liste des champs de chaque lecture, puis refus des écritures. La référence vient de la version d'avant la refonte : la
// nouvelle version doit répondre pareil. Réécrire la référence seulement pour un changement voulu : CONTRAT_ECRIRE=1.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { attendre, call, check, login, fin } from './outils.mjs';

const REF = new URL('../contrat/reference.json', import.meta.url);
// Champs ajoutés aux équipements : réglage continu d'un variateur ou d'un volet (control, level, cover)
const AJOUTS_COMMANDE = /^(\[\])?\.(control|level|cover)($|\.)/;
const roles = { admin: await login('admin'), manager: await login('manager'), operator: await login('operator') };
const vues = { anonyme: [null], exterieur: [null, { exterieur: true }], supervision: [roles.admin, {}, 'vue=supervision'], operator: [roles.operator], manager: [roles.manager], admin: [roles.admin] };
await attendre(12000); // premiers relevés des simulateurs
const appareil = (await call(roles.admin, 'GET', '/devices')).body?.[0]?.id;

const lectures = ['/config', '/auth/me', '/auth/accounts', '/devices', '/devices/:id', '/devices/:id/history?hours=24', '/sensors', '/cameras', '/alarms',
  '/access', '/access/events', '/access/users', '/calendar', '/calendar/suggest?year=2027', '/local-sites', '/alerts', '/events', '/video', '/https', '/backup',
  '/sites', '/notifications', '/scenarios', '/power', '/energy/today', '/savings/summary', '/savings', '/export/info'];

// Champs présents, sans les valeurs. Les éléments d'une liste sont réunis.
function champs(v, chemin = '', out = new Set()) {
  if (Array.isArray(v)) { out.add(`${chemin}[]`); v.forEach((x) => champs(x, `${chemin}[]`, out)); }
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
    // clés qui sont des données (dates, identifiants) et non des noms de champs
    const nom = /^\d{4}-\d{2}/.test(k) ? '<date>' : k;
    out.add(`${chemin}.${nom}`); champs(x, `${chemin}.${nom}`, out);
  }
  return out;
}

// Champs ajoutés exprès par la refonte V8 (docs/refonte/CONTRATS.md, sections 2 et 10) : déclencheur « à une heure donnée », ville
// et type d'un site, interface par défaut
const AJOUTS_V8 = /^\.(ui|sites\[\]\.(city|kind|kindLabel)|options\.kinds\.time)$/;

const obtenu = { lectures: {}, refus: {} };
for (const route of lectures) {
  for (const [vue, [cookie, opts, query]] of Object.entries(vues)) {
    const chemin = route.replace(':id', appareil) + (query ? `${route.includes('?') ? '&' : '?'}${query}` : '');
    const r = await call(cookie, 'GET', chemin, undefined, opts);
    obtenu.lectures[`${vue} GET ${route}`] = { code: r.status, champs: r.status === 200 ? [...champs(r.body)].sort() : [] };
  }
}

// Écritures : toutes refusées ici, rien n'est modifié sur le banc.
const reserveesAdmin = [['POST', '/auth/accounts'], ['DELETE', '/auth/accounts/inconnu'], ['POST', '/auth/policy'], ['POST', '/auth/support'], ['POST', '/devices'],
  ['DELETE', '/devices/inconnu'], ['POST', '/devices/discover'], ['POST', '/cameras/discover-absent'], ['POST', '/notifications'], ['POST', '/https'],
  ['POST', '/backup/key'], ['POST', '/sites/invite'], ['POST', '/local-sites'], ['POST', '/alarms'], ['POST', '/access/terminals']];
const reserveesGestion = [['POST', '/settings'], ['POST', '/calendar/holidays'], ['POST', '/scenarios'], ['POST', '/access/users'], ['POST', '/savings/report/send'],
  [`POST`, `/devices/${appareil}/planning`]];
const commandes = [['POST', `/devices/${appareil}/switch`], ['POST', `/devices/${appareil}/timer`], ['POST', '/alarms/inconnu/command'], ['POST', '/access/terminals/inconnu/open']];

const refus = async (nom, cookie, methode, chemin, opts) => {
  obtenu.refus[`${nom} ${methode} ${chemin.replace(appareil, ':id')}`] = (await call(cookie, methode, chemin, {}, opts)).status;
};
for (const [m, p] of [...reserveesAdmin, ...reserveesGestion, ...commandes]) {
  await refus('anonyme', null, m, p);
  await refus('autre origine', roles.admin, m, p, { origine: 'http://exemple.invalid' });
}
for (const [m, p] of reserveesAdmin) await refus('manager', roles.manager, m, p);
for (const [m, p] of [...reserveesAdmin, ...reserveesGestion]) await refus('operator', roles.operator, m, p);

if (process.env.CONTRAT_ECRIRE === '1') {
  writeFileSync(REF, `${JSON.stringify(obtenu, null, 1)}\n`);
  console.log(`Référence écrite : ${Object.keys(obtenu.lectures).length} lectures, ${Object.keys(obtenu.refus).length} refus`);
} else {
  check('référence présente', existsSync(REF));
  const ref = JSON.parse(readFileSync(REF, 'utf8'));
  let ecarts = 0;
  // Plages du jour : liste vide un jour fermé (dimanche sur le banc), alors que la référence a été relevée un jour ouvert
  const DU_JOUR = /(^|\.)today\.ranges\[\]\[\]$/, FERME = new Date().getDay() === 0;
  const AJOUTS = /(^|\.)(objectiveKwh$|objective($|\.)|options\.sensors($|\[|\.)|(user|accounts\[\])\.(internet|interieurs)($|\.|\[)|sites\[\]\.(clientId|address|phone|hasLogo)$|report\.parts($|\[|\.)|codeLock$|guarded$|(^|alerts)\[\]\.(key|ack|canSnooze)($|\.)|escalation($|\.))/; // champs ajoutés exprès depuis la référence : objectif du mois, capteurs des scénarios, exception d'accès depuis Internet d'un compte, habilitation aux plans des pièces, ID client, adresse, téléphone et logo d'un site, code de commande d'un équipement (codeLock), protection contre les arrêts (guarded), prise en charge et escalade des alertes
  const ecart = (nom, detail) => { ecarts += 1; check(nom, false, detail); };
  for (const [nom, a] of Object.entries(ref.lectures)) {
    const b = obtenu.lectures[nom];
    if (!b || a.code !== b.code) { ecart(nom, `code ${b?.code} au lieu de ${a.code}`); continue; }
    // Aucune alerte à cette heure (les alertes hors horaires n'existent que hors des heures ouvrées) : liste vide, rien à comparer
    const vide = (c) => { const m = c.match(/^(.*?(?:alerts)?\[\])\./); return Boolean(m) && (nom.endsWith(' GET /alerts') || m[1].endsWith('alerts[]')) && !b.champs.some((x) => x.startsWith(`${m[1]}.`)); };
    const moins = a.champs.filter((c) => !b.champs.includes(c) && !(FERME && DU_JOUR.test(c)) && !vide(c)), plus = b.champs.filter((c) => !a.champs.includes(c) && !AJOUTS.test(c) && !AJOUTS_V8.test(c) && !(/ GET \/devices(\/:id)?$/.test(nom) && AJOUTS_COMMANDE.test(c)));
    if (moins.length || plus.length) ecart(nom, `manquants [${moins.join(' ')}] ajoutés [${plus.join(' ')}]`);
  }
  for (const [nom, code] of Object.entries(ref.refus)) if (obtenu.refus[nom] !== code) ecart(nom, `code ${obtenu.refus[nom]} au lieu de ${code}`);
  check(`contrat : ${Object.keys(ref.lectures).length} lectures et ${Object.keys(ref.refus).length} refus conformes`, ecarts === 0, `${ecarts} écart(s)`);
}
fin();

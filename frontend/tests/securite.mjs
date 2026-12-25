// Sécurité : vue d'ensemble, alarme, contrôle d'accès, pointage et photo par téléphone. Chaque action (requête et corps exacts), refus
// affichés (403, 409, 423), droits par rôle, supervision sans nom, aucun code ni photo gardé dans le navigateur.
// Usage : node tests/outils/construire.mjs client supervision photo && node tests/securite.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import qr from '../../backend/modules/comptes/service/qr.js';
import { attendre, check, compte, fin, ouvrir as ouvrirEcran } from './outils/ecran.mjs';

const N = Date.now(), d0 = new Date(), JOUR = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`, MOIS = JOUR.slice(0, 7);
const heure = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
// --- Données d'essai (formes rendues par la passerelle)
const zone = (id, o = {}) => ({ id, name: `Zone ${id}`, subsystem: 1, linked: [1], status: 'online', open: false, alarm: false, tamper: false, bypassed: false, stayAway: false, detectorType: 'magneticContact', battery: 90, subsystemName: 'Bureaux', detectorLabel: "Contact d'ouverture", zoneTypeLabel: 'Instantanée', contact: true, fault: null, lowBattery: false, ...o });
const partie = (id, name, o = {}) => ({ id, name, arming: 'disarm', label: 'désarmée', alarm: false, ...o });
const centrale = (o = {}) => ({ id: 'c1', name: 'Alarme A', room: '', site: 'principal', brand: 'hikvision', manufacturer: 'Hikvision', model: 'DS-PWA96', serial: 'Q1', firmware: 'V1.2', host: '10.0.0.30', port: 80, username: 'admin', webUrl: 'http://10.0.0.30', online: true, lastSeen: N, lastError: null, pausedUntil: null, controlsLockedUntil: null,
  subsystems: [partie(1, 'Bureaux'), partie(2, 'Entrepôt')], zones: [zone(1), zone(2, { open: true }), zone(3, { subsystem: 2, linked: [2], subsystemName: 'Entrepôt', bypassed: true })], devices: [{ kind: 'siren', name: 'Sirène', battery: 100, fault: null, tamper: false, lowBattery: false }], outputs: [{ id: 1, name: 'Gâche', on: false, fault: false }], ...o });
const alarmeReduite = ({ username, webUrl, host, port, serial, firmware, model, manufacturer, ...a }) => a;
const terminal = (o = {}) => ({ id: 't1', name: 'Entrée', location: 'Hall', site: 'principal', brand: 'hikvision', brandLabel: 'Hikvision', model: 'DS-K1T', serial: 'S1', firmware: 'V3', host: '10.0.0.40', port: 80, doors: 1, capabilities: { face: true, finger: true, card: true, pin: true, captureFace: true, captureFinger: true, importUsers: true }, online: true, lastError: null, pausedUntil: null, webUrl: 'http://10.0.0.40',
  sync: { onTerminal: 2, pending: 0, errorCount: 0, errors: [] }, newAddress: null, lastEvent: null, holdOpen: [], canHold: true, ...o });
const terminalReduit = ({ host, port, serial, firmware, model, webUrl, sync, capabilities, lastEvent, brandLabel, brand, ...t }) => t;
const acces = (terminals, o = {}) => ({ terminals, detected: [], adms: { hosts: ['10.0.0.2'], port: 3000 }, counts: { users: 2, active: 2, face: 1, finger: 1, today: 12, refusedToday: 3 }, ...o });
const NOM = 'Personne Secrète', MATRICULE = '7741', BADGE = '998877', SERVICE = 'Service Confidentiel', AUTEUR = 'Auteur Caché';
const passage = (o = {}) => ({ ts: N - 60000, terminal: 't1', terminalName: 'Entrée', door: 1, kind: 'access', granted: true, method: 'card', methodLabel: 'Badge', name: NOM, userId: MATRICULE, department: SERVICE, card: BADGE, ...o });
const PASSAGES = [passage(), passage({ granted: false, name: null, userId: null, department: null, reason: 'badge inconnu', ts: N - 120000 }), passage({ kind: 'remote', by: AUTEUR, name: null, userId: null, department: null, card: null, methodLabel: null, ts: N - 180000 })];
const passageReduit = ({ name, userId, department, card, by, reason, ...e }) => e;
const personne = (o = {}) => ({ id: MATRICULE, name: NOM, department: SERVICE, card: BADGE, hasPin: true, validFrom: null, validTo: '2027-06-30', doors: 'all', status: 'active', state: 'actif', source: 'plateforme', createdAt: N, face: { at: N, source: 'photo importée' }, fingers: [{ finger: 1, brandLabel: 'Hikvision', at: N, source: 'Entrée' }], terminals: [{ id: 't1', state: 'ok' }], ...o });
const AUTRE = personne({ id: '2', name: 'Autre Personne', department: 'Technique', card: '', hasPin: false, validTo: null, face: null, fingers: [], state: 'suspendu', status: 'suspended', terminals: [{ id: 't1', state: 'none' }] });
const ligne = (o = {}) => ({ id: MATRICULE, name: NOM, department: SERVICE, date: JOUR, state: 'late', stateLabel: 'En retard', arrival: '08:20', departure: null, minutes: 0, late: 20, early: 0, missingOut: false, expected: '07:30–18:30', reason: null, reasonLabel: null, note: '', corrected: false, ...o });
const presences = (rows = [ligne()], o = {}) => ({ date: JOUR, holiday: '', rows, totals: { present: 4, late: 2, absent: 3, excused: 1, expected: 0 }, ...o });
const mois = { month: MOIS, people: [{ id: MATRICULE, name: NOM, department: SERVICE, workDays: 20, present: 18, absent: 1, excused: 1, late: 3, lateMinutes: 45, early: 0, missingOut: 2, minutes: 9000 }], detail: [] };
const intrusions = (o = {}) => ({ events: [{ id: 'i1', ts: N, alarmId: 'c1', alarmName: 'Alarme A', subsystemName: 'Bureaux', zones: [{ id: 1, name: 'Zone 1' }], site: 'principal', sent: true, shots: [{ n: 0, camName: 'Hall', at: 0, ok: true }, { n: 1, camName: 'Hall', at: 10, ok: true }, { n: 2, camName: 'Cour', at: 0, ok: false, error: 'caméra hors ligne' }] }],
  alarms: [{ id: 'c1', name: 'Alarme A', site: 'principal', zones: [{ id: 1, name: 'Zone 1', cameras: ['k1'] }, { id: 2, name: 'Zone 2', cameras: [] }] }], cameras: ['k1', 'k2', 'k3', 'k4', 'k5'].map((id) => ({ id, name: `Caméra ${id}`, room: '' })), ...o });
const TROUVE = (items) => ({ at: N, durationMs: 1, networks: ['10.0.0.0/24'], swept: [], scanned: 0, items, ignored: 0, savedNetworks: '' });
const refus = (statut, error, plus = {}) => ({ statut, corps: { error, ...plus } });

const ouvrir = ({ alarmes = [centrale()], a = acces([terminal()]), personnes = [personne(), AUTRE], passages = PASSAGES, api = {}, ...o } = {}) => { const sup = o.app === 'supervision'; return ouvrirEcran({ ...o, api: {
  'GET /alarms': () => (sup ? alarmes.map(alarmeReduite) : alarmes), 'GET /access': () => (sup ? { terminals: a.terminals.map(terminalReduit), counts: a.counts, ...(a.restricted && { restricted: true }) } : a), 'GET /access/events': () => (sup ? passages.map(passageReduit) : passages),
  'GET /access/users': () => personnes, 'GET /access/attendance': ({ params }) => presences([ligne()], { date: params.get('date') }), 'GET /access/attendance/month': mois, 'GET /access/attendance-today': { date: JOUR, holiday: '', totals: { present: 4, late: 2, absent: 3, excused: 1, expected: 0 } },
  'GET /access/attendance/settings': { tolerance: 10, services: [] }, 'GET /intrusions': intrusions(), 'GET /boxes': [], 'POST /alarms/discover': TROUVE([]), 'POST /access/terminals/discover': TROUVE([]), ...api } }); };
// --- Gestes
const egal = (x, y) => JSON.stringify(x) === JSON.stringify(y);
const champ = (e, l) => { const x = e.$$('#modal .field label').find((y) => y.textContent.trim().startsWith(l)); if (!x) throw new Error(`Champ absent : ${l}`); return e.doc.getElementById(x.getAttribute('for')); };
const bouton = (e, t, dans = '.main') => e.$$(`${dans} button, ${dans} a.btn`).find((b) => b.textContent.replace(/\s+/g, ' ').trim() === t);
const appuyer = async (e, t, dans = '.main') => { const b = bouton(e, t, dans); if (!b) throw new Error(`Bouton absent : ${t} dans ${dans}`); e.cliquer(b); await attendre(40); };
const modal = (e) => e.texte('#modal'), ouverte = (e) => e.$('#modal').hasAttribute('open') && Boolean(e.$('#modal h2'));
const nb = (e, cle) => e.appels.filter((x) => x.cle === cle).length;
const faire = async (e, cle, action) => { const n = nb(e, cle); await action(); await e.jusqua(() => nb(e, cle) > n); await attendre(50); return e.appel(cle)?.corps; };
const envoyer = (e, cle) => faire(e, cle, () => e.soumettre());
const deux = async (e, t, question, dans = '.main') => { await appuyer(e, t, dans); await appuyer(e, question, dans); };
const sansCode = (e, ...codes) => { const s = JSON.stringify({ ...e.win.localStorage }) + JSON.stringify({ ...e.win.sessionStorage }) + e.doc.body.textContent; return codes.every((c) => !s.includes(c)); };
const propre = (nom, e) => { check(`${nom} : aucune erreur`, !e.erreurs.length, e.erreurs); e.fermer(); };
const NOMS = [NOM, MATRICULE, BADGE, SERVICE, AUTEUR];
let e, c;

// === Vue d'ensemble
e = await ouvrir({ page: 'security' });
check('vue d\'ensemble : titre et panneaux de la maquette', e.texte('.head h1') === 'Sécurité & contrôle d’accès' && egal(e.$$('.security-grid .panel h2').slice(0, 2).map((x) => x.textContent), ['Alarme intrusion', 'Contrôle d’accès']) && egal(e.$$('.section-head h2').map((x) => x.textContent), ['Vidéosurveillance']));
check('vue d\'ensemble : état réel de la centrale et de la porte', /Désarmée.*Protection désactivée.*3 zones de surveillance · Alarme A/.test(e.texte()) && /Verrouillé.*Entrée.*Serrure connectée · Hall/.test(e.texte()), e.texte());
await appuyer(e, 'Armer le système');
check('vue d\'ensemble : fenêtre « Armer la centrale ? »', e.texte('#modal h2') === 'Armer la centrale ?');
await appuyer(e, 'Annuler', '#modal');
await appuyer(e, 'Ouvrir la porte');
check('vue d\'ensemble : fenêtre d\'ouverture de la porte, rien envoyé', e.texte('#modal h2') === 'Ouvrir la porte Entrée ?' && !nb(e, 'POST /access/terminals/:id/open'));
propre('vue d\'ensemble', e);

e = await ouvrir({ page: 'security', alarmes: [], a: acces([]) });
check('sans centrale ni terminal : dit, ajout proposé à l\'administrateur', /Aucune centrale/.test(e.texte()) && /Aucune porte/.test(e.texte()) && bouton(e, 'Ajouter une centrale') && bouton(e, 'Ajouter un terminal') && !bouton(e, 'Armer le système') && !bouton(e, 'Ouvrir la porte'));
propre('vue d\'ensemble vide', e);
e = await ouvrir({ page: 'security', role: 'operator', alarmes: [], a: acces([]) });
check('sans centrale, opérateur : aucun ajout', !bouton(e, 'Ajouter une centrale') && !bouton(e, 'Ajouter un terminal'));
propre('vue d\'ensemble vide, opérateur', e);
e = await ouvrir({ page: 'security', alarmes: [centrale({ subsystems: [partie(1, 'Bureaux', { arming: 'away', label: 'armée (total)', alarm: true }), partie(2, 'Entrepôt')] })], a: acces([terminal({ holdOpen: [{ door: 1, since: N - 60000 }] })]) });
check('alarme en cours et porte maintenue ouverte : dites', /Alarme en cours/.test(e.texte()) && bouton(e, "Arrêter l'alarme") && /Ouvert.*Maintenue ouverte depuis/.test(e.texte()));
propre('vue d\'ensemble en alarme', e);

// === Alarme
e = await ouvrir({ page: 'intrusion', api: { 'POST /alarms/:id/command': { ok: true } } });
check('alarme : blocs de la maquette, dans l\'ordre, puis les ajouts', egal(e.$$('.main h2').map((x) => x.textContent).filter((x) => x !== 'Événements récents'), ['Centrale d’alarme', 'Zones', 'Événements', 'Sorties de la centrale', 'Périphériques', 'Alarme et vidéo liées', 'Intrusions récentes', 'Centrales enregistrées']), e.$$('.main h2').map((x) => x.textContent));
check('alarme : colonnes de la maquette', egal(e.$$('.module-table')[0] && e.$$('th', e.$$('.module-table')[0]).slice(0, 3).map((x) => x.textContent), ['Zone', 'Détecteur', 'État']));
check('alarme : partitions et leurs zones', /Bureaux.*2 zones · 1 ouverte ou en détection/.test(e.texte()) && /Entrepôt.*1 zone · 1 contournée/.test(e.texte()), e.texte().slice(0, 600));
await appuyer(e, 'Armer');
check('armer : partition, mode, code et zones ouvertes signalées', champ(e, 'Partition') && bouton(e, 'Partiel', '#modal') && /1 zone ouverte ou en défaut : Zone 2/.test(modal(e)) && champ(e, 'Code').type === 'password' && champ(e, 'Code').autocomplete === 'off', modal(e));
e.soumettre(); await attendre(40);
check('armer sans code : refusé sur place, rien envoyé', /Saisissez le code : 4 à 8 chiffres/.test(modal(e)) && !nb(e, 'POST /alarms/:id/command'));
e.remplir(champ(e, 'Code'), '4321'); c = await envoyer(e, 'POST /alarms/:id/command');
check('armer tout, mode total', egal(c, { action: 'arm', subsystem: 'all', mode: 'away', code: '4321' }), c);
check('armer : fenêtre fermée, message, code oublié', !ouverte(e) && e.texte('#toast').includes('armement en cours') && sansCode(e, '4321'));
await appuyer(e, 'Armer');
check('nouvelle ouverture : code vide', champ(e, 'Code').value === '');
e.remplir(champ(e, 'Partition'), '1'); await appuyer(e, 'Partiel', '#modal'); e.remplir(champ(e, 'Code'), '4321'); c = await envoyer(e, 'POST /alarms/:id/command');
check('armer une partition, mode partiel', egal(c, { action: 'arm', subsystem: 1, mode: 'stay', code: '4321' }), c);
e.cliquer(e.$$('.main button').filter((b) => b.textContent.trim() === 'Armer')[2]); await attendre(40);
check('armer depuis la ligne d\'une partition : elle est déjà choisie', /Entrepôt/.test(e.texte('#modal p')) && !e.$$('#modal label').some((x) => x.textContent === 'Partition'));
await appuyer(e, 'Annuler', '#modal');
await appuyer(e, 'Contourner'); e.remplir(champ(e, 'Code'), '4321'); c = await envoyer(e, 'POST /alarms/:id/command');
check('contourner une zone', egal(c, { action: 'bypass', zone: 1, bypass: true, code: '4321' }), c);
await appuyer(e, 'Rétablir'); e.remplir(champ(e, 'Code'), '4321'); c = await envoyer(e, 'POST /alarms/:id/command');
check('rétablir une zone', egal(c, { action: 'bypass', zone: 3, bypass: false, code: '4321' }), c);
e.cliquer(e.$('.main .switch')); await attendre(40);
check('sortie : le code est demandé avant tout envoi', /Activer la sortie · Gâche/.test(modal(e)) && nb(e, 'POST /alarms/:id/command') === 4);
e.remplir(champ(e, 'Code'), '4321'); c = await envoyer(e, 'POST /alarms/:id/command');
check('sortie activée', egal(c, { action: 'output', output: 1, on: true, code: '4321' }), c);
check('aucun code dans la page ni dans le stockage', sansCode(e, '4321'));
propre('alarme', e);

const ARMEE = centrale({ subsystems: [partie(1, 'Bureaux', { arming: 'away', label: 'armée (total)' }), partie(2, 'Entrepôt', { arming: 'stay', label: 'armée (partiel)' })] });
e = await ouvrir({ page: 'intrusion', alarmes: [ARMEE], api: { 'POST /alarms/:id/command': { ok: true } } });
await appuyer(e, 'Désarmer'); e.remplir(champ(e, 'Code'), '4321'); c = await envoyer(e, 'POST /alarms/:id/command');
check('désarmer', egal(c, { action: 'disarm', subsystem: 'all', code: '4321' }), c);
await appuyer(e, 'Changer de mode');
check('changer de mode d\'une centrale armée', e.texte('#modal h2') === 'Armer la centrale ?');
propre('centrale armée', e);

e = await ouvrir({ page: 'intrusion', alarmes: [centrale({ subsystems: [partie(1, 'Bureaux', { arming: 'away', label: 'armée (total)', alarm: true })], zones: [zone(1, { alarm: true })] })], api: { 'POST /alarms/:id/command': { ok: true } } });
check('zone en alarme : dite', /Alarme en cours/.test(e.texte()) && e.$$('td.bad').some((x) => x.textContent.trim().startsWith('Alarme')), e.texte().slice(0, 500));
await appuyer(e, "Arrêter l'alarme");
check('arrêter l\'alarme : la sirène est annoncée', /L'alarme et la sirène s'arrêteront/.test(modal(e)));
e.remplir(champ(e, 'Code'), '4321'); c = await envoyer(e, 'POST /alarms/:id/command');
check('arrêter l\'alarme = désarmer', egal(c, { action: 'disarm', subsystem: 1, code: '4321' }), c);
propre('zone en alarme', e);

// Refus : code faux (403), blocage (423), armement refusé (409) ; une seule demande à chaque fois
let etat = centrale();
e = await ouvrir({ page: 'intrusion', api: { 'GET /alarms': () => [etat], 'POST /alarms/:id/command': ({ corps }) => { if (corps.code === '1111') return refus(403, 'Code incorrect (encore 4 essais avant blocage des commandes)'); if (corps.code === '3333') return refus(409, "La centrale a refusé l'armement : zone ouverte"); etat = centrale({ controlsLockedUntil: N + 300000 }); return refus(423, `Trop de codes erronés : commandes bloquées jusqu'à ${heure(N + 300000)}`); } } });
await appuyer(e, 'Armer'); e.remplir(champ(e, 'Code'), '1111'); await envoyer(e, 'POST /alarms/:id/command');
check('403 : message du serveur, fenêtre ouverte, code effacé, aucun nouvel essai', ouverte(e) && /Code incorrect \(encore 4 essais/.test(modal(e)) && champ(e, 'Code').value === '' && nb(e, 'POST /alarms/:id/command') === 1, modal(e));
e.remplir(champ(e, 'Code'), '3333'); await envoyer(e, 'POST /alarms/:id/command');
check('409 : refus de la centrale et conseil', /refusé l'armement : zone ouverte\. Une zone ouverte ou en défaut/.test(modal(e)), modal(e));
e.remplir(champ(e, 'Code'), '2222'); await envoyer(e, 'POST /alarms/:id/command'); await e.jusqua(() => /commandes bloquées jusqu'à/.test(e.texte()));
check('423 : blocage dit avec son heure, commandes désactivées', modal(e).includes(heure(N + 300000)) && e.texte().includes(`bloquées jusqu'à ${heure(N + 300000)}`) && bouton(e, 'Armer').disabled && e.$('.main .switch').disabled, e.texte().slice(0, 400));
check('codes refusés : ni gardés ni affichés', sansCode(e, '1111', '2222', '3333'));
propre('refus de la centrale', e);

e = await ouvrir({ page: 'intrusion', alarmes: [centrale({ online: false, lastError: 'Centrale injoignable' })] });
check('centrale hors ligne : état inconnu, dernier état daté comme tel, commandes désactivées', /État inconnu/.test(e.texte()) && /Centrale injoignable/.test(e.texte()) && /Dernier état connu : désarmée/.test(e.texte()) && bouton(e, 'Armer').disabled && e.$('.main .switch').disabled);
propre('centrale hors ligne', e);
e = await ouvrir({ page: 'intrusion', alarmes: [centrale({ pausedUntil: N + 300000 })] });
check('mot de passe de la centrale refusé : pause dite avec son heure', e.texte().includes(`ne réessaiera qu'à ${heure(N + 300000)}`) && bouton(e, 'Armer').disabled);
propre('centrale en pause', e);
e = await ouvrir({ page: 'intrusion', role: 'operator', alarmes: [centrale({ restricted: true, zones: [], devices: [], outputs: [], host: undefined, webUrl: undefined })] });
check('contenu non autorisé depuis Internet : état seul, aucune commande', /Contenu non autorisé depuis Internet : seul l'état est visible/.test(e.texte()) && !bouton(e, 'Armer') && !bouton(e, 'Contourner') && !e.$('.main .switch'));
propre('centrale restreinte', e);
e = await ouvrir({ page: 'intrusion', alarmes: [centrale({ zones: Array.from({ length: 40 }, (_, i) => zone(i + 1, { name: i === 7 ? 'Salle des archives et du courrier du bâtiment administratif' : `Zone ${i + 1}` })) })] });
check('40 zones : toutes dans la liste, recherche proposée', e.$$('tr', e.$$('.module-table')[0]).length === 41 && e.$('input[placeholder="Rechercher une zone…"]'));
e.remplir('input[placeholder="Rechercher une zone…"]', 'archives'); await attendre(30);
check('40 zones : recherche', e.$$('tbody tr', e.$$('.module-table')[0]).length === 1);
propre('40 zones', e);

// Centrales : ajout, recherche, nouvelle adresse, retrait
const PWA = { ip: '10.0.0.31', address: '10.0.0.31', brand: 'Hikvision', brandId: 'hikvision', model: 'DS-PWA64', sure: true, mac: '', serial: '', firmware: '', activated: true, via: ['SADP'], onLan: true, hint: '', known: null, zk: false };
let ajout = refus(502, 'Mot de passe refusé par la centrale');
e = await ouvrir({ page: 'intrusion', api: { 'POST /alarms/discover': TROUVE([PWA, { ...PWA, ip: '10.0.0.32', address: '10.0.0.32', known: { id: 'c1', name: 'Alarme A', moved: '10.0.0.30' } }]), 'POST /alarms': () => ajout, 'POST /alarms/:id/address': { ok: true, name: 'Alarme A' }, 'DELETE /alarms/:id': ({ corps }) => (corps.code === '4321' ? { ok: true } : refus(403, 'Code incorrect (encore 4 essais avant blocage des commandes)')) } });
await appuyer(e, 'Ajouter une centrale'); await e.jusqua(() => bouton(e, 'Choisir', '#modal'));
check('recherche : ni marque ni référence du fabricant', !/Hikvision|DS-PWA|SADP/.test(modal(e)), modal(e));
check('ajout d\'une centrale : recherche sans identifiants', egal(e.appel('POST /alarms/discover').corps, {}) || !JSON.stringify(e.appel('POST /alarms/discover').corps || {}).includes('admin'), e.appel('POST /alarms/discover'));
await appuyer(e, 'Choisir', '#modal');
check('centrale choisie : adresse remplie', champ(e, 'Adresse IP').value === '10.0.0.31');
e.remplir(champ(e, 'Mot de passe'), 'Secret-Centrale'); e.remplir(champ(e, 'Code de commande'), '4321'); e.remplir(champ(e, 'Confirmer'), '4322'); e.soumettre(); await attendre(40);
check('codes différents : refusé sur place', !nb(e, 'POST /alarms') && e.$('#modal [role=alert]'), modal(e).slice(-200));
e.remplir(champ(e, 'Confirmer'), '4321'); e.remplir(champ(e, 'Nom'), 'Alarme B'); c = await envoyer(e, 'POST /alarms');
check('ajout d\'une centrale : corps exact', egal(Object.entries(c).sort(), Object.entries({ host: '10.0.0.31', username: 'admin', password: 'Secret-Centrale', code: '4321', name: 'Alarme B' }).sort()), Object.keys(c));
check('mot de passe refusé : message du serveur, un seul essai', /Mot de passe refusé par la centrale/.test(modal(e)) && nb(e, 'POST /alarms') === 1);
ajout = centrale({ id: 'c2', name: 'Alarme B' }); await envoyer(e, 'POST /alarms');
check('centrale ajoutée : fenêtre fermée, ni mot de passe ni code gardés', !ouverte(e) && sansCode(e, 'Secret-Centrale', '4321'));
await appuyer(e, 'Ajouter une centrale'); await e.jusqua(() => bouton(e, "Mettre à jour l'adresse", '#modal')); c = await faire(e, 'POST /alarms/:id/address', () => appuyer(e, "Mettre à jour l'adresse", '#modal'));
check('nouvelle adresse d\'une centrale déjà ajoutée', egal(c, { address: '10.0.0.32' }), c);
await appuyer(e, 'Annuler', '#modal');
await appuyer(e, 'Retirer'); e.remplir(champ(e, 'Code'), '1111'); await envoyer(e, 'DELETE /alarms/:id');
check('retrait avec un mauvais code : refusé, dit', ouverte(e) && /Code incorrect/.test(modal(e)));
e.remplir(champ(e, 'Code'), '4321'); c = await envoyer(e, 'DELETE /alarms/:id');
check('retrait d\'une centrale : code envoyé', egal(c, { code: '4321' }) && !ouverte(e), c);
propre('ajout et retrait d\'une centrale', e);

// Alarme et vidéo liées
let ev = intrusions();
e = await ouvrir({ page: 'intrusion', role: 'manager', api: { 'GET /intrusions': () => ev, 'POST /intrusions/links/:id': () => ev, 'DELETE /intrusions/:id': () => (ev = intrusions({ events: [] })) } });
await e.jusqua(() => e.$('.sec-image'));
check('intrusions : images, seconde image, caméra en défaut dite', e.$$('.sec-image').length === 2 && /caméra hors ligne/.test(e.texte()) && /Envoyées/.test(e.texte()) && /1 zone liée à une caméra, sur 2/.test(e.texte()));
e.cliquer('.sec-image'); await attendre(40);
check('image agrandie, passage à la suivante', /Intrusion/.test(modal(e)) && /au déclenchement/.test(modal(e)));
await appuyer(e, 'Suivante', '#modal');
check('image suivante : 10 s plus tard', /10 s/.test(modal(e)), modal(e));
await appuyer(e, 'Fermer', '#modal');
await appuyer(e, 'Lier des caméras'); await e.jusqua(() => e.$$('#modal fieldset').length === 2);
const cases = (i) => e.$$('input', e.$$('#modal fieldset')[i]);
for (const i of [0, 1, 2, 3]) { e.cliquer(cases(1)[i]); await attendre(10); }
check('quatre caméras au plus par zone', cases(1)[4].disabled && !cases(1)[0].disabled);
c = await envoyer(e, 'POST /intrusions/links/:id');
check('liens envoyés', egal(c, { zones: { 1: ['k1'], 2: ['k1', 'k2', 'k3', 'k4'] } }), c);
await deux(e, 'Supprimer', 'Supprimer les images ?'); await e.jusqua(() => nb(e, 'DELETE /intrusions/:id'));
check('suppression d\'une intrusion après confirmation', nb(e, 'DELETE /intrusions/:id') === 1 && await e.jusqua(() => /Aucune intrusion enregistrée/.test(e.texte())));
check('gestionnaire : ni ajout ni retrait de centrale', !bouton(e, 'Ajouter une centrale') && !bouton(e, 'Retirer') && bouton(e, 'Armer'));
propre('alarme et vidéo liées', e);
e = await ouvrir({ page: 'intrusion', role: 'operator' });
check('opérateur : commandes de l\'alarme, ni liens, ni images, ni gestion', bouton(e, 'Armer') && bouton(e, 'Contourner') && !nb(e, 'GET /intrusions') && !/Centrales enregistrées/.test(e.texte()));
propre('alarme, opérateur', e);
e = await ouvrir({ page: 'intrusion', moi: compte('manager', { sites: ['local:principal'] }) });
check('compte limité à un site : intrusions jamais demandées', !e.appels.some((x) => x.chemin === '/intrusions' || x.chemin === '/access/users'));
propre('alarme, compte limité', e);
e = await ouvrir({ page: 'intrusion', alarmes: [], api: { 'GET /intrusions': intrusions({ events: [], alarms: [] }) } });
check('aucune centrale : état vide écrit', /Aucune centrale sur ce site/.test(e.texte()) && bouton(e, 'Ajouter une centrale') && !bouton(e, 'Armer'));
propre('alarme vide', e);

// === Contrôle d'accès
let ouverture = { ok: true };
e = await ouvrir({ page: 'access', api: { 'POST /access/terminals/:id/open': () => ouverture, 'POST /access/terminals/:id/hold': { ok: true }, 'POST /access/terminals/:id/import': { added: 2, completed: 1, skipped: 1 }, 'DELETE /access/terminals/:id': { ok: true } } });
await e.jusqua(() => /Autre Personne/.test(e.texte()));
check('accès : blocs de la maquette puis les ajouts', egal(e.$$('.main h2').map((x) => x.textContent).slice(0, 5), ['Entrée', 'Passages récents', 'Chiffres du contrôle d’accès', 'Personnes', 'Terminaux']), e.$$('.main h2').map((x) => x.textContent));
check('accès : colonnes de la maquette, passages nommés dans l\'espace client', egal(e.$$('th', e.$$('.module-table')[0]).map((x) => x.textContent), ['Personne', 'Porte', 'Heure', 'Résultat']) && e.texte('.module-table').includes(NOM) && e.texte('.module-table').includes(`par ${AUTEUR}`));
await appuyer(e, 'Ouvrir la porte');
check('ouverture : confirmation, rien envoyé', e.texte('#modal h2') === 'Ouvrir la porte Entrée ?' && !nb(e, 'POST /access/terminals/:id/open'));
c = await envoyer(e, 'POST /access/terminals/:id/open');
check('ouverture : corps exact, une seule fois', egal(c, { door: 1 }) && nb(e, 'POST /access/terminals/:id/open') === 1 && e.texte('#toast').includes('Porte ouverte à distance : Entrée'), c);
ouverture = refus(423, 'Mot de passe du terminal refusé : nouvel essai dans 5 min'); await appuyer(e, 'Ouvrir la porte'); await envoyer(e, 'POST /access/terminals/:id/open');
check('ouverture refusée : message du serveur, aucun nouvel essai', ouverte(e) && /nouvel essai dans 5 min/.test(modal(e)) && nb(e, 'POST /access/terminals/:id/open') === 2);
await appuyer(e, 'Annuler', '#modal');
e.cliquer(e.$('.main .switch')); await attendre(40);
check('porte maintenue ouverte : confirmation et alerte annoncée', /Maintenir la porte ouverte/.test(modal(e)) && /Une alerte le rappelle/.test(modal(e)) && !nb(e, 'POST /access/terminals/:id/hold'));
c = await envoyer(e, 'POST /access/terminals/:id/hold');
check('porte maintenue ouverte : corps exact', egal(c, { door: 1, on: true }), c);
await faire(e, 'POST /access/terminals/:id/import', () => appuyer(e, 'Importer ses utilisateurs'));
check('import des utilisateurs : bilan', /2 personnes ajoutées, 1 fiche complétée, 1 ignorée/.test(e.texte('#toast')), e.texte('#toast'));
await appuyer(e, 'Retirer');
check('retrait d\'un terminal : confirmation sur place', !nb(e, 'DELETE /access/terminals/:id'));
await faire(e, 'DELETE /access/terminals/:id', () => appuyer(e, 'Confirmer le retrait ?'));
check('retrait d\'un terminal', nb(e, 'DELETE /access/terminals/:id') === 1);
e.remplir('select[aria-label="Filtrer les passages"]', 'refus'); await e.jusqua(() => e.appels.some((x) => x.recherche.includes('refused=1')));
check('passages : refus seulement', e.appels.some((x) => x.chemin === '/access/events' && x.recherche.includes('limit=200') && x.recherche.includes('refused=1')));
e.remplir('input[aria-label="Rechercher dans les passages"]', 'introuvable'); await attendre(30);
check('passages : recherche sans résultat dite', /Aucun passage ne correspond/.test(e.texte()));
e.remplir('select[aria-label="Filtrer les personnes"]', 'suspendu'); await attendre(30);
check('personnes : filtre des suspendues', e.$$('.nom-lien').length === 1 && e.texte('.nom-lien') === 'Autre Personne');
await appuyer(e, 'Exporter le journal');
check('export du journal : page Rapports', e.win.location.hash === '#reports', e.win.location.hash);
propre('contrôle d\'accès', e);

e = await ouvrir({ page: 'access', a: acces([terminal({ holdOpen: [{ door: 1, since: N - 60000 }] }), terminal({ id: 't2', name: 'Parking', doors: 2, online: false, lastError: 'Terminal injoignable', sync: { onTerminal: 1, pending: 2, errorCount: 1, errors: [{ id: '2', name: 'Autre Personne', error: 'code de refus 5' }] } }), terminal({ id: 't3', name: 'Labo', brand: 'zkteco', brandLabel: 'ZKTeco', newAddress: '10.0.0.77' })]), api: { 'POST /access/terminals/:id/hold': { ok: true }, 'POST /access/terminals/:id/sync': { ok: true }, 'POST /access/terminals/:id/address': { ok: true } } });
c = await faire(e, 'POST /access/terminals/:id/hold', () => e.cliquer(e.$('.main .switch.on, .main .switch[aria-checked=true]')));
check('retour au fonctionnement normal : sans confirmation', egal(c, { door: 1, on: false }), c);
check('terminal hors ligne : dit, porte non commandable', /Terminal injoignable/.test(e.texte()) && /État inconnu : terminal hors ligne/.test(e.texte()) && /code de refus 5/.test(e.texte()));
c = await faire(e, 'POST /access/terminals/:id/sync', () => appuyer(e, "Réessayer l'envoi"));
check('nouvel envoi vers le terminal en erreur', e.appel('POST /access/terminals/:id/sync').chemin.includes('/t2/'));
c = await faire(e, 'POST /access/terminals/:id/address', () => e.cliquer(e.$$('.main button').find((b) => /adresse/i.test(b.textContent))));
check('nouvelle adresse d\'un ZKTeco confirmée', e.appel('POST /access/terminals/:id/address').chemin.includes('/t3/'));
propre('terminaux en défaut', e);

e = await ouvrir({ page: 'access', passages: Array.from({ length: 200 }, (_, i) => passage({ ts: N - i * 60000, name: i === 3 ? 'Prénom Composé Nom De Famille Extrêmement Long' : NOM })) });
check('200 passages affichés', e.$$('tbody tr', e.$$('.module-table')[0]).length === 200);
propre('200 passages', e);
e = await ouvrir({ page: 'access', a: acces([]), personnes: [], passages: [] });
check('sans terminal : états vides et ajout', /Aucun terminal d'accès sur ce site/.test(e.texte()) && /aucun passage/.test(e.texte()) && /Aucune personne pour l'instant/.test(e.texte()) && bouton(e, 'Ajouter un terminal'));
propre('accès vide', e);
e = await ouvrir({ page: 'access', role: 'manager' });
check('gestionnaire : personnes oui, ajout et retrait de terminal non', bouton(e, 'Ajouter une personne') && !bouton(e, 'Ajouter un terminal') && !bouton(e, 'Retirer') && bouton(e, 'Importer ses utilisateurs'));
propre('accès, gestionnaire', e);
e = await ouvrir({ page: 'access', role: 'operator' });
check('opérateur : ouvre la porte, aucune fiche de personne demandée', bouton(e, 'Ouvrir la porte') && !e.appels.some((x) => x.chemin.startsWith('/access/users') || x.chemin === '/access/attendance') && !bouton(e, 'Importer ses utilisateurs'));
propre('accès, opérateur', e);
e = await ouvrir({ page: 'access', role: 'manager', a: acces([{ id: 't1', name: 'Entrée', site: 'principal', doors: 1, online: true, restricted: true }], { restricted: true }) });
check('accès non autorisé depuis Internet : état seul, rien d\'autre demandé', /Contenu non autorisé depuis Internet/.test(e.texte()) && !bouton(e, 'Ouvrir la porte') && !e.$('.main .switch') && !e.appels.some((x) => x.chemin === '/access/users' || x.chemin === '/access/events'));
propre('accès restreint', e);

// Terminaux : ajout
e = await ouvrir({ page: 'access', a: acces([terminal()], { detected: [{ sn: 'ZK77', ip: '10.0.0.78', firmware: '8.0' }] }), api: { 'POST /access/terminals': ({ corps }) => (corps.brand === 'zkteco' ? terminal({ id: 't8', name: 'Labo' }) : refus(409, 'Ce terminal est déjà ajouté')) } });
check('ZKTeco détecté : annoncé', /Terminal détecté · n° ZK77/.test(e.texte()) && !/ZKTeco/.test(e.texte()));
await appuyer(e, 'Ajouter un terminal');
e.soumettre(); await attendre(40);
check('ajout d\'un terminal sans adresse : refusé sur place', /saisissez son adresse IP/.test(modal(e)) && !nb(e, 'POST /access/terminals'));
e.remplir(champ(e, 'Adresse IP'), '10.0.0.41'); e.remplir(champ(e, 'Mot de passe'), 'Secret-Terminal'); e.remplir(champ(e, 'Nom'), 'Cour'); c = await envoyer(e, 'POST /access/terminals');
check('ajout d\'un terminal : corps exact', egal(c, { brand: 'auto', name: 'Cour', location: '', host: '10.0.0.41', username: 'admin', password: 'Secret-Terminal' }), Object.keys(c));
check('409 : message du serveur, un seul essai', /Ce terminal est déjà ajouté/.test(modal(e)) && nb(e, 'POST /access/terminals') === 1);
check('fenêtre d\'ajout : aucune marque', !/Hikvision|Dahua|ZKTeco/.test(modal(e)), modal(e));
e.remplir(champ(e, 'Raccordement'), 'zkteco'); await e.jusqua(() => e.$('#modal input[name=serial]')); await attendre(30);
check('terminal qui appelle : serveur à régler dans le terminal', /ADMS/.test(modal(e)) && modal(e).includes('10.0.0.2'));
c = await envoyer(e, 'POST /access/terminals');
check('ajout d\'un ZKTeco : corps exact, sans mot de passe', egal(c, { brand: 'zkteco', name: 'Cour', location: '', serial: 'ZK77' }), c);
check('mot de passe du terminal : ni gardé ni affiché', sansCode(e, 'Secret-Terminal'));
propre('ajout d\'un terminal', e);

// Personnes
let base = [personne(), AUTRE], visage = refus(502, 'Le terminal a refusé la photo (code 5)');
const maj = (o) => { base = base.map((u) => (u.id === MATRICULE ? { ...u, ...o } : u)); return base.find((u) => u.id === MATRICULE); };
e = await ouvrir({ page: 'access', role: 'manager', api: { 'GET /access/users': () => base, 'POST /access/users': ({ corps }) => { const u = personne({ id: '3', name: corps.name, face: null, fingers: [], hasPin: true }); base = [...base, u]; return u; }, 'POST /access/users/:id': ({ corps }) => maj({ name: corps.name }), 'DELETE /access/users/:id': () => { base = [AUTRE]; return { ok: true }; },
  'POST /access/users/:id/face': () => visage, 'DELETE /access/users/:id/face': () => maj({ face: null }), 'POST /access/users/:id/face/link': { qr: qr.toSvg('http://localhost/photo#essai', { title: 'QR code' }), expiresAt: N + 600000, local: true }, 'POST /access/users/:id/fingers': () => ({ pending: true, message: 'Posez le doigt trois fois sur le terminal.' }), 'DELETE /access/users/:id/fingers/:n': () => maj({ fingers: [] }) } });
await e.jusqua(() => e.$('.nom-lien'));
await appuyer(e, 'Ajouter une personne');
e.soumettre(); await attendre(40);
check('nouvelle personne sans nom : refusée sur place', /Indiquez le nom et le prénom/.test(modal(e)) && !nb(e, 'POST /access/users'));
e.remplir('#modal [name=name]', 'Nouvelle Venue'); e.remplir('#modal [name=pin]', '12'); e.soumettre(); await attendre(40);
check('code personnel trop court : refusé sur place', /Code personnel : 4 à 8 chiffres/.test(modal(e)) && !nb(e, 'POST /access/users'));
e.remplir('#modal [name=pin]', '5566'); e.remplir('#modal [name=department]', 'Accueil'); e.remplir('#modal [name=card]', '555'); e.remplir('#modal [name=validTo]', '2027-01-31'); c = await envoyer(e, 'POST /access/users');
check('nouvelle personne : corps exact', egal(c, { name: 'Nouvelle Venue', department: 'Accueil', card: '555', status: 'active', validFrom: null, validTo: '2027-01-31', doors: 'all', pin: '5566' }), c);
check('nouvelle personne : la fiche reste ouverte pour la photo, code oublié', await e.jusqua(() => e.texte('#modal h2') === 'Nouvelle Venue') && e.$('#modal [name=pin]').value === '' && sansCode(e, '5566'));
await appuyer(e, 'Fermer', '#modal');
const fiche = async () => { e.cliquer(e.$$('.nom-lien').find((b) => b.textContent === NOM)); await attendre(60); };
await fiche();
check('fiche : empreinte, état d\'envoi, code déjà défini non montré', /Index droit/.test(modal(e)) && /à jour/.test(modal(e)) && /déjà défini/.test(e.$('#modal [name=pin]').placeholder));
e.cliquer(e.$$('#modal [name=portes]')[1]); await attendre(30); e.soumettre(); await attendre(40);
check('aucune porte cochée : refusé sur place', /Cochez au moins une porte/.test(modal(e)) && !nb(e, 'POST /access/users/:id'));
e.cliquer('#modal [name=porte]'); e.cliquer('#modal [name=sansCode]'); await attendre(30); c = await envoyer(e, 'POST /access/users/:id');
check('fiche modifiée : portes et retrait du code', egal(c, { name: NOM, department: SERVICE, card: BADGE, status: 'active', validFrom: null, validTo: '2027-06-30', doors: ['t1'], pin: '' }) && !ouverte(e), c);
await fiche();
await appuyer(e, 'Lecteur d’accès', '#modal'); c = await faire(e, 'POST /access/users/:id/face', () => appuyer(e, 'Capturer le visage', '#modal'));
check('capture du visage par le lecteur', egal(c, { terminal: 't1' }), c);
check('capture refusée : message du serveur tel quel, un seul essai', /Le terminal a refusé la photo \(code 5\)/.test(modal(e)) && nb(e, 'POST /access/users/:id/face') === 1);
visage = { pending: true, message: 'Placez-vous devant le terminal.' }; await faire(e, 'POST /access/users/:id/face', () => appuyer(e, 'Capturer le visage', '#modal'));
check('capture en attente : consigne du terminal affichée', /Placez-vous devant le terminal/.test(modal(e)));
await appuyer(e, 'Téléphone', '#modal'); c = await faire(e, 'POST /access/users/:id/face/link', () => appuyer(e, 'Afficher le QR code', '#modal'));
check('téléphone : QR code dessiné, validité et « localhost » dits', e.$('#modal .sec-qr svg path') && /10 minutes/.test(modal(e)) && /localhost/.test(modal(e)));
maj({ face: { at: N + 5000, source: 'photo du téléphone' } }); await e.jusqua(() => !e.$('#modal .sec-qr'), 5000);
check('photo reçue du téléphone : QR code retiré', !e.$('#modal .sec-qr') && /Photo reçue de votre téléphone/.test(e.texte('#toast')), e.texte('#toast'));
e.remplir('#modal [name=doigt]', '6'); c = await faire(e, 'POST /access/users/:id/fingers', () => appuyer(e, "Enregistrer l'empreinte", '#modal'));
check('empreinte : terminal et doigt, consigne affichée', egal(c, { terminal: 't1', finger: 6 }) && /Posez le doigt trois fois/.test(modal(e)), c);
await deux(e, 'Supprimer', "Supprimer l'empreinte ?", '#modal'); await e.jusqua(() => /Aucune empreinte enregistrée/.test(modal(e)));
check('empreinte supprimée après confirmation', e.appel('DELETE /access/users/:id/fingers/:n')?.chemin === `/access/users/${MATRICULE}/fingers/1` && /Aucune empreinte enregistrée/.test(modal(e)));
await deux(e, 'Supprimer la photo', 'Supprimer la photo ?', '#modal'); await e.jusqua(() => nb(e, 'DELETE /access/users/:id/face'));
check('photo supprimée après confirmation', nb(e, 'DELETE /access/users/:id/face') === 1);
await deux(e, 'Supprimer la personne', 'Tout effacer ?', '#modal'); await e.jusqua(() => !ouverte(e));
check('personne supprimée après confirmation', nb(e, 'DELETE /access/users/:id') === 1 && !ouverte(e) && !e.$$('.nom-lien').some((b) => b.textContent === NOM));
check('stockage du navigateur : ni nom, ni photo, ni empreinte', !/Personne|image|face|finger|data:/i.test(JSON.stringify({ ...e.win.localStorage }) + JSON.stringify({ ...e.win.sessionStorage })), JSON.stringify({ ...e.win.localStorage }));
propre('personnes', e);

// === Pointage
let fixe = { ok: true }, lignes = [ligne(), ligne({ id: '2', name: 'Autre Personne', state: 'excused', stateLabel: 'Absence justifiée', arrival: '', departure: '', late: 0, corrected: true, reason: 'conge', reasonLabel: 'Congé', note: 'note' })];
e = await ouvrir({ page: 'attendance', role: 'manager', api: { 'GET /access/attendance': ({ params }) => presences(lignes, { date: params.get('date') }), 'POST /access/attendance/fix': () => fixe, 'POST /access/attendance/settings': ({ corps }) => ({ tolerance: corps.tolerance, services: corps.week ? [{ name: corps.service, week: corps.week }] : [] }),
  'POST /access/attendance/export.xlsx': () => new Response(new Uint8Array([80, 75]), { status: 200, headers: { 'Content-Disposition': 'attachment; filename="pointage.xlsx"' } }) } });
await e.jusqua(() => e.$('.module-table'));
check('pointage : trois chiffres et colonnes de la maquette', egal(e.$$('.kpi small').filter((_, i) => i % 2 === 0).map((x) => x.textContent), ['Présences', 'Retards', 'Absences']) && egal(e.$$('.kpi .value').map((x) => x.textContent), ['4', '2', '3']) && egal(e.$$('th').slice(0, 4).map((x) => x.textContent), ['Identifiant', 'Service', 'Arrivée', 'Départ']));
check('pointage : jour demandé', e.appel('GET /access/attendance').recherche === `?date=${JOUR}`);
await appuyer(e, 'Corriger'); fixe = refus(400, 'Le départ doit suivre l\'arrivée'); e.remplir('#modal [name=departure]', '07:00'); await envoyer(e, 'POST /access/attendance/fix');
check('correction refusée : message du serveur', ouverte(e) && /Le départ doit suivre/.test(modal(e)));
fixe = { ok: true }; e.remplir('#modal [name=departure]', '17:45'); e.remplir('#modal [name=note]', ' oubli du soir '); c = await envoyer(e, 'POST /access/attendance/fix');
check('correction : corps exact', egal(c, { userId: MATRICULE, date: JOUR, reason: 'oubli', arrival: '', departure: '17:45', note: 'oubli du soir' }) && !ouverte(e), c);
e.cliquer(e.$$('.main button').filter((b) => b.textContent.trim() === 'Corriger')[1]); await attendre(40); c = await faire(e, 'POST /access/attendance/fix', () => appuyer(e, 'Retirer la correction', '#modal'));
check('correction retirée : personne et jour seulement', egal(c, { userId: '2', date: JOUR }), c);
await appuyer(e, 'Régler les horaires'); await e.jusqua(() => e.$('#modal [name=service]'));
e.remplir('#modal [name=tolerance]', '200'); e.soumettre(); await attendre(40);
check('tolérance hors limites : refusée sur place', /Tolérance : de 0 à 120 minutes/.test(modal(e)) && !nb(e, 'POST /access/attendance/settings'));
e.remplir('#modal [name=tolerance]', '15'); e.remplir('#modal [name=service]', SERVICE); c = await envoyer(e, 'POST /access/attendance/settings');
check('horaires du site pour un service', egal(c, { tolerance: 15, service: SERVICE, week: null }), c);
await appuyer(e, 'Régler les horaires'); await e.jusqua(() => e.$('#modal [name=service]')); e.remplir('#modal [name=service]', SERVICE); e.cliquer('#modal [name=propres]'); await attendre(40); c = await envoyer(e, 'POST /access/attendance/settings');
check('horaires propres à un service : une semaine de sept jours', c.service === SERVICE && Array.isArray(c.week) && c.week.length === 7, c);
c = await faire(e, 'POST /access/attendance/export.xlsx', () => appuyer(e, 'Exporter en Excel'));
check('export du mois', egal(c, { ym: MOIS }), c);
await appuyer(e, 'Mois'); await e.jusqua(() => /18 sur 20/.test(e.texte()));
check('mois : demandé et affiché', e.appel('GET /access/attendance/month').recherche === `?ym=${MOIS}` && /3 · 45 min/.test(e.texte()) && /150 h/.test(e.texte()), e.texte().slice(0, 700));
propre('pointage', e);
e = await ouvrir({ page: 'attendance', role: 'operator' });
check('opérateur : pas de page Pointage, rien de nominatif demandé', e.$('.nav-btn.active')?.textContent.includes('Tableau de bord') && !e.appels.some((x) => x.chemin === '/access/attendance'));
propre('pointage, opérateur', e);
e = await ouvrir({ page: 'attendance', role: 'manager', api: { 'GET /access/attendance': refus(500, 'Fichier illisible') } });
check('pointage illisible : dit, nouvel essai proposé', await e.jusqua(() => /Pointage illisible : Fichier illisible/.test(e.texte())) && bouton(e, 'Réessayer'));
e.fermer();

// === Supervision
e = await ouvrir({ app: 'supervision', page: 'security' });
check('supervision sans session : caméras seules, comme la maquette', e.texte('.head h1') === 'Sécurité' && e.texte('.head p') === 'Supervision en lecture seule' && !e.$('.kpi-icon'));
propre('supervision, vue d\'ensemble', e);
e = await ouvrir({ app: 'supervision', page: 'intrusion' });
check('supervision sans session, alarme : états, aucune commande', /Protection désactivée/.test(e.texte()) && /Zone 1/.test(e.texte()) && !bouton(e, 'Armer') && !bouton(e, 'Contourner') && e.$('.main .switch.temoin') && !e.$('.main button.switch') && !/Lier des caméras|Centrales enregistrées/.test(e.texte()));
check('supervision, alarme : ni adresse, ni série, ni marque', !/10\.0\.0\.|DS-PWA|Hikvision|Q1\b/.test(e.texte()) && !e.appels.some((x) => ['/intrusions', '/events'].includes(x.chemin)));
propre('supervision, alarme', e);
e = await ouvrir({ app: 'supervision', page: 'access' }); await e.jusqua(() => e.$('.kpi'));
check('supervision sans session, accès : aucun nom, matricule, service, badge ni auteur', NOMS.every((x) => !e.doc.body.innerHTML.includes(x)));
check('supervision sans session, accès : passages et chiffres du jour', egal(e.$$('th').slice(0, 4).map((x) => x.textContent), ['Identification', 'Porte', 'Heure', 'Résultat']) && egal(e.$$('.kpi .value').map((x) => x.textContent), ['4', '2', '3']) && /Chiffres sans nom/.test(e.texte()));
check('supervision sans session : rien de nominatif demandé, vue réduite, aucune commande', !e.appels.some((x) => ['/access/users', '/access/attendance', '/access/attendance/month'].includes(x.chemin)) && e.$('.main .switch.temoin') && !e.$('.main button.switch') && !bouton(e, 'Ouvrir la porte'));
check('supervision, accès : ni adresse ni marque', !/10\.0\.0\.|DS-K1T|Hikvision/.test(e.texte()));
propre('supervision, accès', e);
// Même si la passerelle envoyait un nom, la page ne le montre pas
e = await ouvrir({ app: 'supervision', page: 'access', api: { 'GET /access/events': PASSAGES } });
check('supervision : un nom reçu par erreur n\'est pas affiché', NOMS.every((x) => !e.doc.body.innerHTML.includes(x)));
propre('supervision, nom reçu par erreur', e);
e = await ouvrir({ app: 'supervision', page: 'access', role: 'operator' }); await e.jusqua(() => e.$('.kpi'));
check('supervision, opérateur : chiffres sans nom, porte en témoin', !e.appels.some((x) => x.chemin === '/access/attendance') && NOMS.every((x) => !e.doc.body.innerHTML.includes(x)) && e.$('.main .switch.temoin') && !e.$('.main button.switch') && !bouton(e, 'Ouvrir la porte'));
propre('supervision, opérateur', e);
e = await ouvrir({ app: 'supervision', page: 'access', role: 'manager', api: { 'POST /access/terminals/:id/hold': { ok: true } } }); await e.jusqua(() => e.texte().includes(NOM));
check('supervision, gestionnaire : pointage nominatif en lecture seule', e.appels.some((x) => x.chemin === '/access/attendance') && e.texte().includes(NOM) && !bouton(e, 'Corriger') && !bouton(e, 'Régler les horaires') && !bouton(e, 'Exporter en Excel') && !e.appels.some((x) => x.chemin === '/access/users'));
check('supervision, gestionnaire : passages toujours sans nom', !e.texte('.module-table').includes(NOM));
e.cliquer(e.$('.main .switch')); await attendre(40);
check('supervision, session : un clic sur la porte n\'envoie rien', !nb(e, 'POST /access/terminals/:id/hold') && !e.$('#modal[open] h2'));
propre('supervision, gestionnaire', e);
e = await ouvrir({ app: 'supervision', page: 'intrusion', role: 'admin', api: { 'POST /alarms/:id/command': { ok: true } } });
check('supervision, session : sorties en témoin, ni armement ni gestion', e.$('.main .switch.temoin') && !e.$('.main button.switch') && !e.texte().includes('Le code de la centrale est demandé') && !bouton(e, 'Armer') && !bouton(e, 'Ajouter une centrale') && !nb(e, 'GET /intrusions'));
e.cliquer(e.$('.main .switch')); await attendre(40);
check('supervision, session : un clic sur une sortie n\'envoie rien', !nb(e, 'POST /alarms/:id/command') && !e.$('#modal[open] h2'));
propre('supervision, sorties', e);
e = await ouvrir({ app: 'supervision', page: 'security', role: 'operator' });
check('supervision, session : lien vers l\'espace client pour armer', e.$('.main a[href="/admin/#security"]') && !bouton(e, 'Armer le système') && !bouton(e, 'Ouvrir la porte'));
propre('supervision, vue d\'ensemble avec session', e);

// === Page de photo du téléphone (/photo)
const LIEN = 'jeton-essai', photoJs = readFileSync(new URL('../dist-essai/photo.js', import.meta.url), 'utf8'), photoHtml = readFileSync(new URL('../photo.html', import.meta.url), 'utf8');
async function page(reponses) {
  const w = new JSDOM(photoHtml.replace(/<script[\s\S]*?<\/script>/g, ''), { url: `http://127.0.0.1:3001/photo#${LIEN}`, runScripts: 'outside-only', pretendToBeVisual: true }).window, demandes = [];
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.fetch = async (u, o = {}) => { demandes.push({ u, m: o.method, h: o.headers, corps: o.body && JSON.parse(o.body) }); const [s, b] = reponses[o.method] || [500, {}]; return { ok: s < 300, status: s, json: async () => b }; };
  // Image et dessin : jsdom ne décode rien ; on rend une image de 600 × 800 et un JPEG fixe
  w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {};
  w.Image = class { naturalWidth = 600; naturalHeight = 800; set src(_) { setTimeout(() => this.onload(), 0); } };
  w.HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {}, drawImage() {} }); w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,QUJD';
  w.eval(photoJs); await attendre(80);
  const t = () => w.document.body.textContent.replace(/\s+/g, ' '), b = (x) => [...w.document.querySelectorAll('button')].find((y) => y.textContent.trim() === x);
  const choisir = async (type = 'image/jpeg') => { const i = w.document.querySelectorAll('input[type=file]')[1]; Object.defineProperty(i, 'files', { value: [new w.File(['x'], 'v', { type })], configurable: true }); i.dispatchEvent(new w.Event('change')); await attendre(60); };
  return { w, demandes, t, b, choisir };
}
let p = await page({ GET: [200, { ok: true }], POST: [200, { ok: true }] });
check('photo : lien vérifié sans session, jeton en en-tête seulement', p.demandes[0].u === '/api/photo' && p.demandes[0].h['X-Yax-Lien'] === LIEN && p.b('Prendre la photo') && p.b('Choisir une photo du téléphone'));
await p.choisir('text/plain');
check('photo : fichier qui n\'est pas une image refusé', /Choisissez une image/.test(p.t()) && !p.b('Envoyer la photo'));
await p.choisir(); p.b('Envoyer la photo').click(); await attendre(60);
check('photo : envoi', egal(p.demandes.at(-1).corps, { photo: 'data:image/jpeg;base64,QUJD' }) && p.demandes.at(-1).m === 'POST' && /Photo envoyée/.test(p.t()) && p.demandes.length === 2);
check('photo : rien gardé dans le téléphone, aucun nom affiché', p.w.localStorage.length === 0 && p.w.sessionStorage.length === 0 && !p.t().includes(NOM));
check('photo : ni ancienne feuille de style ni ancien thème', !/style\.css|theme\.js/.test(photoHtml));
p.w.close();
p = await page({ GET: [200, { ok: true }], POST: [400, { error: 'Photo refusée : aucun visage' }] }); await p.choisir(); p.b('Envoyer la photo').click(); await attendre(60);
check('photo refusée : message du serveur, photo gardée à l\'écran', /Photo refusée : aucun visage/.test(p.t()) && p.b('Envoyer la photo') && p.b('Reprendre la photo'));
p.w.close();
p = await page({ GET: [404, { error: "Ce lien n'est plus valable." }] });
check('lien périmé : dit, plus aucun bouton', /plus valable/.test(p.t()) && !p.b('Prendre la photo'));
p.w.close();
fin();

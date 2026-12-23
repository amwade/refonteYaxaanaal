// Interventions : contrôles des champs, ordre de la liste, noms gardés après un retrait, 500 au plus, fichier, journal.
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { Interventions, MAX } = createRequire(import.meta.url)('../../modules/systeme/service/interventions.js');
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const refus = (f) => { try { f(); return null; } catch (e) { return e.status || 500; } };

const dossier = mkdtempSync(join(tmpdir(), 'yax-interventions-')), file = join(dossier, 'interventions.json');
const noms = { principal: 'Siège', annexe: 'Annexe' };
const sites = { multi: true, has: (id) => id in noms, name: (id) => noms[id] || noms.principal,
  check: (id) => { if (!id || id === 'principal') return null; if (!(id in noms)) throw Object.assign(new Error('Site inconnu'), { status: 400 }); return id; } };
const appareils = { lampe: { name: 'Lampe hall', site: 'principal' }, clim: { name: 'Climatiseur', site: 'annexe' } };
let journal = [], heure = 1000;
const ouvrir = (f = file) => new Interventions({ file: f, sites, device: (id) => appareils[id] || null, logEvent: (...a) => journal.push(a), now: () => heure });
let c = ouvrir();
const base = { title: 'Contrôle du compteur', date: '2026-12-28' };

// ---------- Champs ----------
let x = c.add({ ...base, title: '  Contrôle\tdu   compteur ', deviceId: 'lampe', note: 'ligne 1\r\nligne 2' }, { by: 'Awa · poste', name: 'Awa' });
check('ajout : valeurs d\'office', x.status === 'todo' && x.site === 'principal' && x.siteName === 'Siège' && x.doneAt === null && x.createdAt === 1000 && x.createdBy === 'Awa', x);
check('titre nettoyé, retours à la ligne de la note gardés', x.title === 'Contrôle du compteur' && x.note === 'ligne 1\nligne 2', x);
check('forme rendue : celle du contrat', Object.keys(c.view(x)).join() === 'id,title,date,status,statusLabel,site,siteName,deviceId,deviceName,note,createdAt,createdBy,doneAt' && c.view(x).statusLabel === 'À planifier', c.view(x));
check('vue de la supervision : sans l\'auteur', !('createdBy' in c.view(x, false)) && c.view(x, false).title === x.title);
check('titre de 80 caractères permis, 81 refusés', refus(() => c.add({ ...base, title: 'a'.repeat(80) })) === null && refus(() => c.add({ ...base, title: 'a'.repeat(81) })) === 400);
for (const [nom, v] of [['vide', '  '], ['absent', undefined], ['nombre', 12], ['liste', ['a']]]) check(`titre ${nom} : 400`, refus(() => c.add({ ...base, title: v })) === 400);
for (const v of ['2026-02-30', '2026-13-01', '28/12/2026', '0026-12-28', '2026-12-28T10:00', '', undefined, 20261228]) check(`date « ${v} » : 400`, refus(() => c.add({ ...base, date: v })) === 400);
check('29 février d\'une année bissextile permis', refus(() => c.add({ ...base, date: '2028-02-29' })) === null);
check('note de 500 caractères permise, 501 refusés', refus(() => c.add({ ...base, note: 'n'.repeat(500) })) === null && refus(() => c.add({ ...base, note: 'n'.repeat(501) })) === 400 && refus(() => c.add({ ...base, note: 5 })) === 400);
for (const v of ['fini', 'constructor', '__proto__', 1]) check(`statut « ${v} » : 400`, refus(() => c.add({ ...base, status: v })) === 400);
check('site inconnu : 400', refus(() => c.add({ ...base, site: 'ailleurs' })) === 400);
check('appareil inconnu ou d\'un autre site : 400', refus(() => c.add({ ...base, deviceId: 'rien' })) === 400 && refus(() => c.add({ ...base, deviceId: 'clim' })) === 400 && refus(() => c.add({ ...base, site: 'annexe', deviceId: 'clim' })) === null);
check('un refus n\'ajoute rien', c.items.length === 5, c.items.length);

// ---------- Modification ----------
heure = 2000; journal = [];
let y = c.update(x.id, { status: 'done' }, 'Awa · poste');
check('terminée : heure de fin posée', y.status === 'done' && y.doneAt === 2000);
heure = 3000;
check('même statut renvoyé : rien ne change, rien au journal', c.update(x.id, { status: 'done', title: x.title, date: x.date, note: x.note, deviceId: 'lampe' }) === y && journal.length === 1, journal);
y = c.update(x.id, { status: 'doing' });
check('rouverte : plus d\'heure de fin', y.doneAt === null && y.closedAt === null);
y = c.update(x.id, { status: 'cancelled' });
check('annulée : pas d\'heure de fin', y.doneAt === null && y.closedAt === 3000);
check('l\'auteur et la date de création ne changent pas', y.createdBy === 'Awa' && y.createdAt === 1000);
check('un champ refusé ne change rien aux autres', refus(() => c.update(x.id, { title: 'Autre', date: 'demain' })) === 400 && c.find(x.id).title === x.title);
check('appareil retiré de la fiche', c.update(x.id, { deviceId: null }).deviceName === null && c.update(x.id, { deviceId: 'lampe' }).deviceName === 'Lampe hall');
check('inconnue : 404 en modification et en retrait', refus(() => c.update('rien', {})) === 404 && refus(() => c.remove('rien')) === 404);

// ---------- Noms après un retrait ----------
appareils.lampe.name = 'Lampe entrée'; noms.annexe = 'Atelier';
check('noms suivis tant qu\'ils existent', c.list('principal').list.find((i) => i.id === x.id).deviceName === 'Lampe entrée' && c.list('annexe').list[0].siteName === 'Atelier');
delete appareils.lampe; delete appareils.clim; delete noms.annexe;
c = ouvrir();
check('appareil et site retirés, passerelle relancée : derniers noms gardés', c.list().list.find((i) => i.id === x.id).deviceName === 'Lampe entrée' && c.list().list.some((i) => i.siteName === 'Atelier' && i.deviceName === 'Climatiseur'), c.list().list);
check('fiche d\'un appareil retiré : encore modifiable', c.update(x.id, { deviceId: 'lampe', note: 'faite' }).note === 'faite' && c.find(x.id).deviceName === 'Lampe entrée');

// ---------- Ordre et site ----------
rmSync(file); c = ouvrir(); noms.annexe = 'Annexe';
const poser = (title, date, status, site, a) => { heure = a; return c.add({ title, date, status, site }).id; };
poser('B', '2027-01-10', 'planned', 'principal', 10); poser('A', '2026-12-28', 'todo', 'principal', 20); poser('C', '2027-01-10', 'doing', 'annexe', 30);
const d1 = poser('D', '2026-01-01', 'todo', 'principal', 40), e1 = poser('E', '2030-01-01', 'todo', 'principal', 50);
heure = 60; c.update(e1, { status: 'done' }); heure = 70; c.update(d1, { status: 'cancelled' });
check('à faire par date, puis closes, la dernière close en tête', c.list().list.map((i) => i.title).join('') === 'ABCDE', c.list().list.map((i) => i.title));
check('un seul site', c.list('annexe').list.map((i) => i.title).join('') === 'C' && c.list('principal').list.length === 4);
check('statuts dans l\'ordre du contrat', c.list().statuses.map((s) => `${s.id}:${s.label}`).join() === 'todo:À planifier,planned:Planifiée,doing:En cours,done:Terminée,cancelled:Annulée');

// ---------- 500 au plus ----------
for (let i = c.items.length; i < MAX; i++) { heure = 100 + i; c.add({ ...base, title: `N${i}` }); }
journal = []; heure = 5000;
c.add({ ...base, title: 'En plus' }, { by: 'Awa · poste' });
check('liste pleine : la plus ancienne close est retirée', c.items.length === MAX && !c.items.some((i) => i.id === e1) && c.items.some((i) => i.id === d1), c.items.length);
check('le journal le dit', /la plus ancienne close est retirée \(E\)/.test(journal[0][3]), journal);
c.add({ ...base, title: 'En plus 2' });
check('plus aucune close : 409, rien n\'est retiré', refus(() => c.add(base)) === 409 && c.items.length === MAX);

// ---------- Fichier et journal ----------
check('fichier réservé à la passerelle, contenu relu', (process.platform === 'win32' || (statSync(file).mode & 0o777) === 0o600) && JSON.parse(readFileSync(file, 'utf8')).items.length === MAX && ouvrir().items.length === MAX);
journal = [];
x = c.items.at(-1); c.update(x.id, { note: 'code du portail 1234' }, 'Awa · poste'); c.remove(x.id, 'Awa · poste');
check('journal privé, avec l\'auteur, sans la note', journal.length === 2 && journal.every((j) => j[0] === 'interventions' && j[1] === 'admin' && j[4] === 'Awa · poste') && !JSON.stringify(journal).includes('1234'), journal);
writeFileSync(file, '{');
check('fichier illisible : liste vide, sans erreur', ouvrir().list().list.length === 0);
const perdu = ouvrir(join(dossier, 'absent', 'x', 'i.json'));
check('écriture impossible : 500 dit clairement, rien n\'est gardé à moitié', (() => { try { perdu.add(base); return false; } catch (e) { return e.status === 500 && /disque/.test(e.message) && !e.message.includes(dossier) && perdu.items.length === 0; } })());
rmSync(dossier, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

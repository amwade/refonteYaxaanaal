// Sites de cette passerelle (lib/sites-locaux.js) : plusieurs lieux suivis par une même passerelle, chacun avec ses horaires,
// son tarif et sa partie du bilan. Rôles, ajout, rattachement, hors horaires par site, chiffres par site (énergie du jour,
// économies, courant, bilan, classeur), réglages et jours fériés d'un site, champ « site » des modules et des capteurs,
// préfixe des alertes, vue de la supervision, journal, retrait. L'essai remet le banc dans l'état où il l'a trouvé.
import { inflateRawSync } from 'node:zlib';
import { B, attendre, call, check, fin, login, sansIp, sansSecret, SIM } from './outils.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const liste = (r) => (Array.isArray(r.body) ? r.body : r.body?.alerts || r.body?.events || []);
const dev = async (id) => (await call(A, 'GET', '/devices')).body.find((d) => d.id === id);
const NOM = "Annexe d'essai";
const DEUX = SIM.deux.slice('http://'.length); // module à deux relais du banc

// Noms des feuilles d'un classeur .xlsx (répertoire central du ZIP, puis xl/workbook.xml)
function sheetNames(buf) {
  let eocd = buf.length - 22;
  while (eocd > 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0, n = buf.readUInt16LE(eocd + 10); i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28);
    const el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    if (name === 'xl/workbook.xml') {
      const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), raw = buf.subarray(start, start + size);
      const xml = (method === 8 ? inflateRawSync(raw) : raw).toString('utf8');
      return [...xml.matchAll(/<sheet name="([^"]*)"/g)].map((m) => m[1].replace(/&apos;/g, "'").replace(/&amp;/g, '&'));
    }
    p += 46 + nl + el + cl;
  }
  return [];
}

// État de départ, rétabli à la fin
const start = (await call(A, 'GET', '/local-sites')).body;
const lampe = await dev('lampe-hall'), clim = await dev('clim-salle-1');
const lampeSite = lampe.site, climSite = clim.site;
const mainWeek = (await call(A, 'GET', `/calendar?site=${encodeURIComponent(lampeSite)}`)).body.week;

// ---------- Lecture et rôles ----------
const l0 = await call(G, 'GET', '/local-sites');
check('gestionnaire : liste des sites et des appareils', l0.status === 200 && l0.body.sites.length >= 1 && l0.body.items.some((x) => x.id === 'lampe-hall' && x.kind === 'device'), l0.status);
check('premier site marqué principal', l0.body.sites[0].id === 'principal' && l0.body.sites[0].main === true, l0.body.sites[0]);
check('liste sans secret ni adresse', sansSecret(l0) && sansIp(l0));
check('sans session : 401', (await call(null, 'GET', '/local-sites')).status === 401);
check('opérateur : 403', (await call(O, 'GET', '/local-sites')).status === 403);
check('gestionnaire : ajout refusé (administrateur)', (await call(G, 'POST', '/local-sites', { name: NOM })).status === 403);
check('autre origine : 403', (await call(A, 'POST', '/local-sites', { name: NOM }, { origine: 'http://exemple.invalid' })).status === 403);
check('nom vide refusé (400)', (await call(A, 'POST', '/local-sites', { name: '  ' })).status === 400);
check('tarif invalide refusé (400)', (await call(A, 'POST', '/local-sites', { name: NOM, tariffPerKwh: -3 })).status === 400);
check('nom du premier site refusé (409)', (await call(A, 'POST', '/local-sites', { name: l0.body.sites[0].name.toUpperCase() })).status === 409);

// ---------- Ajout ----------
const add = await call(A, 'POST', '/local-sites', { name: NOM, hours: 'always', tariffPerKwh: 120 });
const SID = add.body?.added;
check('ajout d\'un site toujours occupé', add.status === 201 && SID && add.body.moved === 0, `${add.status} ${add.body?.error || ''}`);
const s1 = add.body?.sites?.find((x) => x.id === SID);
check('horaires « toujours occupé » et tarif', s1 && s1.calendar.week.every((d) => d.length === 1 && d[0][0] === '00:00' && d[0][1] === '24:00') && s1.tariffPerKwh === 120, s1);
check('même nom refusé (409)', (await call(A, 'POST', '/local-sites', { name: NOM.toLowerCase() })).status === 409);
const cfg = (await call(null, 'GET', '/config?vue=supervision'));
check('/config donne les sites (supervision, sans secret)', cfg.body.sites?.some((x) => x.id === SID && x.name === NOM) && sansSecret(cfg) && sansIp(cfg));

// ---------- Rattachement ----------
check('rattachement à un site inconnu : 404', (await call(G, 'POST', '/local-sites/nulle-part/attach', { ids: ['clim-salle-1'] })).status === 404);
check('appareil inconnu : 400', (await call(G, 'POST', `/local-sites/${SID}/attach`, { ids: ['inconnu'] })).status === 400);
check('opérateur : rattachement refusé', (await call(O, 'POST', `/local-sites/${SID}/attach`, { ids: ['clim-salle-1'] })).status === 403);
const at = await call(G, 'POST', `/local-sites/${SID}/attach`, { ids: ['clim-salle-1'] });
check('gestionnaire : climatiseur rattaché au nouveau site', at.status === 200 && at.body.moved === 1 && at.body.items.find((x) => x.id === 'clim-salle-1')?.site === SID, at.body);
check('/devices donne le site de l\'équipement', (await dev('clim-salle-1')).site === SID);
const fd = (await call(null, 'GET', '/devices?vue=supervision')).body.find((d) => d.id === 'clim-salle-1');
check('supervision : site de l\'équipement', fd?.site === SID);

// ---------- Hors horaires par site ----------
const closed = Array.from({ length: 7 }, () => []);
const w = await call(G, 'POST', '/settings', { site: lampeSite, week: closed });
check('site de la lampe fermé toute la semaine', w.status === 200, w.body?.error);
check('lampe hors horaires (horaires de son site)', (await dev('lampe-hall')).offHoursNow === true);
check('climatiseur dans les horaires (site toujours occupé)', (await dev('clim-salle-1')).offHoursNow === false);
const al = liste(await call(A, 'GET', '/alerts'));
const off = al.find((a) => /Lampe hall/.test(a.title) && /hors horaires/.test(a.title));
const lampeName = start.sites.find((x) => x.id === lampeSite)?.name || l0.body.sites[0].name;
check('alerte préfixée du nom du site', off && off.title.startsWith(`${lampeName} · `), off?.title || al.map((a) => a.title));

// ---------- Chiffres par site ----------
const e1 = await call(null, 'GET', `/energy/today?site=${SID}&vue=supervision`), e0 = await call(null, 'GET', `/energy/today?site=${lampeSite}&vue=supervision`);
check('énergie du jour par site', e1.status === 200 && e0.status === 200 && Array.isArray(e1.body.hours), `${e1.status} ${e0.status}`);
check('énergie : site inconnu refusé (400)', (await call(null, 'GET', '/energy/today?site=nulle-part')).status === 400);
const sv = await call(null, 'GET', `/savings/summary?site=${SID}`);
check('économies du mois par site', sv.status === 200 && 'savedWh' in sv.body, sv.status);
check('économies : site inconnu refusé (400)', (await call(null, 'GET', '/savings/summary?site=nulle-part')).status === 400);
const pw = await call(null, 'GET', `/power?site=${SID}`);
check('courant par site', pw.status === 200 && pw.body.site === SID && sansIp(pw), pw.body?.site);
check('courant : site inconnu refusé (400)', (await call(null, 'GET', '/power?site=nulle-part')).status === 400);
const month = new Date().toISOString().slice(0, 7);
const bl = await call(G, 'GET', `/savings?month=${month}`);
check('bilan de l\'ensemble : une partie par site', bl.status === 200 && bl.body.sites?.length === start.sites.length + 1 && bl.body.sites.some((x) => x.id === SID && x.tariff === 120), bl.body?.sites);
const bs = await call(G, 'GET', `/savings?month=${month}&site=${SID}`);
check('bilan d\'un site : ses seuls équipements', bs.status === 200 && bs.body.devices.every((d) => d.site === SID || d.siteName === NOM) && bs.body.devices.some((d) => d.id === 'clim-salle-1'), bs.body?.devices?.map((d) => d.id));
check('bilan : site inconnu refusé (400)', (await call(G, 'GET', `/savings?month=${month}&site=nulle-part`)).status === 400);
const x = await fetch(`${B}/api/savings/report.xlsx?month=${month}`, { headers: { Cookie: G } });
const names = sheetNames(Buffer.from(await x.arrayBuffer()));
check('classeur : une feuille par site', x.status === 200 && names.includes(NOM) && names.includes(lampeName.slice(0, 31)), names);

// ---------- Réglages et jours fériés d'un site ----------
const st = await call(G, 'POST', '/settings', { site: SID, siteName: 'Annexe bis', tariffPerKwh: 90 });
const c2 = (await call(A, 'GET', '/config')).body;
check('réglages d\'un autre site : nom et tarif', st.status === 200 && c2.sites.find((x) => x.id === SID)?.name === 'Annexe bis' && c2.sites.find((x) => x.id === SID)?.tariffPerKwh === 90, st.body?.error);
check('premier site inchangé', c2.siteName === start.sites[0].name && c2.tariffPerKwh === start.sites[0].tariffPerKwh, [c2.siteName, c2.tariffPerKwh]);
const cur = c2.currency;
check('semaine invalide : 400, rien d\'enregistré', (await call(G, 'POST', '/settings', { site: SID, week: 'x', currency: 'EUR' })).status === 400 && (await call(A, 'GET', '/config')).body.currency === cur);
check('nom pris par un autre site : 409', (await call(G, 'POST', '/settings', { site: SID, siteName: start.sites[0].name })).status === 409);
check('réglages : site inconnu (400)', (await call(G, 'POST', '/settings', { site: 'nulle-part', siteName: 'x' })).status === 400);
const h = await call(G, 'POST', `/calendar/holidays?site=${SID}`, { date: `${new Date().getFullYear() + 1}-01-02`, name: 'Fête locale' });
const mainHol = (await call(null, 'GET', `/calendar?site=${lampeSite}`)).body.holidays;
check('jour férié propre au site', h.status === 200 && h.body.site === SID && h.body.holidays.some((x) => x.name === 'Fête locale') && !mainHol.some((x) => x.name === 'Fête locale'), h.body?.error);
check('jour férié retiré', (await call(G, 'DELETE', `/calendar/holidays/${new Date().getFullYear() + 1}-01-02?site=${SID}`)).body?.holidays?.every((x) => x.name !== 'Fête locale'));
check('calendrier : site inconnu (400)', (await call(null, 'GET', '/calendar?site=nulle-part')).status === 400);

// ---------- Champ « site » des fiches ----------
check('fiche : site inconnu refusé (400)', (await call(G, 'POST', '/devices/clim-salle-1/settings', { site: 'nulle-part' })).status === 400);
const back = await call(G, 'POST', '/devices/clim-salle-1/settings', { site: lampeSite });
check('fiche : retour du climatiseur sur le site de la lampe', back.status === 200 && (await dev('clim-salle-1')).site === lampeSite, back.body?.error);
check('ajout d\'un module : site inconnu refusé (400)', (await call(A, 'POST', '/devices', { host: DEUX, site: 'nulle-part' })).status === 400);
const has2pm = (await call(A, 'GET', '/devices')).body.some((d) => d.host === DEUX);
if (!has2pm) {
  const ad = await call(A, 'POST', '/devices', { host: DEUX, name: 'Prises essai', type: 'outlet', site: SID });
  const ids = (ad.body?.added || []).map((d) => d.id || d);
  const chans = (await call(A, 'GET', '/devices')).body.filter((d) => d.host === DEUX);
  check('ajout d\'un module à deux relais sur le site : les deux canaux y sont', ad.status === 201 && chans.length === 2 && chans.every((d) => d.site === SID), `${ad.status} ${ad.body?.error || chans.map((d) => d.site)}`);
  for (const d of chans) await call(A, 'DELETE', `/devices/${d.id}`);
  void ids;
} else console.log('(module à deux relais déjà sur le banc : ajout non essayé)');

// capteur : ajout sur le site, puis changement de site par sa fiche
await fetch(`${SIM.lampe}/sim/blu?motion=0&silent=none&remove=none&battery=100`).catch(() => {});
const found = (await call(A, 'POST', '/sensors/discover')).body?.sensors || [];
const free = found.find((s) => !s.added && !s.known);
if (free) {
  const sa = await call(A, 'POST', '/sensors', { addr: free.addr, host: free.host, name: 'Capteur essai site', site: SID });
  check('capteur ajouté sur le site', sa.status === 201 && sa.body.site === SID, `${sa.status} ${sa.body?.site || sa.body?.error}`);
  const sf = (await call(null, 'GET', '/sensors?vue=supervision')).body.find((s) => s.id === sa.body?.id);
  check('supervision : site du capteur', sf?.site === SID);
  const se = await call(G, 'POST', `/sensors/${sa.body?.id}/settings`, { site: lampeSite });
  check('fiche du capteur : changement de site', se.status === 200 && se.body.site === lampeSite, se.body?.site || se.body?.error);
  check('fiche du capteur : site inconnu (400)', (await call(G, 'POST', `/sensors/${sa.body?.id}/settings`, { site: 'nulle-part' })).status === 400);
  await call(A, 'DELETE', `/sensors/${sa.body?.id}`);
} else console.log('(aucun capteur libre sur le module simulé : essai du capteur non fait)');

// ---------- Journal ----------
const ev = liste(await call(A, 'GET', '/events?limit=100'));
check('journal : site ajouté, avec l\'auteur', ev.some((e) => e.text === `Site ${NOM} ajouté` && e.by), ev.slice(0, 5).map((e) => e.text));
check('journal : rattachement inscrit', ev.some((e) => /Appareils rattachés au site/.test(e.text)));

// ---------- Retrait ----------
await call(G, 'POST', `/local-sites/${SID}/attach`, { ids: ['clim-salle-1'] });
check('retrait d\'un site encore utilisé : 409', (await call(A, 'DELETE', `/local-sites/${SID}`)).status === 409);
check('premier site : retrait refusé (409)', (await call(A, 'DELETE', '/local-sites/principal')).status === 409);
check('gestionnaire : retrait refusé (administrateur)', (await call(G, 'DELETE', `/local-sites/${SID}`)).status === 403);
await call(G, 'POST', `/local-sites/${climSite}/attach`, { ids: ['clim-salle-1'] });
const rm = await call(A, 'DELETE', `/local-sites/${SID}`);
check('retrait du site vide', rm.status === 200 && !rm.body.sites.some((x) => x.id === SID), rm.body?.error);
check('site retiré : 404', (await call(A, 'DELETE', `/local-sites/${SID}`)).status === 404);
check('journal : site retiré', liste(await call(A, 'GET', '/events?limit=20')).some((e) => e.text === 'Site Annexe bis retiré'));

// ---------- Remise en état ----------
await call(G, 'POST', '/settings', { site: lampeSite, week: mainWeek });
await attendre(100);
const end = (await call(A, 'GET', '/local-sites')).body;
check('banc remis en état (sites et rattachements)', end.sites.length === start.sites.length && (await dev('clim-salle-1')).site === climSite && (await dev('lampe-hall')).site === lampeSite
  && JSON.stringify((await call(null, 'GET', `/calendar?site=${lampeSite}`)).body.week) === JSON.stringify(mainWeek));
fin();

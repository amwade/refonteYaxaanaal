// Administration : sites, passerelles et intégrations, utilisateurs, système, maintenance, interventions, compte de l'utilisateur.
// Chaque action (adresse et corps exacts), chaque refus affiché, chaque droit, les états vides et d'erreur, et les secrets qui ne restent pas.
import { attendre, check, compte, fin, ouvrir, releve } from './outils/ecran.mjs';

const seulement = process.argv.slice(2); // node tests/administration.mjs sites users : quelques parties seulement
const partie = async (nom, faire) => { if (!seulement.length || seulement.includes(nom)) await faire(); };
const fenetre = (e) => e.texte('#modal');
const ouverte = (e) => e.$('#modal').hasAttribute('open');
const bouton = (e, texte, dans = '.main') => e.$$(`${dans} button, ${dans} a`).find((b) => b.textContent.replace(/\s+/g, ' ').trim() === texte);
const ligne = (e, texte, sel = '.site-row, .setting-row, tr') => e.$$(sel).find((x) => x.textContent.includes(texte));
const pareil = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const echap = (e) => e.$('#modal').dispatchEvent(new e.win.Event('cancel', { cancelable: true }));
const aCote = (e) => { const d = e.$('#modal'); d.dispatchEvent(new e.win.Event('pointerdown', { bubbles: true })); d.dispatchEvent(new e.win.MouseEvent('click', { bubbles: true })); };
// Aucun secret dans le stockage du navigateur
const stocke = (e) => JSON.stringify({ ...e.win.localStorage }) + JSON.stringify({ ...e.win.sessionStorage });
const refus = (statut, error, plus = {}) => ({ statut, corps: { error, ...plus } });
const M = 60000;

// ----- Jeux de données -----
const cfg = releve('/config'), locaux = releve('/local-sites');
const annexe = { ...cfg.sites[0], id: 'annexe', name: 'Annexe', main: false, city: 'Thiès', kind: 'professional', kindLabel: 'Professionnel', tariffPerKwh: null, manualTariff: null };
const deuxSites = { 'GET /config': { ...cfg, sites: [...cfg.sites, annexe] }, 'GET /local-sites': { ...locaux, sites: [...locaux.sites, annexe] } };
const etatSite = (plus = {}) => ({ name: 'Lycée de Thiès', version: '1.0.0', startedAt: Date.now() - 5 * 3600000, offHours: true, currency: 'FCFA', commands: true, energy: { todayWh: 12400, powerW: 840 },
  devices: [{ id: 'd1', name: 'Climatiseur proviseur', room: 'Bureau', typeLabel: 'Climatiseur', online: true, on: true, relay: true, powerW: 840, todayWh: 6100, offHoursNow: true }, { id: 'd2', name: 'Pompe', room: '', typeLabel: 'Pompe', online: false, on: false, relay: true, powerW: null, todayWh: 0 }, { id: 'd3', name: 'Mesure cuisine', room: 'Cuisine', typeLabel: 'Autre', online: true, on: false, relay: false, powerW: 0, todayWh: 300 }],
  parts: [], power: { state: 'low', since: Date.now() - 20 * M, voltage: 198, monthCuts: 2 }, savings: { savedWh: 5200, savedCost: 780, cuts: 3 }, alerts: [{ level: 'critical', title: 'Intrusion', text: 'Zone Hall' }, { level: 'warning', title: 'Équipement hors horaires', text: 'Climatiseur proviseur' }],
  alarms: [{ name: 'Centrale', online: true, partitions: [{ name: 'Rez-de-chaussée', label: 'Armée', arming: 'away', alarm: true }] }], access: { terminals: 2, online: 1, today: 14, refusedToday: 1 }, cameras: { total: 4, online: 3 }, backup: { key: true, auto: true, lastOk: Date.now() - 3 * 3600000, failing: false, describe: 'chaque nuit à 2 h' }, ...plus });
const distant = { id: 's1', name: 'Lycée de Thiès', state: 'ok', lastSeen: Date.now() - 20000, commands: true, siteUrl: 'https://192.168.1.20:3443', report: etatSite() };
const invite = { id: 's2', name: 'Mairie de Mbour', state: 'invited', lastSeen: null, invitedUntil: Date.now() + 20 * 3600000, commands: false, siteUrl: null, report: null };
const console_ = { ...releve('/sites'), mode: 'console', sites: [distant, invite] };
const suivi = { 'GET /sites': console_, 'GET /sites/:id': ({ id }) => console_.sites.find((s) => s.id === id) };

// ===== Sites et bâtiments =====
await partie('sites', async () => {
  let e = await ouvrir({ page: 'sites', role: 'admin' });
  check('sites : titre, phrase et bouton de la maquette', e.texte('.head') === 'Sites et bâtimentsConsultez les sites et leurs passerelles.Paramétrer le site', e.texte('.head'));
  check('sites : ordre des blocs, état des sites, organisation, puis les ajouts', /État des sites.*Organisation du site sélectionné.*Bâtiment.*Sites de cette passerelle/.test(e.texte()), e.texte().slice(0, 400));
  check('sites : un bâtiment par ligne, avec capteurs, espaces et appareils', pareil(e.$$('.main table')[0] && e.$$('.main table th').slice(0, 4).map((x) => x.textContent), ['Bâtiment', 'Capteurs', 'Espaces', 'Appareils']) && e.$$('.main tbody tr').slice(0, 2).map((x) => x.textContent).join('|') === 'Bâtiment A222|Bâtiment B012', e.$$('.main tbody tr').map((x) => x.textContent).join('|'));
  check('sites : un seul site, pas de rattachement ni de retrait', !bouton(e, 'Rattacher des appareils') && !bouton(e, 'Retirer') && bouton(e, 'Ajouter un site'));
  check('sites : pas de console, pas de tableau de suivi', !e.$('#suivi-passerelles'));
  check('sites : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  // Paramètres du site
  let envoye = null;
  e = await ouvrir({ page: 'sites', role: 'manager', ui: 'home', api: { 'POST /settings': ({ corps }) => { envoye = corps; return cfg; } } });
  check('Connect Home, gestionnaire : le bouton Paramétrer le site est là', Boolean(bouton(e, 'Paramétrer le site')));
  check('gestionnaire : pas d\'ajout de site', !bouton(e, 'Ajouter un site'));
  e.cliquer('texte:Paramétrer le site'); await attendre(30);
  check('paramètres : l\'objectif et le tarif de la maquette en premier', pareil(e.$$('#modal label').slice(0, 2).map((x) => x.textContent), ['Objectif mensuel en kWh', 'Tarif manuel en FCFA/kWh']) && fenetre(e).startsWith('Paramètres du site'), e.$$('#modal label').map((x) => x.textContent));
  check('paramètres : valeurs du site', e.$('#modal [name=tariffPerKwh]').value === '100' && e.$('#modal [name=siteName]').value === cfg.sites[0].name);
  e.soumettre(); await attendre(40);
  check('paramètres sans changement : fermée, rien d\'envoyé', !ouverte(e) && envoye === null);
  e.cliquer('texte:Paramétrer le site'); await attendre(30);
  e.remplir('#modal [name=objectiveKwh]', '320'); await attendre(10);
  check('paramètres : montant équivalent de l\'objectif', fenetre(e).includes('Soit environ 32 000 FCFA par mois au tarif actuel'), fenetre(e).slice(0, 400));
  e.remplir('#modal [name=city]', ' Dakar '); e.remplir('#modal [name=kind]', 'residential'); e.remplir('#modal [name=address]', 'Rue 10'); e.remplir('#modal [name=tariffPerKwh]', '');
  const lues = e.appels.filter((a) => a.chemin === '/config').length;
  e.soumettre(); await e.jusqua(() => !ouverte(e));
  check('paramètres : seuls les champs changés partent, avec le site', pareil(envoye, { site: 'principal', objectiveKwh: 320, tariffPerKwh: null, city: 'Dakar', kind: 'residential', address: 'Rue 10' }), envoye);
  check('paramètres : configuration relue, message', e.appels.filter((a) => a.chemin === '/config').length > lues && e.texte('#toast') === 'Paramètres du site enregistrés');
  check('paramètres : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  e = await ouvrir({ page: 'sites', role: 'manager', api: { 'POST /settings': refus(409, 'Un site porte déjà ce nom') } });
  e.cliquer('texte:Paramétrer le site'); await attendre(30);
  e.remplir('#modal [name=siteName]', ''); e.soumettre(); await attendre(30);
  check('paramètres : nom vide refusé sur place', fenetre(e).includes('Donnez un nom au site') && !e.appel('POST /settings'));
  e.remplir('#modal [name=siteName]', 'Annexe'); e.soumettre(); await e.jusqua(() => e.$('#modal .form-erreur')?.textContent.includes('déjà'));
  check('paramètres : refus du serveur affiché, fenêtre gardée', ouverte(e) && fenetre(e).includes('Un site porte déjà ce nom'));
  e.remplir('#modal [name=objectiveKwh]', '0.5'); e.soumettre(); await attendre(30);
  check('paramètres : objectif trop petit refusé', fenetre(e).includes('1 kWh au moins'));
  e.fermer();

  // Abonnement : le tarif manuel n'est pas celui qui compte
  e = await ouvrir({ page: 'sites', role: 'manager', api: { 'GET /config': { ...cfg, sites: [{ ...cfg.sites[0], tariffPlan: { code: 'DPP' }, tariffPerKwh: 136.49, manualTariff: 100 }] } } });
  e.cliquer('texte:Paramétrer le site'); await attendre(30);
  check('paramètres : abonnement signalé à côté du tarif manuel', fenetre(e).includes('suit son abonnement Senelec (136,49 FCFA/kWh') && e.$('#modal [name=tariffPerKwh]').value === '100', fenetre(e).slice(0, 500));
  e.fermer();

  // Logo
  e = await ouvrir({ page: 'sites', role: 'manager', api: { 'GET /config': { ...cfg, sites: [{ ...cfg.sites[0], hasLogo: true }] }, 'POST /site-logo': { ok: true }, 'DELETE /site-logo': { ok: true } } });
  e.cliquer('texte:Paramétrer le site'); await attendre(30);
  check('logo : image du site affichée', e.$('#modal img')?.getAttribute('src').startsWith('/api/site-logo?site=principal'), e.$('#modal img')?.getAttribute('src'));
  const deposer = (f) => { const c = e.$('#modal input[type=file]'); Object.defineProperty(c, 'files', { value: [f], configurable: true }); c.dispatchEvent(new e.win.Event('change')); };
  deposer(new e.win.File(['x'], 'plan.pdf', { type: 'application/pdf' })); await attendre(20);
  check('logo : autre type de fichier refusé sur place', fenetre(e).includes('Choisissez une image PNG ou JPEG') && !e.appel('POST /site-logo'));
  deposer(new e.win.File([new Uint8Array(600 * 1024)], 'gros.png', { type: 'image/png' })); await attendre(20);
  check('logo : trop lourd refusé sur place', fenetre(e).includes('500 Ko au plus') && !e.appel('POST /site-logo'));
  deposer(new e.win.File(['image'], 'logo.png', { type: 'image/png' })); await e.jusqua(() => e.appel('POST /site-logo'));
  check('logo : envoyé tel quel pour le bon site', e.appel('POST /site-logo')?.recherche === '?site=principal' && e.appel('POST /site-logo').corps instanceof e.win.File);
  await e.jusqua(() => e.texte('#toast') === 'Logo enregistré');
  e.cliquer('texte:Retirer le logo'); await e.jusqua(() => e.appel('DELETE /site-logo'));
  check('logo : retrait', e.appel('DELETE /site-logo')?.recherche === '?site=principal');
  e.fermer();

  // Plusieurs sites
  let retrait = refus(409, 'Rattachez d\'abord ses appareils');
  e = await ouvrir({ page: 'sites', role: 'admin', api: { ...deuxSites, 'POST /local-sites': ({ corps }) => { envoye = corps; return { ...locaux, sites: [...locaux.sites, annexe, { ...annexe, id: 'maison', name: 'Maison' }], added: 'maison', moved: 3 }; },
    'POST /local-sites/:id/attach': ({ corps }) => { envoye = corps; return { ...locaux, moved: corps.ids.length }; }, 'DELETE /local-sites/:id': () => retrait } });
  check('deux sites : ville et type, tarif non renseigné', ligne(e, 'Annexe', '#sites-locaux .site-row').textContent.includes('Thiès · Professionnel · 0 appareil') && ligne(e, 'Annexe', '#sites-locaux .site-row').textContent.includes('tarif non renseigné'), ligne(e, 'Annexe', '#sites-locaux .site-row').textContent);
  check('deux sites : le premier ne se retire pas', !ligne(e, cfg.sites[0].name, '#sites-locaux .site-row').textContent.includes('Retirer'));
  const b = ligne(e, 'Annexe', '#sites-locaux .site-row').querySelector('.danger');
  e.cliquer(b); await attendre(20);
  check('retrait : une confirmation, rien d\'envoyé au premier appui', b.textContent.includes('Confirmer le retrait') && !e.appel('DELETE /local-sites/:id'));
  e.cliquer(b); await e.jusqua(() => e.$('#sites-locaux .error'));
  check('retrait refusé : raison affichée', e.texte('#sites-locaux').includes('Rattachez d\'abord ses appareils'));
  retrait = locaux; e.cliquer(b); await attendre(10); e.cliquer(b); await e.jusqua(() => e.texte('#toast').includes('retiré'));
  check('retrait : adresse du bon site, liste à jour', e.appel('DELETE /local-sites/:id').chemin === '/local-sites/annexe' && !ligne(e, 'Annexe', '#sites-locaux .site-row'));
  e.cliquer('texte:Ajouter un site'); await e.jusqua(() => e.$('#modal [name=bld]'));
  check('ajout : bâtiments avec leur site actuel', fenetre(e).includes('Bâtiment A3 appareils') || fenetre(e).includes('Bâtiment A'), fenetre(e));
  e.soumettre(); await attendre(20);
  check('ajout : nom demandé', fenetre(e).includes('Donnez un nom au site') && !e.appel('POST /local-sites'));
  e.remplir('#modal [name=name]', 'Maison'); e.remplir('#modal [name=hours][value=always]', true); e.remplir('#modal [name=tariffPerKwh]', '');
  const bld = e.$('#modal [name=bld]'); bld.checked = true; bld.dispatchEvent(new e.win.Event('change')); await attendre(10);
  e.soumettre(); await e.jusqua(() => !ouverte(e));
  check('ajout : corps exact', pareil(envoye, { name: 'Maison', hours: 'always', tariffPerKwh: null, buildings: ['Bâtiment A'] }), envoye);
  check('ajout : message et liste', e.texte('#toast') === 'Site Maison ajouté, 3 appareils rattachés' && Boolean(ligne(e, 'Maison', '#sites-locaux .site-row')), e.texte('#toast'));
  e.cliquer('texte:Rattacher des appareils'); await e.jusqua(() => e.$('#modal select'));
  e.remplir('#modal select', 'annexe'); await e.jusqua(() => e.$('#modal [name=id]'));
  e.soumettre(); await attendre(20);
  check('rattachement : au moins un appareil', fenetre(e).includes('Cochez au moins un appareil'));
  const coche = e.$('#modal [name=id][value=lampe-hall]'); coche.checked = true; coche.dispatchEvent(new e.win.Event('change')); await attendre(10);
  e.soumettre(); await e.jusqua(() => !ouverte(e));
  check('rattachement : site et appareils', e.appel('POST /local-sites/:id/attach').chemin === '/local-sites/annexe/attach' && pareil(envoye, { ids: ['lampe-hall'] }), envoye);
  check('plusieurs sites : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  // Droits
  e = await ouvrir({ page: 'sites', role: 'operator' });
  check('opérateur : lecture seule', !bouton(e, 'Paramétrer le site') && !e.$('#sites-locaux') && !e.appels.some((a) => a.chemin === '/local-sites'));
  e.fermer();
  e = await ouvrir({ page: 'sites', moi: compte('manager', { sites: ['local:annexe'] }), api: { 'GET /config': { ...cfg, siteName: 'Annexe', sites: [annexe] }, 'GET /local-sites': { sites: [annexe], items: [] }, 'GET /sites': { ...console_, restricted: true, local: undefined, sites: [] }, 'POST /settings': ({ corps }) => { envoye = corps; return { ...cfg, sites: [...cfg.sites, annexe] }; } } });
  check('compte limité à un site : ses sites seulement, pas d\'ajout', bouton(e, 'Paramétrer le site') && !bouton(e, 'Ajouter un site') && !e.$('#suivi-passerelles') && !e.texte().includes(cfg.sites[0].name));
  e.cliquer('texte:Paramétrer le site'); await attendre(30); e.remplir('#modal [name=city]', 'Mbour'); e.soumettre(); await e.jusqua(() => !ouverte(e));
  check('compte limité : règle son site, sans voir les autres dans la réponse', pareil(envoye, { site: 'annexe', city: 'Mbour' }) && !e.texte().includes(cfg.sites[0].name), envoye);
  e.fermer();
  e = await ouvrir({ page: 'sites', moi: compte('manager', { sites: ['s1'] }), api: { ...suivi, 'GET /sites': { ...console_, restricted: true, local: undefined, sites: [distant] } } });
  check('compte réservé aux autres passerelles : suivi seulement, aucune lecture d\'ici', e.$('#suivi-passerelles') && !bouton(e, 'Paramétrer le site') && !e.texte().includes('Organisation du site') && !e.appels.some((a) => ['/local-sites', '/devices', '/sensors', '/cameras'].includes(a.chemin)), e.appels.map((a) => a.chemin).join(' '));
  check('compte réservé : ni invitation ni retrait', !bouton(e, 'Ajouter une passerelle'));
  e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'sites', role: 'admin' });
  check('supervision avec session : page en lecture, sans réglage ni console', e.texte('h1') === 'Sites et bâtiments' && !bouton(e, 'Paramétrer le site') && !e.$('#sites-locaux') && !e.appels.some((a) => ['/sites', '/local-sites'].includes(a.chemin)), e.appels.map((a) => a.chemin).join(' '));
  e.fermer();

  // Console centrale
  let commande = { device: { on: false, powerW: 0 } };
  e = await ouvrir({ page: 'sites', role: 'admin', api: { ...suivi, 'POST /sites/:id/switch': ({ corps }) => { envoye = corps; return commande; }, 'POST /sites/:id': ({ corps }) => { envoye = corps; return distant; }, 'DELETE /sites/:id': { ok: true },
    'POST /sites/invite': ({ corps }) => { envoye = corps; return { site: { name: corps.name }, key: 'YAX1-clefessaiunique', expires: Date.now() + 86400000 }; }, 'POST /sites/:id/key': ({ corps }) => { envoye = corps; return { site: { name: 'Lycée de Thiès' }, key: 'YAX1-autreclef', expires: Date.now() + 86400000 }; } } });
  const suiviT = e.texte('#suivi-passerelles');
  check('console : chiffres des passerelles', suiviT.includes('Sites joignables2 sur 2') && /À traiter\d+1 urgente/.test(suiviT) && suiviT.includes('Courant anormal1'), suiviT.slice(0, 400));
  const l1 = ligne(e, 'Lycée de Thiès', '#suivi-passerelles tr').textContent;
  check('console : état, alertes, marche, alarme et courant d\'un site', l1.includes('Joignable') && l1.includes('1 urgente') && l1.includes('1 sur 3') && l1.includes('Intrusion') && l1.includes('Sous-tension depuis') && l1.includes('780 FCFA'), l1);
  check('console : site invité, clé en attente', ligne(e, 'Mairie de Mbour', '#suivi-passerelles tr').textContent.includes('clé valable jusqu\'au') && ligne(e, 'Mairie de Mbour', '#suivi-passerelles tr').textContent.includes('Aucun état reçu'));
  e.cliquer(ligne(e, 'Lycée de Thiès', '#suivi-passerelles tr').querySelector('.btn')); await e.jusqua(() => e.$('#modal .switch'));
  const f = fenetre(e);
  check('fiche : chiffres, alertes, équipements et état', f.includes('Équipements en marche1 sur 3') && f.includes('Zone Hall') && f.includes('Actif hors horaires') && f.includes('mesure seule') && f.includes('3 sur 4 caméras en ligne') && f.includes('1 sur 2 terminaux en ligne · 14 passages aujourd\'hui, 1 refusé'), f);
  check('fiche : un interrupteur seulement pour un relais joignable', e.$$('#modal .switch').length === 1);
  check('fiche : lien vers l\'espace client du site', e.$('#modal a.btn')?.getAttribute('href') === 'https://192.168.1.20:3443/admin/' && e.$('#modal a.btn').getAttribute('rel') === 'noopener noreferrer');
  e.cliquer('#modal .switch'); await e.jusqua(() => e.texte('#toast').includes('éteint'));
  check('fiche : commande envoyée, état mis à jour', pareil(envoye, { deviceId: 'd1', on: false }) && e.appel('POST /sites/:id/switch').chemin === '/sites/s1/switch' && e.$('#modal .switch').getAttribute('aria-checked') === 'false', envoye);
  commande = refus(409, 'Le site ne répond pas'); e.cliquer('#modal .switch'); await e.jusqua(() => e.$('#modal .error'));
  check('fiche : commande refusée, état inchangé', fenetre(e).includes('Le site ne répond pas') && e.$('#modal .switch').getAttribute('aria-checked') === 'false');
  e.cliquer('texte:Renommer'); await attendre(30);
  check('renommer : nom actuel', e.$('#modal [name=name]').value === 'Lycée de Thiès');
  e.remplir('#modal [name=name]', ' Lycée Malick Sy '); e.soumettre(); await e.jusqua(() => !ouverte(e));
  check('renommer : corps exact', pareil(envoye, { name: 'Lycée Malick Sy' }) && e.appel('POST /sites/:id').chemin === '/sites/s1');
  // Clé montrée une fois
  e.cliquer('texte:Ajouter une passerelle'); await attendre(30);
  check('ajout : adresse de la console proposée', e.$('#modal [name=url]').value === (console_.defaultUrl || ''), e.$('#modal [name=url]').value);
  e.soumettre(); await attendre(20);
  check('ajout : nom demandé', fenetre(e).includes('Donnez un nom au site'));
  e.remplir('#modal [name=name]', 'Mairie'); e.remplir('#modal [name=url]', 'https://192.168.1.10:3443'); e.soumettre(); await e.jusqua(() => e.$('#modal .code-clair'));
  check('ajout : corps exact, clé affichée', pareil(envoye, { name: 'Mairie', url: 'https://192.168.1.10:3443' }) && e.texte('#modal .code-clair') === 'YAX1-clefessaiunique');
  echap(e); aCote(e); await attendre(20);
  check('clé : ni Échap ni clic à côté ne ferment la fenêtre', ouverte(e) && fenetre(e).includes('YAX1-clefessaiunique'));
  check('clé : jamais dans le stockage du navigateur', !stocke(e).includes('YAX1-'));
  e.cliquer('texte:Terminer'); await attendre(30);
  check('clé : plus rien à l\'écran après fermeture', !ouverte(e) && !e.doc.body.textContent.includes('YAX1-'));
  e.cliquer(ligne(e, 'Lycée de Thiès', '#suivi-passerelles tr').querySelector('.btn')); await e.jusqua(() => bouton(e, 'Nouvelle clé', '#modal'));
  e.cliquer('texte:Nouvelle clé'); await attendre(30);
  check('nouvelle clé : nom du site, pas de champ Nom', fenetre(e).includes('Nouvelle clé · Lycée de Thiès') && !e.$('#modal [name=name]'));
  e.remplir('#modal [name=url]', 'https://192.168.1.10:3443'); e.soumettre(); await e.jusqua(() => e.$('#modal .code-clair'));
  check('nouvelle clé : adresse du site', e.appel('POST /sites/:id/key').chemin === '/sites/s1/key' && pareil(envoye, { url: 'https://192.168.1.10:3443' }));
  e.cliquer('texte:Terminer'); await attendre(20);
  e.cliquer(ligne(e, 'Lycée de Thiès', '#suivi-passerelles tr').querySelector('.btn')); await e.jusqua(() => bouton(e, 'Retirer', '#modal'));
  const r = bouton(e, 'Retirer', '#modal'); e.cliquer(r); await attendre(10); e.cliquer(r); await e.jusqua(() => !ouverte(e));
  check('retrait d\'un site : confirmé puis envoyé', e.appel('DELETE /sites/:id')?.chemin === '/sites/s1');
  check('console : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  e = await ouvrir({ page: 'sites', role: 'operator', api: { ...suivi, 'GET /sites/:id': { ...distant, commands: false } } });
  e.cliquer(ligne(e, 'Lycée de Thiès', '#suivi-passerelles tr').querySelector('.btn')); await e.jusqua(() => fenetre(e).includes('accepte pas'));
  check('fiche : commandes refusées par le site, aucun interrupteur, aucune gestion pour un opérateur', !e.$('#modal .switch') && fenetre(e).includes("n'accepte pas les commandes") && !bouton(e, 'Retirer', '#modal') && !bouton(e, 'Renommer', '#modal'));
  e.fermer();
  e = await ouvrir({ page: 'sites', role: 'admin', api: { ...suivi, 'GET /sites/:id': refus(404, 'Site inconnu') } });
  e.cliquer(ligne(e, 'Mairie de Mbour', '#suivi-passerelles tr').querySelector('.btn')); await e.jusqua(() => fenetre(e).includes('En attente du site'));
  check('fiche d\'un site invité : dit jusqu\'à quand vaut la clé', fenetre(e).includes('sa clé de rattachement est valable jusqu\'au'));
  e.fermer();
  e = await ouvrir({ page: 'sites', role: 'admin', api: { 'GET /sites': refus(500, 'Panne') } });
  check('console en erreur : dite dans l\'état des sites, le reste de la page marche', e.texte().includes('Autres passerelles : Panne') && Boolean(e.$('#sites-locaux')));
  e.fermer();
});

// ===== Passerelles et intégrations =====
await partie('settings', async () => {
  let envoye = null, rep = null;
  const https = releve('/https');
  let e = await ouvrir({ page: 'settings', role: 'admin', api: { 'POST /https': ({ corps }) => { envoye = corps; return rep || { ...https, ...corps }; }, 'POST /settings': ({ corps }) => { envoye = corps; return rep || { ...cfg, ...corps }; } } });
  await e.jusqua(() => e.$('#acces-https'));
  check('intégrations : titre de la maquette', e.texte('.head') === 'Paramètres & intégrationsInfrastructure hybride Edge–Cloud et catalogue multi-marques.', e.texte('.head'));
  check('intégrations : les trois lignes de la maquette puis les connecteurs, puis les ajouts', /Passerelle locale.*HTTPS obligatoire.*Synchronisation Cloud.*Connecteurs multi-marques.*Console centrale.*Console de l.éditeur.*Accès à distance et HTTPS.*Boîtiers de site.*Affichage et relevés/.test(e.texte()));
  check('intégrations : plus de démonstration', !/simul|démonstration|réinitialiser/i.test(e.texte()));
  check('intégrations : passerelle, adresse et équipements réels', e.$$('.main .setting-row')[0].textContent.includes('192.0.2.10:3444 · 4 équipements connectés') && e.$$('.main .setting-row')[0].textContent.includes('En ligne'), e.$$('.main .setting-row')[0].textContent);
  check('connecteurs : un module à deux relais compte une fois', /Modules et compteurs.*\d en ligne/.test(ligne(e, 'Modules et compteurs', '#connecteurs .site-row').textContent) && !/Shelly|Hikvision|Dahua|ZKTeco|Sonoff|Daikin|Aqara|Philips/.test(e.texte()), ligne(e, 'Modules et compteurs', '#connecteurs .site-row').textContent);
  check('connecteurs : pris en charge sans appareil, et non pris en charge', ligne(e, "Contrôle d'accès", '#connecteurs .site-row').textContent.includes('Aucun ajouté') && ['Zigbee', 'Matter', 'Modbus', 'BACnet', 'MQTT', 'Climatiseurs'].every((n) => e.$$('#connecteurs .site-row').find((x) => x.querySelector('b').textContent === n).textContent.includes('Non pris en charge')));
  check('HTTPS : certificat, empreinte et adresse', e.texte('#acces-https').includes('3D:78:03:3B') && e.texte('#acces-https').includes('https://192.0.2.10:3444') && e.texte('#acces-https').includes('Connecté en HTTP'));
  check('installation du certificat : lien', bouton(e, 'Installer le certificat')?.getAttribute('href') === '/certificat');
  const inter = (nom) => e.$$('.main .switch').find((x) => x.getAttribute('aria-label') === nom);
  e.cliquer(inter('HTTPS obligatoire sur le réseau local')); await e.jusqua(() => inter('HTTPS obligatoire sur le réseau local').getAttribute('aria-checked') === 'true');
  check('HTTPS obligatoire : corps exact', pareil(envoye, { force: true }));
  e.cliquer(inter('Connexion exigée pour la supervision')); await e.jusqua(() => inter('Connexion exigée pour la supervision').getAttribute('aria-checked') === 'true');
  check('connexion exigée : corps exact', pareil(envoye, { frontLogin: true }));
  rep = refus(409, "Ouvrez d'abord en HTTPS"); const avant = inter('HTTPS obligatoire sur le réseau local').getAttribute('aria-checked');
  e.cliquer(inter('HTTPS obligatoire sur le réseau local')); await e.jusqua(() => e.$('.main .error'));
  check('HTTPS refusé : raison affichée, état inchangé', e.texte().includes("Ouvrez d'abord en HTTPS") && inter('HTTPS obligatoire sur le réseau local').getAttribute('aria-checked') === avant);
  rep = null;
  e.remplir('#affichage select', 'business'); await e.jusqua(() => e.texte('#toast').includes('Interface'));
  check('interface par défaut : corps exact', pareil(envoye, { ui: 'business' }), envoye);
  e.remplir('#affichage [name=currency]', ' EUR '); await attendre(10); e.soumettre('#affichage form'); await e.jusqua(() => e.texte('#toast').includes('Monnaie'));
  check('monnaie : corps exact', pareil(envoye, { currency: 'EUR' }), envoye);
  envoye = null; e.remplir('#affichage [name=currency]', ''); await attendre(10); e.soumettre('#affichage form'); await attendre(20);
  check('monnaie vide refusée sur place', envoye === null && e.texte('#affichage').includes('Indiquez la monnaie'));
  rep = refus(403, 'Réservé'); e.remplir('#affichage select', 'nexus'); await e.jusqua(() => e.texte('#affichage').includes('Réservé'));
  check('interface refusée : ancien choix remis', e.$('#affichage select').value === 'business');
  check('sans console : deux façons de commencer', e.texte('.main').includes('Non rattaché') && bouton(e, 'Rattacher à une console') && !e.$('#liaison-console .switch'));
  check('aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  // Relevé d'usage vers la console de l'éditeur
  const cle = `YAXS1-${'k'.repeat(43)}`, sent = { v: 1, version: '1.0.0', sites: 2, devices: 4, devicesOnline: 3 };
  let usage = { enabled: false, everyMin: 5, sent }, refusUsage = refus(400, "Clé refusée par la console de l'éditeur");
  e = await ouvrir({ page: 'settings', role: 'admin', api: { 'GET /subscription': () => usage,
    'POST /subscription': ({ corps }) => { envoye = corps; return refusUsage || (usage = { enabled: true, url: corps.url, linkedAt: Date.now(), linkedBy: 'Essai', stopped: false, stoppedAt: null, lastSentAt: Date.now(), lastError: null, everyMin: 5, sent }); },
    'DELETE /subscription': () => (usage = { enabled: false, everyMin: 5, sent }) } });
  await e.jusqua(() => e.$('#releve-usage form'));
  check('relevé d\'usage : désactivé, ce qui partirait est montré', e.texte('#releve-usage').includes('Désactivé') && e.texte('#releve-usage').includes('version 1.0.0, 2 sites, 4 équipements, dont 3 en ligne'), e.texte('#releve-usage'));
  envoye = null; e.soumettre('#releve-usage form'); await attendre(20);
  check('relevé d\'usage : adresse et clé demandées', envoye === null && e.texte('#releve-usage').includes('Saisissez l'));
  e.remplir('#releve-usage [name=url]', ' https://console.exemple.sn '); e.remplir('#releve-usage [name=key]', cle); e.soumettre('#releve-usage form'); await e.jusqua(() => e.texte('#releve-usage').includes('Clé refusée'));
  check('relevé d\'usage refusé : raison affichée, clé effacée', pareil(envoye, { url: 'https://console.exemple.sn', key: cle }) && e.$('#releve-usage [name=key]').value === '' && e.$('#releve-usage [name=url]').value !== '');
  refusUsage = null; e.remplir('#releve-usage [name=key]', cle); e.soumettre('#releve-usage form'); await e.jusqua(() => !e.$('#releve-usage form'));
  check('relevé d\'usage activé : console et dernier envoi, clé ni affichée ni stockée', e.texte('#releve-usage').includes('console.exemple.sn') && e.texte('#releve-usage').includes('Dernier envoi réussi') && !e.doc.body.innerHTML.includes(cle) && !stocke(e).includes('YAXS1-'), e.texte('#releve-usage'));
  const retirer = () => bouton(e, 'Désactiver le relevé') || bouton(e, 'Confirmer la désactivation'); e.cliquer(retirer()); await attendre(10); check('désactivation : confirmation demandée', !e.appel('DELETE /subscription'));
  e.cliquer(retirer()); await e.jusqua(() => e.$('#releve-usage form'));
  check('relevé d\'usage désactivé', Boolean(e.appel('DELETE /subscription')) && e.texte('#releve-usage').includes('Désactivé'));
  check('relevé d\'usage : aucune erreur d\'écran', !e.erreurs.length, e.erreurs);
  e.fermer();
  e = await ouvrir({ page: 'settings', role: 'admin', api: { 'GET /subscription': { enabled: true, url: 'https://console.exemple.sn', linkedAt: Date.now() - 86400000, linkedBy: 'Essai', stopped: true, stoppedAt: Date.now(), lastSentAt: null, lastError: 'Clé refusée', everyMin: 5, sent } } });
  await e.jusqua(() => e.$('#releve-usage'));
  check('clé refusée : arrêt dit, nouvelle clé possible', e.texte('#releve-usage').includes('Arrêté') && Boolean(e.$('#releve-usage [name=key]')) && Boolean(bouton(e, 'Remplacer la clé')));
  e.fermer();

  // Rattachement à une console
  rep = refus(400, 'Clé invalide');
  e = await ouvrir({ page: 'settings', role: 'admin', api: { 'POST /sites/link': ({ corps }) => { envoye = corps; return rep; } } });
  await e.jusqua(() => bouton(e, 'Rattacher à une console')); e.cliquer('texte:Rattacher à une console'); await attendre(30);
  envoye = null; e.soumettre(); await attendre(20);
  check('rattachement : clé demandée', fenetre(e).includes('Collez la clé') && envoye === null);
  e.remplir('#modal [name=key]', ' YAX1-essai '); e.soumettre(); await e.jusqua(() => fenetre(e).includes('Clé invalide'));
  check('rattachement refusé : raison affichée', pareil(envoye, { key: 'YAX1-essai' }) && ouverte(e));
  rep = { console: { name: 'Siège' } }; e.soumettre(); await e.jusqua(() => !ouverte(e));
  check('rattachement : message, clé effacée de l\'écran et jamais stockée', e.texte('#toast').includes('« Siège »') && !e.doc.body.textContent.includes('YAX1-essai') && !stocke(e).includes('YAX1-'));
  e.fermer();

  const link = { linked: true, console: { name: 'Siège', host: '192.168.1.10:3443', pinned: true }, siteLabel: 'Lycée', linkedAt: Date.now() - 86400000, linkedBy: 'Essai', lastOk: Date.now() - 20000, lastError: null, lastCommand: { at: Date.now() - 60000, ok: true }, commands: false, siteUrl: '', revoked: false };
  let lien = link;
  e = await ouvrir({ page: 'settings', role: 'admin', api: { 'GET /sites': () => ({ ...releve('/sites'), mode: lien.linked ? 'site' : 'none', link: lien }), 'POST /sites/link/options': ({ corps }) => { envoye = corps; return rep?.statut ? rep : { ...lien, ...corps }; }, 'DELETE /sites/link': () => { lien = { linked: false }; return { ok: true }; } } });
  await e.jusqua(() => e.$('#liaison-console .switch')); rep = null;
  check('rattachée : état, dernier envoi, dernière commande', e.texte('#liaison-console').includes('certificat vérifié') && e.texte('#liaison-console').includes('exécutée') && ligne(e, 'Synchronisation Cloud').textContent.includes('Actif'));
  e.cliquer('#liaison-console .switch'); await e.jusqua(() => e.$('#liaison-console .switch').getAttribute('aria-checked') === 'true');
  check('commandes de la console : corps exact', pareil(envoye, { commands: true }));
  e.remplir('#liaison-console [name=siteUrl]', ' https://192.168.1.20:3443 '); e.soumettre('#liaison-console form'); await e.jusqua(() => e.texte('#toast') === 'Adresse enregistrée');
  check('adresse de retour : corps exact', pareil(envoye, { siteUrl: 'https://192.168.1.20:3443' }), envoye);
  rep = refus(400, 'Adresse invalide'); e.soumettre('#liaison-console form'); await e.jusqua(() => e.$('#liaison-console .error'));
  check('adresse refusée : raison affichée', e.texte('#liaison-console').includes('Adresse invalide'));
  const d = bouton(e, 'Détacher de la console'); e.cliquer(d); await attendre(10); check('détachement : confirmation demandée', !e.appel('DELETE /sites/link'));
  e.cliquer(d); await e.jusqua(() => bouton(e, 'Rattacher à une console')); check('détachée : page à jour', Boolean(e.appel('DELETE /sites/link')) && !e.$('#liaison-console .switch'));
  e.fermer();
  e = await ouvrir({ page: 'settings', role: 'admin', api: { 'GET /sites': { ...releve('/sites'), mode: 'site', link: { ...link, revoked: true } } } }); await e.jusqua(() => e.$('#liaison-console'));
  check('retirée par la console : dit deux fois, au même mot', ligne(e, 'Synchronisation Cloud').textContent.includes('Retiré') && e.texte('#liaison-console').includes("plus rien n'est envoyé")); e.fermer();
  e = await ouvrir({ page: 'settings', role: 'admin', api: suivi }); await e.jusqua(() => e.$('#liaison-console'));
  check('console centrale : nombre de passerelles suivies, pas de rattachement', ligne(e, 'Synchronisation Cloud').textContent.includes('2 passerelles suivies') && !bouton(e, 'Rattacher à une console')); e.fermer();

  // Boîtiers
  const boite = { id: 'b1', name: 'École', connected: true, since: Date.now() - 600000, seen: true, lastSeen: Date.now(), cameras: 2, alarms: 0, terminals: 1, meters: 0, modules: 0 };
  let supp = refus(409, "Retirez d'abord les 3 appareils de ce boîtier");
  e = await ouvrir({ page: 'settings', role: 'admin', api: { 'GET /boxes': [boite, { ...boite, id: 'b2', name: 'Annexe', connected: false, seen: false, lastSeen: null, cameras: 0, terminals: 0 }], 'POST /boxes': ({ corps }) => { envoye = corps; return { box: { ...boite, name: corps.name }, code: 'YAXB1-secret', local: true }; }, 'POST /boxes/:id/code': { box: boite, code: 'YAXB1-neuf', local: false }, 'DELETE /boxes/:id': () => supp } });
  await e.jusqua(() => ligne(e, 'École', '#boitiers .site-row'));
  check('boîtiers : appareils et état', ligne(e, 'École', '#boitiers .site-row').textContent.includes('2 caméras, 1 terminal · relié depuis') && ligne(e, 'Annexe', '#boitiers .site-row').textContent.includes('En attente de raccordement'));
  e.cliquer('texte:Ajouter un boîtier'); await attendre(30); e.soumettre(); await attendre(20); check('boîtier : nom demandé', fenetre(e).includes('Donnez un nom au boîtier'));
  e.remplir('#modal [name=name]', 'Poste'); e.soumettre(); await e.jusqua(() => e.$('#modal .code-clair'));
  check('boîtier : corps exact, commande affichée, adresse locale signalée', pareil(envoye, { name: 'Poste' }) && e.texte('#modal .code-clair') === 'node backend/tools/boitier.js YAXB1-secret' && fenetre(e).includes('Adresse du réseau local'));
  echap(e); aCote(e); await attendre(20); check('code du boîtier : ni Échap ni clic à côté', ouverte(e) && !stocke(e).includes('YAXB1'));
  e.cliquer('texte:Terminer'); await attendre(20); check('code du boîtier : effacé à la fermeture', !e.doc.body.textContent.includes('YAXB1'));
  e.cliquer(ligne(e, 'École', '#boitiers .site-row').querySelector('.btn')); await attendre(30);
  check('nouveau code : la coupure est dite avant', fenetre(e).includes('cesse de marcher tout de suite') && !e.appel('POST /boxes/:id/code'));
  e.soumettre(); await e.jusqua(() => e.$('#modal .code-clair')); check('nouveau code : du bon boîtier', e.appel('POST /boxes/:id/code').chemin === '/boxes/b1/code'); e.cliquer('texte:Terminer'); await attendre(20);
  const rb = ligne(e, 'École', '#boitiers .site-row').querySelector('.danger'); e.cliquer(rb); await attendre(10); e.cliquer(rb); await e.jusqua(() => e.$('#boitiers .error'));
  check('retrait d\'un boîtier refusé : raison affichée', e.texte('#boitiers').includes("Retirez d'abord"));
  supp = { ok: true }; e.cliquer(rb); await attendre(10); e.cliquer(rb); await e.jusqua(() => e.texte('#toast').includes('retiré')); check('retrait d\'un boîtier', e.appel('DELETE /boxes/:id').chemin === '/boxes/b1');
  check('boîtiers : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();

  e = await ouvrir({ page: 'settings', role: 'admin', api: { 'GET /https': refus(500, 'Lecture impossible'), 'GET /boxes': refus(500, 'Boîtiers illisibles'), 'GET /access': refus(500, 'x') } }); await e.jusqua(() => e.texte().includes('Boîtiers illisibles'));
  check('lectures en erreur : dites à leur place, avec un nouvel essai', e.texte().includes('Lecture impossible') && e.$$('.etat-essai').length === 2 && ligne(e, "Contrôle d'accès", '#connecteurs .site-row').textContent.includes('État non lu')); e.fermer();
  for (const [quoi, o] of [['gestionnaire', { role: 'manager' }], ['Connect Home', { role: 'admin', ui: 'home' }]]) { e = await ouvrir({ page: 'settings', ...o }); check(`intégrations : fermée (${quoi})`, !e.$('#connecteurs')); e.fermer(); }
});

// ===== Utilisateurs et rôles =====
await partie('users', async () => {
  const vue = releve('/auth/accounts'), acces = releve('/internet-access');
  const liste = [{ ...vue.accounts[0], username: 'admin', name: 'Essai admin' }, { ...vue.accounts[1], totp: true, backupLeft: 2, email: 'gest@exemple.sn', sites: ['local:annexe', 's1'] }, vue.accounts[2]];
  let comptes = { ...vue, accounts: liste, sites: [{ id: 's1', name: 'Lycée de Thiès' }] }, envoye = null, rep = null;
  const ecrire = (r) => ({ corps }) => { envoye = corps; return rep || (typeof r === 'function' ? r(corps) : r); };
  const api = { ...deuxSites, 'GET /auth/accounts': () => comptes, 'POST /auth/policy': ecrire((c) => ({ ...c, adminsWithout: 2 })), 'POST /auth/accounts': ecrire((c) => ({ ...liste[2], ...c, roleLabel: 'Opérateur' })),
    ...Object.fromEntries(['email', 'role', 'password', 'sites', 'internet'].map((k) => [`POST /auth/accounts/:u/${k}`, ecrire((c) => ({ ...liste[1], ...c }))])), 'DELETE /auth/accounts/:u': ecrire({ ok: true }), 'DELETE /auth/accounts/:u/2fa': ecrire(liste[1]),
    'POST /auth/support': ecrire({ password: 'MotSecretSupport', account: { roleLabel: 'Gestionnaire de site', expiresAt: Date.now() + 86400000 } }), 'DELETE /auth/support': ecrire({ ok: true }), 'POST /internet-access': ecrire(acces) };
  let e = await ouvrir({ page: 'users', role: 'admin', api }); await e.jusqua(() => e.$('#comptes') && e.$('#acces-internet'));
  const inter = '#securite-comptes .switch', modifier = async (nom) => { e.cliquer(ligne(e, nom, '#comptes tr').querySelector('.btn')); await attendre(30); };
  check('utilisateurs : tableau des rôles de la maquette en premier', e.$$('.main table')[0].querySelector('thead').textContent === 'RôlePérimètrePermissions' && pareil(e.$$('.main table')[0].querySelectorAll('tbody tr').length, 3) && /Rôle.*Comptes.*Sécurité des comptes.*Accès depuis Internet/.test(e.texte()));
  check('comptes : sites, codes restants, adresse', ligne(e, 'gest@', '#comptes tr').textContent.includes('Annexe, Lycée de Thiès') && ligne(e, 'gest@', '#comptes tr').textContent.includes('2 codes de secours restants'), ligne(e, 'gest@', '#comptes tr').textContent);
  check('mon compte : pas de Modifier sur soi', ligne(e, 'Essai admin', '#comptes tr').textContent.includes('Mon compte') && ligne(e, 'Essai admin', '#comptes tr').textContent.includes('Vous'));
  e.cliquer(inter); await e.jusqua(() => e.$(inter).getAttribute('aria-checked') === 'true');
  check('double authentification exigée : corps exact, reste à faire', pareil(envoye, { require2faAdmins: true }) && e.texte('#securite-comptes').includes("2 administrateurs ne l'ont pas encore"));
  rep = refus(409, "Activez-la d'abord"); e.cliquer(inter); await e.jusqua(() => e.$('#securite-comptes .error')); check('politique refusée : raison, état inchangé', e.$(inter).getAttribute('aria-checked') === 'true'); rep = null;
  const cases = e.$$('#acces-internet input'), c0 = cases[1]; c0.checked = false; c0.dispatchEvent(new e.win.Event('change')); await e.jusqua(() => e.appel('POST /internet-access'));
  check('accès depuis Internet : corps exact', pareil(envoye, { site: 'principal', module: 'video', role: 'operator', allowed: false }), envoye); await attendre(20);
  rep = refus(403, 'Refusé ici'); const c1 = e.$$('#acces-internet input')[0]; c1.checked = false; c1.dispatchEvent(new e.win.Event('change')); await e.jusqua(() => e.texte().includes('Refusé ici')); check('accès depuis Internet refusé : case remise', c1.checked === true); rep = null;

  // Ajout
  e.cliquer('texte:Ajouter un compte'); await attendre(30); envoye = null;
  const dire = async (t) => { e.soumettre(); await attendre(20); return fenetre(e).includes(t) && envoye === null; };
  check('ajout : nom demandé', await dire('Indiquez le nom')); e.remplir('#modal [name=name]', 'Awa');
  e.remplir('#modal [name=username]', 'é'); check('ajout : identifiant vérifié', await dire('3 à 32 caractères')); e.remplir('#modal [name=username]', 'Awa.Ndiaye');
  e.remplir('#modal [name=password]', 'court'); check('ajout : mot de passe trop court', await dire('trop court')); e.remplir('#modal [name=password]', 'phrase-longue'); check('ajout : confirmation différente', await dire('ne sont pas identiques'));
  e.remplir('#modal [name=password2]', 'phrase-longue'); e.soumettre(); await e.jusqua(() => !ouverte(e));
  check('ajout : corps exact', pareil(envoye, { name: 'Awa', username: 'awa.ndiaye', password: 'phrase-longue', role: 'operator', email: '' }), envoye);
  check('ajout : mot de passe ni à l\'écran ni stocké', !e.doc.body.innerHTML.includes('phrase-longue') && !stocke(e).includes('phrase-longue'));

  // Modification
  await modifier('gest@'); check('modifier : adresse actuelle, toutes les actions', e.$('#modal [name=email]').value === 'gest@exemple.sn' && ['Changer le rôle', 'Sites permis', 'Réinitialiser le mot de passe', 'Accès depuis Internet', 'Retirer la double authentification', 'Supprimer le compte'].every((t) => bouton(e, t, '#modal')));
  e.remplir('#modal [name=email]', ''); e.soumettre(); await e.jusqua(() => !ouverte(e)); check('adresse : corps exact', pareil(envoye, { email: '' }) && e.appel('POST /auth/accounts/:u/email').chemin === '/auth/accounts/gest/email');
  await modifier('gest@'); e.cliquer('texte:Changer le rôle'); await attendre(30); e.remplir('#modal [value=operator]', true); e.soumettre(); await e.jusqua(() => !ouverte(e)); check('rôle : corps exact', pareil(envoye, { role: 'operator' }), envoye);
  await modifier('gest@'); e.cliquer('texte:Réinitialiser le mot de passe'); await attendre(30); e.remplir('#modal [name=password]', 'nouveau-mot'); e.remplir('#modal [name=password2]', 'nouveau-mot'); e.soumettre(); await e.jusqua(() => !ouverte(e)); check('mot de passe : corps exact', pareil(envoye, { password: 'nouveau-mot' }));
  await modifier('gest@'); e.cliquer(bouton(e, 'Accès depuis Internet', '#modal')); await attendre(30); e.remplir('#modal [name=internet-alarme][value=state]', true); e.soumettre(); await e.jusqua(() => !ouverte(e)); check('exception Internet : corps exact', pareil(envoye, { video: 'role', alarme: 'state', acces: 'role', interieurs: 'role' }), envoye);
  const site = (v) => e.$(`#modal [name=site][value="${v}"]`), cocher = async (v, on) => { const c = site(v); c.checked = on; c.dispatchEvent(new e.win.Event('change')); await attendre(10); };
  await modifier('gest@'); e.cliquer('texte:Sites permis'); await attendre(30);
  check('sites permis : état du compte', !e.$('#modal [name=all]').checked && !site('local').checked && site('local:annexe').checked && site('s1').checked && !site('local:principal').checked);
  await cocher('local:annexe', false); await cocher('s1', false); envoye = null; e.soumettre(); await attendre(20); check('sites permis : au moins un', fenetre(e).includes('Cochez au moins un site') && envoye === null);
  await cocher('local:annexe', true); await cocher('local', true); check('tous les sites d\'ici cochent chacun, sans choix à part', site('local:principal').checked && site('local:principal').disabled);
  e.soumettre(); await e.jusqua(() => !ouverte(e)); check('sites permis : « local » absorbe les siens', pareil(envoye, { sites: ['local'] }), envoye);
  await modifier('gest@'); e.cliquer('texte:Sites permis'); await attendre(30); const t = e.$('#modal [name=all]'); t.checked = true; t.dispatchEvent(new e.win.Event('change')); await attendre(10); e.soumettre(); await e.jusqua(() => !ouverte(e)); check('tous les sites : liste vide côté serveur', pareil(envoye, { sites: null }));
  await modifier('gest@'); let b = bouton(e, 'Retirer la double authentification', '#modal'); e.cliquer(b); await attendre(10); e.cliquer(b); await e.jusqua(() => !ouverte(e)); check('retrait de la double authentification', e.appel('DELETE /auth/accounts/:u/2fa')?.chemin === '/auth/accounts/gest/2fa');
  rep = refus(409, 'Dernier administrateur'); await modifier('gest@'); b = bouton(e, 'Supprimer le compte', '#modal'); e.cliquer(b); await attendre(10); check('suppression : confirmation demandée', !e.appel('DELETE /auth/accounts/:u')); e.cliquer(b); await e.jusqua(() => e.$('#modal .error')); check('suppression refusée : raison affichée', fenetre(e).includes('Dernier administrateur'));
  rep = null; e.cliquer(b); await attendre(10); e.cliquer(b); await e.jusqua(() => !ouverte(e)); check('suppression : bon compte', e.appel('DELETE /auth/accounts/:u').chemin === '/auth/accounts/gest');

  // Accès support
  e.cliquer('texte:Ouvrir un accès support'); await attendre(30); e.remplir('#modal select', '5'); e.remplir('#modal [value=manager]', true); e.soumettre(); await e.jusqua(() => e.$('#modal .code-clair'));
  check('accès support : corps exact, mot de passe montré', pareil(envoye, { days: 5, role: 'manager' }) && e.texte('#modal .code-clair') === 'MotSecretSupport', envoye);
  echap(e); aCote(e); await attendre(20); check('mot de passe support : ni Échap ni clic à côté, jamais stocké', ouverte(e) && !stocke(e).includes('MotSecret'));
  e.cliquer('texte:Terminer'); await attendre(20); check('mot de passe support : effacé à la fermeture', !e.doc.body.innerHTML.includes('MotSecret'));
  check('utilisateurs : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();
  comptes = { ...comptes, mail: true, accounts: [...liste, { ...vue.accounts[0], username: 'support', name: 'Support fournisseur', support: true, expiresAt: Date.now() + 86400000, sessions: 1 }] };
  e = await ouvrir({ page: 'users', role: 'admin', api }); await e.jusqua(() => e.$('#comptes'));
  check('support ouvert : hors de la liste, sessions dites', !e.texte('#comptes').includes('Support fournisseur') && e.texte('#securite-comptes').includes('1 session ouverte') && e.texte('#securite-comptes').includes('Alertes, Destinataires'));
  b = bouton(e, "Fermer l'accès maintenant"); e.cliquer(b); await attendre(10); e.cliquer(b); await e.jusqua(() => e.appel('DELETE /auth/support')); check('support : fermeture confirmée', Boolean(e.appel('DELETE /auth/support'))); e.fermer();
  e = await ouvrir({ page: 'users', moi: compte('admin', { username: 'support', support: true }), api }); await e.jusqua(() => e.$('#comptes'));
  check('compte support : aucune action sur les comptes', !bouton(e, 'Ajouter un compte') && !bouton(e, 'Modifier') && !bouton(e, "Fermer l'accès maintenant") && e.$(inter).disabled); e.fermer();
  e = await ouvrir({ page: 'users', role: 'admin', api: { 'GET /auth/accounts': refus(500, 'Comptes illisibles') } }); await e.jusqua(() => e.texte().includes('Comptes illisibles')); check('comptes en erreur : rôles gardés, nouvel essai', Boolean(e.$('.etat-essai')) && e.texte().includes('Pilotage limité')); e.fermer();
  e = await ouvrir({ page: 'users', role: 'manager' }); check('utilisateurs : fermée à un gestionnaire', !e.appels.some((a) => a.chemin === '/auth/accounts')); e.fermer();
});

// ===== Système et sauvegardes =====
await partie('system', async () => {
  const sans = releve('/backup'), avec = { ...sans, key: { keyId: 'A1B2', createdAt: Date.now() - 86400000 }, auto: { ...sans.auto, enabled: true, next: Date.now() + 86400000 }, lastOk: Date.now() - 3600000, lastAuto: { ok: true, at: Date.now() - 3600000, size: 2097152, sent: { recipients: 2, sent: 1, tooBig: 1 } }, files: [{ name: 'yaxaanaal-auto-1.yaxsave', at: Date.now() - 3600000, size: 2097152, auto: true }], recipients: 2 };
  let copie = sans, envoye = null, rep = null;
  const ecrire = (r) => ({ corps }) => { envoye = corps; return rep || (typeof r === 'function' ? r(corps) : r); }, fichier = () => new Response('chiffré', { headers: { 'Content-Disposition': 'attachment; filename="essai.yaxsave"' } });
  const lisible = (e) => (...a) => { const r = fichier(...a); return new e.win.Response(r.body, { status: 200, headers: r.headers }); };
  let ecran = null; const doc = () => lisible(ecran)();
  const api = { 'GET /backup': () => copie, 'GET /auth/me': () => ({ ...releve('/auth/me'), user: parti ? null : compte('admin') }), 'POST /health/settings': ecrire((c) => ({ ...releve('/health'), settings: c })), 'POST /backup/key': ecrire(() => (copie = avec)), 'POST /backup/key/check': ecrire({ ok: true }), 'POST /backup/auto': ecrire((c) => ({ ...avec, auto: { ...avec.auto, ...c } })),
    'POST /backup/run': ecrire({ ...avec, result: { file: 'yaxaanaal-1.yaxsave', sent: null } }), 'POST /backup/download': doc, 'GET /backup/files/:nom': doc, 'POST /backup/restore': ecrire({ supervised: true }),
    'POST /backup/inspect': ecrire({ token: 'jeton-depot', summary: { createdAt: Date.now() - 1e8, reason: 'auto', site: 'École', devices: 4, cameras: 1, alarms: 0, terminals: 2, people: 12, accounts: 3, scenarios: 1, recipients: 2, https: true, files: 20, bytes: 3e6, keyId: 'A1B2' } }) };
  let parti = false;
  let e = ecran = await ouvrir({ page: 'system', role: 'admin', api }); await e.jusqua(() => e.$('#sauvegardes') && e.$('#etat-passerelle'));
  check('système : panneau de la maquette en premier, quatre lignes', e.texte('.head').startsWith('Système et sauvegardes') && pareil(e.$$('.main .panel')[0].querySelectorAll('.setting-row b').length, 4) && e.$$('.main .panel')[0].textContent.startsWith('InfrastructurePasserelle'), e.$$('.main .panel')[0].textContent);
  check('système : sauvegarde à configurer, dite partout', ligne(e, 'Aucune phrase de sauvegarde choisie').textContent.includes('À configurer') && !bouton(e, 'Télécharger une sauvegarde') && e.$('#sauvegardes .switch').disabled && bouton(e, 'Sauvegarder maintenant').disabled);
  check('état : disque, certificat, démarrages à surveiller', e.texte('#etat-passerelle').includes('65,3 % libre') && ligne(e, 'Démarrages en 24 h').textContent.includes('À surveiller') && e.texte('#etat-passerelle').includes('Aucun destinataire'));
  e.remplir('[name=diskWarnPct]', '5'); e.remplir('[name=diskCritPct]', '10'); await attendre(10); e.soumettre('#etat-passerelle form'); await attendre(20); check('seuils inversés refusés sur place', envoye === null && e.texte('#etat-passerelle').includes('Seuils de 1 à 50 %'));
  e.remplir('[name=diskWarnPct]', '20'); await attendre(10); e.soumettre('#etat-passerelle form'); await e.jusqua(() => envoye); check('seuils : corps exact', pareil(envoye, { diskWarnPct: 20, diskCritPct: 10 }), envoye);

  // Phrase
  e.cliquer('texte:Choisir la phrase'); await attendre(30); envoye = null;
  const dire = async (t) => { e.soumettre(); await attendre(20); return fenetre(e).includes(t) && envoye === null; };
  e.remplir('#modal [name=phrase]', 'court'); check('phrase : trop courte', await dire('12 caractères au moins'));
  e.cliquer('texte:Proposer une phrase'); await attendre(20); const phrase = e.$('#modal [name=phrase]').value;
  check('phrase proposée : six mots, affichée', phrase.split(' ').length === 6 && e.$('#modal [name=phrase]').type === 'text'); echap(e); aCote(e); await attendre(20); check('phrase proposée : ni Échap ni clic à côté', ouverte(e));
  check('phrase : à confirmer', await dire('ne sont pas identiques')); e.remplir('#modal [name=phrase2]', phrase); check('phrase : à noter', await dire('cochez la case'));
  e.remplir('#modal [name=noted]', true); e.soumettre(); await e.jusqua(() => !ouverte(e)); check('phrase : corps exact', pareil(envoye, { passphrase: phrase, replace: false }));
  check('phrase : ni à l\'écran, ni dans le stockage', !e.doc.body.innerHTML.includes(phrase) && !stocke(e).includes(phrase) && !e.texte('#toast').includes(phrase));
  await e.jusqua(() => bouton(e, 'Vérifier la phrase')); check('phrase choisie : état à jour', e.texte('#sauvegardes').includes('clé n° A1B2') && ligne(e, 'Dernière sauvegarde le').textContent.includes('Automatique'));
  rep = refus(403, 'Phrase incorrecte'); e.cliquer('texte:Vérifier la phrase'); await attendre(30); e.remplir('#modal [name=phrase]', 'fausse phrase'); e.soumettre(); await e.jusqua(() => fenetre(e).includes('Phrase incorrecte')); check('phrase fausse : dite', pareil(envoye, { passphrase: 'fausse phrase' })); rep = null; e.soumettre(); await e.jusqua(() => !ouverte(e)); check('phrase juste : dite', e.texte('#toast').includes('Phrase correcte'));
  e.cliquer('texte:Changer la phrase'); await attendre(30); check('changer : l\'ancienne phrase reste à garder', fenetre(e).includes("gardent l'ancienne phrase")); e.cliquer('texte:Annuler'); await attendre(20);

  // Automatiques, fichiers
  check('automatiques : dernier envoi, trop volumineux dit', e.texte('#sauvegardes').includes('envoyée à 1 destinataire sur 2, 1 trop volumineuse'));
  e.remplir('[name=frequency]', 'daily'); e.remplir('[name=hour]', '2'); e.remplir('[name=keep]', '99'); await attendre(10); envoye = null; e.soumettre('#sauvegardes form'); await attendre(20); check('automatiques : nombre gardé vérifié', envoye === null && e.texte('#sauvegardes').includes('de 1 à 60'));
  e.remplir('[name=keep]', '10'); e.remplir('[name=dir]', ' /mnt/usb '); await attendre(10); e.soumettre('#sauvegardes form'); await e.jusqua(() => envoye); check('automatiques : corps exact', pareil(envoye, { enabled: true, frequency: 'daily', hour: 2, keep: 10, dir: '/mnt/usb' }), envoye); await attendre(30);
  envoye = null; e.cliquer('#sauvegardes .switch'); await e.jusqua(() => envoye); check('automatiques : arrêt', envoye.enabled === false); await attendre(20);
  rep = refus(500, 'Dossier illisible'); e.cliquer('texte:Sauvegarder maintenant'); await e.jusqua(() => e.texte('#sauvegardes').includes('Dossier illisible')); check('sauvegarde en échec : raison affichée', true); rep = null; await attendre(20);
  e.cliquer('texte:Sauvegarder maintenant'); await e.jusqua(() => e.texte('#toast').includes('Sauvegarde faite')); check('sauvegarde faite', e.texte('#toast').includes('yaxaanaal-1.yaxsave'));
  e.cliquer('texte:Télécharger une sauvegarde'); await e.jusqua(() => e.texte('#toast').includes('Rangez-la')); check('téléchargement : demandé en POST', pareil(e.appel('POST /backup/download')?.corps, {}));
  e.cliquer(ligne(e, 'yaxaanaal-auto-1', '#sauvegardes .site-row').querySelector('.btn')); await e.jusqua(() => e.appel('GET /backup/files/:nom')); check('fichier du dossier : le bon', e.appel('GET /backup/files/:nom')?.chemin === '/backup/files/yaxaanaal-auto-1.yaxsave'); await attendre(30);

  // Restauration
  e.cliquer('texte:Restaurer'); await attendre(30); check('restauration : fichier demandé', await (async () => { envoye = null; return dire('Choisissez le fichier'); })());
  Object.defineProperty(e.$('#modal [type=file]'), 'files', { value: [new e.win.File(['x'], 'a.yaxsave')] }); e.remplir('#modal [name=phrase]', 'phrase été'); const f0 = e.win.fetch; let entetes = null; e.win.fetch = (u, o) => { if (String(u).includes('inspect')) entetes = o.headers; return f0(u, o); };
  rep = refus(403, 'Phrase incorrecte'); e.soumettre(); await e.jusqua(() => fenetre(e).includes('Phrase incorrecte')); check('restauration : phrase fausse dite', entetes['X-Yax-Phrase'] === encodeURIComponent('phrase été')); rep = null;
  e.soumettre(); await e.jusqua(() => fenetre(e).includes('Restaurer cette sauvegarde')); check('restauration : résumé avant de confirmer, rien de lancé', fenetre(e).includes('12 personnes') && fenetre(e).includes('École') && !e.appel('POST /backup/restore') && !e.doc.body.innerHTML.includes('phrase été'));
  e.soumettre(); await e.jusqua(() => fenetre(e).includes('Sauvegarde déposée')); check('restauration : jeton du dépôt', pareil(envoye, { token: 'jeton-depot' })); echap(e); await attendre(20); check('restauration en cours : fenêtre gardée', ouverte(e));
  check('système : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();
  e = await ouvrir({ page: 'system', role: 'admin', api: { 'GET /backup': refus(500, 'Sauvegarde illisible'), 'GET /health': refus(500, 'Mesures illisibles') } }); await e.jusqua(() => e.$$('.etat-essai').length === 2); check('système en erreur : dit à chaque bloc', e.texte().includes('Sauvegarde illisible') && e.texte().includes('Mesures illisibles')); e.fermer();
  e = await ouvrir({ page: 'system', role: 'manager' }); check('système : fermée à un gestionnaire', !e.appels.some((a) => a.chemin === '/backup')); e.fermer();
});

// ===== Maintenance =====
const STATUTS = [['todo', 'À planifier'], ['planned', 'Planifiée'], ['doing', 'En cours'], ['done', 'Terminée'], ['cancelled', 'Annulée']].map(([id, label]) => ({ id, label }));
await partie('maintenance', async () => {
  const eq = releve('/devices'), resultat = { at: Date.now() - 60000, by: 'Awa', site: 'principal', counts: { ok: 2, warn: 1, bad: 1 }, checks: [
    { id: 'gw:disk', group: 'passerelle', groupLabel: 'Passerelle', name: 'Disque', status: 'ok', text: '65 % libre', deviceId: null }, { id: 'dev:a', group: 'equipements', groupLabel: 'Équipements', name: 'Lampe hall', status: 'ok', text: 'Joignable', deviceId: 'a' },
    { id: 'dev:b', group: 'equipements', groupLabel: 'Équipements', name: 'Pompe', status: 'warn', text: 'Signal faible', deviceId: 'b' }, { id: 'dev:c', group: 'equipements', groupLabel: 'Équipements', name: 'Prise', status: 'bad', text: 'Injoignable', deviceId: 'c' }] };
  let envoye = null, rep = null;
  const api = { 'GET /devices': () => (Array.isArray(eq) ? eq.map((d, i) => (i ? d : { ...d, online: false })) : eq), 'GET /diagnostic': { at: null, checks: [] }, 'POST /diagnostic': ({ corps }) => { envoye = corps; return rep || resultat; } };
  let e = await ouvrir({ page: 'maintenance', role: 'admin', api }); await e.jusqua(() => e.texte('#dernier-diagnostic').includes('Aucun diagnostic'));
  const kpis = e.$$('.main .kpi').map((x) => x.textContent.replace(/\s+/g, ' ').trim());
  check('maintenance : titre, trois chiffres, tableau, interventions, puis le diagnostic', e.texte('.head').startsWith('MaintenanceInventaire et disponibilité des équipements.') && kpis.length === 3 && /Interventions.*Planifier une intervention.*Dernier diagnostic/.test(e.texte()), kpis);
  check('maintenance : un hors ligne à vérifier, interrupteurs de la maquette, fiche par le nom', kpis[2].includes('À vérifier') && e.$$('.main tbody tr').length === eq.length && e.$$('.main tbody .nom-lien').length === eq.length && Boolean(e.$('.main tbody .switch')), kpis);
  rep = refus(409, 'Un diagnostic est déjà en cours'); e.cliquer('texte:Lancer un diagnostic'); await e.jusqua(() => e.texte('#toast').includes('déjà en cours')); check('diagnostic déjà lancé : dit, pas de fenêtre', !ouverte(e)); rep = null; await attendre(20);
  e.cliquer('texte:Lancer un diagnostic'); await e.jusqua(() => ouverte(e)); check('diagnostic : site affiché', pareil(envoye, { site: 'principal' }), envoye);
  check('diagnostic : par groupe, défauts en tête', pareil(e.$$('#modal h3').map((x) => x.textContent), ['Passerelle', 'Équipements']) && pareil(e.$$('#modal .setting-row b').map((x) => x.textContent), ['Disque', 'Prise', 'Pompe', 'Lampe hall']) && fenetre(e).includes('2 contrôles normaux, 1 à surveiller, 1 en défaut'), fenetre(e));
  check('diagnostic : état écrit, pas seulement une couleur', ligne(e, 'Prise', '#modal .setting-row').textContent.includes('En défaut')); e.cliquer('texte:Fermer'); await attendre(20);
  check('dernier diagnostic : résumé sous les blocs', e.texte('#dernier-diagnostic').includes('1 en défaut')); e.cliquer('texte:Voir le résultat'); await attendre(20); check('dernier diagnostic : à revoir', ouverte(e)); e.cliquer('texte:Fermer'); await attendre(20);
  e.cliquer('texte:Planifier une intervention'); await attendre(40); check('planifier : mène aux interventions', e.texte('.head').startsWith('Interventions')); check('maintenance : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();
  e = await ouvrir({ page: 'maintenance', role: 'admin', api: { 'GET /devices': [], 'GET /diagnostic': refus(500, 'Résultat illisible') } }); await e.jusqua(() => e.texte('#dernier-diagnostic').includes('illisible')); check('maintenance vide et en erreur', e.texte().includes('Aucun équipement sur ce site.') && e.texte().includes('Aucun à vérifier')); e.fermer();
  e = await ouvrir({ page: 'maintenance', role: 'manager', api }); check('maintenance : fermée à un gestionnaire', !e.appels.some((a) => a.chemin.startsWith('/diagnostic'))); e.fermer();
});

// ===== Interventions =====
await partie('interventions', async () => {
  const x = { id: 'i1', title: 'Contrôle du compteur principal', date: '2026-12-28', status: 'todo', statusLabel: 'À planifier', site: 'principal', siteName: 'Site', deviceId: 'parti', deviceName: 'Ancienne pompe', note: 'Prévoir une échelle', createdAt: 1, createdBy: 'Awa', doneAt: null };
  let liste = [], envoye = null, rep = null;
  const ecrire = ({ corps, chemin }) => { envoye = corps; if (!rep) liste = [x]; return rep || { ...x, ...corps, chemin }; };
  const api = { 'GET /interventions': () => ({ list: liste, statuses: STATUTS }), 'POST /interventions': ecrire, 'POST /interventions/:id': ecrire, 'DELETE /interventions/:id': () => { liste = []; return { ok: true }; } };
  const e = await ouvrir({ page: 'interventions', role: 'admin', api }); await e.jusqua(() => e.$('.main table'));
  check('interventions : titre, colonnes de la maquette, liste vide dite', e.texte('.head') === 'InterventionsPlanifiez les opérations de maintenance.Nouvelle intervention' && pareil(e.$$('.main th').map((t) => t.textContent), ['Intervention', 'Statut', 'Date']) && e.texte().includes('Aucune intervention prévue'), e.texte('.head'));
  check('interventions : demandées pour le site affiché', e.appel('GET /interventions')?.params?.site === 'principal' || /site=principal/.test(JSON.stringify(e.appel('GET /interventions'))), e.appel('GET /interventions'));
  e.cliquer('texte:Nouvelle intervention'); await attendre(30); check('nouvelle : objet et date en premier, puis le reste', pareil(e.$$('#modal label').map((l) => l.textContent), ['Intervention', 'Date', 'Statut', 'Équipement concerné', 'Note']) && !e.$$('#modal .btn').some((b) => b.textContent.trim() === 'Supprimer') && bouton(e, 'Ajouter', '#modal'));
  e.soumettre(); await attendre(20); check('nouvelle : objet exigé', envoye === null && fenetre(e).includes("Indiquez l'intervention"));
  e.remplir('#modal [name=title]', ' Contrôle du compteur principal '); e.remplir('#modal [name=date]', '2026-12-28'); rep = refus(409, 'Carnet plein'); e.soumettre(); await e.jusqua(() => fenetre(e).includes('Carnet plein')); check('nouvelle : refus du serveur affiché, saisie gardée', e.$('#modal [name=title]').value.includes('Contrôle')); rep = null;
  e.soumettre(); await e.jusqua(() => !ouverte(e)); check('nouvelle : corps exact', pareil(envoye, { title: 'Contrôle du compteur principal', date: '2026-12-28', status: 'todo', note: '', deviceId: null, site: 'principal' }), envoye);
  await e.jusqua(() => ligne(e, 'Contrôle du compteur')); check('liste : objet, statut, date en jour/mois/année', /Contrôle du compteur principalAncienne pompe · Prévoir une échelleÀ planifier28\/12\/2026/.test(ligne(e, 'Contrôle du compteur').textContent), ligne(e, 'Contrôle du compteur').textContent);
  e.cliquer('.main .nom-lien'); await attendre(30); check('modifier : fiche remplie, équipement retiré gardé', e.$('#modal [name=note]').value === x.note && fenetre(e).includes('Ancienne pompe (retiré)'));
  e.remplir('#modal [name=status]', 'done'); e.soumettre(); await e.jusqua(() => !ouverte(e)); check('modifier : équipement retiré non renvoyé', pareil(envoye, { title: x.title, date: x.date, status: 'done', note: x.note }) && e.appel('POST /interventions/:id')?.chemin === '/interventions/i1', envoye);
  e.cliquer('.main .nom-lien'); await attendre(30); const s = () => e.$$('#modal .btn').find((b) => /Supprimer/.test(b.textContent)); e.cliquer(s()); await attendre(20); check('supprimer : confirmation d\'abord', !e.appel('DELETE /interventions/:id') && s().textContent.includes('Supprimer cette intervention')); e.cliquer(s()); await e.jusqua(() => !ouverte(e)); check('supprimer : fait', Boolean(e.appel('DELETE /interventions/:id')));
  check('interventions : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();
  const k = await ouvrir({ page: 'interventions', role: 'admin', api: { 'GET /interventions': refus(500, 'Carnet illisible') } }); await k.jusqua(() => k.$('.etat-essai')); check('interventions en erreur : dit, ajout fermé', k.texte().includes('Carnet illisible') && bouton(k, 'Nouvelle intervention').disabled); k.fermer();
});

// ===== Mon compte =====
await partie('mon-compte', async () => {
  const CODES = ['AAAA-1111', 'BBBB-2222'], SECRET = 'CLES ECRE TEDE';
  let moi = { ...compte('manager'), email: null, totp: false, backupLeft: 0, passwordSetAt: Date.now() }, exige = false, envoye = null, rep = null;
  const ecrire = (r) => ({ corps }) => { envoye = corps; return rep || r(corps); };
  const api = { 'GET /auth/me': () => ({ ...releve('/auth/me'), user: moi }), 'GET /auth/accounts': () => ({ ...releve('/auth/accounts'), policy: { require2faAdmins: exige } }), 'POST /auth/name': ecrire((c) => (moi = { ...moi, name: c.name })), 'POST /auth/email': ecrire((c) => (moi = { ...moi, email: c.email || null })), 'POST /auth/password': ecrire(() => ({ ok: true })), 'POST /auth/2fa/start': ecrire(() => ({ qr: '<svg viewBox="0 0 1 1"><path fill="currentColor" d="M0 0h1v1h-1z"/></svg>', secret: SECRET, uri: 'otpauth://totp/x' })),
    'POST /auth/2fa/enable': ecrire(() => { moi = { ...moi, totp: true, totpSince: Date.now(), backupLeft: 2 }; return { codes: CODES }; }), 'POST /auth/2fa/codes': ecrire(() => ({ codes: CODES })), 'POST /auth/2fa/disable': ecrire(() => { moi = { ...moi, totp: false, backupLeft: 0 }; return { ok: true }; }) };
  const entrer = async (e) => { e.cliquer(e.$$('[data-profil], .profile, .user').find(Boolean) || '.avatar'); await e.jusqua(() => ouverte(e)); e.cliquer(e.$$('#modal .profile-option').find((b) => b.textContent.startsWith('Mes informations'))); await e.jusqua(() => fenetre(e).startsWith(FICHE)); };
  const FICHE = 'Mes informations personnelles';
  const passe = async (e) => { e.cliquer('.profile'); await attendre(20); e.cliquer(e.$$('#modal .profile-option').find((b) => b.textContent.startsWith('Modifier mon mot de passe'))); await e.jusqua(() => e.$('#modal [name=password]')); };
  const r =(e, texte) => ligne(e, texte, '#modal .setting-row'), presser = async (e, dans, texte) => { e.cliquer([...r(e, dans).querySelectorAll('.btn')].find((b) => b.textContent.trim() === texte)); await attendre(20); };
  let e = await ouvrir({ page: 'dashboard', role: 'manager', api }); await entrer(e);
  check('mon compte : ouvert par le profil, trois lignes, conseil sans adresse', e.$$('#modal .setting-row').length === 3 && fenetre(e).includes('Sans adresse e-mail') && !e.appel('GET /auth/accounts'));
  await presser(e, 'Adresse e-mail', 'Modifier'); e.remplir('#modal [name=email]', ' a@b.sn '); e.soumettre(); await attendre(20); check('e-mail : mot de passe exigé', envoye === null && fenetre(e).includes('mot de passe actuel'));
  rep = refus(403, 'Mot de passe actuel incorrect'); e.remplir('#modal [name=current]', 'x'); e.soumettre(); await e.jusqua(() => fenetre(e).includes('incorrect')); rep = null; e.soumettre(); await e.jusqua(() => fenetre(e).startsWith(FICHE)); check('e-mail : corps exact, fiche relue', pareil(envoye, { email: 'a@b.sn', current: 'x' }) && r(e, 'Adresse e-mail').textContent.includes('a@b.sn'), envoye);
  await presser(e, 'Nom et prénom', 'Modifier'); e.remplir('#modal [name=name]', ' Awa Diop '); e.remplir('#modal [name=current]', 'ancien'); e.soumettre(); await e.jusqua(() => fenetre(e).startsWith(FICHE)); check('nom : corps exact, fiche relue', pareil(envoye, { name: 'Awa Diop', current: 'ancien' }) && r(e, 'Nom et prénom').textContent.includes('Awa Diop'), envoye);
  envoye = null; e.cliquer('texte:Fermer'); await attendre(20); await passe(e); e.remplir('#modal [name=current]', 'ancien');e.remplir('#modal [name=password]', 'nouveau-1'); e.remplir('#modal [name=password2]', 'nouveau-2'); e.soumettre(); await attendre(20); check('mot de passe : deux saisies différentes', envoye === null && fenetre(e).includes('ne sont pas identiques'));
  e.remplir('#modal [name=password2]', 'nouveau-1'); e.soumettre(); await e.jusqua(() => !ouverte(e)); check('mot de passe : corps exact, fenêtre fermée', pareil(envoye, { current: 'ancien', password: 'nouveau-1' }), envoye);
  await entrer(e);
  await presser(e, 'Double', 'Activer'); check('activation : aucun champ gardé de l\'étape d\'avant', e.$('#modal [name=current]').value === ''); e.remplir('#modal [name=current]', 'ancien'); e.soumettre(); await e.jusqua(() => e.$('#modal .adm-qr svg')); check('activation : QR code et clé', fenetre(e).includes(SECRET) && e.$('#modal a').getAttribute('href') === 'otpauth://totp/x');
  rep = refus(400, 'Code incorrect'); e.remplir('#modal [name=code]', '000 000'); e.soumettre(); await e.jusqua(() => fenetre(e).includes('Code incorrect')); check('activation : code faux effacé, clé gardée', e.$('#modal [name=code]').value === '' && fenetre(e).includes(SECRET)); rep = null;
  e.remplir('#modal [name=code]', '123 456'); e.soumettre(); await e.jusqua(() => fenetre(e).startsWith('Codes de secours')); check('activation : code sans espace', pareil(envoye, { code: '123456' }) && CODES.every((c) => fenetre(e).includes(c)) && !fenetre(e).includes(SECRET));
  echap(e); aCote(e); await attendre(20); const fini = () => bouton(e, 'Terminer', '#modal'); check('codes : ni Échap, ni clic à côté, ni Terminer sans la case', ouverte(e) && fini().disabled); check('codes et clé : pas dans le stockage', !CODES.some((c) => stocke(e).includes(c)) && !stocke(e).includes(SECRET));
  e.remplir('#modal [name=noted]', true); await attendre(20); e.cliquer(fini()); await attendre(30); check('codes : disparus après Terminer', fenetre(e).startsWith(FICHE) && !CODES.some((c) => e.doc.body.innerHTML.includes(c)) && r(e, 'Double').textContent.includes('2 codes de secours restants') && fenetre(e).includes('peu de codes'));
  await presser(e, 'Double', 'Nouveaux codes de secours'); e.remplir('#modal [name=current]', 'ancien'); e.soumettre(); await e.jusqua(() => fenetre(e).startsWith('Codes de secours')); check('nouveaux codes : montrés, fenêtre gardée', (echap(e), ouverte(e)) && pareil(envoye, { current: 'ancien' })); e.remplir('#modal [name=noted]', true); await attendre(20); e.cliquer(fini()); await attendre(30);
  await presser(e, 'Double', 'Désactiver'); e.remplir('#modal [name=current]', 'ancien'); e.remplir('#modal [name=code]', ' AAAA-1111 '); e.soumettre(); await e.jusqua(() => fenetre(e).startsWith(FICHE)); check('désactivation : corps exact', pareil(envoye, { current: 'ancien', code: 'AAAA-1111' }) && r(e, 'Double').textContent.includes('Non activée')); await presser(e, 'Double', 'Activer'); e.cliquer('texte:Retour'); await attendre(20); check('Retour : revient à la fiche', fenetre(e).startsWith(FICHE));
  check('mon compte : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();
  moi = { ...compte('admin'), email: 'a@b.sn', totp: true, totpSince: Date.now(), backupLeft: 8 }; exige = true; e = await ouvrir({ page: 'dashboard', role: 'admin', api }); await entrer(e); await e.jusqua(() => fenetre(e).includes('exigée des administrateurs')); check('exigée : pas de désactivation', !r(e, 'Double').textContent.includes('Désactiver')); e.fermer();
  moi = { ...compte('admin'), support: true, expiresAt: Date.now() + 86400000, totp: false, backupLeft: 0 }; e = await ouvrir({ page: 'dashboard', role: 'admin', api }); await entrer(e); check('accès support : ni nom ni e-mail modifiables', !r(e, 'Nom et prénom').querySelector('.btn') && !r(e, 'Adresse e-mail').querySelector('.btn') && fenetre(e).includes("accès support jusqu'au")); e.cliquer('texte:Fermer'); await attendre(20); e.cliquer('.profile'); await attendre(20); check('accès support : pas de changement de mot de passe', !e.texte('#modal').includes('Modifier mon mot de passe')); e.fermer();
});

fin();

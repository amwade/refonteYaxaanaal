// Cadre des trois interfaces : menus et niveaux de la maquette, choix du site, profil, passerelle injoignable, session expirée.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { attendre, check, compte, fin, ouvrir, releve } from './outils/ecran.mjs';

// Aucune marque de matériel à l'écran : ni dans les écrans, ni dans les pages publiques (les valeurs internes restent en minuscules)
const sources = (d) => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? sources(`${d}/${x.name}`) : /\.(vue|js|html)$/.test(x.name) && x.name !== 'video-rtc.js' ? [`${d}/${x.name}`] : []));
const marques = /Shelly|Tuya|Smart Life|Ketler|Hikvision|HIKVISION|Dahua|DAHUA|ZKTeco|Sonoff|Daikin|Aqara|Philips|Ezviz|Reolink|Uniview|Tapo/;
const citees = sources(fileURLToPath(new URL('../src', import.meta.url))).filter((x) => marques.test(readFileSync(x, 'utf8'))).map((x) => x.split('/src/')[1]);
check('aucun écran ne cite une marque de matériel', !citees.length, citees);

const menus = (e) => e.$$('.nav-btn[class] span').map((s) => s.textContent).join('|');
let e = await ouvrir({ role: 'admin' });
check('Nexus, administrateur : les dix menus de la maquette dans l\'ordre, et Jumeaux numériques', menus(e) === 'Tableau de bord|Sites et espaces|Domotique|Jumeaux numériques|Énergie|Automatisations|Sécurité|Alertes|Rapports|Maintenance|Administration', menus(e));
check('logo une seule fois, dans la barre des interfaces', e.$$('.studio img').length === 1 && e.$$('.logo').length === 0);
const choix = () => e.$$('.choice').map((b) => `${b.textContent}${b.getAttribute('aria-pressed') === 'true' ? ' ✓' : ''}`).join('|');
check('barre : les trois interfaces, celle du poste enfoncée', choix() === 'Connect Home|Nexus ✓|Control Center', choix());
e.cliquer('.choice:nth-child(3)'); await attendre(20);
check('barre : Control Center choisi et gardé sur le poste', e.$('.shell.business') && e.win.localStorage.getItem('yax.ui') === 'business' && choix().endsWith('Control Center ✓'), choix());
e.cliquer('.choice:nth-child(2)'); await attendre(20);
check('aucune erreur à l\'affichage', !e.erreurs.length, e.erreurs);
e.cliquer('.profile'); await attendre(20);
const entrees = () => e.$$('#modal .profile-option strong').map((b) => b.textContent).join('|');
check('profil : informations, mot de passe, déconnexion seulement', e.$('#modal').hasAttribute('open') && entrees() === 'Mes informations personnelles|Modifier mon mot de passe|Se déconnecter', entrees());
e.cliquer('#modal .modal-actions .btn'); await attendre(20);
e.cliquer('.choice:nth-child(1)'); await attendre(20);
check('Connect Home : barre horizontale, pas d\'Administration', e.$('.shell.home .home-nav') && !e.$('.sidebar') && !menus(e).includes('Administration') && e.win.localStorage.getItem('yax.ui') === 'home', menus(e));
e.fermer();

// « Sécurité du site » n'est sur aucun tableau de bord ; le menu Sécurité reste
for (const o of [{ role: 'admin', ui: 'home' }, { role: 'admin', ui: 'nexus' }, { role: 'admin', ui: 'business' }, { app: 'supervision' }]) {
  const t = await ouvrir(o);
  check(`tableau de bord sans le bloc Sécurité du site (${o.app || o.ui})`, !t.texte().includes('Sécurité du site') && !t.texte().includes('Derniers passages') && menus(t).includes('Sécurité'));
  t.fermer();
}

e = await ouvrir({ role: 'operator', ui: 'business' });
check('opérateur : ni automatisations, ni rapports, ni maintenance, ni administration', menus(e) === 'Tableau de bord|Sites et espaces|Domotique|Énergie|Sécurité|Alertes', menus(e));
check('opérateur : pas de scènes ni d\'ajout', !e.$('.scene') && !e.texte().includes('Ajouter un équipement'));
e.fermer();

e = await ouvrir({ app: 'supervision' });
check('supervision sans session : cinq menus, lecture seule', menus(e) === 'Tableau de bord|Sites et espaces|Domotique|Énergie|Sécurité' && e.texte('.context-line').includes('Supervision · lecture seule'), menus(e));
check('supervision sans session : tous les équipements avec leur interrupteur témoin', e.$$('.device').length === 4 && e.$$('.device .switch.temoin').length === 4 && !e.$('button.switch'), e.$$('.device').length);
check('supervision sans session : ni cloche, ni alerte demandée', !e.$('.icon-btn') && !e.appels.some((a) => ['/alerts', '/events', '/scenes'].includes(a.chemin)));
check('supervision : vue réduite demandée partout', e.appels.length > 5 && !e.erreurs.length, e.erreurs);
e.fermer();

e = await ouvrir({ app: 'supervision', role: 'admin' });
check('supervision avec session : toujours en lecture seule', e.texte('.context-line').includes('Supervision · lecture seule') && e.$$('.device .switch.temoin').length === 4 && !e.$('button.switch') && !e.texte().includes('Commandes locales'), e.texte('.context-line'));
check('supervision avec session d\'administrateur : le profil dit son rôle, les menus restent ceux de l\'opérateur', e.texte('.profile').includes('Administrateur') && !menus(e).includes('Administration'), [e.texte('.profile'), menus(e)]);
e.fermer();

e = await ouvrir({ page: 'scenarios', role: 'manager' });
check('ancienne adresse #scenarios : menu Automatisations', e.$('.nav-btn.active')?.textContent.includes('Automatisations'), e.$('.nav-btn.active')?.textContent);
e.fermer();
e = await ouvrir({ page: 'users', role: 'operator' });
check('page interdite au rôle : retour au tableau de bord', e.$('.nav-btn.active')?.textContent.includes('Tableau de bord'));
e.fermer();

e = await ouvrir({ moi: compte('operator', { sites: ['local:principal'] }) });
check('compte limité à un site : pas de lecture fermée', !e.appels.some((a) => ['/scenes', '/sites'].includes(a.chemin)), e.appels.map((a) => a.chemin).join(' '));
e.fermer();
e = await ouvrir({ moi: compte('operator', { sites: ['s1'] }), page: 'dashboard' });
check('compte réservé aux autres passerelles : seulement Sites', menus(e) === 'Sites et espaces' && !e.appels.some((a) => a.chemin === '/devices'), menus(e));
e.fermer();

// Deux sites : le choix filtre les données et ramène au tableau de bord
const cfg = releve('/config'), deux = { ...cfg, sites: [...cfg.sites, { ...cfg.sites[0], id: 'annexe', name: 'Annexe', main: false, city: 'Thiès', kind: 'professional', kindLabel: 'Professionnel' }] };
e = await ouvrir({ page: 'rooms', api: { 'GET /config': deux } });
e.remplir('#site-select', 'annexe');
await e.jusqua(() => e.win.location.hash === '#dashboard' && e.appels.some((a) => a.chemin === '/energy/chart' && a.recherche.includes('site=annexe')));
check('changement de site : tableau de bord de l\'annexe, sans équipement', e.$('.site-picker').textContent.includes('Thiès · Professionnel') && e.texte().includes('0/0'), e.texte().slice(0, 200));
check('changement de site : lectures du site choisi', e.appels.some((a) => a.chemin === '/energy/chart' && a.recherche.includes('site=annexe')));
e.fermer();

// Passerelle injoignable, puis de retour
let coupee = false;
const bloque = () => { if (coupee) throw new TypeError('réseau'); return releve('/devices'); };
e = await ouvrir({ api: { 'GET /devices': bloque } });
coupee = true; e.win.document.dispatchEvent(new e.win.Event('visibilitychange'));
await e.jusqua(() => e.texte().includes('La passerelle ne répond pas'));
check('passerelle injoignable : bandeau, valeurs gardées, commandes figées', e.texte().includes('Valeurs reçues à') && e.$('.shell.fige') && e.$$('.device').length > 0);
coupee = false; e.cliquer('texte:Réessayer'); await e.jusqua(() => !e.$('.shell.fige'));
check('de retour : bandeau retiré', !e.$('.shell.fige'));
e.fermer();
fin();

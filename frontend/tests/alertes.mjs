// Automatisations, alertes, destinataires et rapports : chaque commande part avec le bon corps, une fois, et suit les droits.
import { attendre, check, compte, fin, ouvrir, releve } from './outils/ecran.mjs';

const pareil = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lignes = (e, s) => e.$$(s).map((x) => x.textContent.replace(/\s+/g, ' ').trim());
const fenetre = (e) => e.texte('#modal');
const champ = (e, libelle) => { const l = e.$$('#modal label').find((x) => x.textContent.trim().startsWith(libelle)); return l && (l.htmlFor ? e.doc.getElementById(l.htmlFor) : l.querySelector('input')); };
const fermee = (e) => e.jusqua(() => !e.$('#modal').hasAttribute('open'));
const parties = process.argv.slice(2), partie = async (nom, faire) => { if (!parties.length || parties.includes(nom)) { console.log(`\n${nom}`); await faire(); } };

const brut = releve('/scenarios');
const SCENARIOS = { ...brut, notify: { enabled: true, recipients: 1 }, options: { ...brut.options, kinds: { ...brut.options.kinds, time: 'À une heure donnée' },
  alarms: [{ id: 'maison', name: 'Maison', subsystems: [{ id: 1, name: 'Rez-de-chaussée' }, { id: 2, name: 'Étage' }] }], terminals: [{ id: 'entree', name: 'Entrée' }],
  cameras: [{ id: 'cam-hall', name: 'Caméra hall', room: 'Hall', snapshot: true }, { id: 'cam-cour', name: 'Caméra cour', room: '', snapshot: false }] },
scenarios: [brut.scenarios[0], { id: 'soir', name: 'Lumière du soir', when: { kind: 'time', at: '19:00', days: [1, 2] }, offHoursOnly: false, then: { switch: 'on', types: ['light'], devices: [], cameras: [] }, enabled: false,
  summary: "Lun., mar. à 19:00 : allumer l'éclairage (3).", last: { at: Date.now() - 90000000, ok: false, reason: 'À 19:00', result: '2 équipements allumés, 1 en échec' }, targets: 3 }] };
const vide = () => ({ types: [], devices: [] });
const SCENES = (plus = {}) => ({ site: 'principal', scenes: [['arrival', 'Retour à la maison', 'Lumières et confort'], ['night', 'Mode nuit', 'Éclairage réduit'], ['away', 'Mode absence', 'Éteindre et armer'], ['eco', 'Éco énergie', 'Réduire les usages']]
  .map(([id, name, detail]) => ({ id, name, detail, configured: id === 'night', description: id === 'night' ? "Éteint l'éclairage (3)" : '', on: vide(), off: id === 'night' ? { types: ['light'], devices: [] } : vide(), arm: null, needsCode: false, active: false,
    last: id === 'night' ? { at: Date.now() - 3600000, by: 'Essai', ok: true, result: '3 équipements éteints' } : null,
    suggested: id === 'away' ? { on: vide(), off: { types: ['light', 'ac'], devices: [] }, arm: { alarm: 'maison', subsystem: 'all', mode: 'away' } } : { on: vide(), off: vide(), arm: null }, ...plus[id] })),
options: { types: [{ id: 'light', label: 'Éclairage', count: 3 }, { id: 'ac', label: 'Climatiseur', count: 1 }], devices: [{ id: 'lampe-hall', name: 'Lampe hall', type: 'light', room: 'Hall', building: 'Bâtiment A' }, { id: 'clim-salle-1', name: 'Climatiseur salle 1', type: 'ac', room: 'Salle 1', building: 'Bâtiment A' }],
  alarms: [{ id: 'maison', name: 'Maison', subsystems: [{ id: 1, name: 'Rez-de-chaussée' }] }] } });

await partie('automations', async () => {
  let e = await ouvrir({ page: 'automations', role: 'manager', api: { 'GET /scenarios': SCENARIOS, 'GET /scenes': SCENES(), 'POST /scenarios/:id/run': { ...SCENARIOS, result: { ok: true, result: '4 équipements éteints' } },
    'POST /scenarios/:id': ({ id, corps }) => ({ ...SCENARIOS, scenarios: SCENARIOS.scenarios.map((s) => (s.id === id ? { ...s, ...corps } : s)) }), 'POST /scenarios': SCENARIOS, 'DELETE /scenarios/:id': { ...SCENARIOS, scenarios: [] }, 'POST /scenes/:id': SCENES() } });
  await e.jusqua(() => e.$('.rule-row'));
  check('ordre de la maquette : titre, scènes, automatisations, note', lignes(e, '.main h1, .main h2').slice(0, 3).join('|') === 'Scénarios & automatisations|Scènes rapides|Mes automatisations', lignes(e, '.main h1, .main h2'));
  check('ligne « SI … · ALORS … », nombre d\'actives', lignes(e, '.rule-row')[1]?.includes("SI Lun., mar. à 19:00 · ALORS Allumer l'éclairage (3)") && e.texte('.section-head').includes('1 active · 1 suspendue'), lignes(e, '.rule-row'));
  check('échec de la dernière exécution dit sur la ligne', lignes(e, '.rule-row')[1].includes('En partie en échec') && !lignes(e, '.rule-row')[0].includes('échec'));
  e.cliquer(e.$$('.rule-row .btn')[0]); await attendre(20);
  check('Tester : confirmation avant, rien n\'est parti', fenetre(e).includes("Tester « Arrêt hors horaires » ?") && fenetre(e).includes("L'éteindre (surveillés") && !e.appel('POST /scenarios/:id/run'), fenetre(e));
  e.soumettre(); await fermee(e);
  check('Tester : exécuté une fois après confirmation, résultat dit', e.appels.filter((a) => a.cle === 'POST /scenarios/:id/run').length === 1 && e.doc.body.textContent.includes('4 équipements éteints'));
  e.cliquer(e.$$('.rule-row .switch')[1]); await e.jusqua(() => e.appel('POST /scenarios/:id'));
  check('interrupteur : règle reprise', pareil(e.appel('POST /scenarios/:id').corps, { enabled: true }) && e.appel('POST /scenarios/:id').chemin.endsWith('/soir'));

  // Nouvelle règle, comme dans la maquette : quatre champs
  let vise = '';
  e.doc.defaultView.HTMLElement.prototype.scrollIntoView = function voir() { vise = this.id; };
  e.cliquer('texte:Gérer');
  check('« Gérer » mène au réglage des scènes', vise === 'reglage-scenes', vise);
  e.cliquer('texte:Nouvelle règle'); await attendre(30);
  check('nouvelle règle : champs de la maquette dans l\'ordre', lignes(e, '#modal .field > label').filter((t) => ['Nom de la règle', 'Déclencheur', 'Équipement', 'Action'].includes(t)).join('|') === 'Nom de la règle|Déclencheur|Équipement|Action' && fenetre(e).includes('Créer la règle'), lignes(e, '#modal .field > label'));
  e.remplir(champ(e, 'Nom de la règle'), 'Lumière du matin'); e.remplir(champ(e, 'Déclencheur'), 'time'); await attendre(20);
  check('à une heure donnée : heure et jours, pas d\'images', champ(e, 'Heure')?.type === 'time' && lignes(e, '#modal .coche').includes('Lundi') && !fenetre(e).includes('Envoyer l\'image') && !fenetre(e).includes('images seulement'));
  e.remplir(champ(e, 'Heure'), '06:45'); e.remplir(champ(e, 'Lundi'), true); e.remplir(champ(e, 'Équipement'), 'un lampe-hall'); await attendre(10);
  e.soumettre(); await e.jusqua(() => e.appel('POST /scenarios')); await fermee(e);
  const c = e.appel('POST /scenarios').corps;
  check('règle créée : corps attendu', c.name === 'Lumière du matin' && c.when.kind === 'time' && c.when.at === '06:45' && pareil(c.when.days, [1]) && pareil(c.then, { switch: 'on', types: [], devices: ['lampe-hall'], cameras: [] }), c);

  // Déclencheurs : champs propres à chacun
  e.cliquer('texte:Nouvelle règle'); await attendre(30);
  const essai = async (k) => { e.remplir(champ(e, 'Déclencheur'), k); await attendre(15); return fenetre(e); };
  check('alarme armée : centrale, partition, mode, images', await essai('armed').then((t) => champ(e, 'Partition') && champ(e, 'Armement') && t.includes('Caméra hall') && champ(e, 'Caméra cour').disabled));
  check('porte forcée : terminaux', await essai('forced').then(() => champ(e, 'Entrée')));
  check('dernier passage : durée, sans « seulement hors horaires »', await essai('last-passage').then((t) => champ(e, 'Sans passage depuis') && !t.includes('Seulement hors horaires')));
  check('hors horaires : action imposée', await essai('offhours-on').then(() => champ(e, 'Action').disabled && champ(e, 'Équipement surveillé')));
  check('température : seuil et durée, capteurs de température seulement', await essai('temp-high').then(() => champ(e, 'Au-dessus de (°C)') && [...champ(e, 'Capteur').options].length === 2));
  check('plus de mouvement : durée', await essai('still').then(() => champ(e, 'Sans mouvement depuis')));
  e.remplir(champ(e, 'Équipement'), '*'); await attendre(15);
  e.remplir(champ(e, 'Éclairage (3)'), true); await attendre(10);
  check('plusieurs équipements : un type coche les siens', champ(e, 'Lampe hall').checked && champ(e, 'Lampe hall').disabled && !champ(e, 'Climatiseur salle 1').checked);
  e.fermer();

  // Modification, modèle, retrait
  e = await ouvrir({ page: 'automations', api: { 'GET /scenarios': SCENARIOS, 'GET /scenes': SCENES(), 'POST /scenarios': { statut: 400, corps: { error: 'Choisissez au moins une action : équipements à commander ou caméras' } }, 'POST /scenarios/:id': SCENARIOS, 'DELETE /scenarios/:id': { ...SCENARIOS, scenarios: [] }, 'POST /scenes/:id': SCENES() } });
  await e.jusqua(() => e.$('.rule-row'));
  e.cliquer('texte:Lumière du soir'); await attendre(30);
  check('modifier : règle remplie, dernière exécution', champ(e, 'Nom de la règle').value === 'Lumière du soir' && champ(e, 'Lundi').checked && !champ(e, 'Mercredi').checked && champ(e, 'Équipement').value === 'type light' && fenetre(e).includes('en partie en échec'));
  e.soumettre(); await e.jusqua(() => e.appel('POST /scenarios/:id')); await fermee(e);
  check('modifier : enregistrée sur la bonne règle', e.appel('POST /scenarios/:id').chemin.endsWith('/soir') && pareil(e.appel('POST /scenarios/:id').corps.when.days, [1, 2]) && pareil(e.appel('POST /scenarios/:id').corps.then.types, ['light']));
  await attendre(20); e.cliquer('texte:Porte forcée : images'); await attendre(30);
  check('modèle : porte forcée, images seulement', champ(e, 'Déclencheur').value === 'forced' && champ(e, 'Action').value === '' && champ(e, 'Équipement').disabled);
  e.soumettre(); await e.jusqua(() => fenetre(e).includes('Choisissez au moins une action'));
  check('refus du serveur affiché, fenêtre ouverte', e.$('#modal').hasAttribute('open') && fenetre(e).includes('Choisissez au moins une action'));
  e.cliquer('texte:Annuler'); await attendre(20); e.cliquer('texte:Arrêt hors horaires'); await attendre(30);
  e.cliquer('texte:Retirer'); await attendre(10); check('retrait : confirmation sur place', !e.appel('DELETE /scenarios/:id'));
  e.cliquer('texte:Confirmer le retrait'); await e.jusqua(() => e.texte().includes('Aucune règle'));
  check('retrait : fait, liste vide', e.appel('DELETE /scenarios/:id') && e.texte().includes('Aucune règle. Créez-en une'));

  // Scènes : réglage proposé, conflit, retrait
  e.cliquer(e.$$('.setting-row .btn')[2]); await attendre(30);
  check('scène non réglée : proposition de la passerelle', fenetre(e).includes('Mode absence') && fenetre(e).includes('Proposition à vérifier') && champ(e, 'Armer la centrale').checked && !fenetre(e).includes('Retirer le réglage'), fenetre(e).slice(0, 200));
  const [on, off] = e.$$('#modal fieldset');
  check('un type désactivé ne peut pas être activé', [...off.querySelectorAll('input')].filter((x) => x.checked && x.value === 'light').length === 1 && [...on.querySelectorAll('input')].find((x) => x.value === 'light').disabled);
  e.soumettre(); await e.jusqua(() => e.appel('POST /scenes/:id')); await fermee(e);
  check('scène réglée : corps attendu, sans code', pareil(e.appel('POST /scenes/:id').corps, { site: 'principal', on: vide(), off: { types: ['light', 'ac'], devices: [] }, arm: { alarm: 'maison', subsystem: 'all', mode: 'away' } }) && e.appel('POST /scenes/:id').chemin.endsWith('/away'), e.appel('POST /scenes/:id').corps);
  await attendre(20); e.cliquer(e.$$('.setting-row .btn')[1]); await attendre(30);
  check('scène réglée : dernière application affichée, retrait possible', e.texte().includes("Éteint l'éclairage (3)") && e.texte().includes('3 équipements éteints') && fenetre(e).includes('Retirer le réglage'));
  e.cliquer('texte:Retirer le réglage'); await attendre(10); e.cliquer('texte:Confirmer le retrait'); await e.jusqua(() => e.appel('POST /scenes/:id').chemin.endsWith('/night')); await fermee(e);
  check('réglage retiré : listes vides', pareil(e.appel('POST /scenes/:id').corps, { site: 'principal', on: vide(), off: vide(), arm: null }));
  await attendre(20); e.cliquer(e.$$('.setting-row .btn')[3]); await attendre(30); e.soumettre(); await attendre(30);
  check('scène vide : refusée sur place', fenetre(e).includes('Choisissez au moins un équipement') && !e.appels.some((a) => a.chemin === '/scenes/eco'));
  check('aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  e = await ouvrir({ page: 'automations', api: { 'GET /scenarios': { statut: 500, corps: { error: 'Base injoignable' } } } });
  await e.jusqua(() => e.texte().includes('Base injoignable'));
  check('erreur : message et Réessayer', e.texte().includes('Base injoignable') && e.trouver('texte:Réessayer'));
  e.fermer();
  e = await ouvrir({ page: 'automations', role: 'operator' });
  check('opérateur : page fermée', e.texte('.main h1') !== 'Scénarios & automatisations');
  e.fermer();
});

await partie('notifications', async () => {
  const cle = (id) => `cle-${id}`, h = 3600000, dans = Date.now();
  const alerte = (id, level, title, plus = {}) => ({ level, deviceId: id, title, text: 'Cause.', action: null, siteId: 'principal', key: cle(id), canSnooze: true, ack: null, ...plus });
  let liste = [alerte('porte', 'critical', 'Porte forcée : Entrée', { action: 'access', canSnooze: false }), alerte('clim-salle-1', 'warning', 'Climatiseur salle 1 en marche hors horaires', { action: 'off' }), alerte('lampe-hall', 'warning', 'Lampe hall a consommé hors horaires', { action: 'schedule' }),
    alerte('plateforme:disque', 'warning', 'Espace disque presque plein', { ack: { kind: 'ack', at: dans - 2 * h, until: null, by: 'Awa · poste du réseau local' } }), alerte('rapports:x', 'warning', 'Rapport programmé non envoyé', { ack: { kind: 'snooze', at: dans, until: dans + h } }), alerte('inconnu', 'info', 'Mise à jour disponible')];
  const etat = (k, v) => { liste = liste.map((a) => (a.key === k ? { ...a, ack: v } : a)); };
  const evs = [['scenarios', 'scenario', 'Scénario « Soir »'], ['clim-salle-1', 'on', 'Climatiseur salle 1 allumé'], ['clim-salle-1', 'offline', 'Climatiseur salle 1 injoignable'], ['back-office', 'login', 'Connexion']].map(([deviceId, kind, text], i) => ({ ts: dans - (i + 1) * 600000, deviceId, kind, text, detail: 'Détail', by: 'Awa' }));
  const api = { 'GET /alerts': () => liste, 'GET /events': evs, 'GET /events/read': { at: dans - 1500000 }, 'POST /events/read': () => ({ at: Date.now() }), 'GET /anomalies/count': { count: 2 },
    'POST /alerts/ack': ({ corps }) => { etat(corps.key, { kind: 'ack', at: Date.now(), until: null, by: 'Essai' }); return { ack: {} }; }, 'POST /alerts/unack': ({ corps }) => { etat(corps.key, null); return { ack: null }; }, 'POST /alerts/snooze': ({ corps }) => { etat(corps.key, { kind: 'snooze', at: Date.now(), until: Date.now() + corps.hours * h }); return { ack: {} }; },
    'POST /devices/:id/switch': { ok: true }, 'POST /devices/:id/planning': { name: 'Lampe hall', nextAction: null } };
  let e = await ouvrir({ page: 'notifications', role: 'manager', api });
  const ligne = (t) => e.$$('.setting-row').find((x) => x.textContent.includes(t)), dans1 = (t, b) => [...ligne(t).querySelectorAll('button, a')].find((x) => x.textContent.trim() === b);
  await e.jusqua(() => e.$('.event-row .pill'));
  check('ordre de la maquette : À traiter, puis titre et journal', lignes(e, '.main h1, .main h2').join('|') === 'À traiter|Alertes & événements', lignes(e, '.main h1, .main h2'));
  check('critique d\'accès : prise en charge, jamais de report', dans1('Porte forcée', 'Prendre en charge') && !dans1('Porte forcée', 'Reporter 1 h') && ligne('Porte forcée').textContent.includes('Critique'));
  check('déjà prise : par qui et quand, Libérer', ligne('Espace disque').textContent.includes('Prise en charge') && ligne('Espace disque').textContent.includes('par Awa') && dans1('Espace disque', 'Libérer') && !dans1('Espace disque', 'Reporter 1 h'));
  check('reportée : en dernier, avec l\'heure de retour', lignes(e, '.setting-row').at(-2).includes("En veille jusqu'à"), lignes(e, '.setting-row').at(-2));
  check('anomalies : nombre et lien', dans1('2 anomalies de consommation', 'Voir'));
  e.cliquer(dans1('Porte forcée', 'Prendre en charge')); await e.jusqua(() => dans1('Porte forcée', 'Libérer'));
  check('prendre en charge : corps', pareil(e.appel('POST /alerts/ack').corps, { key: cle('porte') }) && dans1('Porte forcée', 'Libérer'));
  e.cliquer(dans1('Porte forcée', 'Libérer')); await e.jusqua(() => dans1('Porte forcée', 'Prendre en charge'));
  check('libérer : corps', pareil(e.appel('POST /alerts/unack').corps, { key: cle('porte') }));
  e.cliquer(dans1('Lampe hall', 'Reporter 1 h')); await e.jusqua(() => ligne('Lampe hall').textContent.includes('En veille'));
  check('reporter 1 h : corps', pareil(e.appel('POST /alerts/snooze').corps, { key: cle('lampe-hall'), hours: 1 }));
  e.cliquer(dans1('Climatiseur salle 1', 'Éteindre maintenant')); await e.jusqua(() => e.appel('POST /devices/:id/switch'));
  check('éteindre maintenant', e.appel('POST /devices/:id/switch').corps.on === false && e.appel('POST /devices/:id/switch').chemin === '/devices/clim-salle-1/switch');
  e.cliquer('texte:Climatiseur salle 1 en marche hors horaires'); await attendre(30);
  check('détail : 1, 4 et 24 h', ['1 h', '4 h', '24 h'].every((t) => lignes(e, '#modal .btn').includes(t)));
  e.cliquer(e.$$('#modal .btn').find((b) => b.textContent.trim() === '24 h')); await e.jusqua(() => e.appel('POST /alerts/snooze').corps.hours === 24);
  check('reporter 24 h', e.appel('POST /alerts/snooze').corps.key === cle('clim-salle-1')); e.cliquer('texte:Fermer'); await fermee(e);
  e.cliquer('texte:Lampe hall a consommé hors horaires'); await attendre(30); e.cliquer('texte:Éteindre à chaque fermeture du site'); await e.jusqua(() => e.appel('POST /devices/:id/planning'));
  check('arrêt à chaque fermeture : planning du site', pareil(e.appel('POST /devices/:id/planning').corps, { planning: { mode: 'site', offAfter: 0, on: false } }));
  await fermee(e); e.cliquer('texte:Mise à jour disponible'); await attendre(30); e.cliquer('texte:Masquer'); await fermee(e);
  check('information masquée sur ce poste', !ligne('Mise à jour disponible'));
  check('Nouveau : seulement après la dernière lecture', e.$$('.event-row .pill').length === 2, lignes(e, '.event-row'));
  e.remplir('.head select', 'pannes'); await attendre(20);
  check('filtre par sorte, avec le nombre', e.$$('.event-row').length === 1 && lignes(e, '.head option').includes('Pannes et mesures (1)'), lignes(e, '.head option'));
  e.remplir('.head select', ''); e.cliquer('texte:Tout marquer comme lu'); await e.jusqua(() => !e.$('.event-row .pill'));
  await attendre(30); check('tout marquer comme lu', e.appel('POST /events/read') && !e.$('.event-row .pill') && e.trouver('texte:Tout marquer comme lu').disabled, [Boolean(e.appel('POST /events/read')), e.$$('.event-row .pill').length, e.trouver('texte:Tout marquer comme lu').disabled]);
  check('aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  e = await ouvrir({ page: 'notifications', role: 'operator', api: { ...api, 'POST /alerts/ack': { statut: 404, corps: { error: 'Alerte inconnue ou déjà rétablie' } } } });
  await e.jusqua(() => e.$('.setting-row'));
  check('opérateur : prendre en charge, pas de report ni de planning', e.trouver('texte:Prendre en charge') && !e.texte().includes('Reporter') && !e.texte().includes('Éteindre à chaque'));
  e.cliquer('texte:Prendre en charge'); await e.jusqua(() => e.doc.body.textContent.includes('déjà rétablie'));
  check('refus du serveur dit', e.doc.body.textContent.includes('Alerte inconnue ou déjà rétablie'));
  e.fermer();

  e = await ouvrir({ app: 'supervision', page: 'notifications', role: 'operator', api });
  await e.jusqua(() => e.$('.setting-row') && e.$('.event-row'));
  check('supervision : ni détail ni auteur du journal, reportées masquées', !lignes(e, '.event-row').join().match(/Détail|Awa/) && !e.texte().includes('Rapport programmé'), lignes(e, '.event-row'));
  check('supervision : prise en charge sans auteur', lignes(e, '.al-suivi .setting-row').some((t) => t.includes('Prise en charge')) && !lignes(e, '.al-suivi .setting-row').join().includes('Awa'), lignes(e, '.al-suivi .setting-row'));
  check('supervision, opérateur : pas de lien vers l\'espace client pour un réglage interdit', !e.texte().includes("Ouvrir l'espace client"));
  e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'notifications', role: 'admin', api });
  await e.jusqua(() => e.$('.setting-row'));
  check('supervision, administrateur : lien vers l\'espace client, report permis', e.$('.setting-row a[href="/admin/#system"]') && e.texte().includes('Reporter 1 h'));
  e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'notifications' });
  check('supervision sans session : page fermée', !e.texte('.main').includes('À traiter'));
  e.fermer();
  const eteint = [alerte('lampe-hall', 'critical', 'Lampe hall éteint', { action: 'on' })];
  e = await ouvrir({ page: 'notifications', role: 'operator', api: { ...api, 'GET /alerts': eteint } }); await e.jusqua(() => e.$('.setting-row'));
  e.cliquer('texte:Rallumer'); await e.jusqua(() => e.appel('POST /devices/:id/switch'));
  check('équipement protégé éteint : « Rallumer » l\'allume', pareil(e.appel('POST /devices/:id/switch').corps, { on: true }) && e.appel('POST /devices/:id/switch').chemin === '/devices/lampe-hall/switch', e.appel('POST /devices/:id/switch'));
  e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'notifications', role: 'operator', api: { ...api, 'GET /alerts': eteint } }); await e.jusqua(() => e.$('.setting-row'));
  check('supervision : alerte montrée, sans commande', e.texte().includes('Lampe hall éteint') && !e.texte().includes('Rallumer'));
  e.fermer();
  const nombreux = Array.from({ length: 20 }, (_, i) => alerte(`x${i}`, 'warning', `Équipement au nom très long de la salle des professeurs, numéro ${i}`));
  e = await ouvrir({ page: 'notifications', api: { ...api, 'GET /alerts': [], 'GET /events': [], 'GET /anomalies/count': { count: 0 } } });
  check('vide : dit quoi attendre', e.texte().includes('Rien à traiter') && e.texte().includes('Aucun événement'));
  e.fermer();
  e = await ouvrir({ page: 'notifications', api: { ...api, 'GET /alerts': nombreux } });
  await e.jusqua(() => e.$$('.setting-row').length > 20);
  check('vingt alertes : la liste défile', e.$('.al-suivi .defile').children.length === 21);
  e.fermer();
});

await partie('channels', async () => {
  const base = releve('/notifications'), cfg = releve('/config'), maintenant = Date.now();
  const dest = (id, name, channel, plus = {}) => ({ id, name, channel, to: channel === 'email' ? 'gardien@exemple.sn' : '77', level: 'warning', escalateAfter: null, modules: [], report: false, backup: false, sites: false, localSites: [], enabled: true, lastOk: null, lastError: null, lastErrorAt: null, queued: 0, ...plus });
  const V = { ...base, telegram: { configured: true, bot: '@essai_bot', botName: 'Alertes' }, email: { ...base.email, configured: true, host: 'smtp.exemple.sn', port: 587, username: 'u', hasPassword: true, fromAddress: 'alertes@exemple.sn' },
    recipients: [dest('g', 'Groupe sécurité', 'telegram', { lastOk: maintenant - 60000, escalateAfter: 15 }), dest('m', 'Gardien', 'email', { enabled: false, lastError: 'Connexion refusée', lastErrorAt: maintenant, queued: 2, report: true })] };
  const api = { 'GET /notifications': V, 'POST /notifications': ({ corps }) => ({ ...V, ...corps }), 'POST /notifications/escalation': V, 'POST /notifications/telegram': V, 'POST /notifications/email': V, 'POST /notifications/telegram/chats': { chats: [{ id: '77', name: 'Groupe sécurité', type: 'groupe' }, { id: '88', name: 'Awa', type: 'personne', username: 'awa' }] },
    'POST /notifications/recipients': V, 'POST /notifications/recipients/:id': V, 'POST /notifications/recipients/:id/test': { statut: 502, corps: { error: 'Telegram injoignable' } }, 'DELETE /notifications/recipients/:id': V, 'GET /sites': { mode: 'console', sites: [] }, 'GET /config': { ...cfg, sites: [cfg.sites[0], { ...cfg.sites[0], id: 'annexe', name: 'Annexe', main: false }] } };
  const e = await ouvrir({ page: 'channels', api });
  await e.jusqua(() => e.$('table'));
  check('tableau de la maquette : trois canaux', lignes(e, 'thead th').join('|') === 'Canal|Destinataire|État' && lignes(e, 'tbody tr td:first-child').join('|') === 'Application|Telegram|E-mail', lignes(e, 'tbody tr'));
  check('échec d\'envoi, second niveau, bilan : dits', e.texte().includes('Connexion refusée · 2 messages en attente') && e.texte().includes('second niveau après 15 min') && e.texte().includes('bilan mensuel'));
  const bouton = (n, t) => [...e.$$('.main .setting-row').find((x) => x.textContent.includes(n)).querySelectorAll('button')].find((b) => b.textContent.trim() === t || b.className.includes(t));
  e.cliquer(bouton('Groupe sécurité', 'Envoyer un essai')); await e.jusqua(() => e.doc.body.textContent.includes('Telegram injoignable'));
  check('essai : bonne adresse, refus dit', e.appel('POST /notifications/recipients/:id/test').chemin.endsWith('/g/test'));
  e.cliquer(bouton('Gardien', 'switch')); await e.jusqua(() => e.appel('POST /notifications/recipients/:id'));
  check('reprendre un destinataire', pareil(e.appel('POST /notifications/recipients/:id').corps, { enabled: true }));
  e.remplir('.main .setting-row select', 'critical'); await e.jusqua(() => e.appel('POST /notifications/escalation'));
  check('escalade', pareil(e.appel('POST /notifications/escalation').corps, { scope: 'critical' }));
  e.cliquer(bouton('Envoi des alertes', 'switch')); await attendre(20);
  check('couper tout l\'envoi : confirmation avant', fenetre(e).includes('même une intrusion') && !e.appel('POST /notifications'));
  e.soumettre(); await fermee(e); check('envoi coupé', pareil(e.appel('POST /notifications').corps, { enabled: false }));

  e.cliquer('texte:Ajouter un destinataire'); await e.jusqua(() => fenetre(e).includes('Awa'));
  check('conversation déjà prise : non proposée', champ(e, 'Groupe sécurité').disabled && !champ(e, 'Awa').disabled);
  e.soumettre(); await attendre(20); check('sans conversation : refusé sur place', fenetre(e).includes('Choisissez une conversation') && !e.appel('POST /notifications/recipients'));
  e.remplir(champ(e, 'Awa'), true); e.remplir(champ(e, 'Second niveau'), true); await attendre(20); e.remplir(champ(e, 'Annexe'), false); e.remplir(champ(e, 'Vidéosurveillance'), false); await attendre(10);
  e.soumettre(); await fermee(e);
  check('ajout Telegram : corps attendu', pareil(e.appel('POST /notifications/recipients').corps, { name: 'Awa', level: 'warning', modules: ['energie', 'alarme', 'acces'], report: false, backup: false, sites: false, localSites: ['principal'], escalateAfter: 10, channel: 'telegram', to: '88' }), e.appel('POST /notifications/recipients').corps);
  e.cliquer('texte:Ajouter un destinataire'); await attendre(30); e.remplir(champ(e, 'Envoyer par'), 'email'); await attendre(20); e.remplir(champ(e, 'Adresse e-mail'), 'a@exemple.sn'); e.soumettre(); await fermee(e);
  check('ajout e-mail : tous les sites = liste vide, pas d\'escalade', e.appel('POST /notifications/recipients').corps.to === 'a@exemple.sn' && pareil(e.appel('POST /notifications/recipients').corps.localSites, []) && !('escalateAfter' in e.appel('POST /notifications/recipients').corps));
  e.cliquer('texte:Groupe sécurité'); await attendre(30);
  check('modifier : canal figé, second niveau repris', champ(e, 'Envoyer par').disabled && champ(e, 'Après').value === '15');
  e.remplir(champ(e, 'Premier niveau'), true); await attendre(10); e.soumettre(); await fermee(e);
  check('second niveau retiré : null envoyé', e.appel('POST /notifications/recipients/:id').corps.escalateAfter === null);
  e.cliquer('texte:Groupe sécurité'); await attendre(30); e.cliquer('texte:Retirer'); await attendre(10); e.cliquer('texte:Confirmer le retrait'); await fermee(e);
  check('retrait confirmé', e.appel('DELETE /notifications/recipients/:id').chemin.endsWith('/g'));

  e.cliquer(bouton('Bot connecté', 'Régler')); await attendre(30); e.soumettre(); await attendre(20);
  check('Telegram : jeton exigé, champ masqué', fenetre(e).includes('Collez le jeton') && champ(e, 'Jeton du bot').type === 'password' && !e.appel('POST /notifications/telegram'));
  e.remplir(champ(e, 'Jeton du bot'), '1:essai'); e.soumettre(); await fermee(e); check('Telegram : jeton envoyé une fois', pareil(e.appel('POST /notifications/telegram').corps, { token: '1:essai' }) && !e.doc.body.innerHTML.includes('1:essai'));
  e.cliquer(bouton('Envoi par smtp', 'Régler')); await attendre(30);
  check('e-mail : réglages repris, mot de passe jamais rempli', champ(e, "Serveur d'envoi").value === 'smtp.exemple.sn' && champ(e, 'Mot de passe').value === '');
  e.soumettre(); await fermee(e); check('e-mail : mot de passe vide non envoyé', !('password' in e.appel('POST /notifications/email').corps) && e.appel('POST /notifications/email').corps.port === '587', e.appel('POST /notifications/email').corps);
  e.cliquer(bouton('Envoi par smtp', 'Régler')); await attendre(30); e.cliquer('texte:Retirer'); await attendre(10); e.cliquer('texte:Confirmer le retrait'); await fermee(e);
  check('e-mail retiré', pareil(e.appel('POST /notifications/email').corps, { host: '' }));
  check('aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();
  const g = await ouvrir({ page: 'channels', role: 'manager' }); check('gestionnaire : page fermée', !g.appels.some((a) => a.chemin === '/notifications')); g.fermer();
  const n = await ouvrir({ page: 'channels' }); await n.jusqua(() => n.$('table')); check('rien de réglé : par quoi commencer', n.texte().includes("Connectez d'abord un bot Telegram") && n.texte().includes('Non connecté')); n.fermer();
});

await partie('reports', async () => {
  const cfg = releve('/config'), sites = [cfg.sites[0], { ...cfg.sites[0], id: 'annexe', name: 'Annexe', main: false }], fichier = { fichier: true };
  const routes = Object.fromEntries(['GET /export.pdf', 'GET /export.xlsx', 'GET /export.csv', 'GET /meters/:id/report.pdf', 'GET /meters/:id/report.xlsx', 'GET /meters/:id/export.csv', 'GET /meters/:id/export.xlsx', 'GET /power/report.pdf', 'GET /power/report.xlsx', 'GET /savings/report.pdf', 'GET /savings/report.xlsx', 'POST /access/export.pdf', 'POST /access/export.xlsx', 'POST /access/attendance/export.xlsx'].map((k) => [k, fichier]));
  let e = await ouvrir({ page: 'reports', role: 'manager', api: routes });
  await e.jusqua(() => e.$('.report-card'));
  check('six cartes de la maquette, mêmes boutons', lignes(e, '.report-card').map((t) => t.replace(/\s/g, '')).join('|') === ['Rapport énergétiqueMesures, puissance et consommationPDFExcelCSV', 'Compteur principalMesures par phasePDFExcelCSV', 'Qualité électriqueTensions et fréquencePDFExcel', 'Contrôle d’accèsPassages anonymisésPDFExcel', 'PointagePrésences par serviceExcel', 'ÉconomiesÉnergie évitée et estimationPDFExcel'].join('|').replace(/\s/g, ''), lignes(e, '.report-card'));
  const d = new Date(), ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, dernier = () => e.appels.filter((a) => /export|report/.test(a.chemin) && a.chemin !== '/export/info').at(-1);
  const prendre = async (carte, format) => { const n = e.appels.length; e.cliquer([...e.$$('.report-card')[carte].querySelectorAll('.btn')].find((b) => b.textContent === format)); await e.jusqua(() => e.appels.slice(n).some((a) => /export|report/.test(a.chemin))); await attendre(20); return dernier(); };
  let a = await prendre(0, 'PDF'), q = new URLSearchParams(a.recherche);
  check('énergie : marche du premier coup, 7 jours par heure', a.chemin === '/export.pdf' && q.get('step') === '60' && q.get('slot') === 'all' && !q.has('devices') && Math.round((q.get('to') - q.get('from')) / 86400000) === 7, a);
  for (const [c, x, chemin] of [[0, 'Excel', '/export.xlsx'], [0, 'CSV', '/export.csv'], [1, 'PDF', '/meters/compteur-compteur-principal/report.pdf'], [1, 'Excel', '/meters/compteur-compteur-principal/report.xlsx'], [2, 'PDF', '/power/report.pdf'], [2, 'Excel', '/power/report.xlsx'], [5, 'PDF', '/savings/report.pdf'], [5, 'Excel', '/savings/report.xlsx']]) {
    a = await prendre(c, x); check(`${chemin}`, a.chemin === chemin && (c === 0 || a.recherche === `?month=${ym}${c === 1 && x === 'Excel' ? '&step=60' : ''}`), a);
  }
  a = await prendre(1, 'CSV'); q = new URLSearchParams(a.recherche); check('compteur en CSV : 30 jours entiers', a.chemin.endsWith('/export.csv') && Math.round((q.get('to') - q.get('from')) / 86400000) === 30 && new Date(Number(q.get('from'))).getHours() === 0, a);
  check('compteur : pas proposés, 1 h d\'office', [...e.$('select[name=pas]').options].map((o) => o.textContent).join('|') === '5 min|10 min|15 min|1 heure|1 jour|À définir…' && q.get('step') === '60', a.recherche);
  const donnees = async (format) => { const k = e.appels.length; e.cliquer(`texte:Données en ${format}`); await e.jusqua(() => e.appels.slice(k).some((y) => /export/.test(y.chemin))); await attendre(20); return dernier(); };
  for (const [v, titre] of [['5', '5 min'], ['15', '15 min'], ['1d', '1 jour']]) { e.remplir('select[name=pas]', v); await attendre(10); a = await donnees('Excel'); check(`compteur, ${titre} : Excel au pas choisi`, a.chemin.endsWith('/export.xlsx') && new URLSearchParams(a.recherche).get('step') === v, a); }
  e.remplir('select[name=pas]', 'libre'); await attendre(20); e.remplir('input[name=nombre]', '2'); e.remplir('select[name=unite]', 'h'); await attendre(20); a = await donnees('CSV');
  check('pas à définir : 2 heures = 120 minutes', new URLSearchParams(a.recherche).get('step') === '120', a.recherche);
  e.remplir('select[name=unite]', 'j'); await attendre(20); a = await prendre(1, 'Excel'); check('pas à définir : 2 jours, aussi dans le classeur du mois', a.recherche === `?month=${ym}&step=2d`, a.recherche);
  e.remplir('select[name=unite]', 'min'); e.remplir('input[name=nombre]', '7'); await attendre(20); const avantRefus = e.appels.length; e.cliquer([...e.$$('.report-card')[1].querySelectorAll('.btn')].find((b) => b.textContent === 'Excel')); await attendre(30);
  check('pas non multiple de 5 : dit, rien demandé', e.texte().includes('Pas à définir : multiple de 5 minutes') && e.appels.length === avantRefus && [...e.$$('.btn')].filter((b) => b.textContent.startsWith('Données en')).every((b) => b.disabled));
  e.remplir('select[name=pas]', '15'); await attendre(20); check('pas fin sans mesure de 5 min : expliqué', e.texte().includes('Le détail de 5 min commence à s\'enregistrer') && e.texte().includes('choisissez 10 min, 1 h ou 1 jour'));
  a = await prendre(3, 'PDF'); check('accès en PDF : 30 jours, en POST', a.methode === 'POST' && a.chemin === '/access/export.pdf' && pareil(a.corps, { days: 30 }));
  e.remplir('select[name=jours]', '90'); await attendre(10); a = await prendre(3, 'Excel'); check('accès en Excel : 90 jours', a.chemin === '/access/export.xlsx' && pareil(a.corps, { days: 90 }), a);
  const avant = e.$('select[name=mois]').options[1].value; e.remplir('select[name=mois]', avant); await attendre(10);
  a = await prendre(4, 'Excel'); check('pointage : mois choisi', a.chemin === '/access/attendance/export.xlsx' && pareil(a.corps, { ym: avant }), a);
  check('anonymat dit tel qu\'il est', e.texte().includes('Le PDF ne contient aucun nom. Le classeur Excel est le journal complet, avec les personnes.'));
  e.cliquer('texte:Mois dernier'); e.remplir('select[name=slot]', 'custom'); await attendre(20); e.remplir('input[name=equipement][value=lampe-hall]', false); for (const x of e.$$('input[name=jour]')) { e.remplir(x, x.value === '1'); await attendre(5); } e.remplir('input[name=slotStart]', '22:00'); e.remplir('input[name=slotEnd]', '06:00'); await attendre(20);
  a = await prendre(0, 'CSV'); q = new URLSearchParams(a.recherche);
  check('mesures : période, plage, jour et équipements choisis', q.get('step') === 'day' && q.get('slotStart') === '22:00' && q.get('slotEnd') === '06:00' && q.get('days') === '1' && !q.get('devices').includes('lampe-hall') && q.get('devices').includes('clim-salle-1'), a.recherche);
  const n = e.appels.length; e.remplir('input[name=tous]', false); await attendre(20); e.cliquer(e.$('.report-card .btn')); await attendre(40);
  check('sans équipement : refusé sur place', e.texte().includes('Choisissez au moins un équipement') && !e.appels.slice(n).some((x) => x.chemin.startsWith('/export.')));
  check('aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  e = await ouvrir({ page: 'reports', api: { ...routes, 'GET /config': { ...cfg, sites }, 'GET /meters': [], 'GET /power/report.pdf': { statut: 400, corps: { error: 'Mois invalide' } } } });
  await e.jusqua(() => e.$('.report-card'));
  check('sans compteur : pas de bloc de données', !e.$('select[name=pas]'));
  check('sans compteur : dit, boutons inactifs', e.$$('.report-card')[1].textContent.includes('Aucun compteur principal') && [...e.$$('.report-card')[1].querySelectorAll('.btn')].every((b) => b.disabled));
  e.cliquer(e.$$('.report-card')[2].querySelector('.btn')); await e.jusqua(() => e.doc.body.textContent.includes('Mois invalide'));
  check('plusieurs sites : site affiché ; refus dit', e.appel('GET /power/report.pdf').recherche.endsWith('&site=principal') && e.doc.body.textContent.includes('Mois invalide'));
  e.fermer();
  const compteurs = releve('/meters').map((m) => ({ ...m, since: Date.now() - 90 * 86400000, fineSince: Date.now() - 2 * 86400000 }));
  e = await ouvrir({ page: 'reports', api: { ...routes, 'GET /meters': compteurs, 'GET /meters/:id/export.csv': { statut: 409, corps: { error: 'Pas de mesure à ce pas' } } } }); await e.jusqua(() => e.$('select[name=pas]'));
  check('1 heure : nombre de lignes, aucune réserve', /Au plus 7\d\d lignes?\./.test(e.texte()) && !e.texte().includes('Le détail de 5 min est gardé'));
  e.remplir('select[name=pas]', '5'); await attendre(20); check('5 min : depuis quand, et quoi choisir avant', e.texte().includes('Le détail de 5 min est gardé depuis le') && e.texte().includes('Pour les mesures plus anciennes'));
  e.cliquer('texte:Données en CSV'); await e.jusqua(() => e.doc.body.textContent.includes('Pas de mesure à ce pas')); check('refus du serveur affiché', e.texte('#toast').includes('Pas de mesure à ce pas'));
  e.fermer();
  e = await ouvrir({ page: 'reports', moi: compte('manager', { sites: ['local:principal'] }), api: routes }); await e.jusqua(() => e.$('.report-card'));
  check('compte limité : accès et pointage fermés, dit', [3, 4].every((i) => [...e.$$('.report-card')[i].querySelectorAll('.btn')].every((b) => b.disabled)) && e.texte().includes('Fermé à un compte limité'));
  e.fermer();
});

await partie('scheduled-reports', async () => {
  const base = releve('/scheduled-reports'), t = Date.now();
  const prog = (id, label, plus = {}) => ({ id, kind: 'bilan', freq: 'monthly', weekday: null, day: 1, hour: 8, site: null, meterId: '', formats: ['pdf'], recipients: ['g'], enabled: true, label, next: t + 86400000, period: 'mois écoulé', last: null, ...plus });
  const V = { ...base, recipients: [{ id: 'g', name: 'Direction', channel: 'email', enabled: true, sites: [] }, { id: 'h', name: 'Sécurité', channel: 'telegram', enabled: false, sites: ['principal'] }],
    programs: [prog('p1', 'Bilan et économies'), prog('p2', "Journal du contrôle d'accès", { kind: 'acces', freq: 'weekly', weekday: 1, hour: 7, formats: ['pdf', 'xlsx'], last: { at: t, ok: false, sent: 0, failed: 1, error: 'Serveur injoignable' } })] };
  let ok = false;
  const e = await ouvrir({ page: 'scheduled-reports', role: 'manager', api: { 'GET /scheduled-reports': V, 'POST /scheduled-reports': V, 'POST /scheduled-reports/:id': V, 'POST /scheduled-reports/:id/run': () => { const r = { ...V, last: ok ? { ok: true, sent: 1 } : { ok: false, error: 'Serveur injoignable' } }; ok = true; return r; }, 'DELETE /scheduled-reports/:id': { ...V, programs: [] } } });
  await e.jusqua(() => e.$('tbody tr'));
  check('tableau de la maquette : rapport, périodicité, statut', lignes(e, 'thead th').join('|') === 'Rapport|Périodicité|Statut' && lignes(e, 'tbody tr')[0] === 'Bilan et économiesMensuel · le 1 à 08:00Actif' && lignes(e, 'tbody tr')[1].includes('Hebdomadaire · lundi à 07:00Actif, dernier envoi en échec'), lignes(e, 'tbody tr'));
  check('dernier résultat et prochain envoi dits', e.texte().includes('Serveur injoignable') && e.texte().includes('prochain envoi') && e.texte().includes('à Direction'));
  e.cliquer('texte:Envoyer maintenant'); await attendre(20); check('envoyer : confirmation avant', fenetre(e).includes('part tout de suite à Direction') && !e.appel('POST /scheduled-reports/:id/run'));
  e.soumettre(); await e.jusqua(() => fenetre(e).includes('Non envoyé : Serveur injoignable')); check('envoi en échec : dit, fenêtre ouverte', fenetre(e).includes('Non envoyé : Serveur injoignable'));
  e.soumettre(); await fermee(e); check('envoi réussi', e.appel('POST /scheduled-reports/:id/run').chemin.endsWith('/p1/run') && e.doc.body.textContent.includes('Envoyé à 1 destinataire'));
  e.cliquer(e.$('.main .setting-row .switch')); await e.jusqua(() => e.appel('POST /scheduled-reports/:id')); check('suspendre', pareil(e.appel('POST /scheduled-reports/:id').corps, { enabled: false }));
  await attendre(20); e.cliquer('texte:Programmer un rapport'); await attendre(30); e.soumettre(); await attendre(20);
  check('sans destinataire : refusé sur place ; pas d\'hebdomadaire pour un rapport de mois', fenetre(e).includes('Choisissez au moins un destinataire') && !e.appel('POST /scheduled-reports') && champ(e, 'Fréquence').options.length === 1);
  e.remplir(champ(e, 'Rapport'), 'acces'); await attendre(20); e.remplir(champ(e, 'Fréquence'), 'weekly'); e.remplir(champ(e, 'Direction'), true); await attendre(20); e.remplir(champ(e, 'Excel'), true); await attendre(10); e.soumettre(); await fermee(e);
  check('programme ajouté : corps attendu', pareil(e.appel('POST /scheduled-reports').corps, { kind: 'acces', freq: 'weekly', weekday: 1, day: 1, hour: 8, site: null, meterId: '', formats: ['pdf', 'xlsx'], recipients: ['g'] }), e.appel('POST /scheduled-reports').corps);
  e.cliquer(e.$$('tbody .nom-lien')[1]); await attendre(30); check('modifier : programme repris', champ(e, 'Rapport').value === 'acces' && champ(e, 'Heure').value === '7' && champ(e, 'Excel').checked);
  e.remplir(champ(e, 'Rapport'), 'compteur'); await attendre(20); e.soumettre(); await fermee(e);
  check('rapport du compteur : mensuel, compteur choisi', e.appel('POST /scheduled-reports/:id').corps.freq === 'monthly' && e.appel('POST /scheduled-reports/:id').corps.meterId === 'compteur-compteur-principal' && e.appel('POST /scheduled-reports/:id').chemin.endsWith('/p2'), e.appel('POST /scheduled-reports/:id').corps);
  e.cliquer(e.$$('tbody .nom-lien')[1]); await attendre(30); e.cliquer('texte:Retirer'); await attendre(10); e.cliquer('texte:Confirmer le retrait'); await fermee(e);
  check('retrait confirmé, tableau vide', e.appel('DELETE /scheduled-reports/:id').chemin.endsWith('/p2') && e.texte().includes('Aucun rapport programmé.'));
  check('aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();
  const n = await ouvrir({ page: 'scheduled-reports', role: 'manager' }); await n.jusqua(() => n.$('table'));
  check('aucun destinataire : dit à qui s\'adresser', n.texte().includes('Un administrateur peut en créer un') && n.trouver('texte:Programmer un rapport').disabled); n.fermer();
});

await partie('automation-history', async () => {
  const t = Date.now(), evs = [['scenarios', 'scenario', 'Scénario « Soir »'], ['lampe-hall', 'auto-off', 'Lampe hall éteint automatiquement'], ['lampe-hall', 'on', 'Lampe hall allumé'], ['scenarios', 'site', 'Scénario ajouté'], ...Array.from({ length: 20 }, () => ['scenarios', 'error', 'Scénario en échec'])].map(([deviceId, kind, text], i) => ({ ts: t - i * 60000, deviceId, kind, text, detail: '' }));
  const e = await ouvrir({ page: 'automation-history', role: 'manager', api: { 'GET /scenarios': SCENARIOS, 'GET /events': evs } });
  await e.jusqua(() => e.$('tbody tr'));
  check('douze événements d\'automatisation, pas les commandes à la main', e.$$('.event-row').length === 12 && !e.texte().includes('Lampe hall allumé') && !e.texte().includes('Scénario ajouté') && e.texte().includes('Voir tout'));
  check('dernière exécution de chaque règle', lignes(e, 'tbody tr').some((x) => x.includes('Lumière du soir') && x.includes('En partie en échec : 2 équipements allumés, 1 en échec')), lignes(e, 'tbody tr'));
  check('aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();
  const n = await ouvrir({ page: 'automation-history', role: 'manager', api: { 'GET /scenarios': { ...SCENARIOS, scenarios: [] }, 'GET /events': [] } }); await n.jusqua(() => n.$('table'));
  check('vide', n.texte().includes('Aucun événement') && n.texte().includes('Aucune règle')); n.fermer();
  const o = await ouvrir({ page: 'automation-history', role: 'operator' }); check('opérateur : page fermée', !o.texte().includes('Historique des automatisations')); o.fermer();
});

fin();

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

fin();

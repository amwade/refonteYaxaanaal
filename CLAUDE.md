# Yaxaanaal — contexte du projet pour Claude Code

## Refonte V8 (22 déc. 2026) : ces règles l'emportent sur tout le reste de ce fichier
Demande de l'utilisateur : « exactement le nouveau design, celui dans le dossier Yaxaanaal_V8, dossier reference. Débarrasse-toi de l'ancien
design. […] réécrire tout pour l'avoir, même le back end », puis « fait tout sans régression » et « tout ce qui fonctionne doit continuer à
fonctionner ». Dépôt `github.com/amwade/refonteYaxaanaal` (distant `origin`), branche `refonte/frontend-v8` ; jamais de fusion dans `main`,
de déploiement ni d'envoi vers l'ancien dépôt sans son accord.
- **Référence** : `Yaxaanaal_V8/reference/index.html` (espace client et supervision, trois interfaces : Connect Home, Nexus, Control Center)
  et `console.html` (console de l'éditeur, application à part). Mêmes menus, mêmes positions, mêmes couleurs, mêmes classes CSS, même
  balisage. La charte « C+ sobre », le thème clair ou sombre et `frontend/pages/style.css` décrits plus bas sont l'**ancien** design.
- **Pages de connexion (24 déc. 2026)**, demande de l'utilisateur : exactement celles du dossier `Login_Horizon/` (client et super administrateur, clair et sombre) ;
  code dans `frontend/src/horizon/`, essai `frontend/tests/horizon.mjs`. Elles l'emportent sur `Yaxaanaal_V8/reference/` pour ces deux pages.
- **Où écrire** : guide `docs/refonte/GUIDE.md` (structure du front, composants, place de chaque fonction), contrats des fonctions serveur
  ajoutées `docs/refonte/CONTRATS.md`, avancement `docs/refonte/SUIVI.md`. Une seule interface : plus de double écriture dans `frontend/pages/`.
- **Aucune fonction perdue** : ce que l'ancienne interface faisait et que la maquette ne montre pas est gardé, présenté avec les composants de
  la maquette. Routes et réponses existantes inchangées (les textes des messages disent « espace client » et les nouveaux menus).
- **Aucune marque de matériel** (demande de l'utilisateur, 24 déc. 2026, qui l'emporte sur la maquette « Shelly · Salon ») : ni à l'écran, ni dans le
  journal, les messages d'erreur, les alertes, les envois, les exports ou les noms donnés d'office, pour les modules, compteurs, caméras, centrales et
  terminaux. Les références de fabricant des caméras, centrales et terminaux ne s'affichent pas non plus ; les modules gardent leur modèle sans marque
  (« 1PM Gen3 »). L'API et la configuration gardent les champs `brand`, `manufacturer` et `model`, jamais affichés. Gardiens : `frontend/tests/coque.mjs`
  (aucun écran ne cite une marque), `backend/tests/{unite,api}/marques.mjs`.
- **Supervision sans aucune commande (24 déc. 2026)**, demande de l'utilisateur, l'emporte sur toute règle plus bas qui y permet des interrupteurs avec une session : tous les
  équipements y sont montrés avec leur interrupteur et leur état, jamais cliquables (`droits.commander` toujours faux sur `/`, `.switch.temoin`). Une session n'y ajoute que les alertes et le journal.
- **Couleurs d'état (24 déc. 2026)**, demande de l'utilisateur : *Inactif* en gris (`neutre`), jamais la couleur d'*Actif* ou d'*En ligne* (vert) ; orange pour hors ligne et hors horaires.
- **Compteur principal (24 déc. 2026)** : type monophasé ou triphasé choisi à l'ajout, sans choix d'office ni déduction ; courbes, détails, rapports et CSV suivent ce type.
  Tranches de 10 min avec `ph` (kW, V, A par phase) depuis cette version ; rien n'est reconstruit pour les mesures plus anciennes.
- **Données du compteur au pas choisi (24 déc. 2026)** : 5, 10, 15 min, 1 h, 1 jour ou à définir (`compteur-export.js`, `ChoixCompteur.vue`). Les tranches de 5 min (`<id>.5min.jsonl`) ne servent
  qu'aux exports ; maximum, dépassements, factures et rapport du mois restent sur 10 min.
- **En-tête des rapports (24 déc. 2026)** : logo du client à gauche, Yaxaanaal à droite, nom, ID client (`clientId`), adresse et téléphone au centre, en PDF comme en Excel. Ces champs ne vont jamais à la supervision.
- **Jumeaux numériques (25 déc. 2026)**, demande de l'utilisateur (dossier `Yaxaanaal_Jumeaux_Claude_Code/`, **ignoré par git, à ne jamais enregistrer** : scans, photos et plans de son
  domicile) ; code `pages/jumeau/`, `modules/jumeau/`, `/api/twins`, `three`. **26 déc. 2026, demande de l'utilisateur** : jamais d'entrée dans le menu, un onglet *Jumeau numérique* de *Domotique* entre
  *Capteurs* et *Horaires et plannings*, seulement pour la pièce choisie (`espaceChoisi`, `useOnglet`) ; **aucune photo de pièce**, ni à l'écran ni par une route (celles des paquets restent stockées).
  Technique, déploiement et retour arrière `docs/refonte/JUMEAUX.md`, contrats § 12, mode
  d'emploi `docs/jumeaux-numeriques.md`. Règles : accès aux pièces par compte et par site (`interieurs`, `app.interiorAccess`), jamais d'office ni au support ; seule la copie contrôlée d'un GLB est
  servie ; une nouvelle pièce s'ajoute par import, jamais par du code propre à une pièce ; essais sur la pièce de synthèse `tests/outils/piece.mjs` ; modèles et photos hors sauvegarde.
  **Protection contre les arrêts** : `cfg.guard`, `energie/service/protection.js` ; tout nouveau chemin qui éteint un relais doit la vérifier (contrats § 13). Alerte critique (`guardAlert`) : éteint, injoignable, ou sans
  consommation depuis `guard.idleMin` (120 min d'office, valeur non confirmée sur un vrai réfrigérateur). Non vérifié : vrais modules, vrai
  téléphone, Safari, Firefox, serveur en ligne.
- **Compteur Wi-Fi à clé locale (25 déc. 2026)**, demande de l'utilisateur (KETLER KE6309W, application Smart Life) : `energie/adapter/cle-locale.js` (protocole local
  Tuya 3.3 à 3.5, **lecture seule**, `call()` comme `ShellyClient`), recherche par écoute seule `recherche/adapter/decouverte-compteurs.js`, écran `blocs/AccesCompteur.vue`,
  simulateur `tools/mock-compteur.js`, contrats § 7, guide `docs/compteur-cle-locale.md`. Monophasé, compteur principal et solaire. La clé locale est un mot de passe
  (`cfg.password`), saisie par l'utilisateur, jamais rendue. Puissance apparente et facteur de puissance calculés (`extra.calculated`), dits tels. Vrai KE6309W lu le 26 déc. 2026
  (tension, courant, puissance). Son point 17 est l'énergie ajoutée depuis l'envoi précédent, pas un cumul : énergie calculée d'après la puissance
  (`integrate`, `w.ms`, arrêts de plus de 2 min non comptés) ; total du mois jamais comparé à une facture.
- **Compteur principal sans boîtier (26 déc. 2026)**, demande de l'utilisateur (« accessible depuis internet sans besoin de passerelle ») : service en ligne du fabricant,
  `energie/adapter/service-en-ligne.js` (Tuya, **lecture seule**, quatre centres fixes, jamais d'adresse saisie), `energie/service/compteur-differe.js` (tranches d'après des envois datés),
  `Meters.follow()`, `client.delayed` ; tout nouveau calcul sur les tranches passe par `meters.between()`, jamais `m.current` seul. Écran `blocs/AccesEnLigne.vue`, `heureMesure()` : une puissance relue après coup
  se montre toujours avec son heure. Pas de délestage, pas de solaire. Access ID et Secret (`cfg.accessId`, `cfg.password`) saisis par l'utilisateur, jamais rendus. Offre d'essai interdite à l'usage commercial :
  pour sa maison, pas pour ses clients. Simulateur `tools/mock-service-compteur.js`, contrats § 7, guide `docs/compteur-service-en-ligne.md`. Accès depuis le serveur en Europe accepté (26 déc. 2026). Non vérifié : vrai compteur lu depuis la plateforme, énergie comptée face à l'index du fournisseur.
- **Guides par profil** : `docs/guides/` (`node docs/guides/generer.mjs`), à tenir à jour avec l'écran.
- **État (23 déc. 2026)** : lots 0 à 8 faits. La passerelle ne sert que `frontend/dist/` (503 sinon), il n'y a plus de `?v8=1` ni de repli.
  Écrans dans `frontend/src/{entrees,coque,ui,blocs,etat,pages,styles,console}` ; `commun/outils.js` et `commun/live.js` sont les seuls
  restes de `commun/`. Le vocabulaire « back-office » est remplacé par « espace client » ; les menus sont ceux de `coque/navigation.js`.
- **Ancien code retiré** (`db24a1a`, 23 déc. 2026 : `frontend/pages/`, `src/admin`, `src/supervision`, `commun/*.vue`, essais de
  comparaison) ; il reste lisible sur `main` et au tag `v1.0.0-avant-refonte`. Tout ce qui, plus bas, demande une double écriture, des
  comparaisons `admin.mjs` ou `supervision.mjs`, `theme.js`, `style.css`, deux thèmes ou la charte « C+ » ne s'applique plus.
- **Serveur** : fonctions ajoutées pour la maquette (scènes, scénario à une heure, interventions, diagnostic, événements lus, graphique,
  compteur monophasé, solaire, intensité et volets, ville et type du site, interface par défaut, relevé d'usage, console de l'éditeur
  `backend/saas/`) dans `CONTRATS.md` et `CONSOLE_SAAS.md`.
- **Essais** : `npm test` (front, `tests/lancer.mjs`), `node tests/routes.mjs` (240 appels sur 240), `node backend/tests/lancer.mjs`.

## Refonte en cours (12 déc. 2026) : lire ceci avant le reste
- **Alarme et vidéo liées (21 déc. 2026)**, demande de l'utilisateur (n° 10 de la liste de l'expert ; description validée). `modules/alarme/service/intrusions.js` (`Intrusions`, `checkLinks`, `camerasFor`), `cfg.zoneCameras = { "<zone>": [caméras] }` dans la centrale (1 à 4 par zone, 4 caméras au plus par événement), `data/intrusions.json` et `data/intrusions/images/<id>-<n>.jpg` (exclues de la sauvegarde comme `detections/images`), routes `GET /api/intrusions`, `POST /api/intrusions/links/:centrale`, `GET /api/intrusions/:id/:n`, `DELETE /api/intrusions/:id` (gestionnaire ; `internetGuard` refuse si l'alarme ou la vidéo est coupée depuis Internet ; fermées aux comptes limités par site). `AlarmManager.applyStatus` ajoute `zones: [{id, name}]` au changement `intrusion` ; `alarmes.js` appelle `app.intrusions.onAlarm(ev)` **avant** `app.scenarios.onAlarm(ev)` : le lien de zone pose `recentCameras()` tout de suite et `ScenarioEngine.sendImages` ne renvoie pas (60 s) les caméras déjà prises. À l'intrusion dans une zone liée : une image par caméra au déclenchement et 10 s plus tard (caméra hors ligne ou en pause après refus : notée, non interrogée), **un seul envoi** (`Notifier.sendImages`, critique, module alarme, site de la centrale) avec au plus 8 images, événement gardé 30 jours (50 au plus), journal `admin` (privé). Pas de rapprochement quand la partition seule se déclenche sans zone en alarme au même relevé (aucune image). Écran : `alarme/CarteIntrusions.vue` (`#intru-card`, page Alarme du back-office : liens par centrale et zone, intrusions récentes avec miniatures et suppression) ; `admin.mjs` écarte `#intru-card` et la requête `intrusions`. **Non fait** (écart à la description validée) : le lien « Voir les caméras de la zone » depuis l'alerte d'intrusion ; rien sur la supervision. Un compte limité par site n'a pas accès du tout à la carte (route fermée, pas de vue filtrée). Essais : `tests/unite/intrusions.mjs` (26), `tests/api/intrusions.mjs` (25, centrale et caméra simulées, intrusion réelle sur le simulateur), `admin` 0 différence. **Non vérifié** : une vraie centrale (l'événement de zone en alarme au moment où la partition se déclenche n'est vu que sur le simulateur), une vraie caméra (délai d'image, pause après refus), un envoi réel Telegram ou e-mail des images, l'écran dans un navigateur (clair, 375 px), le doublon avec un scénario d'images (essayé en lecture du code seulement).
- **Rapports programmés (21 déc. 2026)**, demande de l'utilisateur (n° 9 de la liste de l'expert ; description validée). `modules/alertes/service/rapports-programmes.js` (`ScheduledReports`, `checkProgram`, `lastSlot`, `nextSlot`, `demarrer` qui fabrique les fichiers avec `economies.pdf|workbook`, `meterReportFile`, `powerReportFile`, `accessReport`), `Notifier.sendScheduled(ids, siteId, msg)`, `data/rapports-programmes.json` (20 programmes), routes `GET|POST /api/scheduled-reports`, `POST :id` (réglages ou `{enabled}`), `POST :id/run`, `DELETE :id` (gestionnaire ; fermées aux comptes limités par site par la liste blanche). Un programme = rapport (bilan, compteur général, qualité du courant, contrôle d'accès), fréquence, heure, format (PDF, Excel, les deux), destinataires **déjà créés** dans *Envoi des alertes* (aucune adresse nouvelle). **Écart à la description validée** : seul le journal du contrôle d'accès peut partir chaque semaine (7 derniers jours) ; les trois autres rapports sont des rapports de mois (mois écoulé), leurs générateurs n'ayant pas de période libre ; l'accès mensuel couvre les 30 derniers jours. Une échéance part **une seule fois** (`lastSlot` noté avant l'envoi, même en échec) ; échéance passée à la création ou manquée de plus de 24 h : jamais rattrapée. Un destinataire limité à certains sites ne reçoit que les rapports d'un de ses sites (jamais « tous les sites »). Échec : `last.ok` faux, alerte `rapports:<id>` (avertissement) dans *À traiter* jusqu'au prochain envoi réussi ; journal `admin` (privé, `deviceId` `rapports`). Destinataire ou compteur retiré : retiré des programmes. L'envoi mensuel existant du bilan (« Bilan mensuel ») est inchangé et n'est pas dédoublonné. Écran : 6e onglet *Rapports programmés* de *Rapports et exports* (`rapports/CarteRapportsProgrammes.vue`, `#sched-card`) ; `admin.mjs` écarte `#sched-card`, l'onglet, son panneau et la requête `scheduled-reports`. Essais : `tests/unite/rapports-programmes.mjs` (34), `tests/api/rapports-programmes.mjs` (25), `frontend/tests/rapports-onglets.mjs` (21, six onglets), `admin` 0 différence. **Non vérifié** : un envoi réel (Telegram, e-mail) d'un rapport programmé, le passage d'une vraie échéance, l'écran dans un navigateur (clair, 375 px), le contenu des PDF envoyés.
- **Rapprochement avec la facture Senelec (20 déc. 2026)**, demande de l'utilisateur (proposition d'un expert ; description validée : saisie à la main, comparaison automatique par règles chiffrées, rien ne quitte la passerelle). `modules/energie/service/factures.js` (`Invoices`, `checkInvoice`, `compare`), `data/factures.json` (36 par compteur, via `depot`), `Economies.trackedKwh(from, to, site, now)` (énergie des équipements suivis, `null` sous 80 % de jours enregistrés), routes `GET|POST /api/meters/:id/invoices` et `DELETE …/invoices/:factureId` (gestionnaire, fermées aux comptes limités par site par la liste blanche), journal `settings` avec l'auteur, factures oubliées au retrait du compteur. Champs : période (dates incluses, 130 jours au plus), kWh, pointe, hors pointe, puissance maximale, puissance souscrite, prime fixe, pénalités, taxes, total ; tous facultatifs sans valeur par défaut. Comparaison sur `meters.period()` des mêmes dates : énergie ±2 % « cohérent », pointe et hors pointe ±5 %, puissance maximale ±5 %, montant hors taxes et pénalités face au coût estimé avec les prix du compteur ±5 %, prix moyens, puissance souscrite différente du réglage, tranches au-dessus de la souscrite face aux pénalités, énergie non suivie. **Refuse de conclure** (« comparaison impossible », raison dite) : mesures sous 80 % de la période, période pas terminée, aucune énergie mesurée, rien de comparable. Les prix du compteur ne sont jamais modifiés. Écran : `rapports/CarteFacturesSenelec.vue` (`#invoice-card`, saisie repliable, tableau, détail par facture) dans l'onglet *Compteur général* de *Rapports et exports* ; `admin.mjs` écarte `#invoice-card` et la requête `invoices`. Pas de PDF, pas de lecture automatique de facture, pas de phrase dans le rapport mensuel du compteur. Essais : `tests/unite/factures.mjs` (26), `tests/api/factures.mjs` (20), `frontend` `admin` 0 différence. **Non vérifié** : de vraies factures face à un vrai compteur (seuils d'écart de départ non calibrés, un écart de quelques pour cent vient aussi de la date de lecture de la Senelec), écran dans un navigateur (clair, 375 px), comparaison du montant avec une vraie grille.
- **Groupe électrogène (20 déc. 2026)**, demande de l'utilisateur (proposition d'un expert ; description validée : contact de l'inverseur sur l'entrée d'un module, journal des marches, alertes de basculement, entretien par heures de marche, carburant estimé). `modules/energie/service/groupe.js` (`Generator`, `checkSettings`), `data/groupe.json` par `depot`, réglages `config.generator = { enabled, deviceId, inputId, closedIsRunning, siteId, offGridMin 30, service { everyH, initialH, doneAtH, doneAt }, fuel { tankL, lph, levelL, levelAt, warnH } }` (aucune valeur par défaut d'entretien ni de carburant). La passerelle **lit seulement** `input:N` de `Shelly.GetStatus` (`app.readInputs`, `dev.inputs`, hors de `dev.status` donc hors contrat de l'API) : jamais de commande. Marche = entrée dans l'état voulu 10 s de suite ; module injoignable ou lecture de plus de 60 s = état **inconnu**, jamais décisif ; état inconnu depuis 10 min pendant une marche = marche close à la dernière lecture connue (`lost`, fin estimée, sans message). Cause : la coupure du réseau n'est pas mesurée, elle est déduite des événements `cut|partial` de `PowerMonitor` (redémarrage de modules) à ±10 min, sinon `null` (« non déterminée »). Alertes (`alerts()` de `liste.js`, `deviceId` `groupe:*`, site préfixé) : en marche depuis `offGridMin` sans coupure détectée (essai ou oubli), entretien à 20 h ou moins (puis « à faire »), carburant sous `warnH` heures de marche (critique à 0 L) ; messages de démarrage (warning) et d'arrêt (info, durée) par `notifyEvent` (énergie, sans IP) ; journal `groupe`. Carburant : **estimation** `levelL` moins `lph` × heures de marche depuis `levelAt`, dite telle à l'écran. Routes `GET /api/generator` (libre : état seulement ; session : vue complète), `POST settings|serviced|refill` (gestionnaire ; fermées aux comptes limités par site par la liste blanche). Écran : onglet *Groupe électrogène* de *Domotique et énergie* (`PageGroupe.vue`, `groupe.js`), ligne « Groupe électrogène en marche depuis HH:MM » dans la colonne de droite de la supervision (`GroupeLigne.vue`, `S.generator`, seulement en marche). `admin.mjs` écarte `#gen-panel`, `#en-p-groupe` et la requête `generator` ; `supervision.mjs` écarte `#dash-gen`. Simulateur : `/sim/input?id=N&state=1|0`. Essais : `tests/unite/groupe.mjs` (47), `tests/api/groupe.mjs` (27), `frontend` `admin` et `supervision` 0 différence. Vu en capture sur le banc (sombre, 1440 px). **Non vérifié** : un vrai module avec un vrai contact d'inverseur (le nom `input:N` et le champ `state` sont ceux de la documentation, essayés sur simulateur seulement), la déduction de la coupure du réseau avec de vraies coupures (un module sur onduleur ou sur le groupe peut ne pas redémarrer), thème clair, 375 px, plusieurs groupes (un seul par site, pas de choix de site à l'écran), pas de PDF ni de rapport.
- **Surveillance de la plateforme (20 déc. 2026)**, demande de l'utilisateur (proposition d'un expert ; choix : quatre contrôles, console centrale seule pour le signal de vie, carte dans *Paramètres du site*, onglet *Accès et matériel*). `modules/systeme/service/surveillance.js` (`Surveillance`, règles pures `diskLevel`, `certLevel`, `countStarts`, `checkSettings`), mesure toutes les 15 s, alertes par `alerts()` (ajoutées à la liste de `alertes/service/liste.js`, donc À traiter et messages, `deviceId` `plateforme:*`) : disque sous 15 % (avertissement) et 5 % (critique), seuils réglables `config.watch = { diskWarnPct, diskCritPct }` ; écritures de la base en attente depuis 2 min (critique, `depot.etat()`) ; envoi des alertes en échec depuis 10 min par canal (sans nom ni adresse de destinataire) ; certificat HTTPS sous 14 jours (critique sous 3) ; service vidéo arrêté depuis 2 min (seulement s'il y a des caméras) ; plus de 3 démarrages en 24 h (`data/surveillance.json`, une relance demandée par `app.relaunch` n'est pas comptée). Journal `admin` (privé, `deviceId` `plateforme`) à l'ouverture et au retour à la normale. Routes `GET /api/health` et `POST /api/health/settings` (administrateur ; fermées aux comptes limités par site par la liste blanche). Écran : `admin/parametres/CarteEtatPasserelle.vue` (`#health-card`, relue toutes les 30 s quand l'onglet est ouvert). La passerelle éteinte ne s'alerte pas : c'est la console centrale (site muet après 3 min). Essais : `tests/unite/surveillance.mjs` (40), `tests/api/surveillance.mjs` (14), `frontend` `admin` et `supervision` 0 différence. Vu en capture sur le banc (sombre, 1440 px). **Non vérifié** : l'alerte de disque par l'API (le disque du Mac a plus de 50 % de libre, seuil maximal 50 %, règle couverte par l'essai unitaire seulement), une vraie base PostgreSQL coupée, un vrai échec Telegram ou e-mail, un certificat proche de l'échéance, go2rtc arrêté, thème clair, 375 px, `statfs` sous Linux et Windows.
- **Accusé de réception et escalade des alertes (22 déc. 2026)**, demande de l'utilisateur (proposition d'un expert ; description et maquette validées : prise en charge depuis l'écran seulement, escalade par défaut aux seules alertes critiques d'alarme et de contrôle d'accès après 10 min, un seul niveau, aucun rappel). `Notifier` (`modules/alertes/service/notifications.js`) : `acks` (`{kind: ack|snooze, at, by, until}`) et `escalated` dans `data/notifications.json`, `ack|unack|snooze`, `decorate()`, `escalate()` (une fois par destinataire et par alerte, jamais pour une alerte déjà disparue), `escalationScope` (`off|security|critical`, `POST /api/notifications/escalation`, administrateur). Destinataire de **second niveau** : `escalateAfter` (1 à 240 min) ; il ne reçoit ni avertissements, ni informations, ni événements, seulement les alertes escaladées (« Sans réponse depuis N min ») et leur « Rétabli ». Routes `POST /api/alerts/ack|unack|snooze` (`operate`, sommeil `manage`, jamais pour une critique d'alarme ou d'accès ; comptes limités par site : seulement leurs alertes) ; journal `ack` (privé, `PRIVATE_KINDS`). Prendre en charge ne résout pas l'alerte. Écran : `commun/AlerteActions.vue` (cloche de la supervision avec session, À traiter du back-office), `#notif-esc` de `FenDestinataire.vue`, carte `#ntf-esc` de `PageAlertes.vue` ; une alerte en sommeil est masquée de la supervision. Essais : `tests/unite/escalade-alertes.mjs` (32), `tests/api/escalade-alertes.mjs` (20), `frontend` `admin` et `supervision` 0 différence. **Non vérifié** : envoi réel Telegram et e-mail, de vraies alertes d'alarme, le parcours d'un compte limité par site, l'écran dans un navigateur ; bouton de prise en charge dans Telegram non fait (lot 2, après un essai avec un vrai bot).
- **Délestage du compteur général (21 déc. 2026)**, demande de l'utilisateur (maquette validée, « oui, code le délestage en mode Simulation »). `modules/energie/service/delestage.js` (`Shedder`, `checkSettings`, `checkShed`, `priorityOf`), `data/delestage.json` par `depot` (équipements coupés, rallumages à la main, 30 dernières décisions par compteur) ; réglages dans `cfg.shed` du compteur `{ mode off|sim|on, startPct 95, backPct 80, holdMin 2, pauseSec 60 }` (**mode `sim` par défaut**), équipement délestable = `cfg.shed = { priority 1..3 }` (réglage `shed` de `POST /api/devices/:id/settings`, gestionnaire, relais seulement). Moteur (tick 15 s, `recentKw` = moyenne d'une minute) : puissance au-dessus du seuil de coupure pendant le maintien → un équipement en marche coupé, priorité 1 d'abord puis la plus forte puissance, pause entre deux coupures ; sous le seuil de retour pendant le maintien → le dernier coupé revient d'abord, seulement si son retour reste sous le seuil de coupure. Garde-fous fixes : mesure absente ou ancienne jamais décisive (compteurs de durée remis à zéro), 3 coupures par heure et par compteur, 60 min au plus coupé (rallumage forcé, pas de nouvelle coupure avant 30 min), rallumage à la main respecté 30 min, jamais d'équipement non désigné ni d'un autre site, équipement injoignable rallumé à son retour, quitter le mode actif ou retirer le compteur rallume tout. Simulation : mêmes décisions sur une puissance virtuelle (puissances simulées retirées de la mesure), journal « Simulation : aurait coupé », ni commande ni message. Actif : commande par `switchDevice(dev, on, label, 'shed')` (origine absente d'`ORIGIN_LABEL` : **jamais comptée dans les économies**), code de commande non demandé, journal `shed`, un message par coupure et par rallumage (module énergie, sans IP). Routes `GET|POST /api/meters/:id/shed` (gestionnaire) ; `GET /api/meters` donne `shed: { mode, count }` (mode et nombre seulement). Écran : `energie/CarteDelestage.vue` dans `CarteCompteur.vue` (mode, seuils avec leur valeur en kW, tableau par priorité, dernières décisions), champ *Délestage* de `FenEquipement.vue` (`#m-dev-shed`), ligne « Délestage : N équipements coupés » dans `CompteurCarte.vue` de la supervision (mode actif seulement). `admin.mjs` écarte `#shed-card` et `#m-dev-shed`. Essais : `tests/unite/delestage.mjs` (34), `tests/api/delestage.mjs` (26, coupure et rallumage réels sur simulateurs, dure environ 3 min), `frontend` `admin` et `supervision` 0 différence. Vu en capture sur le banc (mode actif, compteur 3em simulé à 97 %). **Non vu ni vérifié** : un vrai compteur et de vrais équipements (le mode actif n'a tourné que sur simulateurs), l'effet réel sur le compteur Senelec, thème clair, 375 px, la ligne de la supervision à l'écran, le test d'interface du bloc (aucun script `frontend/tests`). Un planning ou un scénario qui rallume un équipement délesté compte comme un rallumage à la main (30 min de respect).
- **Détection d'anomalies de consommation (20 déc. 2026)**, demande de l'utilisateur (proposition d'un expert, description validée avec « je valide » puis « oui, avec la courbe dans chaque fiche » ; le **délestage** validé en même temps n'est **pas commencé** : mode Simulation par défaut au moins 2 semaines, priorités 1 à 3, coupures non comptées dans les économies, à proposer en maquette). `modules/energie/service/anomalies.js` (`Anomalies`, règles pures `rulePuissance`, `ruleDuree`, `ruleFond`, `rulePic`, `usable`, `nightMins`, `median`), `data/anomalies.json` par `depot`, réglages dans `config.anomalies = { enabled, rules }`. Règles : puissance moyenne en marche +25 % pendant 3 jours de suite face à la médiane de 28 jours (7 au moins) ; durée de marche +50 % et 2 h au moins face au même jour de la semaine (4 semaines au moins) ; allumé sans consommer 30 min (suivi en direct, jamais sur un module injoignable) ; consommation de fond du compteur général de nuit +20 % et 200 W au moins sur 3 nuits (référence de 14 nuits, 5 au moins) ; pic du compteur = information sans message. Un seul message par anomalie (`notifyEvent`, module énergie, sans IP), journal `anomaly`, calcul chaque jour dès 6 h, anomalie terminée quand l'écart disparaît, *Ignorer* 7, 30 ou 90 jours avec motif (`ignore`, `reopen`). `series(id)` : courbe des 35 derniers jours avec référence et jours concernés. Routes `/api/anomalies` (session partout ; `GET ''`, `count`, `:id/series` ; `POST run`, `settings`, `:id/ignore|reopen` : gestionnaire ; fermées aux comptes limités par site par la liste blanche de `siteGuard`). Écran : onglet *Anomalies (N)* de *Domotique et énergie* (`PageAnomalies.vue`, `FicheAnomalie.vue` avec `CourbeAnomalie.vue`, `FenAnomalieIgnorer.vue`, `FenAnomalieReglages.vue`, `anomalies.js`), ligne « Anomalie en cours » sur la fiche de l'équipement, ligne « N anomalies de consommation à vérifier » dans *À traiter* de la supervision (session seulement, nombre seul, `S.anomalies`). `admin.mjs` écarte `#anom-panel`, `#en-p-anomalies`, `.dev-anom`, `#m-anomignore`, `#m-anomreglages` et la requête `anomalies` ; `supervision.mjs` écarte `#alerts-anom`. Essais : `tests/unite/anomalies.mjs` (50), `tests/api/anomalies.mjs` (23), `frontend` `admin` et `supervision` 0 différence. Vu en capture sur le banc (anomalie fabriquée dans `economies.json`, sombre 1440 px, 375 px, fenêtres Réglages et Ignorer). **Non vérifié** : de vraies mesures (seuils de départ non calibrés ; un climatiseur dépend de la température extérieure, qui n'est pas mesurée), thème clair, ligne de la supervision à l'écran, les règles du compteur général (*fond*, *pic*) avec un vrai compteur.
- **Compteur général : présentation refaite, heures de pointe, rapports (19 déc. 2026)**, demande de l'utilisateur (heures de pointe de la Senelec proposées et modifiables, téléchargements dans *Rapports et exports*, informations pertinentes, avis du designer ; plan validé par « oui »). Heures de pointe **19 h à 23 h confirmées** par la décision CRSE n° 2025-140 du 26 déc. 2025 (grille du 1er janv. 2026, PDF lu) : usages grande puissance, moyenne et haute tension seulement, sans distinction de jour ; le bouton *Rétablir 19:00 à 23:00* de `FenAbonnement.vue` les remet. Seuils réglables sans valeur par défaut : `pfMin` (0,5 à 1) et `imbalanceMaxPct` (1 à 100), `null` = aucun jugement. Service : `Meters.curve()` (10 min), `profile()` (24 heures), `week()`, `extraView()`, fenêtres avec `vaSum` et `imb`, `period()` donne `pf` (kWh/kVAh), `imbMax`, `imbAvg` ; routes libres `GET /api/meters/:id/curve?hours=24|168` et `profile?days=7|30`, `GET …/export.csv?from=&to=` (gestionnaire, 400 jours au plus) ; `app.meterCsv()`, `trackedKwh` (énergie des équipements suivis, face au compteur : « non suivie », mention « équipements suivis seulement »). Rapport : phrases (maximum de 7 jours, heure la plus chargée, facteur de puissance, déséquilibre, énergie non suivie), graphique et feuille *Profil par heure*. Écran : `commun/CompteurVerdict|Jour|Qualite|.vue`, `CourbePuissance.vue` (24 h, 7 jours, profil par heure ; bande de pointe, ligne souscrite) dans `supervision/CompteurDetail.vue`, `CompteurCarte.vue` (verdict et jour) et `CarteCompteur.vue` (qui n'a plus de boutons de rapport : bouton *Rapports du compteur* vers le 5e onglet *Compteur général* de *Rapports et exports*, `rapports/CarteRapportCompteur.vue`, `#meter-report-card`, mois sur 12, PDF, Excel, CSV à période libre ; événement `yax-onglet` de `onglets.js`). Pas de période libre pour le PDF et l'Excel. `admin.mjs` écarte `#meter-report-card`. Essais : `tests/api/compteurs.mjs` (40), `tests/unite/compteur-qualite.mjs` (15), `tests/unite/compteurs.mjs` (24), `rapports-lot2.mjs` (16), `frontend` `admin` et `supervision` 0 différence. Vu en capture sur le banc (sombre et clair, 375 px, simulateur 3em à historique fabriqué). **Non vu** : un vrai Pro 3EM, thème clair du back-office et de l'onglet Rapports, 375 px de la fenêtre *Abonnement*, énergie réinjectée masquée si nulle (encore dans le détail replié), suite complète non relancée après ce lot.
- **Compteur général : mesures complètes (18 déc. 2026)**, demande de l'utilisateur (Pro 3EM ajouté, neutre câblé ; description validée). `Meters.sample()` garde par phase `kva`, `pf`, `hz` en plus de `v`, `a`, `kw`, et `extra` (`hz`, `neutralA`, `totalA`, `totalKva`, `inKwh`, `outKwh` d'après `emdata:0`) ; `imbalance()` = écart maximal des courants à leur moyenne (null sous 1 A) ; valeur absente = `null`, jamais inventée. Écran : `commun/TableauPhases.vue` (tableau L1 à L3 et total, puis fréquence, neutre, déséquilibre, énergies) dans `CarteCompteur.vue` (remplace la ligne « Par phase ») et dans la nouvelle `supervision/CompteurDetail.vue` en tête de *Domotique et énergie* (classe `.meter-card`, exclue des comparaisons) ; la carte du tableau de bord ne change pas. Simulateur `3em` : kVA, facteur de puissance, fréquence, neutre. Essais : `tests/api/compteurs.mjs` (29), `tests/unite/compteurs.mjs` (24). **Non vu** : un vrai Pro 3EM (noms des champs `*_aprt_power`, `*_pf`, `*_freq`, `n_current` d'après la documentation, non vérifiés sur l'appareil), téléphone, thème clair. Le compteur vu sur l'écran du tableau de bord de la passerelle de l'utilisateur n'a pas pu être diagnostiqué (carte déjà présente dans le code, cause de l'absence inconnue).
- **Arrêts propres à un équipement en plus du site (18 déc. 2026)**, demande de l'utilisateur (« plages d'arrêt et de démarrage propres à chaque équipement en plus des horaires du site » ; description validée : plages d'arrêt seulement, pas de marche forcée). `cfg.planning = { mode: 'site', …, pauses: semaine de plages, pausesOn }` (`checkPlanning` : pauses non vides, 3 plages par jour, pas de plage de nuit) ; `PlanningEngine.pauseSpans()` : seules les pauses qui commencent **pendant** une ouverture comptent, la fin est ramenée à la fermeture, rallumage (`pausesOn`) seulement si la fin tombe avant la fermeture ; `inPause()` alimente `deviceOffHours` (alertes et scénarios : en marche pendant une pause = hors horaires) ; les économies gardent `isOffHours`. Arrêts recopiés dans le module comme les autres (jamais d'allumage). Écran : 3e entrée « Horaires du site et arrêts propres » de `FenPlanning.vue` (second éditeur de semaine `#plan-pauses`, exclu avec son bouton radio dans `tests/admin.mjs`). Essais : `backend/tests/unite/pauses-equipement.mjs` (18), `backend/tests/api/pauses-equipement.mjs` (9). **Non vu** : un vrai module, le téléphone, le thème clair.
- **Code de commande d'un équipement (17 déc. 2026)**, demande de l'utilisateur (« protéger les modules par un mot de passe pour activer ou désactiver le relais » ; description validée : un code par équipement, demandé à tous y compris les administrateurs, pas aux arrêts automatiques). `cfg.codeSalt|codeHash` (scrypt, 4 à 8 chiffres, même règle que le code d'une centrale), `app.checkControlCode(dev, code, from)` et `app.setControlCode()` de `modules/energie/service/equipements.js` ; route `switch` : 403 `reason: 'code'` sans code ou code faux, 423 après 5 codes faux (5 min, mémoire du processus, journal `code`), pose, changement ou retrait par `settings { controlCode }` (**administrateur**, journal `settings` sans le code) ; `publicDevice` donne `codeLock` et retire `codeHash`/`codeSalt`. Non bloqués : planning, scénario, arrêt quotidien, minuterie (`timer`), redémarrage échelonné. `remoteSwitch` (console centrale) **refuse** un équipement protégé. Écran : champ dans `FenEquipement.vue` (`#m-dev-code`, exclu dans `tests/admin.mjs`), `basculer()` de `commun/relais.js` ouvre la fenêtre `#m-relay` sur la réponse `reason: code` (premier essai sans code, non compté), « Éteindre maintenant » de la vue d'ensemble passe par `basculer` ; « Éteindre les N », une pièce, un bâtiment : l'équipement protégé est refusé avec le message du serveur. Essais : `backend/tests/api/code-commande.mjs` (20), `frontend/tests/code-commande.mjs` (7). **Non vu** : la fenêtre de saisie du code dans un navigateur, la supervision au téléphone ; le mural n'a pas de commande.
- **Période « 1 jour » de l'historique d'énergie (17 déc. 2026)**, demande de l'utilisateur (*Domotique et énergie*, carte *Énergie consommée*) : `Economies.historyDay()` (route `GET /api/energy/history?period=1d`) : une barre par heure commencée depuis minuit (kWh, dont hors horaires), `previous` = hier sur les mêmes heures, `cmp` face à hier sur la même durée (80 % des tranches des deux côtés). Écran : barres « Par heure », courbe « Puissance moyenne par heure » en kW (kWh de l'heure ; l'heure en cours est moyennée sur le temps écoulé) face à hier, repères toutes les 3 h. Essais : `tests/unite/historique-energie.mjs` (25), `tests/api/historique-energie.mjs` (11), `frontend/tests/historique.mjs` (21). **Non vu dans un navigateur ni avec de vraies mesures.**
- **Plusieurs sites, lot 2 : alertes par site et comptes limités (17 déc. 2026)**, demande de l'utilisateur (parties 1 et 2 ; **affichage mural par site fait le 17 déc. 2026** : `/mural?site=<id>`,
  `Mural.vue` et `pages/mural.js` filtrent les équipements, remplacent nom, horaires et tarif par ceux du site, passent `?site=` à `energy/today` et `savings/summary`, message `#w-unknown` si le site n'existe pas ; essai `frontend/tests/mural.mjs` (9), **non vu dans un navigateur**, aucun lien dans l'interface, l'adresse se saisit à la main ; **détail par site sur la console fait le 17 déc. 2026** : `siteReport()` ajoute `parts` (un élément par site interne, seulement s'il y en a plusieurs : équipements, en marche, injoignables, hors horaires, W, Wh du jour, économies du mois, alertes à traiter), relu par `cleanReport()` (20 au plus, champs imposés, noms sans IP), tableau `#ms-parts` de `FenSite.vue` (Vue seulement, exclu dans `tests/admin.mjs`) ; essais `tests/unite/sites.mjs` (36) et `tests/api/sites.mjs` (80), **non vu dans un navigateur**). **Destinataires** : `localSites` (identifiants, vide = tous) vérifié par `Notifier.checkRecipient`, filtre dans
  `matches()` d'après `x.a.siteId` ou `x.siteId` (`notifyEvent` et `sendImages` reçoivent `siteId`), `forgetLocalSite()` au retrait d'un site (suspension si la liste devient
  vide). **Comptes** : entrées `local:<site>` dans `a.sites` (`checkSites`, `auth.localSiteIds`), `remoteOnly` inchangé pour « aucun site de la passerelle » ;
  `modules/comptes/service/acces-sites.js` : `app.localScope(sess)`, `app.siteGuard()` appelée par le routeur (liste blanche : tout le reste 403, `?site=` forcé, corps JSON
  lu une fois et gardé dans `req.yaxRaw`), filtres de réponse posés dans `res.yaxFilter` et appliqués par `app.send`, WebSocket vidéo contrôlé dans `serveur.js`, `app.dropLocalSite()` au retrait
  d'un site (liste vide = plus que la page Sites). Vue : `FenSitesPermis.vue`, champ *Sites* de `FenDestinataire.vue`. Essais : `tests/unite/alertes-par-site.mjs` (26),
  `tests/api/alertes-par-site.mjs` (15), `tests/api/comptes-par-site.mjs` (80). **Non vérifié** : l'écran d'un compte limité dans un navigateur (supervision et back-office), la
  Relecture par l'agent sécurité le 17 déc. 2026 : corrigés (corps lu quel que soit son type, `site` non chaîne, `req.url` réécrite pour `/api/recharges`, export sans équipement, monnaie et courant réservés, bilan global et images multi-sites jamais envoyés à un destinataire limité, totaux d'accès masqués, identifiants inconnus refusés comme les autres).
  vue agrégée de plusieurs sites permis (sans `?site=` le premier site permis est servi), l'export d'un compte limité dans Excel.
- **Tableau de bord de la supervision, option C (17 déc. 2026)**, choisie sur maquette par l'utilisateur après l'avis de l'agent designer :
  `Resume.vue` sans la jauge pleine largeur (trois blocs + ligne Économisé et hors horaires, CSS `.sum > .sum-k:last-child`), colonne de droite
  Sécurité (une seule ligne « Aucune centrale, caméra ni terminal sur ce site. » quand les trois listes sont vides : CSS `:has`, `#dash-none`
  aussi dans `pages/index.html`), Courant, Compteur général, Compteur prépayé ; `FilJournee.vue` supprimé, lien `#top-journal` (session, pas sur
  téléphone) ; bande orange `commun/AlerteCredit.vue` (supervision en tête du tableau, vue d'ensemble du back-office avec *Noter une recharge*)
  quand `summary().low` : crédit estimé sous `advice.lowDays` (7 j) ou, sans consommation mesurée, lecture sous `advice.lowKwh` (20 kWh), les deux
  réglables dans la grille (*Conseil d'achat*). La carte ne répète pas le premier conseil quand la bande est là et n'a plus de ligne « Date inconnue ».
  `supervision.mjs` écarte `.credit-band`, `#day-card`, `#top-journal`, `#ebar`, `#ebar-l`, `admin.mjs` `.credit-band`. Essais : `tests/unite/woyofal.mjs`
  (48), `frontend/tests/credit-ecran.mjs` (21). **Seuils 7 jours et 20 kWh : valeurs par défaut non confirmées par l'utilisateur.**
  **Non vérifié** : bande avec une consommation mesurée réelle, plus de deux bâtiments (colonne unique non faite), un vrai téléphone.
- **Carte « Compteur prépayé » du tableau de bord (17 déc. 2026)**, demande de l'utilisateur (kWh restants, date de la prochaine recharge,
  conseils, seulement pour les clients Woyofal ; choix : supervision **et** back-office). `Recharges.summary(site, now, money)` de
  `service/woyofal.js` et route libre `GET /api/recharges/summary?site=` (`controller/tarifs.js`, `full` passé par le routeur, cache de
  30 s vidé à chaque écriture) : `{ active: false }` hors prépaiement, sinon `credit` (lecture du code 801 moins consommation moyenne,
  null sans lecture ou sans mesure), `next` (`by` = crédit moins la marge de la grille, `urgent` sous 1 + marge jours), `reading`, `tips`
  (4 au plus) ; **conseils en FCFA seulement pour une session hors vue supervision** ; carte séparée **Recharges Woyofal** sur la supervision (17 déc. 2026, demande de l'utilisateur ; **la carte Compteur prépayé n'est plus sur le tableau de bord de la supervision le même jour ; dans la vue d'ensemble du back-office elle est réunie à Recharges Woyofal en une seule carte pleine largeur, par site, sur deux colonnes (crédit et conseils à gauche ; jauge, achats, prix du prochain kWh, redevance et prévision à droite), une colonne sous 1100 px : props `plat` de `CreditPrepaye.vue` et `RechargesWoyofal.vue`, vu en capture clair 1470 px et sombre 375 px**, la bande de crédit bas reste ; la carte ajoute une **prévision jusqu'au 1er du mois prochain** : `forecast` du résumé = durée, consommation prévue, crédit estimé, achat minimal avec marge et son montant, cumul et tranche prévus, `null` sans consommation mesurée) : `commun/RechargesWoyofal.vue` (jauge des tranches, achats et FCFA payés du mois, tranche atteinte, prix du prochain kWh, kWh avant la tranche suivante, redevance), alimentée par `month.spent|nextPerKwh|roomKwh|first|redevance` et `currency` du résumé (donnés à tous, supervision comprise) ; essais `tests/api/woyofal.mjs`, `frontend/tests/credit-ecran.mjs` (22), **non vu à l'écran**). Interface Vue seulement : `commun/CreditPrepaye.vue`
  (commune), `supervision/CreditCarte.vue` (`dash-aside`, `loadCredit()` chaque minute), carte par site abonné dans
  `admin/apercu/PageApercu.vue` (`.ov-credits`, lien *Noter une recharge*) ; `supervision.mjs` et `admin.mjs` écartent `.credit-card`,
  `.ov-credits` et la requête. Essais : `tests/unite/woyofal.mjs` (45), `tests/api/woyofal.mjs` (40), `frontend/tests/credit-ecran.mjs` (13).
  Vu en capture sur le banc (sombre 1470 px, clair, téléphone) **sans consommation mesurée** : l'estimation du crédit et la date de
  recharge ne sont vérifiées que par les essais, pas à l'écran. **Non vérifié** : un vrai site Woyofal avec compteur général ou
  équipements mesurés, la justesse de l'estimation face au compteur réel.
- **Woyofal et grille tarifaire paramétrable (17 déc. 2026)**, demande de l'utilisateur (clients au compteur prépayé ; « tout ce qui se
  calcule doit être paramétrable », valable pour tous les sites). Règles établies d'après la grille CRSE du 1er janvier 2026 (PDF lu) et la
  presse : tranches sur les kWh **achetés** du mois civil (remise à zéro le 1er, crédit non consommé reporté), seuils DPP 150/250, DMP 50/300,
  PPP 50/500, PMP 100/500, tranche 3 valorisée au prix de la tranche 2, redevance 429 FCFA au premier achat du mois, taxe communale 2,5 %,
  TVA 18 % sur la tranche 3 domestique, recharge minimale 1 000 FCFA, droit de timbre au-dessus de 100 000 FCFA (taux inconnu : signalé, pas
  calculé). `modules/energie/service/tarifs.js` est piloté par des données (`BUILTIN`, `checkGrid`, `setGrid`, `current`, `isCustom`,
  `outdated` ; `config.tariffGrid`), un plan sans prix saisis (`custom: false`) suit la grille. `service/woyofal.js` (`credit`, `cost`,
  `amountFor`, classe `Recharges`, journal `data/recharges.json` par `depot`, conseil `advise` : minimum jusqu'au 1er avec marge, report
  de fin de mois, jours de crédit) ; `controller/tarifs.js` : `/api/tariff-grid` (lecture `manage`, écriture `admin`, journal `tarifs`) et
  `/api/recharges` (`manage`). Il n'existe pas de rôle « super administrateur » : la grille se règle par l'administrateur de la passerelle,
  la grille livrée suit les versions signées. Interface Vue seulement (`admin.mjs` écarte `#recharges-card` et `#grille-card`) :
  `parametres/CarteRecharges.vue`, `GrilleTarifaire.vue`, onglet *Énergie*. Essais : `tests/unite/woyofal.mjs` (36), `tests/api/woyofal.mjs`
  (32), `frontend/tests/woyofal-ecran.mjs`. **Non vérifié** : redevance, taxe communale et droit de timbre (Senpages, non officiels),
  calcul exact d'une recharge qui franchit un seuil (principe cohérent entre sources, pas de ticket comparé), TVA des catégories
  professionnelles (0 gardé), conseil fondé sur la consommation mesurée (équipements suivis : sous-estime), prix de revient des économies
  d'un site Woyofal inchangé (ne suit ni les achats ni la taxe), un vrai ticket.
- **Rapports et exports en quatre onglets (16 déc. 2026)**, demande de l'utilisateur (« chaque section un onglet ») : *Bilan et économies*,
  *Export des mesures*, *Qualité du courant*, *Journal du contrôle d'accès* (`rapports/PageRapports.vue`, motif `.acc-tabs` + `.rap-tabs`,
  panneaux en `v-show` pour garder l'état des formulaires, flèches du clavier, dernier onglet gardé dans `localStorage` `yax.rapports.onglet`,
  *Bilan* d'office). Interface Vue seulement : `admin.mjs` écarte `.rap-tabs` et déballe `#page-reports [role=tabpanel]` (option `deballer`
  de `comparaison.mjs`). Essai `frontend/tests/rapports-onglets.mjs` (17). **Non vérifié** : l'affichage dans un navigateur (clair, sombre,
  375 px) ; rien n'a été construit dans `dist/`.
- **Pages à onglets : bandeau de chiffres et pleine largeur (16 déc. 2026)**, demande de l'utilisateur (la fenêtre n'occupait pas toute la page ;
  direction « C » choisie sur maquette après l'avis de l'agent designer) : `admin/BandeauEtat.vue` (quatre cellules `[libellé, valeur, détail, classe]`,
  `<dl class="bandeau">`) en tête de *Rapports et exports* (chiffres du bilan, `chiffresBilan()` de `rapports/bilan.js`, repris par `CarteBilan.vue` ;
  `#sav-kpis` masqué par CSS), *Paramètres du site*, *Envoi des alertes*, *Sauvegarde*, *Scénarios* (scénarios, actifs, suspendus, dernière exécution) ; largeur de page 1440 px, cartes pleine largeur, plans en deux colonnes
  sous des sélecteurs d'identifiants (aucun changement de balisage compris dans la comparaison), une colonne sous 1200 px. `admin.mjs` écarte `.bandeau`.
  Essai : 4 contrôles de plus dans `frontend/tests/rapports-onglets.mjs` (21). Vu en capture sur le banc (Chromium sans interface, 1470 px clair et 375 px sombre).
  **Non vérifié** : thème sombre à grande largeur, onglets *Horaires*, *Énergie* et *Accès et matériel* à l'écran, onglet *Destinataires* rempli (placement de l'e-mail par `nth-child`,
  fragile), un vrai navigateur, une vraie passerelle.
- **Onglets de Paramètres du site, Envoi des alertes et Sauvegarde (16 déc. 2026)**, même demande que *Rapports et exports*, découpage validé
  (interrupteur général des alertes au-dessus des onglets ; quatre onglets pour les paramètres) : *Site | Horaires | Énergie | Accès et matériel*
  (un seul formulaire et un seul bouton pour les trois premiers ; un champ invalide d'un onglet caché ouvre son onglet), *Destinataires | Telegram | E-mail*,
  *Sauvegarde chiffrée | Sauvegardes automatiques | Restaurer une sauvegarde*. Brique commune `admin/BarreOnglets.vue` et `admin/onglets.js`
  (`useOnglets(clé, liste)` : `localStorage` `yax.<page>.onglet`) ; classe `.page-tabs`. Interface Vue seulement : `admin.mjs` écarte `.page-tabs`,
  déballe les `[role=tabpanel]` et rend visibles les `[data-onglet]` (options `deballer` et `reveler` de `comparaison.mjs`). Essai
  `frontend/tests/onglets-pages.mjs` (27). **Non vérifié** : l'affichage dans un navigateur (clair, sombre, 375 px).
- **Équipe d'agents (16 déc. 2026)**, demande de l'utilisateur (solution professionnelle commercialisable) : 15 sous-agents dans
  `.claude/agents/` (architecte, chef de produit, développeurs backend et frontend, spécialiste matériel, testeur, testeur d'interface,
  designer (ajouté le même jour, lit les captures du guide), relecteur, devops, exploitant et support, ingénieur sécurité, testeur d'intrusion, juriste conformité, rédacteur technique), décrits dans
  `docs/equipe-agents.md`. Instructions seulement, aucun changement du fonctionnement. Règles communes gravées dans chaque fichier (banc seulement,
  rien sans accord, aucun secret). Les agents de revue n'ont que la lecture. **Non vérifié** : leur apport réel, jamais essayés sur une tâche.
- **Parcours de mise en service, lot 6 suite (16 déc. 2026)** : `docs/mise-en-service-client.md` (quatre formules A à D, 13 étapes avec le
  résultat attendu, annexe : fiche du client sans mot de passe). Rédigé d'après le README, libellés d'écran relus dans `frontend/src` ;
  ni prix ni délai. **Gabarit de contrat** `docs/gabarit-contrat.md` (brouillon, 20 articles, annexes service, données et prix ; limites du
  service écrites d'après le projet : économies estimées, alarme non certifiée, matériel essayé sur simulateurs ; aucun taux de
  disponibilité inventé ; **à faire relire par un juriste du Sénégal**). **Fiche de l'offre de départ** `docs/offre-depart.md` (formules A à D, inclus et exclus, prérequis, limites, tableau des prix **vide**, section interne à retirer avant
  l'envoi). Le lot 6 est complet côté documents ; **reste à l'utilisateur** : prix, durée d'engagement, horaires du support, relecture juridique.
- **Vérification sur matériel, vente en SaaS étape 1 lot 6, première partie (16 déc. 2026)**, demande de l'utilisateur (fiche de
  vérification et outil de diagnostic d'abord ; la fiche de l'offre de départ, les parcours de mise en service et le gabarit de contrat
  restent à faire, prix à fournir par l'utilisateur). `docs/verification-materiel.md` (points « non vérifié » par appareil : méthode,
  attendu, éléments à transmettre ; aucun seuil inventé) et `backend/tools/diagnostic.js` : relevés **en lecture seule** par type
  (`module`, `compteur` par `ShellyClient.call` limité aux méthodes `Get*` et `List*` ; `camera-hikvision`, `acces-hikvision`,
  `acces-dahua`, `alarme-hikvision` par `DigestClient`, un seul refus de mot de passe puis arrêt), rapport JSON en 0600 nettoyé
  (`nettoyer()`), réponses tronquées à 6 000 caractères, mot de passe par `YAX_DIAG_MOT_DE_PASSE` ou saisie sans écho. Essai
  `tests/unite/diagnostic.mjs` (53). **Corrigé le 16 déc. 2026 après une revue par deux agents** (relecteur et ingénieur sécurité) : le rapport
  d'un module raccordé par Internet contenait le **jeton de liaison** (`Ws.GetConfig`). Désormais : `Ws.GetConfig` et `Ws.GetStatus` réduits
  à `enable`, `ssl_ca`, `connected` (`PROJECTION`) ; JSON lu par structure, XML (CDATA, attributs), lignes `clé=valeur` et paires dans un
  texte ; clés découpées en mots (`keyFrameInterval` gardé, `Password1`, `deviceName`, `ssid`, `lat`, `lon`, `server` masqués) ; URL, IPv6, MAC
  après `-` ou `_`, formes encodées du mot de passe ; réponse lue sur 256 000 caractères au plus (nettoyage linéaire). Le client
  `DigestClient` a une option `strict` (diagnostic seulement, la passerelle garde son comportement) : refuse Basic (mot de passe non envoyé),
  ne suit pas les redirections. Refus conservé entre deux exécutions (témoin 0600 dans le dossier temporaire, `YAX_DIAG_TEMOINS`, `--forcer`),
  adresses privées seulement (`--adresse-publique`), rapport jamais écrasé (`wx`, `.gitignore`), arrêt sur délai dépassé, entrée fermée,
  flèches ignorées, `--utilisateur` dans le chemin de la centrale. Gardiens vérifiés en retirant chaque correction sur une copie. **Non vérifié** : tous les chemins ISAPI et CGI
  des préréglages sur de vrais appareils (un 404 est une information) ; la fiche n'a été déroulée sur aucun matériel.
- **Console en ligne, vente en SaaS étape 1 lot 5 (16 déc. 2026)**, demande de l'utilisateur (« console en ligne », description validée) :
  la console tourne sur le serveur en ligne (`hosted`), les sites s'y rattachent à travers Internet par la liaison existante
  `/api/lien/*` (HTTPS, jeton par site, connexion sortante). Seul changement de code : `app.lanUrl()` de
  `modules/sites/service/liaison-sites.js` propose l'adresse publique du certificat (`config.https.addresses`, port omis si 443) quand
  `HOSTED`, au lieu de la première adresse du serveur. Constaté sans changement : clé sans empreinte avec un certificat public (autorités du
  système), `/certificat/yaxaanaal-autorite.crt` libre, inscription refusée en HTTP, 423 après 5 clés fausses par poste, état sans IP, reprise
  du site après redémarrage de la console. Essai `tests/api/console-en-ligne.mjs` (21 : console `hosted` sur les ports du banc + 6, site sur
  + 7, site distant simulé par `X-Forwarded-For`, redémarrage de la console ; l'adresse proposée échoue sans la correction). **Non vérifié** :
  un vrai site derrière une box, une coupure d'Internet réelle, le serveur loué, un certificat Let's Encrypt avec la console, la vidéo (jamais
  relayée par la console), les consoles en cascade. Le lot 6 (matériel réel, offre de départ) reste à faire.
- **Mises à jour signées, vente en SaaS étape 1 lot 4 (16 déc. 2026)**, demande de l'utilisateur (description validée ; archives en
  releases du dépôt GitHub privé). `deploiement/signature.js` (Ed25519 sans dépendance : `cle`, `signer`, `manifeste`, `archive` ;
  clé privée en 0600, jamais affichée), `.github/workflows/publier.yml` (après *Essais* sur `production` : pages compilées, archive,
  signature par le secret `YAX_SIGNATURE_CLE`, release `v<version>` avec `yaxaanaal.tar.gz`, `manifeste.json`, `manifeste.json.sig` ;
  version = secondes depuis 1970, donc croissante), `deploiement/mettre-a-jour-signee.sh` (appelé par `mettre-a-jour.sh` si
  `YAX_MAJ=signee` ; clé publique `/etc/yaxaanaal/cle-publique.pem`, jeton de lecture `/etc/yaxaanaal/jeton-lecture` passé à curl par
  l'entrée standard, `YAX_DEPOT`, `YAX_API` pour les essais ; état dans `$YAX_CODE/.yax` : `version`, `commit`, `attente`, `refusee`,
  `ancien/`). Refus : signature, empreinte, taille, version plus ancienne, chemins douteux, pages absentes, syntaxe ; même fenêtre, relance,
  santé et retour arrière que l'ancien script ; `bin`, `config.json`, `data`, `node_modules`, `.git` jamais touchés. Sans `YAX_MAJ`, rien
  ne change (`yaxaanaal-maj.service` lit `/etc/yaxaanaal/maj.env` s'il existe). Essai `tests/unite/mises-a-jour-signees.mjs` (31 : signature,
  faux dépôt GitHub, 6 essais échouent si la vérification est retirée). **Non vérifié** : GitHub Actions (premier passage de `publier.yml`,
  `workflow_run` exige le fichier sur `main`), un vrai jeton à grain fin, Linux et systemd, un Raspberry Pi, la rotation de la clé. Le serveur
  en ligne actuel, la version 2 en conteneurs et le Mac gardent leur mode.
- **Rapports professionnels, lot 3 : courant et contrôle d'accès (16 déc. 2026)** : `modules/energie/service/rapport-courant.js`
  (`collect` d'après `PowerMonitor.report()`, `interpret` : coupures, durée, plus longue, jour le plus touché, coupures du soir,
  tensions, redémarrages isolés, pannes du réseau, comparaison au mois précédent seulement s'il a des événements ; événement compté
  le jour de son début), `app.powerReportFile()`, route `GET /api/power/report.pdf|xlsx?month=&site=` (gestionnaire) ;
  `modules/acces/service/rapport-acces.js` (agrégats du journal : passages par jour et par heure, refus par motif et terminal,
  hors horaires du site du terminal, portes forcées, ouvertures à distance ; **aucun nom, matricule, badge ni biométrie**),
  `app.accessReport()`, `AccessManager.rowsSince()`, `POST /api/access/export.pdf {days}` ; `export.xlsx` du journal reçoit en
  tête la *Synthèse* et deux feuilles de graphiques (`exportWorkbook(days, lead)`). `core/pdf-rapport.js` : option `integer` des
  graphiques (graduations entières pour des effectifs). Interface Vue seulement (`admin.mjs` écarte `#pw-report-card` et
  `.acc-export-pdf`) : `rapports/CarteRapportCourant.vue`, bouton *Rapport en PDF* du journal d'accès. Le pointage mensuel n'a pas de
  PDF (noms de personnes). Essais : `tests/unite/rapports-lot3.mjs` (29), `tests/api/rapports-lot3.mjs` (15). **Non vérifié** : vraies
  coupures et vrai journal, graphiques dans Excel, impression.
- **Rapports professionnels, lot 2 : export des mesures et compteur général (16 déc. 2026)**, même méthode que le lot 1.
  `modules/energie/service/rapport-commun.js` (`freeCover`, `siteLandmarks`, `logoBox`, repris du bilan), `rapport-mesures.js`
  (`analyse`, `interpret`, `groupSeries` : 62 barres au plus, `buildPdf`, `cover`), `rapport-compteur.js` (`collect`,
  `interpret` : part de pointe, montant estimé, jour le plus haut et le plus bas, puissance maximale face à la souscrite,
  dépassements, jours proches du seuil d'alerte, comparaison au mois précédent seulement s'il est complet et mesuré à 80 %),
  `Meters.daily()`, `app.meterReportFile()`, `app.exportPdf()`, `app.exportRapportDonnees()` ; `exportWorkbook` ajoute une
  feuille *Synthèse* avec un graphique. Routes `GET /api/export.pdf` (mêmes paramètres que `export.xlsx`, gestionnaire) et
  `GET /api/meters/:id/report.pdf|report.xlsx?month=` (gestionnaire). Interface Vue seulement (`admin.mjs` écarte
  `.meter-report` et `#export-form button[value=pdf]`) : bouton PDF du formulaire d'export, boutons *Rapport du mois* de
  `CarteCompteur.vue`. Essais : `tests/unite/rapports-mesures.mjs` (29), `tests/api/rapports-lot2.mjs` (16). **Non vérifié** :
  un vrai compteur (simulateur seulement), les graphiques dans Excel, l'impression. Lot 3 : courant et contrôle d'accès sans biométrie.
- **Rapports professionnels, lot 1 : bilan mensuel (16 déc. 2026)**, demande de l'utilisateur (choix : tous les rapports à
  terme, générateur PDF écrit dans le projet, interprétation par règles chiffrées sans IA ; description validée, lot 1 d'abord).
  `core/pdf.js` (PDF sans dépendance : Helvetica et Helvetica-Bold en WinAnsi avec largeurs, `Page.text|rect|line|polyline|dot|
  image`, JPEG en DCT et PNG en Flate, `loadImage`, `wrap`, `textWidth`), `core/pdf-rapport.js` (`Mise` : en-tête du site centré
  avec logo, adresse, téléphone et repères, `h2(titre, place à garder)`, `bullets`, `tiles`, `table` à en-tête répété, `chart`
  barres et courbes avec axes et unités, `hbars`, pied de page paginé), `core/xlsx.js` étendu (feuille libre `free` avec
  fusions, styles centrés, **graphiques natifs** `charts` liés aux feuilles de données, image du logo). `modules/energie/service/
  rapport-bilan.js` : `interpret()` (règles chiffrées : comparaison à jours égaux si 80 % des jours mesurés des deux côtés, jour
  en cours exclu, jour le plus haut et le plus bas, hors horaires et équipements concernés, énergie évitée, objectif et rythme,
  courant, compteur général ; « impossible » dit avec sa raison), `buildPdf()`, `coverSheet()` (feuille *Synthèse*). `Economies` :
  `pdf()`, `prevDays()`, `siteInfo()` (option `identity` = `app.siteIdentity(site)` de `sites/service/reglages.js`), `safePdf()`
  (le PDF ne bloque jamais l'envoi), `msg.extra` joint au bilan envoyé (Telegram : un document de plus ; e-mail : pièce de plus).
  Routes `GET /api/savings/report.pdf|xlsx?month=&site=` (gestionnaire), `GET|POST|DELETE /api/site-logo?site=` (gestionnaire,
  image envoyée brute, 500 Ko au plus, JPEG ou PNG que `loadImage` sait lire). **Adresse, téléphone, logo** par site :
  `config.siteAddress|sitePhone|siteLogo` et `localSites[].address|phone|logo` (`{ type, data base64 }`), `LocalSites.identity()` ;
  `/api/config` n'en donne `address`, `phone`, `hasLogo` qu'avec la vue complète (jamais la supervision ni sans session).
  Interface Vue seulement (**pas dans l'ancienne page de référence** : `admin.mjs` écarte `.site-ident`, `#sav-dl-pdf`,
  `GET site-logo`) : champs dans *Paramètres du site* (`LogoSite.vue`), bouton *Télécharger le bilan (PDF)* de `CarteBilan.vue`
  (le téléchargement suit désormais le site choisi). Essais : `tests/unite/rapports-bilan.mjs` (41 : PDF relu, xref, image
  RGBA, classeur et graphiques, règles, faux Telegram), `tests/api/rapports.mjs` (31). PDF relu en image sur le banc ; classeur
  ouvert par l'aperçu de macOS (page 1 seulement). **Non vérifié** : les graphiques dans Excel (structure conforme au schéma,
  jamais ouverts dans Excel), l'impression sur papier, un logo réel, un envoi avec un vrai bot ou une vraie messagerie. Lots
  suivants : export des mesures et compteur général (lot 2), courant et contrôle d'accès sans biométrie (lot 3).
- **Accès depuis Internet par rôle (15 déc. 2026)**, demande de l'utilisateur (description validée, exception par compte
  comprise) : un administrateur (pas de rôle « super administrateur ») choisit, par site, module (`video`, `alarme`, `acces`)
  et rôle (gestionnaire, opérateur), si le contenu est visible depuis Internet ; sinon **état seulement**, aucune commande.
  `config.internetAccess` (seuls les refus : `{site:{module:{role:false}}}`), `a.internet = {module: allow|state}` par compte
  (absent = suit le rôle ; l'exception l'emporte). Jamais limités : administrateurs, réseau local, PC de la passerelle
  (`isLan`) ; défaut = tout autorisé. `modules/comptes/service/acces-internet.js` (`internetLimited`, vues `stateCamera|
  stateAlarm|stateTerminal` avec `restricted: true`, `internetGuard` appelé par le routeur : 403 sur images, commandes,
  réglages, personnes, pointage, détection ; `internetEvents` filtre le journal ; WebSocket vidéo gardé dans `serveur.js`),
  routes `GET|POST /api/internet-access`, `POST /api/auth/accounts/:u/internet`, journal `account` avec l'auteur. Interface
  Vue seulement (**pas dans l'ancienne page de référence** : `admin.mjs` écarte `#cpt-internet`, `#m-accinternet`) :
  `comptes/CarteAccesInternet.vue`, `FenInternet.vue`, mention « Contenu non autorisé depuis Internet » sur les cartes.
  Essai `backend/tests/api/acces-internet.mjs` (41, HTTPS du banc avec relais). **Non vérifié** : vrai relais ou serveur en
  ligne, affichage des écrans (non vu dans un navigateur : le banc sert `frontend/dist`), mur de caméras et vue d'ensemble du
  back-office avec une caméra limitée, VPN (100.64/10 compte comme réseau local).
- **Mur de caméras `/mur-cameras` (13 déc. 2026)**, lot 1 validé : page Vue (`frontend/src/murcameras/`,
  `html[data-app="murcameras"]`), ouverte par *Mur de caméras* dans *Vidéosurveillance*. Dispositions 1, 4, 6 (une grande et
  cinq petites), 9, 16 ; placement d'une caméra par case (échange), pages, défilement 10, 30 ou 60 s, agrandissement, plein
  écran, choix du site s'il y en a plusieurs ; flux principal dans la grande case, secondaire ailleurs. Disposition gardée sur
  le poste (`localStorage` `yax.murcam`). Même accès que la supervision (`frontPage` du routeur), aucune commande, aucune
  adresse, rien sur un serveur en ligne. **Toujours sombre** (pas de `theme.js`), dans les deux thèmes. Images fixes partagées
  avec la supervision : `frontend/src/commun/cameras.js`. Essai `frontend/tests/mur-cameras.mjs` (21). Vu sur le banc avec
  7 caméras simulées (WebRTC, 1440 et 375 px). Non vérifié : vraie caméra, H.265, charge de 16 vidéos réelles, plein écran
  dans un vrai navigateur, vrai téléphone.
- **Réglages d'image des caméras (13 déc. 2026)**, lot 2 : back-office, bouton *Réglages d'image* d'une caméra ONVIF
  (`FenCameraImage.vue`, aperçu actualisé chaque seconde) : luminosité, contraste, saturation, netteté, jour/nuit, selon ce
  que la caméra déclare. Routes gestionnaire `GET|POST /api/cameras/:id/image`, `POST …/image/restore` ; service
  `modules/video/service/image.js`, ONVIF Imaging `modules/video/adapter/image.js`. Valeurs d'avant le premier changement
  gardées dans `cfg.imageBefore` (jamais dans la fiche publique). Le mur, agrandi, montre *Réglages de la caméra* à un
  poste gestionnaire ou administrateur (lien `/admin/#cameras/<id>` : la supervision reste en lecture seule). Essais
  `tests/api/image-camera.mjs` (18) ; simulateur : service Imaging. **Non vérifié sur une vraie caméra** (la passerelle en a
  19, hors ligne le 13 déc.) : noms des champs, `ForcePersistence`, envoi partiel. Pas d'orientation ni de zoom.
- **Module protégé par un mot de passe inconnu (13 déc. 2026)** : l'outil de raccordement avait défini un mot de passe sur
  des modules de la maison ajoutés par le réseau local. Les firmwares 2.x répondent alors « 429 » en texte, pris pour « une
  page web ». Corrigé : message « mot de passe que la plateforme ne connaît pas », et plus de demande pendant 5 min après un
  refus ou un 429 (`dev.retry` dans `releves.js`, essai `tests/unite/module-protege.mjs`). Le mot de passe d'un module déjà ajouté se
  saisit dans *Modifier* (administrateur) : `POST /api/devices/:id/password`, identité vérifiée puis un seul essai, gardé
  pour tous les canaux, jamais renvoyé ni journalisé (essai `tests/api/mot-de-passe-module.mjs`, 11).
- **Objectif de consommation du mois (12 déc. 2026)**, en kWh, un par site (description validée) : `objectiveKwh` dans
  `config.json` et `localSites[]` (vide : aucun, 1 kWh au moins), réglé par `POST /api/settings` (`manage`) ; *Paramètres du
  site*. `Economies.progress()` (consommation du mois ; rythme de fin de mois à partir de 5 journées complètes mesurées),
  `updateObjectives()` à chaque passage, objectif gardé par mois dans `economies.json` (`targets`) pour les bilans passés.
  Alertes `objectiveAlerts()` : une à 80 %, une au dépassement, `deviceId` `objectif:<site>`, module énergie, `quiet` ; le
  mois est dans le titre, donc un seul envoi par mois. Rendu : case « Consommé en <mois> » (jauge orange dès 80 %, rythme
  orange s'il dépasse), bilan (écran, message, classeur). La prévision n'envoie rien. Seuls les équipements suivis comptent.
  Essais : `backend/tests/{unite,api}/objectif.mjs`, `frontend/tests/objectif.mjs` ; `contrat.mjs` déclare les champs
  ajoutés, `admin.mjs` écarte `.obj-field` et `.sav-obj`. Testé sur le banc, pas avec un vrai bot ni une vraie messagerie.
- **Filtres d'état (12 déc. 2026)**, supervision, *Domotique et énergie* : *Tous, En marche, Hors horaires, Hors ligne* avec
  leur nombre (`FiltreEtat.vue` ; `filtre`, `dansEtat()`, `montre()` de `lieux.js`), combinés avec le site, le bâtiment, la
  pièce et la recherche. Le choix n'est pas gardé sur le poste et revient à *Tous* au changement de site. Le tableau de bord,
  les cartes d'énergie et les capteurs ne sont pas filtrés. Essai : `frontend/tests/filtres.mjs` ; `tests/supervision.mjs`
  écarte `.etat-filtre` et `.etat-vide`.
- **Éteindre une pièce ou un bâtiment (12 déc. 2026)**, supervision, poste connecté seulement (`session.control`) : bouton
  *Éteindre* sur le titre d'un bâtiment (tableau de bord) et d'un groupe (*Domotique et énergie*), *Éteindre la pièce* ou
  *le bâtiment* dans la barre de lieux sans regroupement ; affiché seulement si un équipement du lieu est en marche
  (`BoutonEteindre.vue`, `openPlaceOff()` de `etat.js`, même fenêtre `#m-off` et même route `switch` que « Éteindre les N »).
  Cases cochées d'office : éclairages et climatiseurs seulement (« autre », prise, chauffe-eau et pompe peuvent devoir
  rester allumés) ; hors ligne non proposés et sans relais signalés. Essai : `frontend/tests/arret-lieu.mjs` ;
  `tests/supervision.mjs` écarte `.place-off`. Testé sur le banc (dont un arrêt réel sur modules simulés), pas sur de
  vrais équipements.
- **Historique d'énergie et répartition (12 déc. 2026)**, page *Domotique et énergie* (Vue seulement, pas dans l'ancienne
  page de référence) : `Economies.history(period, now, site)` (mêmes totaux et même « hors horaires » que le bilan), route
  libre `GET /api/energy/history`, `frontend/src/supervision/{historique.js, HistoriqueEnergie.vue, RepartitionEnergie.vue}`.
  Tableau de bord : case « Consommé en <mois> » du bandeau (`#k-month-box`, `period=month`, tout le site, coût et écart
  sur les mêmes jours du mois précédent si les mesures sont complètes, sinon « Mesures depuis le … »).
  Barres fines (20 px au plus) à gauche, courbe du cumul (`CourbeCumul.vue`, journées complètes face à la période
  précédente, `previous` de la route) à droite ; l'une sous l'autre sous 1200 px (demande de l'utilisateur, 12 déc. 2026).
  Les cartes suivent le site, le bâtiment et la pièce ; l'écart avec la période précédente n'est donné que si chaque
  équipement compté a 80 % de ses mesures des deux côtés, jamais sur 12 mois. L'historique commence au premier jour de
  mesure. Essais : `backend/tests/{unite,api}/historique-energie.mjs`, `frontend/tests/historique.mjs` ;
  `tests/supervision.mjs` écarte ces deux cartes de la comparaison. Testé sur le banc (60 jours fabriqués, 1440 et 375 px,
  deux thèmes), pas encore sur la vraie passerelle.
- Organisation : `backend/` (`server.js` assembleur, `core/` et `modules/<module>/` en couches `controller/`, `service/`,
  `repository/`, `adapter/` ; `tools/`, `tests/`), `frontend/` (écrans actuels dans `pages/`, écrans Vue 3
  dans `src/`), `deploiement/` et `server.js` (lanceur) à la racine. Les chemins `lib/…` cités plus bas
  correspondent aux fichiers de `backend/core/` et `backend/modules/`, `tools/…` et `tests/…` sont sous `backend/`, et `public/…` est dans `frontend/pages/`.
- **Démarrage** : `node backend/demarrer.js` installe `pg` s'il faut, construit les écrans si les sources ont changé,
  démarre PostgreSQL et MinIO sur ce Mac, puis lance `server.js`.
- **Écrans en Vue** : supervision, mural, connexion, certificat et back-office (`frontend/src/`, briques communes dans
  `src/commun/`, construits dans `frontend/dist/`, qui remplace la page de même nom de `pages/` ; sans construction,
  l'ancienne est servie). Le back-office est construit à part (`vite.admin.config.js` → `dist/admin/`, servi seulement avec
  une session) ; `src/admin/` : `Admin.vue` (coquille et fenêtres), `etat.js`, `ui.js` (fenêtres, envois), un dossier par
  module. Les anciennes pages (`pages/`, dont `pages/admin/`) restent la référence des comparaisons (`npm test`, mêmes
  écran et requêtes) et le repli : toute modification d'un écran se fait dans les deux. `theme.js`, `style.css`, les
  images, `sw.js` et `hors-ligne.html` restent dans `pages/` et servent aux deux. La passerelle relit `dist/` à chaque
  requête : `npm run build` change tout de suite ce que la vraie passerelle sert.
- Piège Vue : `form.reset()` efface les champs liés par `v-model` sans que Vue le sache ; redessiner le groupe de champs
  (`:key` sur un compteur d'ouverture, voir `FenGestion.vue`).
- Cible et étapes : `docs/architecture.md`. Vue 3, monolithe modulaire, PostgreSQL et stockage S3 (MinIO, choix de
  l'utilisateur) remplacent les règles « sans framework » et « zéro dépendance npm ».
- Aucune régression : `node backend/tests/lancer.mjs` (dont le contrat de l'API, lancé en premier sur banc neuf) et
  `npm test` dans `frontend/`.
- Services de ce Mac : `sn.yaxaanaal.postgres` (127.0.0.1:5432, base `yaxaanaal`) et `sn.yaxaanaal.minio`
  (127.0.0.1:9000, compartiment `yaxaanaal`) ; mots de passe en 0600 sous `~/Library/Application Support/Yaxaanaal/`, à ne
  jamais afficher.
- **Passerelle au démarrage de la session (14 déc. 2026)** : service `sn.yaxaanaal.passerelle`
  (`~/Library/LaunchAgents`, lance `backend/demarrer.js`, journal `~/Library/Logs/Yaxaanaal/passerelle.log`), relancé
  seulement après un arrêt en erreur. Relance après un changement du serveur :
  `launchctl kickstart -k gui/$(id -u)/sn.yaxaanaal.passerelle` ; arrêt : `launchctl bootout gui/$(id -u)/sn.yaxaanaal.passerelle`.
- **Boîtier « Maison » (14 déc. 2026)** : service `sn.yaxaanaal.boitier` sur ce Mac (`backend/tools/boitier.js`, code dans
  `~/.yaxaanaal/boitier.json`, journal `~/Library/Logs/Yaxaanaal/boitier.log`), raccordé à la plateforme en ligne. Relancé
  après une erreur, pas après un arrêt définitif (code de sortie 3).
- **Stockage** : sans `stockage.json` (à côté de `config.json`, ou `YAX_STOCKAGE`), les fichiers comme avant. Avec lui,
  `core/repository/stockage.js` (seul accès aux données : `lire`, `ecrire`, `ajouter`, `existe`, `supprimer`) garde les mêmes
  chemins en PostgreSQL (`base.js`, `schema.js` : un schéma par module) et la biométrie chiffrée dans S3 (`s3.js`). Restent
  en fichiers : `acces/cle.bin`, `tls/`, `mise-en-service.json`, `go2rtc.json`, `sauvegarde.json`, les sauvegardes. Au premier
  démarrage les fichiers existants sont importés (jamais effacés) ; ensuite `config.json` sur le disque n'est plus lu pour
  la configuration. `data/stockage.id` désigne l'espace de la passerelle : ne pas l'effacer (un nouvel espace réimporterait
  les vieux fichiers). Les écritures partent en arrière-plan : base coupée, elles sont retentées, et perdues si la
  passerelle s'arrête avant leur retour. Toute nouvelle donnée passe par ce module (jamais `fs` direct). Pas de
  cloisonnement par site dans la base.
- **Bascule faite le 12 déc. 2026** (accord de l'utilisateur) : la vraie passerelle tourne depuis ce dossier, avec PostgreSQL
  et MinIO ; `config.json` et `data/` sont dans `backend/` (copies du jour, figées depuis l'import). Ne plus la lancer depuis
  `yaxaanaal-shelly` : elle repartirait des anciens fichiers et les deux historiques divergeraient.
- Essai du stockage (services en marche, base et compartiment dont le nom contient « essais ») :
  `YAX_STOCKAGE_ESSAIS=<réglage> node backend/tests/base/persistance.mjs <dossier neuf>`. Toute la suite avec la base :
  `YAX_STOCKAGE=<réglage> YAX_STOCKAGE_MIROIR=1 node backend/tests/lancer.mjs`.
- **Déploiement de la nouvelle structure (13 déc. 2026)** : les pages compilées (`frontend/dist`) ne sont pas dans le dépôt ;
  `deploiement/mettre-a-jour.sh` les compile sur le serveur (`npm ci` et script `build:vers` vers `dist-neuf`, échange d'un
  coup, version notée dans `dist/.version`, échec : pages précédentes gardées), y compris au passage qui suit la première
  mise à jour faite par l'ancien script ; `--interface` pour l'installation (`installer-serveur.sh`, étape *Interface*).
  **Version 2 en conteneurs (13 déc. 2026)** : demande de l'utilisateur, à côté de la version 1 sans la toucher (`Dockerfile`,
  `docker/` : compose avec passerelle en réseau de l'hôte, PostgreSQL, MinIO de Chainguard figé par empreinte ; ports 8080 et
  8443 ; `docker/envoyer.sh <adresse>` depuis le Mac). Essayé sur le Mac (colima) ; pas encore sur le serveur (x64).
  Certificat Let's Encrypt par sous-domaine DuckDNS (choix de l'utilisateur) : `docker/https.sh` (validation DNS, certificat
  copié en `data/tls/custom.*` du volume, renouvelé par `certbot.timer`) ; essayé avec des commandes remplacées seulement,
  pas sur le serveur ni avec un module.
  Depuis le 13 déc. 2026, le dépôt de travail est `github.com/amwade/yaxaanaal-v2` (privé, distant `origin`) ; l'ancien
  (`amwade/yaxaanaal`, distant `ancien`) n'est plus mis à jour et le serveur en ligne le suit encore.
  Essayé sur le Mac avec de faux dépôts (depuis `f99d40a` : compte gardé, pages compilées, compilation cassée). Non vérifié
  sous Linux.
- **Boîtier de site, lot 1 : caméras (13 déc. 2026)** : demande de l'utilisateur (tous les modules accessibles depuis
  Internet ; description validée le même jour ; ordre : caméras, alarme, contrôle d'accès, recherche). `backend/tools/boitier.js`
  (sur le site) ouvre `wss://…/b/<jeton>` ; `core/tunnel.js` (connexions TCP multiplexées, WebSocket binaire) ;
  `modules/video/adapter/boitiers.js` (`BoxHub`, `config.boxes` avec empreinte du jeton, port local à usage unique pour les
  requêtes, port durable pour go2rtc) ; caméra `via` : seuls les points de connexion d'`adapter/camera.js` changent. Routes
  `/api/boxes`. go2rtc 1.10.0 ajouté à l'image Docker. Essayé sur le banc avec la caméra simulée (vidéo en direct
  comprise). **Non vérifié** : vraie caméra, Raspberry Pi, serveur en ligne, débit sur une vraie liaison.
  Raspberry Pi (choix de l'utilisateur) : `deploiement/envoyer-boitier.sh <utilisateur>@<adresse>` (depuis le Mac) puis
  `installer-boitier.sh` (Node.js d'apt, service `yaxaanaal-boitier`, pas de relance après un arrêt définitif, code 3).
  Essayé dans un Debian 12 avec un faux systemctl ; pas sur un Raspberry Pi.
  Vocabulaire : *boîtier de site*.
- **Compteur général : puissance souscrite et heures de pointe (13 déc. 2026)** : demande de l'utilisateur (industrie,
  hôtels, bâtiments administratifs ; description validée le même jour ; il ajoutera des compteurs triphasés).
  `modules/energie/service/compteurs.js` (`Meters`), `compteurs-releves.js`, `controller/compteurs.js`, routes `/api/meters`
  (GET libre réduit ; `POST ''`, `:id/settings`, `:id/link`, `DELETE` : admin ; `:id/contract` : gestionnaire).
  `config.meters`, **à part de `config.devices`** (sinon consommation comptée deux fois), un par site ; réseau local, boîtier
  (`via`, `ShellyClient` passe par `viaFetch`) ou liaison par Internet. Tranches de 10 min dans `data/compteurs/<id>.jsonl`
  (400 jours), énergie d'après `emdata:0.total_act`, part en pointe au prorata du temps. Alertes sur la moyenne d'une minute
  (90 % réglable, dépassement ; écart de 3 points pour retomber). Feuille *Compteur général* et section du bilan envoyé.
  Heures de pointe 19 h à 23 h proposées, **non vérifiées** sur la grille officielle (certificat du régulateur expiré) ;
  tarifs saisis depuis la facture. Essais : `tests/unite/compteurs.mjs`, `tests/api/compteurs.mjs`, simulateur
  `mock-shelly.js <port> "" 3em` (`/sim/meter?kw=`). **Non vérifié** : un vrai compteur, la durée de moyenne de la Senelec,
  le bilan à l'écran des rapports (non ajouté : classeur et message seulement). Pas de délestage ni de facteur de puissance.
- **Boîtier de site, lots 2 et 3 : alarme et contrôle d'accès (13 déc. 2026)** : centrale AX PRO et terminaux Hikvision et
  Dahua avec `via` (`core/via.js` : `viaFetch` ; `adapter/ax-pro.js`, `digest.js`, `hikvision.js`, `dahua.js`). ZKTeco refusé
  par boîtier (le terminal appelle la passerelle) et sur un serveur en ligne. Carte *Boîtiers de site* déplacée dans
  *Paramètres du site* ; `HOSTED_OFF` est vide : les quatre modules s'affichent en ligne, l'ajout exige un boîtier. La
  recherche sur le réseau reste refusée en ligne (lot 4). Essayé sur le banc (`tests/api/boitier.mjs`, 46 essais) avec la
  centrale et les terminaux simulés. **Non vérifié** : vraie centrale, vrais terminaux, envoi de la base des personnes
  (photos, empreintes) à travers une vraie liaison. Biométrie sur un serveur en Europe : autorisation CDP avant usage réel.
- **Boîtier de site, lot 4 : recherche et modules (14 déc. 2026)** : description validée (« oui, code la recherche par le
  boîtier »). `POST /api/boxes/:id/scan {kind: modules|cameras|alarm|access}` (admin ; `networks` : autres VLAN privés, gardés dans `box.networks`,
  revérifiés par le boîtier) : trames `ASK`/`ANSWER` de
  `core/tunnel.js`, `rechercher()` de `tools/boitier.js` (son réseau et ces VLAN, sans identifiants, une à la fois ; en `--essai`
  seuls les modules simulés), réponse relue et « déjà ajouté » par `app.boxScan` (ZKTeco écarté). Les modules s'ajoutent avec
  `via` (`ShellyClient`), un module physique se reconnaît par `via|host` (`app.hostKey`) ; pas de changement d'adresse pour
  eux. Fenêtres d'ajout : choix du boîtier puis recherche (`Recherche.vue` prop `boitier`, `FenCamera.vue`). Essayé sur le
  banc (`tests/api/boitier.mjs`). **Non vérifié** : un vrai Raspberry et de vrais appareils ; capteurs Bluetooth d'un module
  joint par boîtier. Un boîtier d'une version précédente ne répond pas à la recherche : à réinstaller.
- **Pointage sur le contrôle d'accès (14 déc. 2026)** : demande de l'utilisateur (« le contrôle d'accès doit aussi servir de
  pointage »), choix : horaires **par service** (sinon ceux du site), arrivée et départ = **premier et dernier passage**.
  `modules/acces/service/pointage.js` (`Attendance` : passages autorisés d'une personne connue, `data/acces/pointage.json` en
  0600, 400 jours, corrections avec motif ; `config.attendance = { tolerance, services: [{ name, week }] }`), routes
  `/api/access/attendance` (`manage`), journal de type `user` (privé), onglet *Pointage* (`acces/OngletPointage.vue`,
  `FenPointage.vue`, `FenHoraires.vue`). **Supervision, 17 déc. 2026 (demande de l'utilisateur, choix « session ouverte seulement »)** : la page Contrôle d'accès montre le pointage (`supervision/Pointage.vue`) à la place de « Derniers passages » (ces derniers restent dans l'onglet *Passages* du back-office et dans la carte Sécurité du tableau de bord) : sans session ou pour un opérateur, **chiffres du jour seulement** par la route libre `GET /api/access/attendance-today` (`Attendance.today()`, ni nom, ni matricule, ni service ; 403 si le contrôle d'accès est coupé depuis Internet, fermée aux comptes limités par site) ; avec une session gestionnaire ou administrateur, tableau nominatif d'un jour ou d'un mois par les routes `attendance` existantes (lecture seule : corrections, horaires et export restent au back-office). Essais : `frontend/tests/pointage-sup.mjs` (9), `tests/api/pointage.mjs` (23) ; `tests/supervision.mjs` écarte `#acc-pointage-sup` et le bloc des passages de l'ancienne page ; **non vu dans un navigateur**. Essais : `tests/unite/pointage.mjs` (27),
  `tests/api/pointage.mjs` (18), écrans à 1366 et 375 px sur le banc.
- **Visage et empreinte (14 déc. 2026)** : l'utilisateur signale un échec à l'enregistrement de l'empreinte sur le vrai
  lecteur Hikvision. Cause **inconnue** : le message donne maintenant le code de refus du terminal (`refusal()` de
  `adapter/hikvision.js`), à relever avant toute correction. Capture du visage et de l'empreinte par boîtier essayées sur
  le simulateur seulement.
- **Photo et lecteur, suite (14 déc. 2026)** : essai réel de l'utilisateur sur le DS-K1T342MFWX-E1 (V3.16.1) : la capture du
  visage répondait « paramètres refusés, HTTP 400 ». Corrigé sans le lecteur sous la main : `captureFace()` essaie les formes
  connues de la demande (`FACE_CONDS`) et attend la photo ; la synchronisation n'efface plus le visage ni les empreintes du
  lecteur quand la plateforme n'en envoie pas (`dropFace`, `dropFingers` seulement après une suppression dans la fiche) ;
  l'envoi d'une empreinte lit `cardReaderRecvStatus` ; `checkStored()` compare les visages et empreintes du lecteur.
  Signature d'envoi en version 2 : tout est renvoyé une fois. Choix de l'appareil photo (ordinateur, **téléphone par QR
  code**, choisi par l'utilisateur, lecteur) : `acces/PhotoSource.vue`, `service/photo-mobile.js` (jeton haché en mémoire,
  10 min, une photo), page `/photo` (`src/photo/`), routes `/api/photo` **sans session** (jeton dans `X-Yax-Lien`, aucun nom
  rendu). Essais : `tests/api/lecteur.mjs` (8), `tests/api/photo-mobile.mjs`, webcam simulée et écrans à 1366 et 375 px.
  **Non vérifié** : le vrai lecteur après correction, un vrai téléphone, une vraie webcam. Piège : la passerelle du Mac sert
  `frontend/dist/` ; ne jamais construire dans le projet pour un essai (copie dans le brouillon).

- **Listes à défilement (17 déc. 2026)**, demande de l'utilisateur (meilleure présentation, hauteur choisie : 400 px) : toute liste longue s'arrête à 400 px et défile dans sa zone avec une barre toujours visible (`::-webkit-scrollbar`, repli `scrollbar-width` pour Firefox) ; en-tête des tableaux fixe. CSS seulement, en fin de `pages/style.css` : `.zone-wrap` (tous les tableaux `table.zones`), `.ntf-list`, `.cal-list`, `.bk-files`, `.ls-list`, `.reco-liste`, `#alerts`, `#ms-alerts`, `#dash-pass-l`, `.ov-col .events`, `.pw-events`. **Une nouvelle liste ou un nouveau tableau doit rejoindre cette règle.** Vu en capture sur le banc (clair et sombre, 1366 px, 30 lignes injectées dans *Passages*) ; **non vu** : téléphone, Firefox, Safari, les autres pages.
## Le produit
Plateforme IoT intégrée pour particuliers, entreprises et établissements publics (Sénégal), en 4 modules
sur une seule interface : **domotique et énergie** (relais Shelly), **vidéosurveillance**, **alarme**,
**contrôle d'accès**. Objectif fort : réduire le gaspillage électrique (climatiseurs, éclairage) dans les
bâtiments publics, en repérant et coupant la consommation hors horaires d'occupation.

Langue de l'interface, des messages et des commentaires : **français**. Monnaie : FCFA. Fuseau : Africa/Dakar.
Stack : passerelle Node ≥ 18 sans dépendance npm, interfaces HTML/CSS/JS sans framework (`public/`). Commandes : § Commandes.
Structure des dossiers : § Architecture.

## Exigences de qualité (interface, textes, code)
Règles fixées par l'utilisateur le 9 déc. 2026. Elles s'appliquent à tout nouveau travail et l'emportent sur les habitudes
de rédaction ou de mise en page ; les décisions propres au projet sont dans « Règles spécifiques au projet » ci-dessous,
« Règles à respecter » et « Design validé ».

### Objectif
Produire une interface moderne, sobre et professionnelle, qui ne ressemble pas à une sortie d'IA générique. Le résultat doit
paraître conçu par un designer et un développeur qui connaissent le métier et le public du produit. En cas de doute entre
« joli » et « lisible », choisir lisible.
Pour le design, la rédaction des textes et les revues, utiliser le meilleur modèle disponible (Opus). Le modèle se règle avec
`/model` ou dans `.claude/settings.json`, ce fichier ne peut pas l'imposer.

### Méthode de travail
1. Avant de dessiner, lire le code existant : composants, variables de style, textes déjà écrits. Réutiliser ce qui existe
   avant de créer.
2. Avant d'écrire un texte, chercher le vocabulaire réel du métier et du pays. Ne pas inventer de données, de chiffres ni de
   fonctionnalités. Si une donnée n'existe pas dans le projet, l'afficher comme absente, ne pas la simuler.
3. Pour une nouvelle page ou un nouveau composant, proposer d'abord une maquette ou une courte description, attendre la
   validation, puis coder.
4. Vérifier le résultat dans le navigateur, sur mobile et sur ordinateur, en thème clair et sombre. Tester les états vides,
   le chargement, les erreurs et les données longues.
5. Quand une règle est corrigée par l'utilisateur, l'enregistrer (mémoire du projet ou ce fichier) avec sa raison, et ne plus
   refaire l'erreur.

### Textes
Écrire simplement, de façon factuelle, comme le ferait un professionnel du secteur.
À proscrire :
- Phrases poétiques ou décoratives qui n'apportent aucune information.
- Formules « X, pas seulement Y », « ce qui fait la différence », « au cœur de », « libérez », « découvrez », « boostez ».
- Tirets cadratins, listes de trois adjectifs, mot isolé en italique pour l'effet.
- Points d'exclamation, émojis dans l'interface, promesses vagues.
- Titres de sections génériques (« Fonctionnalités clés », « Pourquoi nous choisir »).

À faire :
- Phrases courtes, verbes précis, chiffres et unités réels.
- Libellés qui disent ce que fait le bouton (« Exporter en CSV », pas « Aller plus loin »).
- Un seul terme par notion dans toute l'application. Si l'utilisateur impose un mot, l'appliquer partout : textes visibles,
  URL, libellés d'accessibilité.
- Respecter les accords et la typographie du français (espace avant `:` `;` `?` `!`, apostrophes droites ou courbes de façon
  cohérente).
- Si l'application devient multilingue (wolof, anglais), écrire chaque langue pour elle-même, sans traduire mot à mot.

### Visuel
Principes :
- Aplats de couleur. Pas de dégradés, pas de halos lumineux, pas de verre dépoli décoratif, pas de grain.
- Une palette courte : un neutre, une couleur d'accent, et des couleurs d'état (succès, alerte, erreur) utilisées uniquement
  pour leur sens. Couleurs en variables (tokens), jamais en valeurs écrites à la main dans les composants.
- Contrastes calculés et vérifiés (WCAG AA minimum), y compris sur les fonds colorés
  (`.claude/skills/yaxaanaal-interface/scripts/contraste.mjs`).
- Une échelle de typographie et d'espacement fixée à l'avance (pas de 4 ou 8 px). Ne pas inventer de tailles au cas par cas.
- Une seule famille de polices, deux au maximum (ici Manrope pour les titres, Inter pour le texte). Éviter la police serif
  italique « à la mode » en accent.
- Les données prennent la place principale. Chiffres alignés, unités visibles, repères sur les axes et les jauges, échelles
  lisibles.

À proscrire :
- Petites capitales espacées au-dessus de chaque titre.
- Pastilles ou cercles numérotés en guise de décoration.
- Cartes identiques répétées en grille sans hiérarchie.
- Gros badges ronds, icônes décoratives sans fonction, illustrations génériques.
- Décor ajouté sans demande (silhouettes, motifs, quadrillages). Si un élément décoratif est validé, c'est le seul, et il
  reste discret.
- Animations d'entrée sur chaque élément. N'animer que pour expliquer un changement d'état, avec des durées courtes et le
  respect de `prefers-reduced-motion`.

### Comportement et robustesse
- Le thème par défaut est choisi explicitement, et doit rester correct sans donnée, au premier chargement, quand l'API
  échoue et quand le stockage local contient d'anciennes valeurs.
- Chaque écran a un état vide, un état de chargement et un état d'erreur écrits avec soin.
- Accessibilité : navigation au clavier, focus visible, libellés sur les contrôles, ne jamais transmettre une information par
  la couleur seule.
- Performances : pas de bibliothèque ajoutée pour un détail, images dimensionnées, polices limitées.

### Code
- TypeScript strict si le projet l'utilise (ici JavaScript sans framework). Pas de `any` pour contourner une erreur.
- Composants petits, un rôle chacun. Pas de style en dur répété : passer par les tokens.
- Ne pas renommer ni réorganiser du code qui n'est pas concerné par la demande.
- Ne pas ajouter de commentaires qui répètent le code. Commenter le pourquoi, pas le quoi.
- Messages de commit courts, au format du projet, sans formules marketing.

### Avant de dire que c'est terminé
Relire le résultat comme un client exigeant, puis se poser ces questions :
- Un texte pourrait-il apparaître tel quel sur n'importe quel autre site ? Si oui, le réécrire avec une information propre à
  ce projet.
- Un élément visuel est-il là pour décorer ? Si oui, le retirer.
- Chaque chiffre affiché vient-il d'une vraie source ?
- Les états vide, chargement et erreur ont-ils été vus à l'écran ?
- Le contraste, le mobile et le clavier ont-ils été vérifiés ?

Dans le compte rendu à l'utilisateur : dire ce qui a été fait, ce qui a été vérifié, et ce qui ne l'a pas été. Pas de
formules d'enthousiasme.

### Règles spécifiques au projet
- **Vocabulaire** (un terme par notion) : *module* = le boîtier de mesure ou de relais ; *équipement* = ce qui est branché et
  suivi (climatiseur, éclairage…), un par relais ; *appareil* = tout matériel sur le réseau (module, caméra, centrale,
  terminal), jamais pour un équipement ; *capteur* = capteur Bluetooth (température, humidité, mouvement, luminosité) relayé par
  un module, jamais un équipement ; *centrale* (alarme), *terminal* (contrôle d'accès), *site* (un lieu avec ses horaires,
  son tarif et sa partie du bilan : une passerelle peut en suivre plusieurs, « sites de cette passerelle » ; la console
  centrale regroupe des passerelles, page *Sites*), *bâtiment* et *pièce* pour le lieu d'un équipement. Aucune marque de
  module affichée.
- **Thème par défaut** : sombre (`theme.js`, choix gardé par poste) ; le clair suit les mêmes rôles de couleur.
- **Décor** : aucun, hors logo (menu et page de connexion). La vidéo reste sur fond sombre dans les deux thèmes.
- **Menu latéral : garder une icône devant chaque entrée** (Tableau de bord, Domotique et énergie, Vidéosurveillance,
  Alarme, Contrôle d'accès ; icônes au trait de `index.html`). Correction de l'utilisateur le 9 déc. 2026 : la première
  maquette les avait retirées ; ce sont des repères de navigation, pas du décor.
- **Couleurs d'état** : vert = en ligne ou en marche normale, orange = hors horaires et alertes, rouge = erreur ; toujours
  accompagnées d'un texte ou d'une icône.
- **Écarts relevés le 9 déc. 2026, corrigés le même jour avec la piste 4** : états en capitales
  dans le code (« EN LIGNE », « ALLUMÉE », « HORS LIGNE »…) et intitulés en petites capitales espacées (`.nav-group`,
  `.brand-tag`, `.relays-h`, `.tag-demo`) ; tirets cadratins dans des textes visibles (titres d'onglet « Yaxaanaal — … »,
  phrases des scénarios, noms d'office « X — relais 1 », message « Connexion impossible — … ») ; 15 tailles de police (10 à
  40 px) et 26 valeurs d'espacement sans échelle ; couleurs écrites à la main hors variables (contours de focus cyan, fond
  de sélection, étiquette des vignettes vidéo, ombre du logo) ; aucune prise en compte de `prefers-reduced-motion` ;
  *appareil* employé pour un équipement (« Appareil éteint », « appareil en marche hors horaires ») ; « firmware » et
  « version » pour la même notion ; code technique du module affiché (« S1PMG3 ») au lieu de son nom (« 1PM Gen3 »).
  Maquettes du 9 déc. 2026 : https://claude.ai/artifact/99HZgFoGBjSb4R81ZGF2bj. **Piste retenue par l'utilisateur : piste 4,
  « menu replié et bâtiments »** (colonne d'icônes de 80 px, libellé au survol, bouton « Déplier le menu » ; bandeau puissance,
  énergie du jour par bâtiment et économies ; équipements par bâtiment avec interrupteurs pour un poste connecté ; fil de la
  journée, réservé aux sessions). Écrans détaillés sur la page « Piste 4 retenue » de la toile. **Validée et codée le 9 déc.
  2026** pour la supervision ; le back-office a suivi le 9 déc. 2026 (menu replié et téléphone, voir « État actuel »).
  Règles qui en découlent :
  - Texte : 12, 14, 16, 20, 24, 32 px seulement (h1 32, h2 20, h3 16). Espacements par pas de 4 px (1 et 2 px pour les
    ajustements optiques). États écrits en minuscules avec majuscule initiale (`cap1()` de `common.js`), accord au masculin
    pour un équipement (« Allumé », « Éteint », « Arrêté »). Aucune petite capitale espacée, aucun tiret cadratin visible.
  - Variables ajoutées aux deux thèmes : `--accent-soft`, `--accent-line`, `--shadow`, `--shadow-pop` ; vidéo (sombre dans
    les deux) : `--video-text`, `--video-ink`, `--video-veil`. `prefers-reduced-motion` coupe transitions et animations.
  - Nom du modèle : `modelLabel` (`MODELS` de `lib/decouverte-appareils.js`, « 1PM Gen3 »), jamais le code `app`.
  - Noms d'office des canaux : « X (relais 1) », « X (mesure 1) ». Les anciens noms « X — relais 1 » déjà enregistrés dans
    `config.json` ne sont pas renommés.

## État actuel (déc. 2026)
- **Supervision et back-office séparés.** `/` = supervision en **consultation seule** (énergie, vidéo, état des alarmes et des
  portes, passages **sans nom**). `/admin/` = back-office, après connexion sur `/connexion` : toutes les commandes (relais,
  minuterie, armement, ouverture de porte), ajouts, réglages, exports, personnes, paramètres du site et comptes.
  Comptes dans `data/comptes.json` (0600, scrypt) ; le **premier compte se crée depuis le PC de la passerelle**
  (`localhost`) **ou depuis un poste du réseau local avec le code de mise en service**, jamais depuis l'extérieur ; mot de
  passe oublié : code par e-mail si le compte a une adresse et que la messagerie est réglée, sinon un administrateur ;
  compte unique sans adresse : supprimer `data/comptes.json` et recréer.
- **Interrupteurs des relais** (tous les modules qui en ont) : chaque canal Shelly (un équipement par canal, `switchId`),
  sorties relais des centrales AX PRO (code de la centrale demandé), sorties ONVIF des caméras, « porte maintenue
  ouverte » des terminaux Hikvision, Dahua et ZKTeco (confirmation, alerte tant qu'elle dure). Toujours dans le
  back-office ; sur la supervision **seulement si le poste a une session ouverte** (`CAN_CONTROL`), sinon simple témoin.
  Testé uniquement sur les simulateurs. Non vérifié sur matériel : AX PRO `SecurityCP/status/outputStatus` et
  `control/outputs/{id}` `{OutputsCtrl:{switch}}` ; ONVIF `GetRelayOutputs`/`SetRelayOutputState` ; Hikvision
  `RemoteControl/door` `alwaysOpen`/`resume` (repli `close`) ; Dahua `AccessControl[n].State=OpenAlways|Normal` ; ZKTeco
  `CONTROL DEVICE 01{porte}01{ff|00}00`.
- **Domotique et énergie : réel.** Deux Shelly 1PM Gen3 sur le réseau local :
  - Lampe — `10.10.128.95` (type `light`)
  - Climatiseur — `10.10.128.93` (type `ac`)
  (anciennes adresses `10.10.130.1` et `10.10.130.4` jusqu'au 9 déc. 2026 : changées par le DHCP après une coupure ; les
  modules ont été retirés puis ajoutés de nouveau. Retirés alors qu'ils étaient injoignables, leur réglage de démarrage
  n'a pas pu être rétabli : ils gardent sans doute « rester éteint au retour du courant ».)
- **Vidéosurveillance : réel.** Ajout d'une caméra de toute marque avec seulement IP + identifiant + mot de passe
  (détection ONVIF, repli RTSP). Vidéo en direct par go2rtc (WebRTC, repli MSE), sinon image fixe relayée par la
  passerelle (actualisée toutes les 2 s). Aucune caméra réelle n'a encore été ajoutée (testé avec `tools/mock-camera.js`,
  qui produit un vrai flux H.264).
- **Alarme : réel (Hikvision AX PRO / AX Hybrid PRO en ISAPI local).** `lib/alarm.js` (client ISAPI, connexion par
  session `sessionLogin`), `lib/alarm-manager.js` (sondage toutes les 3 s, événements, alertes, code de commande),
  `tools/mock-alarm.js` (centrale simulée + page `/simulateur`, `MOCK_HOST`). Testé uniquement avec le simulateur, pas encore sur une
  vraie centrale. API : `GET/POST /api/alarms`, `GET/DELETE /api/alarms/:id`, `POST /api/alarms/:id/command
  {action: arm|disarm|bypass|output, subsystem, mode: away|stay, zone, bypass, output, on, code}`.
  Règles : toute commande exige le code de 4 à 8 chiffres (haché scrypt) ; 5 codes erronés bloquent les commandes 5 min ;
  au plus un refus du mot de passe de la centrale puis pause de 5 min ; requêtes non-GET d'une autre origine refusées (403) ;
  ne jamais renvoyer `password`, `codeHash`, `codeSalt` (`publicAlarm()`).
- **Contrôle d'accès : réel (Hikvision, Dahua, ZKTeco).** Base des personnes **centralisée** dans la passerelle (photo du visage,
  empreintes, badge, code personnel, portes autorisées, validité, suspension), envoyée d'elle-même aux terminaux autorisés
  (réconciliation par signature, `data/acces/synchro.json`), passages relevés toutes les 3 s, ouverture à distance, import des
  utilisateurs d'un terminal, export Excel. Testé uniquement avec `tools/mock-access.js`, pas encore sur un vrai terminal.
  Non vérifié sur matériel : Hikvision `FingerPrint/SetUp` (+ `FingerPrintDownload`), `CaptureFaceData`, `CaptureFingerPrint` ;
  Dahua `AccessUser`/`AccessCard`/`AccessFace.cgi` (`insertMulti`, `updateMulti`, `removeMulti`) et `accessControl.cgi?action=openDoor`
  (seuls `magicBox`, `recordFinder` et `recordUpdater` sont confirmés) ; ZKTeco `DATA UPDATE FINGERTMP`/`BIOPHOTO`,
  `ENROLL_FP`/`ENROLL_BIO`, `CONTROL DEVICE`.
  Règles : toute gestion (porte, personne, terminal, export, photo) exige une **session du back-office** (l'ancien code
  administrateur du contrôle d'accès n'existe plus) ; sans session, `status(false)`, `events({ names: false })` et
  `alerts({ names: false })` ne donnent ni nom, ni matricule, ni service, ni badge, ni auteur ;
  biométrie et codes personnels chiffrés AES-256-GCM (clé `data/acces/cle.bin`, 0600) ; empreintes envoyées seulement aux
  terminaux de la même marque ; un seul refus de mot de passe par terminal puis pause 5 min ; un ZKTeco n'est accepté que
  s'il est ajouté **et** appelle depuis son IP enregistrée ; jamais de mot de passe, code, PIN ni donnée biométrique dans les
  réponses (`publicTerminal()`, `publicUser()`), la photo n'est servie qu'à une session du back-office.
  Données biométriques : autorisation préalable de la CDP (loi sénégalaise n° 2008-12) avant une mise en service réelle.
- **Alertes envoyées hors de l'écran : Telegram et e-mail** (*Back-office → Envoi des alertes*). Testé uniquement avec des
  services simulés (faux Telegram, faux SMTP STARTTLS et SSL/TLS), pas encore avec un vrai bot ni une vraie messagerie.
- **Scénarios entre modules** (*Back-office → Scénarios*) : alarme armée, désarmée, intrusion, porte forcée, dernier passage hors
  horaires, équipement en marche hors horaires, et (15 déc. 2026, demande de l'utilisateur, description validée) capteurs :
  mouvement détecté, plus de mouvement depuis 5 à 240 min, température, humidité ou luminosité (celle du détecteur de
  mouvement) au-dessus ou en dessous d'un seuil (durée de 0 à 30 min ; tableau `LEVELS` du moteur, marges de réarmement
  0,5 °C, 2 points d'humidité, 10 % du seuil et 5 lux au moins) → éteindre ou allumer des équipements, envoyer l'image de caméras (pas pour « plus de mouvement »). Moteur :
  `sensorStep()` de `alertes/service/scenarios.js`, appelé par `SensorManager.onUpdate` à chaque lecture et par `tick()` ;
  seul un capteur `ok` décide (jamais un silence), « plus de mouvement » compté depuis `quietSince` sans rattrapage d'une
  période finie avant le scénario, une mesure se déclenche une fois par franchissement (déjà franchi au premier relevé : rien) et se
  réarme au retour de sa marge. Déclencheurs proposés seulement avec un capteur de la bonne sorte (`options.kinds`, `options.sensors`).
  Testé avec les simulateurs (76 essais unitaires `scenarios-capteurs.mjs`, essai d'API du même nom, `/sim/blu?hum=` et
  `?lux=`) ; la pile faible et le bouton ne sont pas des déclencheurs ; jamais essayé avec un vrai capteur (rythme d'envoi
  de l'humidité et de la luminosité inconnu).
- **Économies et bilan mensuel** : « Économisé en <mois> » (bandeau de la supervision, en FCFA), *Back-office → Rapports et exports →
  Bilan et économies* (bilan du mois, classeur justificatif, envoi à la demande), envoi automatique le 1er du mois à 8 h aux
  destinataires qui ont coché « Bilan mensuel ». Testé uniquement avec les simulateurs et un faux Telegram/SMTP.
- **Courant électrique (délestages)** : coupures repérées au redémarrage des modules (uptime), coupures partielles, pannes du
  Wi-Fi, sous- et surtensions, alerte groupée « Tous les modules injoignables », message « Courant rétabli », redémarrage
  échelonné des climatiseurs (opt-in par équipement), section dans le bilan mensuel. Testé uniquement avec les simulateurs.
- **Rôles, HTTPS et application installable** : comptes administrateur, gestionnaire de site, opérateur (vérifiés par le
  serveur, 403) ; HTTPS sur un second port (3443) avec autorité de certification locale créée par la passerelle (page
  `/certificat`) ou certificat fourni ; redirection HTTP → HTTPS pour les postes extérieurs (option pour le réseau local) ;
  supervision fermée sans session depuis l'extérieur (option pour le réseau local) ; manifeste et icônes pour installer
  Yaxaanaal comme une application. Testé sur le banc (Node, OpenSSL) ; installation sur un vrai téléphone non vérifiée.
- **Sauvegarde chiffrée et restauration** (*Back-office → Sauvegarde*, administrateur) : fichier `.yaxsave` (configuration et tout
  le dossier des données), phrase de sauvegarde jamais gardée, sauvegardes automatiques (dossier, rotation, envoi Telegram
  et e-mail), restauration depuis le back-office, au premier démarrage depuis la page de connexion (PC de la passerelle,
  aucun compte) ou par `tools/sauvegarde.js`. Testé sur le banc (relance automatique, PC neuf, ligne de commande) ; pas
  encore sur un vrai remplacement de PC ni sous systemd ou pm2.
- **Plusieurs sites** (*Back-office → Sites*) : une passerelle par bâtiment, une **console centrale** (passerelle comme les autres)
  qui reçoit l'état de chaque site (équipements, consommation, économies, courant, alertes sans nom, alarme, accès, sauvegarde) ;
  rattachement par clé à usage unique (24 h) qui épingle l'autorité HTTPS de la console ; commandes de relais depuis la console
  si le site les permet ; sites permis par compte ; alertes des sites par Telegram et e-mail ; section et feuille *Sites* du
  bilan mensuel ; sélecteur « Site » du menu. Testé sur deux passerelles du même PC (banc) ; pas encore entre deux PC ni à
  travers Internet ou un VPN.
- **Supervision en piste 4 (9 déc. 2026).** Menu en colonne d'icônes de 80 px (info-bulle au survol et au clavier), *Déplier le
  menu* (248 px, choix gardé par poste) ; pastille du site en haut (choix du bâtiment) ; tableau de bord : bandeau (puissance,
  énergie du jour par bâtiment avec la part hors horaires en orange, économies du mois), équipements par bâtiment (une ligne :
  icône du type, nom, état en clair avec « depuis HH:MM », W, interrupteur si `CAN_CONTROL` ; ce qui demande attention en
  premier), fil de la journée (sessions seulement), carte Sécurité
  (centrales, terminaux, 3 derniers passages sans nom, hors session), carte du courant. États : chargement (squelette sans
  animation), vide (« Aucun équipement sur ce site. »), passerelle injoignable (bandeau, dernières valeurs grisées, interrupteurs
  désactivés, nouvel essai toutes les 5 s). Téléphone : barre d'icônes en bas (la page affichée montre son nom), en-tête logo,
  titre et cloche (ou lien de connexion), thème, back-office et déconnexion en bas de page. La courbe de consommation est passée
  en tête de *Domotique et énergie* ; la carte Sécurité montre en petit les images des quatre premières caméras du site
  (10 s, maquette validée le 13 déc. 2026, `.sec-cams` de `Securite.vue`, prop `mini` de `VignetteCamera.vue`). Champ `building` des
  équipements (back-office) ; thème clair ou sombre ; *À traiter* en fenêtre ouverte par la cloche. Testé sur le banc
  (simulateurs, 1440 px et 375 × 812, deux thèmes, avec et sans session, vide, chargement, injoignable, hors horaires).
- **Tableau de bord, lot 2 (9 déc. 2026)** : bandeau orange des équipements en marche hors horaires avec « Éteindre les N »
  (poste connecté, fenêtre `#m-off` à cases, arrêts l'un après l'autre par la route `switch`, donc comptés dans les
  économies), énergie heure par heure, pointe sur 5 min, écart avec le même jour de la semaine précédente, consommé hors
  horaires du mois à côté des économies, bâtiment tout éteint réduit à une ligne, caméras dans la carte Sécurité.
  **Affichage mural** `/mural` (`public/mural.html`, `mural.js`). Testé sur le banc (simulateurs, et un banc à historique
  fabriqué pour la comparaison : −10 % attendu et obtenu, `null` quand un équipement n'a pas de mesures la semaine
  précédente), 1440 × 810 pour le mural, 375 × 812, deux thèmes, avec et sans session ; repli des bâtiments et carte des
  caméras vérifiés par script (le banc n'a que deux équipements par bâtiment et aucune caméra).
- **Back-office avec le menu replié et version téléphone (9 déc. 2026)** : maquette validée de la page « Back-office, menu
  replié et téléphone » de la toile (https://claude.ai/artifact/99HZgFoGBjSb4R81ZGF2bj), codée le même jour.
  - **Ordinateur** : menu replié par défaut, colonne de 80 px (icônes, info-bulle au survol et au clavier, trait entre Gestion et
    Administration), *Déplier le menu* (256 px). **Un seul choix par poste pour les deux interfaces** (`yax.menu` de `theme.js`) :
    replié sur la supervision, replié aussi dans le back-office. Menu replié : site et lien vers la supervision en pastilles dans
    l'en-tête, état de la passerelle sous le titre (`#top-gw`), compte dans une petite fenêtre (`#me-btn`, `#me-pop`). Écran bas
    (≤ 820 px) : logo et boutons du bas fixes, seule la liste des pages défile.
  - **Téléphone** (≤ 860 px) : barre du bas avec la vue d'ensemble et les quatre modules (`data-bar`, la page affichée montre son
    nom), bouton **« Menu »** en haut à droite (pas de sixième icône) qui ouvre une feuille `#mm` : site, Gestion (Sites, Scénarios),
    Administration, lien vers la supervision, thème, état de la passerelle, compte et déconnexion. Fenêtres en plein écran. Fiche
    d'un équipement : *Programmer l'arrêt*, *Planning*, *Modifier* ; **« Interface du module » et « Retirer » sont dans la fenêtre
    *Modifier*** (`#m-dev-more`, administrateur seulement).
  - Noms des pages gardés tels quels (décision de l'utilisateur du 9 déc. 2026 : pas de noms courts pour la barre du téléphone).
  - Testé sur le banc (simulateurs) : 1440 × 900, 1366 × 768, 1280 × 620, 1024 × 768, 375 × 812, deux thèmes, rôles administrateur,
    gestionnaire et opérateur, clavier (info-bulles, feuille, Échap), retrait depuis *Modifier* ; liste de plusieurs sites et compte
    limité à d'autres sites simulés dans la page (le banc n'a qu'un site). Pas vu sur un vrai téléphone.
- **Capteurs Bluetooth relayés par les modules (9 déc. 2026)** : demande de l'utilisateur (capteur de température et d'humidité et
  détecteur de mouvement associés au module Lampe), lot « Base et alertes » codé sans maquette (choix de l'utilisateur). Le capteur
  s'associe au module depuis l'interface web du module ; *Back-office → Domotique et énergie → Capteurs* : recherche des capteurs
  associés aux modules, ajout (nom, bâtiment, pièce proposés d'après le module relais), fiche (valeurs, pile, signal, dernière
  mesure, seuils de température), retrait. Supervision : ligne par capteur dans la carte de son bâtiment, courbes 24 h, 7 et
  30 jours sur *Domotique et énergie*. Alertes : pile < 20 %, aucune nouvelle (30 min, ou 24 h pour le mouvement), capteur plus
  associé, module relais retiré, température hors seuils. Testé sur le banc (simulateur : 25 essais d'API, écrans à 1440, 1024 et
  375 px, deux thèmes, trois rôles, capteur retiré du module, historique de 30 jours fabriqué pour le banc) ; analyse vérifiée hors
  ligne sur la vraie réponse du module Lampe (1PM Gen3, 1.3.3). **Non vérifié** : la vraie passerelle avec les capteurs (relance
  nécessaire), la deuxième page de `Shelly.GetComponents` sur le vrai module, l'envoi périodique du détecteur de mouvement sans
  mouvement (vu sur le vrai module le 9 déc. : un envoi au mouvement, puis « aucun mouvement » environ 70 s plus tard, pile et
  luminosité dans chaque envoi ; un capteur qui vient d'être associé n'a aucune valeur avant son premier envoi), si `last_updated_ts` d'une mesure change à chaque envoi ou seulement quand la valeur change, les délais de silence
  (30 min et 24 h) à ajuster sur le terrain, les autres firmwares et Gen4.
- **Back-office : modules par bâtiment et par pièce, fenêtres qui défilent (10 déc. 2026)** : demande de l'utilisateur.
  *Domotique et énergie* range les modules par bâtiment (titre, nombre, en marche, hors ligne, puissance ; rien de « 0 W »
  quand tout est hors ligne), puis par pièce (« Sans bâtiment » et « Sans pièce » en dernier, noms dans l'ordre alphabétique) ;
  les pièces se placent côte à côte quand elles tiennent sur la ligne ; le lieu n'est plus répété sur chaque carte ; liste
  simple si aucun lieu n'est renseigné ; la recherche masque les groupes vides. Toutes les fenêtres ont une hauteur maximale
  et défilent (*Ajouter un module* débordait de l'écran dès que la recherche listait plusieurs modules : 1 101 px pour un
  écran de 768) ; leurs boutons restent visibles en bas, avec un trait tant qu'il reste du contenu dessous ; un module choisi
  dans la liste amène le champ suivant à l'écran. Testé sur le banc (1366 × 768, 375 × 812, deux thèmes, recherche, liste
  fabriquée comme le vrai site : CPGE et Ma maison, 5 pièces).
- **Plusieurs sites sur une même passerelle (10 déc. 2026, lot 1)** : demande de l'utilisateur (« séparer les sites » du
  tableau de bord : CPGE et Ma maison suivis par le même PC) ; choix « deux sites distincts » et description du lot 1
  validés le 10 déc. 2026. Chaque site : nom, horaires (semaine, jours fériés, périodes), tarif du kWh, partie du bilan.
  Tout appareil (module, capteur, caméra, centrale, terminal) porte un site ; hors horaires, plannings, scénarios, économies,
  coupures de courant et alerte « tous injoignables » suivent le site de l'appareil ; nom du site devant le titre des
  alertes quand il y en a plusieurs. Back-office : carte *Sites de cette passerelle* (Paramètres du site : choix du site
  réglé, ajout, retrait d'un site vide, rattachement), champ *Site* des fenêtres d'ajout et de modification (masqué avec un
  seul site), *Domotique et énergie* par site › bâtiment › pièce, bilan par site (sélecteur, tableau *Par site*, une feuille
  par site dans le classeur). Supervision : la pastille choisit le site puis le bâtiment, tout le tableau de bord suit
  (chiffres par `?site=`), cloche de tous les sites, choix gardé par poste (`yax.place.site`). Testé sur le banc (59 essais
  d'API, coupure simulée sur un seul site, écrans à 1366, 1440 et 375 px, deux thèmes). **Pas encore fait (lot 2)** :
  destinataires des alertes par site, comptes limités à certains sites de la passerelle, affichage mural par site, détail
  par site sur la console centrale. **Non vérifié** : la vraie passerelle (relance nécessaire, puis création du site
  « Ma maison » et rattachement de son bâtiment par l'utilisateur, renommage du premier site en « CPGE »).
- **Déploiement et intégration continue (9 déc. 2026)** : demande de l'utilisateur (déployer et continuer à travailler en
  déploiement continu). Dépôt GitHub privé, branches `main` (travail) et `production` (site, protégée) ; `.gitignore` exclut
  `config.json`, `data/`, `bin/`, `*.yaxsave`, `.claude/settings.local.json` ; modèle sans secret `config.exemple.json`.
  Essais dans le projet (`tests/`, `node tests/lancer.mjs`) : le brouillon de session est effacé au redémarrage de
  l'application, les anciennes suites (rôles et HTTPS, sites…) y ont été perdues, seule celle des capteurs a été reprise de
  l'historique de la conversation. CI GitHub Actions (Node 24 et 26). Passerelle de production sous Linux : `deploiement/`
  (systemd, sudo limité à la relance, mise à jour toutes les 5 min, serveur la nuit, contrôle et retour arrière), README § 8.
  Testé sur le Mac : essais complets (63 scripts, 5 essais unitaires, 8 + 25 essais d'API), démarrage depuis
  `config.exemple.json`, script de mise à jour sur de faux dépôts (11 cas : pages, serveur dans et hors fenêtre, syntaxe,
  serveur muet et retour arrière, `--maintenant`, fichier modifié, historique réécrit, dépôt injoignable), aperçu de ce que
  git versionnerait (aucun secret). Dépôt `github.com/amwade/yaxaanaal` (privé) envoyé le 12 déc. 2026 (`main` et
  `production` au même enregistrement, envoi par HTTPS avec un jeton gardé dans le trousseau du Mac). **Non vérifié** :
  le premier passage de la CI sur GitHub, rien n'a tourné sous Linux ni systemd (units, sudo, `ps eww` du banc,
  restauration sous systemd).
- **Vente en SaaS, étape 1, lots 1 et 2 (11 déc. 2026)** : objectif de l'utilisateur (commercialiser Yaxaanaal en SaaS), plan
  de l'étape 1 validé le 11 déc. 2026 (lots 1 et 2 d'abord, puis 4, 3 quand le boîtier est acheté, 5 et 6 pendant le pilote à
  l'EPT). **Lot 1, boîtier sans écran et écritures sûres** : code de mise en service (`lib/mise-en-service.js`,
  `tools/mise-en-service.js`) demandé à un poste du réseau local pour créer le premier compte ou restaurer une sauvegarde ;
  `config.json` et tous les fichiers d'état de `data/` écrits d'un bloc (`lib/fichiers.js`). **Lot 2, comptes prêts pour un
  client** : adresse e-mail par compte, mot de passe oublié par code de 10 signes envoyé par la messagerie de *Envoi des
  alertes* (un code plutôt qu'un lien : un lien dépendrait de l'en-tête Host, qu'un tiers peut falsifier), double
  authentification TOTP (`lib/totp.js`, QR code dessiné par `lib/qr.js`) avec 10 codes de secours et réglage « exigée des
  administrateurs », accès support de 1 à 7 jours ouvert par l'administrateur du client. Back-office : carte *Sécurité des
  comptes* en tête de *Comptes*, colonne *Double authentification*, actions d'un compte regroupées dans *Modifier*
  (`#m-accedit`), fenêtre *Mon compte* (`#m-me`) à la place de *Changer mon mot de passe*. Testé sur le banc (44 essais
  unitaires, 112 essais d'API dont une passerelle neuve vue d'un poste du réseau local et un faux serveur d'envoi ; écrans à
  1366, 800 et 375 px, deux thèmes ; QR code relu par le lecteur de macOS sur une capture de l'écran). **Non vérifié** : une
  vraie messagerie, de vraies applications d'authentification sur téléphone, un vrai boîtier sans écran. Retour arrière vers
  l'ancien code : il lit encore `comptes.json`, mais ignore la double authentification et l'échéance d'un accès support
  ouvert (le fermer avant).
- **Modules raccordés par Internet, sans passerelle sur le site (11 déc. 2026, lot 1)** : demande de l'utilisateur (accéder
  aux modules par Internet sans équipement intermédiaire, comme l'application du fabricant). Étude et décisions du 11 déc.
  2026 : **deux formules** (modules par Internet sans boîtier ; site complet avec boîtier), serveur loué en Europe, une copie
  par client, outil de mise en service sur PC portable, arrêts du soir copiés dans le module, cloud du fabricant laissé
  actif, module d'essai : la Lampe. Le module ouvre un WebSocket sortant vers `wss://<passerelle>:<port HTTPS>/m/<jeton>` ;
  la passerelle le commande par cette liaison (`LinkClient`, même `call()` que `ShellyClient`). *Ajouter un module → Par
  Internet* (une étape : équipement créé « en attente de raccordement », adresse de raccordement montrée une seule fois,
  fenêtre `#m-link`), *Modifier → Nouvelle adresse de raccordement*, états sur les cartes et la supervision (« En attente de
  raccordement », « Liaison par Internet coupée depuis HH:MM »), module à deux relais. Testé sur le banc seulement
  (simulateur `MOCK_LIEN` : 16 + 32 essais unitaires, 44 essais d'API ; écrans à 1440 et 375 px, deux thèmes, Échap).
  Vérifié sur un vrai module au lot 3 (ci-dessous). **Non vérifié** : coexistence avec le cloud pendant que la liaison est
  ouverte, heure après une coupure sans Internet. La vraie passerelle n'a pas été relancée avec ce code.
  **Lot 2, outil de raccordement (11 déc. 2026)** : description validée par l'utilisateur, forme « page dans le
  navigateur ». Le back-office donne un **code de raccordement** (`YAXM1-…` : adresse, empreinte de l'autorité, nom ;
  fenêtre `#m-link`, *Réglage à la main dans le module* replié) ; `node tools/raccordement.js` sur un PC portable du site
  ouvre une page locale (recherche des modules, *Raccorder*, *Rétablir l'ancien réglage*) qui vérifie la plateforme et le
  module, définit un mot de passe au module s'il n'en a pas, écrit l'autorité et l'adresse, redémarre le module et attend
  sa connexion ; l'ancien réglage est gardé sur le PC. Testé sur le banc (44 essais unitaires, 46 essais d'API avec trois
  simulateurs raccordés de bout en bout ; écrans à 1024 et 375 px, deux thèmes, Échap), puis sur un vrai module (lot 3).
  **Non vérifié** : l'outil sous Windows et Linux.
  **Lot 3, essai sur un vrai module (11 déc. 2026)** : avec l'accord de l'utilisateur, sur la Lampe de **Ma maison**
  (192.168.1.21, Mini 1PM Gen3, firmware 2.2.1 ; le Mac était sur le réseau de la maison, la Lampe de l'EPT injoignable),
  banc du Mac sur le réseau local (HTTPS 3444), outil lancé sans `--essai`. **Vérifié** : `Shelly.SetAuth`,
  `Shelly.PutUserCA` en un appel (`append: false`) et `POST /rpc` acceptés ; jeton dans le chemin et autorité en
  `user_ca.pem` acceptés ; le module **contrôle le nom du certificat** (certificat de la bonne autorité sans l'adresse du
  banc : poignée de main coupée par le module ; le même avec l'adresse : accepté) ; source d'une commande reçue par la
  liaison : **`WSS_out`** (journal « back-office Yaxaanaal » avec l'auteur) ; nouvel essai de connexion environ toutes les
  55 s, sans écart croissant ; retour 6 s après un redémarrage demandé par l'outil, 28 à 30 s après un arrêt de la
  plateforme ; mise à jour du firmware (2.1.1 → 2.2.1, probablement automatique) traversée sans intervention ; volume avec
  un relevé toutes les 10 s : environ 160 octets/s reçus et 13 octets/s envoyés, soit environ 15 Mo par jour et par module,
  TLS compris ; rétablissement complet (mot de passe retiré, `Ws.GetConfig` revenu à `{ enable: false, server: null,
  ssl_ca: 'ca.pem' }`, cloud du fabricant connecté ensuite). **Écarts corrigés** (client et simulateurs) : `Ws.SetConfig`
  refuse `server: null`, que `Ws.GetConfig` rend pourtant (le rétablissement échouait : chaîne vide envoyée, que le module
  rend null) ; source `WSS_out` et non `WS_in` ; code du PM Mini Gen3 réel `MiniPMG3` et non `PMMiniG3` ; attente de la
  connexion par l'outil portée de 60 s à 3 min ; *Rétablir l'ancien réglage* retire aussi le mot de passe défini par l'outil
  (choix de l'utilisateur). Pendant l'essai, le Mac s'est mis en veille couvercle fermé : le banc ne répondait plus
  (première connexion vue près de 30 min après le premier raccordement, liaison coupée 37 min) ; la vraie passerelle, sur
  le même Mac, s'arrête de même. **Non vérifié** : la Lampe de l'EPT (1PM Gen3), la vraie passerelle avec ce code.
  **Lot 4, arrêts copiés dans le module (11 déc. 2026)** : description validée par l'utilisateur, case proposée pour tous
  les modules (choix de l'utilisateur : cochée d'office pour un module par Internet, décochée pour un module du réseau
  local, ce qui protège aussi d'un PC de passerelle en veille). Fenêtre *Planning* : *Copier aussi les arrêts dans le
  module* ; les arrêts des 7 prochains jours (planning et arrêt quotidien) sont écrits dans le module (`Schedule.*`), 1 min
  après l'heure de la passerelle, un planning par heure du module, jamais d'allumage ; tenus à jour seuls ; 20 au plus par
  module avec ceux de l'application du fabricant (jamais touchés) ; changés ou effacés ailleurs : recopiés ; retirés avec la
  case, le planning ou l'équipement. Fiche : « N arrêts copiés dans le module », « copie en attente », « copie impossible »,
  « module sans heure ». Testé sur le banc (47 essais unitaires, 32 essais d'API dont un module raccordé par Internet à
  UTC+1 ; fenêtre et fiche à 375 et 1440 px, deux thèmes, Échap). **Essai réel le 11 déc. 2026**, avec l'accord de
  l'utilisateur, sur la Lampe de Ma maison (192.168.1.21, Mini 1PM Gen3, 2.2.1, réseau local, `sys.utc_offset` 0,
  `Africa/Dakar`) ajoutée à un banc sans simulateur : `Schedule.Create` accepté (`0 8 19 * * 5`, id 1, `schedule_rev`
  10 → 11), banc arrêté avant l'heure, relais éteint par le module seul entre 19:07:58 et 19:08:03 ; **source notée
  `loopback`** (et non `schedule` : code, simulateur et essais corrigés ; libellé « programmation ou script du module »,
  déjà dans `OUTSIDE_SOURCES`, donc jamais compté dans les économies) ; banc relancé : planning reconnu sans réécriture
  (révision inchangée) ; retrait par la case (`Schedule.Delete`, liste vide, révision 12) ; Lampe rallumée et laissée
  comme avant (sans mot de passe, `Ws` désactivé). **Non vérifié** : l'heure après une coupure de courant sans Internet,
  l'erreur réelle à 20 plannings, `Schedule.Update`, la liaison par Internet (essai fait en réseau local), la Lampe de
  l'EPT et les autres firmwares.
  **Lot 5, serveur en ligne (11 déc. 2026)** : après le raccordement de la Lampe à la vraie passerelle du Mac
  (`wss://192.168.1.4:3443`, adresse du réseau de la maison), l'utilisateur a changé de réseau : tous les équipements
  hors ligne. Choix de l'utilisateur le 11 déc. 2026 : adresse IP du serveur sans nom de domaine, commandes lancées par
  lui sur le serveur, code par le dépôt GitHub privé, domotique et énergie seulement ; description validée le même jour.
  `config.hosted` (posé par `deploiement/installer-serveur.sh`) : pages marquées `data-hosted`, vidéo, alarme, accès,
  recherche et modules du réseau local masqués et refusés (409), seul le serveur lui-même est « local » ; adresse publique
  dans le certificat (`config.https.addresses`), ports 80 et 443 ; avertissement « Adresse du réseau local » dans la
  fenêtre du code de raccordement (`linkLocal`) ; « coupure de courant ou d'Internet sur le site » quand tous les modules
  d'un site raccordés par Internet sont injoignables ; recherche sur le réseau limitée aux adresses privées dans tous les
  modes. Testé sur le Mac (64 essais unitaires, 38 essais d'API sur une passerelle `hosted` lancée par l'essai avec deux
  simulateurs raccordés ; écrans à 1440 et 375 px, deux thèmes, Échap). **Script
  vérifié le 12 déc. 2026** sur un vrai serveur loué (Ubuntu 24.04.5, x64, lancé par l'utilisateur en `root`) : paquets,
  Node.js v24.24.0 de nodejs.org, clé de déploiement, code `bcbff08` de `production`, services systemd actifs, ports 80
  et 443 par `AmbientCapabilities`, ufw (22, 80, 443) ; contrôlé de l'extérieur : redirection vers HTTPS, certificat
  accepté avec l'autorité, 401 sans session, premier compte refusé à distance. Le même jour, l'utilisateur a vu sa session
  se fermer quelques secondes après la double authentification (Mac, Safari, Wi-Fi du bureau) : reproduit sur une copie
  locale en changeant l'adresse du poste ; corrigé pour `hosted` avec son accord (session HTTPS gardée quand l'adresse
  change). Cause confirmée par le journal du serveur : le réseau du bureau sort sur Internet par deux
  adresses. Version `f99d40a` installée le même jour par `mettre-a-jour.sh --maintenant` (détectée par la minuterie, mise en
  attente jusqu'à 21 h, puis relance en 1 s à la main). **Non vérifié** : Debian, arm64, une mise à jour de nuit, la Lampe raccordée à un serveur en ligne et commandée depuis la 4G.
- **Recherche sur le réseau dans les fenêtres d'ajout** (module, centrale d'alarme, terminal d'accès), comme pour les caméras,
  sans identifiants. Testé sur le banc (simulateurs) et, en lecture seule, sur le réseau réel le 9 déc. 2026 : les deux modules
  trouvés par mDNS et par l'analyse des adresses ; le terminal Hikvision DS-K1T342MFWX-E1 trouvé par SADP à **10.10.128.52**
  (DHCP) alors qu'il est enregistré à `10.10.129.70` : son adresse a changé (à corriger par l'utilisateur, bouton *Mettre à
  jour l'adresse* de la fenêtre *Ajouter un terminal*). Mise à jour d'adresse testée sur le banc seulement.
- **Horaires du site et plannings hebdomadaires** : semaine type (3 plages par jour au plus), jours fériés du Sénégal (fêtes
  musulmanes à date estimée), périodes particulières (ramadan, vacances) ; planning par équipement (suivre les horaires du
  site ou horaires propres, plage de nuit permise), qui remplace l'ancien arrêt quotidien unique (conservé en plus). Testé
  uniquement avec les simulateurs.

- **Abonnements Senelec (14 déc. 2026)** : description validée par l'utilisateur. `modules/energie/service/tarifs.js`
  (`CATALOG`, `checkPlan`, `effective`, `describe`) ; `config.tariffPlan` et `localSites[].tariffPlan` ;
  `LocalSites.tariff()` donne le prix retenu (`manualTariff` = prix unique saisi), consommation mesurée par
  `localSites.measure` (`compteurs-releves.js`, 5 min) ; champ `admin/parametres/ChampAbonnement.vue`. Prix repris de la
  presse, **grille officielle CRSE non lue** (certificat du site expiré). Prix moyen pour la pointe, pas de calcul heure par
  heure. Testé sur le banc ; non comparé à une vraie facture.
- **Contrôle des caméras et reconnaissance (14 déc. 2026)** : demande de l'utilisateur. Choix : reconnaissance sur le Mac,
  personnes détectées sans identification, plaques avec journal et liste autorisée. `adapter/ptz.js` (ONVIF et ISAPI),
  `service/commandes.js` (arrêt de sécurité 1,5 s), fenêtre *Contrôler* ; réglages d'image et image fixe par ISAPI pour les
  Hikvision ajoutées en RTSP (les 19 caméras de l'utilisateur). Moteur `backend/ia/moteur.py` (ONNX Runtime, installé par
  `ia/installer.sh`, empreintes vérifiées ; la passerelle lui passe les images, il n'a aucun mot de passe),
  `adapter/ia.js`, `service/detection.js` (`config.detection`, `data/detections/`, images hors sauvegarde), onglets de la
  page Vidéosurveillance. Essais : `tests/api/camera-controle.mjs` avec le faux moteur `tests/outils/moteur-essai.mjs`
  (`YAX_IA_ESSAI`). Moteur essayé sur des photos publiques (personnes, chien, chevaux, véhicules, deux plaques). **Non
  vérifié** : les caméras réelles (PTZ, ISAPI), les plaques sénégalaises, la nuit, la charge avec 19 caméras. Les routes de
  `/api/detection` exigent une session : rien sur la supervision.

## Architecture
```
Navigateur ── http://<PC>:3000 | https://<PC>:3443 ──► server.js (Node ≥ 18, zéro dépendance) ──► Shelly : http://<ip>/rpc/...
     │                                  │ lance, configure, relaie le WebSocket
     └── WebRTC :8555 ───────────► bin/go2rtc (127.0.0.1:1984) ──► caméras : rtsp://<ip>:554/...
```
- `server.js` — serveur HTTP : interroge chaque Shelly toutes les 10 s (`Shelly.GetStatus`), API REST,
  serveur en ligne (`HOSTED` = `config.hosted`, `hostedOff(parts)` avant les routes, `<html data-hosted="1">` ajouté par
  `serveFile()`, `HOSTED` et `HOSTED_OFF` dans `common.js` et `admin.js`), `localOnlyHost()` (→ `linkLocal` de `linkInfo()`),
  alertes, journal d'événements, exports Excel/CSV, sert `public/`. `pollDevice()` numérote ses relevés (`dev.pollSeq`,
  `dev.pollDone`) : une réponse arrivée après celle d'un relevé plus récent est ignorée et l'état précédent est lu au moment
  d'appliquer la réponse, pour qu'un changement du relais ne soit traité qu'une fois quand la commande d'une route et le
  relevé régulier se chevauchent (défaut vu sur la Lampe de Ma maison le 11 déc. 2026 : « allumé » écrit deux fois, la
  seconde sans auteur ; corrigé le même jour). `isOffHours(ts)` = calendrier du site ;
  `deviceOffHours(cfg, ts)` = horaires propres d'un équipement s'il en a (alertes, statistiques hors horaires, scénarios),
  sinon ceux du site ; les économies et le redémarrage échelonné gardent `isOffHours`.
- `lib/shelly.js` — client RPC Gen2/Gen3/Gen4, authentification digest SHA-256 (utilisateur `admin`). Une réponse qui n'est
  pas du JSON (page web d'un routeur, d'un portail ou d'un autre appareil) → `notModule()` : message clair, avec
  `outsideLanHint()` si l'adresse n'est pas sur le réseau du PC (jamais le message brut de `JSON.parse`, jamais le nom de méthode).
  `callPost(method, params)` : trame JSON-RPC en POST `/rpc` (réglages trop longs pour une adresse : autorité, Ws) ; une
  erreur 401 porte `auth: true`, une erreur du module son `code` ; option `needPassword` (message quand un mot de passe manque).
- `lib/websocket.js` — WebSocket RFC 6455 sans dépendance : `WsConnection` (`send`, `ping`, `close(code, raison)`,
  `terminate`, `keepAlive(intervalle, délai)` ; refus 1002 trame non masquée ou fragment invalide, 1009 au-delà de
  `maxPayload`, 1007 UTF-8 invalide, 1003 binaire), `acceptWebSocket(req, socket, head, opts)` (400 si la poignée de main est
  invalide), `connectWebSocket(url, { ca, timeoutMs })` (côté client, pour le simulateur et les essais), `rejectUpgrade()`.
  Les octets reçus avec la poignée de main sont lus au tour suivant (`setImmediate`), une fois les écouteurs posés.
- `lib/liens.js` — modules raccordés par Internet. `config.links = [{ id, tokenHash, createdAt, renewedAt, shellyId,
  firstSeen, lastSeen }]` (empreinte SHA-256 du jeton seulement). `LinkHub` : `create()` → `{ id, token }` (24 octets,
  base64url, rendu une fois), `renew(id)` (nouveau jeton, identité oubliée, liaison fermée 4001), `remove(id)` (4004),
  `state(id)` (`waiting` | `connected` | `disconnected`, `since`), `client(id)` → `LinkClient` (hôte `lien:<id>`),
  `request()` (liste fermée `allowed()`, délai 8 s), `accept()` (jeton valide toujours accepté ; jetons inconnus : 404, puis
  429 après 20 par adresse et par 10 min), `onFrame()` (identité par `src` de la réponse à `Shelly.GetDeviceInfo`, retenue au
  premier raccordement puis exigée, 4003 sinon et `onRefused` ; liaison plus récente du même module : l'ancienne fermée
  4000 ; 400 messages par 10 s, 4008 au-delà ; `Notify*` → `onNotify`), `onClose()` (demandes en cours rejetées). Dans
  `server.js` : `isLink`, `linkIdOf`, `linkGroup` (tous les canaux d'un module partagent `host: 'lien:<id>'`),
  `linkUrl(req, token)` (nom de l'en-tête Host, lié à l'origine par `sameOrigin`, port HTTPS), rappels `onUp` (journal
  `admin` au premier raccordement, relevé immédiat), `onDown(id, code de fermeture)`, `onRefused` (journal une fois par
  10 min) ; `YAX_TRACE_LIENS=1` (banc, essai sur un vrai module) : connexions TCP, poignées de main TLS refusées et
  liaisons ouvertes ou fermées écrites dans la console, jamais le jeton ;
  `viaPlatform(dev, source)` : une commande reçue par la liaison compte comme une commande de la plateforme (`pendingBy`)
  sauf source de `OUTSIDE_SOURCES` ; `onUpgrade` : `/m/` en HTTPS seulement (403 sinon), avant toute autre route ;
  `publicDevice` ajoute `internet` et `link` ; `alerts()` saute un module en attente ; `knownModule()` ne propose jamais
  d'adresse pour lui. Interface : `addVia()`, `showLinkUrl()`, `linkState()`/`linkText()`, `disarm()` dans `admin/admin.js` ;
  `linkWaiting()` dans `admin.js` et `app.js`.
- `lib/raccordement.js` — outil de raccordement (lot 2). Code `YAXM1-` + base64url de `{ u: wss://…/m/<jeton>, f: empreinte
  SHA-256 base64url du DER de l'autorité ou null, n: nom }` : `makeCode` (appelé par `linkInfo(req, token, name)` de
  `server.js` → `{ linkUrl, linkCode, linkCa }`), `readCode(s, { loopback })` (wss seulement, chemin `/m/<jeton>`, pas
  d'identifiants, « localhost » refusé hors essai). `checkPlatform(code)` : autorité lue sans vérification puis empreinte
  comparée, `/certificat/info.json` vérifié avec elle et le nom ; `f` null → autorités du système, `ssl_ca: 'ca.pem'`.
  `readModule(address, { loopback })` : adresse du réseau local seulement (`localIp()`, nom résolu une fois), `/shelly`.
  `raccorder(o, ui)` : étapes `STEPS.raccorder` (plateforme, module, motdepasse, autorite, adresse, redemarrage,
  connexion) ; toutes les vérifications (mot de passe : un seul essai ; MQTT avec `user_ca.pem` → refus ; autre serveur →
  `needReplace`, 409) avant la première écriture, puis `Shelly.SetAuth` (ha1 SHA-256 de `admin:<id>:<mot de passe>`),
  `Shelly.PutUserCA` (un appel, `append: false`), `Ws.SetConfig`, `Shelly.Reboot`, sondage de `Ws.GetStatus` (`TIMING`).
  L'outil ne connaît pas les arrêts copiés par `lib/arrets-module.js` : *Rétablir l'ancien réglage* les laisse dans le
  module (les retirer depuis la plateforme d'abord).
  `retablir(o, ui)` remet le `ws` gardé (`restoreWs()` : adresse d'origine `null` envoyée en chaîne vide, le module refuse
  null), retire le mot de passe si l'outil l'avait défini (`Shelly.SetAuth` avec `ha1: null`) et redémarre ; l'autorité
  reste. `apresRefus()` : un 401 reçu après `Shelly.Reboot` ne termine pas l'opération (5 refus tolérés, 5 s entre deux) ; le
  défi Digest du module est son heure, qui se règle au redémarrage. Avant les écritures, un refus arrête toujours tout.
  `TIMING` : 90 s pour le redémarrage, 3 min pour la connexion (un vrai module réessaie toutes les 55 s environ). `o.store` : `{ get, put, drop }` par identifiant du module
  (`{ id, mac, label, address, platform, name, ws, passwordAdded, startedAt, linkedAt }`, jamais de jeton ; un nouveau
  raccordement garde le `ws` et `passwordAdded` d'origine).
- `tools/raccordement.js` — serveur de la page de l'outil (127.0.0.1, port libre ou `--port`) : clé aléatoire
  `/ouvrir?cle=` → cookie `yax_raccordement` (HttpOnly, SameSite=Strict), en-tête Host vérifié, même origine pour tout
  non-GET, CSP ; fichiers servis `tools/raccordement/{index.html,page.js,page.css}` et quelques fichiers de `public/`
  (`STATIC`) ; API `GET /api/etat`, `POST /api/recherche` (`discoverModules`, `only` limité à 127.0.0.1 en `--essai`),
  `POST /api/modules {address}`, `POST /api/raccorder|retablir` (202 `{ job }`, 409 si une opération est en cours),
  `GET /api/travail`. Liste rapprochée des réglages gardés par MAC ; l'identifiant du module (qui contient la marque) n'est
  jamais renvoyé. Réglages gardés : `~/.yaxaanaal/raccordements.json` (0600, `writeAtomic`) ou `YAX_RACCORDEMENT_FICHIER`.
  Page : `tools/raccordement/page.js` (`paint`, `load`, `open`, `close`, `run` qui suit l'opération toutes les 700 ms).
- `lib/store.js` — agrégation en tranches de 5 min (puissance moy./max, énergie = delta de `aenergy.total`
  en Wh, tension, courant, température) ; persistance `data/<id>.jsonl` ; rétention 30 jours.
- `lib/xlsx.js` — générateur .xlsx sans dépendance (ZIP deflate + SpreadsheetML, chaînes inline). Types de colonne : `text`,
  `date` (jour et heure), `day` (jour seul), `n1`, `n3`, `int`, `money` (entier avec séparateur de milliers).
- `lib/mesures.js` — export des mesures : `parseExport()` (équipements, période `from`/`to`, pas `5…60|day|week|month`,
  plage `all|occ|off|custom`, 250 000 lignes au plus), `aggregate()` (regroupe les tranches de 5 min par pas, en heure
  locale ; énergie, hors horaires, puissances, tension, courant, température, temps de marche). Utilisé par
  `exportWorkbook(p)` et `exportCsv(p)` dans `server.js` ; formulaire dans *Back-office → Rapports et exports* (`EXP`,
  `expParams()`, `expSummary()` dans `admin/admin.js`).
- `lib/camera.js` — caméras IP toutes marques, sans dépendance : `probeCamera()` (ONVIF Profile S en SOAP 1.2 +
  WS-Security, horloge calée sur `GetSystemDateAndTime`, HTTP Digest MD5/SHA-256 ; ports 80, 8000, 8080, 2020, 8899,
  5000, 10080, 888 ; repli RTSP `DESCRIBE` sur les chemins connus par marque, un second essai après 1,5 s si la connexion
  est refusée), `CameraClient` (`ping`, `snapshot`). Un ajout échoué est inscrit au journal en type `admin` (privé).
  **RTSP Digest : répondre au défi sur la même connexion** (`rtspConnect` + `rtspExchange`, CSeq 1 puis 2) : les Hikvision
  donnent un nonce par connexion et refusent une réponse venue d'une autre (faux « mot de passe refusé », vu sur le terrain).
  Une fois les identifiants partis (`authSent`), aucun autre chemin ni nouvel essai.
  Les adresses renvoyées par la caméra (IP interne) sont réécrites avec l'IP saisie. Si la caméra ne répond pas,
  `lib/reseau.js` (`outsideLanHint()`) dit quand l'IP saisie n'est sur aucun réseau du PC de la passerelle.
- `lib/decouverte.js` — `discoverCameras()` : recherche des caméras du réseau en 4 s, **sans identifiants** : ONVIF WS-Discovery,
  Hikvision SADP (37020), Dahua DHDiscover (37810), XMeye (34569), sur chaque interface IPv4. SADP, DHDiscover et XMeye
  trouvent aussi une caméra du même switch réglée sur un autre réseau IP (`onLan: false` + `hint`, seulement si elle est
  injoignable). Autres réseaux (VLAN routés, `config.cameraNetworks`, champ *Autres réseaux de caméras*) : `parseNetworks()`
  (réseaux privés seulement, 1 024 adresses au plus) puis `sweepNetworks()` adresse par adresse (TCP 554/80, puis
  8000/37777/34567, ONVIF en unicast, `identify()` sans identifiants). Une seule recherche à la fois (`discovering` dans
  `server.js`, partagée si mêmes réseaux). Liste dans *Ajouter une caméra* (`SCAN`, `runScan()`, `scanItem()` dans
  `admin/admin.js`) : une caméra cochée remplit l'adresse ; « déjà ajoutée », « hors du réseau », « non activée », « mot de
  passe refusé à … » (`refusedAt`, lu dans le journal par `recentCameraRefusals()`, 30 min).
  **Ajout groupé** (`CAMB`, `runCamBatch()`) : une requête `POST /api/cameras` par caméra avec `batch: true`
  (`syncVideoSoon()` : go2rtc relancé une fois) ; d'abord une caméra à la fois, en commençant par celles sans refus récent,
  **arrêt au premier `reason: 'auth'`** sans contacter les autres ; une fois les identifiants acceptés, trois à la fois.
  Noms d'office « Caméra 11 » (`defaultCameraName()`, jamais l'adresse entière) ; *Modifier* → `POST /api/cameras/:id/settings`.
- `lib/decouverte-appareils.js` — recherche des modules, centrales et terminaux, sans identifiants, à partir des briques de
  `lib/decouverte.js` (`interfaces`, `tcpState`, `httpPeek`, `pool`, `bindSocket`, `sadpProbe`, `dahuaProbe`, exportées).
  `discoverModules({ isKnown, sweep, local })` : mDNS `_shelly._tcp.local` (requête « ancienne » depuis un port éphémère de
  chaque interface + socket 5353 partagé ; `parseMdns()` PTR/SRV/A/TXT avec compression) et analyse des adresses (TCP 80) du
  réseau de la passerelle (`localRanges()` : 1 024 adresses au plus, le /22 autour d'elle si le réseau est plus grand,
  `partial` ; une carte à adresse publique est ignorée, `inPrivate()` de `lib/decouverte.js`) et de `sweep` ; puis `GET /shelly` (sans mot de passe) : `gen` ≥ 2 pris en charge, Gen1 signalé ; libellés sans
  marque (`MODELS`, d'après `app`) ; jamais le nom mDNS ni l'identifiant (ils contiennent la marque).
  `discoverSecurity('alarm'|'access', { isKnown, sweep })` : SADP + DHDiscover, `classify(brand, model)` (alarm `DS-PWA`/`DS-PHA`,
  access `DS-K1T|K1A|K1F|K2|K5` et Dahua `AS[IACR]`, sinon `other` → `ignored`) ; `sweep` : port 4370 (`zk`), page d'accueil et
  défi ISAPI (`realm` `DS-…`) ; modèle inconnu → proposé avec `sure: false`. Appareils repérés par adresse **et** port web.
  Dans `server.js` : `runDeviceScan()` (une recherche à la fois, partagée si même demande), `scanNetworks()` (texte →
  `config.deviceNetworks`, commun aux trois, journal `site`), `knownAmong()` (même adresse, sinon même MAC ou numéro de série →
  `known.moved` = adresse enregistrée), `knownModule()` (MAC de `dev.info`). **Nouvelle adresse** : `lastScan` (dernier résultat
  de chaque recherche) et `movedTarget(kind, address, same)` : seulement une adresse où la recherche de moins de 15 min a
  retrouvé le même appareil (`sameId()` : MAC ou numéro de série ; module : MAC de `dev.info`), sur le réseau de la passerelle,
  libre ; routes `POST /api/devices/:id/address` (tous les canaux du module, nouveau `ShellyClient`, relevé immédiat),
  `/api/alarms/:id/address` (`AlarmManager.moveAddress()` : session remise à zéro), `/api/access/terminals/:id/address {address}`
  (`AccessManager.moveAddress()`, `DigestClient.setAddress()` : file d'envoi, curseur des passages et pause après refus gardés ;
  sans `address` : `adoptAddress()` ZKTeco). Journal `admin` (privé) `ancienne → nouvelle`, avec l'auteur. Interface : `public/admin/recherche.js` (`DSC`,
  `dscOpen(k)` appelé à l'ouverture de `#m-add`, `#m-alarm` (admin.js) et `#m-acc-term` (`accOpenTerm`), `dscPick()` remplit
  `host` et la marque, puis met le curseur sur le champ utile), chargé avant `access.js` ; section `.scan` insérée sous
  l'introduction de la fenêtre, *Autres réseaux* repliés (`details.scan-more`) ; `data-nofocus` : champ ignoré par le focus
  d'`openModal()`.
- `lib/video.js` — `VideoBridge` : lance **go2rtc** (programme externe `bin/go2rtc`, MIT, v1.10.0 testée ; seule dépendance
  hors Node, facultative), écrit `data/go2rtc.json` (0600 : mots de passe des caméras), le relance s'il s'arrête, relaie le
  WebSocket du lecteur (`proxyWebSocket`) et lit au passage les erreurs de go2rtc (`watchErrors`).
- `public/live.js` — élément `<yax-video>` (hérite de `VideoRTC`, le lecteur de go2rtc servi sous `/go2rtc/video-rtc.js`) :
  WebRTC puis MSE, aucun serveur STUN, textes en français, événement `yax-live` (état, mode) pour l'étiquette « EN DIRECT ».
- `tools/mock-camera.js` — simulateur de caméra (modes `onvif`, `digest`, `rtsp` ; horloge décalée de 2 h ; IP interne
  fictive ; compte les essais de mot de passe refusés ; RTSP complet avec vidéo en TCP entrelacé ; répond à WS-Discovery
  pour les sondes venant du PC lui-même ; mode `rtsp` = Hikvision sans ONVIF ; défi RTSP valable sur sa seule connexion ;
  `MOCK_HOST`, `MOCK_IP`).
- `tools/mire-video.js` — scène de test et encodeur H.264 minimal (I_PCM + P_Skip, sans compression) pour le simulateur.
- `tools/logo.js` — produit toutes les tailles du logo depuis l'icône carrée (`sips` pour la lecture, réduction, coins
  transparents, PNG et ICO en Node) : `public/img/mark-{40,80,120}.png` (emblème du menu, 40 px), `logo-{160,320,480}.png`
  (page de connexion, 160 px), `favicon-32.png`, `apple-touch-icon.png` (180 px plein cadre), `public/favicon.ico`.
- `lib/notifications.js` — `Notifier` : relit `alerts(false)` toutes les 5 s (`tick`, `kick()` sur une alarme) et compare
  avec l'état précédent. Clé d'alerte `deviceId|titre` (chiffres → `#`, `alertKey()`). Délais : alarme ou accès `critical` 0 s,
  « injoignable » 2 min, « hors horaires » 5 min, autres alarme/accès 15 s, reste 1 min. « Rétabli » après 1 min d'absence ;
  pas de renvoi pendant 30 min sauf `urgentSecurity()`. Un message groupé par destinataire (`compose()`), filtre par niveau
  et `modules` (`moduleOf()` dans `server.js`). File par destinataire, nouvel essai 30 s doublé jusqu'à 15 min, pendant
  1 h, 30 messages au plus. État envoyé gardé dans `data/notifications.json` (pas de renvoi après redémarrage).
  Telegram par `fetch` (`getMe`, `getUpdates` pour lister les conversations, `sendMessage` HTML, migration en supergroupe
  suivie) ; `YAX_TELEGRAM_API` = autre adresse de l'API, **tests seulement**. SMTP sans dépendance (`sendMail` : STARTTLS,
  SSL/TLS 465 ou aucun ; AUTH PLAIN/LOGIN ; refuse d'envoyer un mot de passe sans TLS ; certificat vérifié, les tests passent
  par `NODE_EXTRA_CA_CERTS`). `mailReady` (messagerie réglée) et `sendDirect(to, subject, text)` (message hors file, pour le
  code de réinitialisation du mot de passe). `scrub()` retire les IP ; alertes lues avec `names: false`. Journal : `site` pour les réglages,
  `admin` pour un échec d'envoi et son retour. Page `#page-notifications` et fenêtre `#m-notif` (`NTF`, `loadNotif`,
  `openNotif`, `onNotifClick` dans `admin/admin.js`).
- `lib/scenarios.js` — `ScenarioEngine` : `config.scenarios = [{ id, name, enabled, when: { kind, alarm, subsystem, mode, terminals,
  minutes }, offHoursOnly, then: { switch, types, devices, cameras } }]`. Déclencheurs reçus de `AlarmManager` (`onChange` :
  `armed|disarmed|intrusion`, après mise à jour de l'état, jamais au premier relevé) et de `AccessManager` (`onEvent` dans
  `addEvent` : porte forcée, passages ; événements de plus de 30 min ignorés) ; `tick()` toutes les 15 s pour `offhours-on`
  (compteur par équipement) et `last-passage` (heure de réception, déclenché si le passage + N min tombe hors horaires).
  Actions : `switchDevice()` de `server.js` (pose `pendingBy.label` : le journal dit « scénario « X » » au lieu de
  « back-office ») ; images par `cameraSnapshot()` puis `Notifier.sendImages()` (Telegram `sendPhoto` / `sendMediaGroup` en
  multipart, e-mail `multipart/mixed`). Anti-rebond 1 min par scénario, un seul nouvel essai 1 min après pour un équipement
  en échec, jamais de module sans relais. `describe()` donne la phrase affichée. Dernière exécution dans `data/scenarios.json`.
  Journal : `scenario` (exécution, publique), `error` (échec partiel), `site` (réglages, privé). Page `#page-scenarios`,
  fenêtre `#m-scen`, script `public/admin/scenarios.js` (`SCN`, `loadScn`, `openScn`, `paintScn`, `onScnClick`, modèles
  `SCN_PRESETS`), chargé avant `admin.js`.
- `lib/economies.js` — `Economies` : énergie évitée par les coupures de la plateforme et bilan mensuel. `pollDevice()` appelle
  `onCut(dev, { origin, label, prev, ts })` quand un relais passe à « éteint » et `onOn()` quand il se rallume. `origin` vient de
  `dev.pendingBy.origin` (`scenario` dans `switchDevice()`, `auto-off` dans l'arrêt programmé, `remote` pour la route `switch`)
  ou de `dev.timerByPlatform` (minuterie posée par la route `timer`, source `timer`) ; toute autre source → `null`, non comptée.
  `remote` n'est compté que hors horaires. Puissance de référence `refPower()` (tranches terminées des 30 min précédentes à
  partir de la première ≥ seuil, sinon `prev.apower` ; sous le seuil : rien). `tick()` toutes les 15 s : `step()` ajoute
  puissance × durée si l'équipement est joignable, éteint et hors horaires (écart > 2 min = trou, non compté) ; fin au
  rallumage (`on`), à la reprise des horaires (`hours`), 12 h après la coupure (`cap`), équipement retiré (`removed`).
  `closeDays()` résume chaque jour écoulé (wh, offWh, onMin, n par équipement) car `store` ne garde que 30 jours.
  `data/economies.json` : `cuts`, `days`, `meta` (noms des équipements retirés), `report` (`lastAuto`, `last`), 400 jours.
  `month(ym)` (totaux, mois précédent, par règle, par équipement, par jour, coupures), `summary()` (tuile, chiffres seuls),
  `workbook(ym)` (Bilan, Équipements, Par jour, Coupures, Courant si `powerReport`, Méthode), `reportMessage(ym)` (texte, HTML Telegram, classeur),
  `autoReport()` (1er du mois à 8 h ou au démarrage suivant, une seule fois par mois même sans destinataire) →
  `Notifier.sendReport()` (destinataires `report: true` : Telegram `sendMessage` puis `sendDocument`, e-mail avec pièce jointe ;
  un nouvel essai 10 min plus tard). Carte `#sav-card` de `#page-reports`, script `public/admin/economies.js` (`SAV`, `loadSav`,
  `loadSavSummary`, `onSavClick`), chargé avant `admin.js` ; `#k-save` (bandeau du tableau de bord) et `loadSavings()` dans `app.js`.
- `lib/courant.js` — `PowerMonitor` : `pollDevice()` appelle `onSample(dev, s)` après `store.addSample`. Heure de démarrage =
  `s.ts − uptime` ; postérieure au relevé précédent (`state.devices[id].lastSeen`) → module redémarré, mis dans `pending` ;
  `group()` après 60 s sans nouveau démarrage regroupe à 3 min près ; `record()` compte par module physique (`host()`, un 2PM
  compte une fois) : tous → `cut`/`site`, plusieurs → `cut`/`partial`, un seul → `reboot` ; début inconnu si `lastSeen <
  startedAt` (passerelle arrêtée aussi). `trackDark()` : tous les modules vus depuis 24 h injoignables (deux adresses au
  moins) → `dark` (`internet` vrai si tous sont raccordés par Internet : `darkWhy()` dit « coupure de courant ou d'Internet
  sur le site » au lieu de « panne du Wi-Fi », aussi `darkWhy` de `publicView()`) ; `alerts()` de `server.js` remplace alors les alertes « injoignable » de ces équipements (`darkIds()`) par
  une seule alerte `quiet` (le `Notifier` n'envoie pas de « Rétabli » pour une alerte `quiet`) ; retour sans redémarrage →
  `network` (`closeNetwork()`, 2 min après). Messages par `Notifier.notifyEvent({ title, text, level, module })` (≥ 2 min).
  Tension : 3 relevés hors seuil (`config.power.lowV|highV`, défaut 207/253) ouvrent un épisode par sorte pour le site,
  3 relevés revenus avec 3 V de marge le ferment ; journal `power` (`deviceId: 'courant'`, `moduleOf` → `energie`).
  Redémarrage échelonné : `cfg.restartAfterCut` posé par `setRestartAfterCut()` de `server.js` (`Switch.GetConfig` puis
  `Switch.SetConfig { initial_state: 'off' }`, ancien réglage dans `cfg.initialStateBefore`, rétabli à la désactivation et
  au retrait) ; `planRestarts()` (marchait avant, pas rallumé seul, courant revenu le jour même) → file `queue`, `due` =
  démarrage + `restartDelaySec` (180) puis + `restartStepSec` (30) ; `restartOne()` : hors horaires → laissé éteint,
  injoignable → essai toutes les 15 s pendant 10 min, échec → un seul nouvel essai ; commande par `switchDevice(dev, true,
  label, 'restart')`. `data/courant.json` (persisté toutes les 30 s, 400 jours). `report(from, to)` alimente la section et la
  feuille *Courant* du bilan (`powerReport` d'`Economies`). Interface partagée `public/courant.js` (`PW`, `renderPower`,
  `loadPower`, `pwEvent`) : `#dash-pw`/`#dash-power` (tableau de bord), `#pw-full` (Domotique et énergie, les deux
  interfaces), `#pw-restart` (back-office). Simulateur : `/sim/power?off=N[&net=1]`, `/sim/voltage?v=X`, `Switch.GetConfig|SetConfig`.
- `lib/capteurs.js` — `SensorManager` : capteurs Bluetooth relayés par les modules (composants BTHome : `bthomedevice:2xx`, capteur,
  pile, signal ; `bthomesensor:2xx`, une mesure, `obj_id` 1 pile, 2/69 température, 3/46 humidité, 5 luminosité, 33 mouvement,
  58 bouton ignoré). `readComponents(client)` : `Shelly.GetComponents { dynamic_only, include: ['config','status'], offset }`
  page après page (9 par page, `total`) ; `groupByAddr()` regroupe par adresse Bluetooth ; `cleanName()` décode les « \u00e9 »
  des noms donnés par le module. `config.sensors = [{ id, name, addr, host, kind: climate|motion|other, building, room, tempMin,
  tempMax, addedAt }]`. `tick()` après chaque `pollAll()` de `server.js` (modules regroupés par adresse : `sensorModules()`, un module
  injoignable n'est pas interrogé) ; `update()` : réception = changement de `last_updated_ts` du capteur (heure du module si elle est
  vraisemblable), mouvement daté au changement vu par la passerelle (jamais au premier relevé), état de température avec 0,5 °C
  d'écart pour revenir ; un capteur ajouté avant que le module crée ses mesures (`kind: other`) prend sa sorte au premier relevé qui
  en a (vu le 9 déc. : juste après l'association, le module n'a que `bthomedevice`, sans mesure ni réception). `view()` (`state` : `ok`, `silent`, `missing`, `module`, `removed`, `error`, `wait`), `frontList()` (sans `addr`,
  `host`, `module`, `rssi`, `error`), `alerts()` (ajoutées à `alerts()` de `server.js` ; `moduleOf` → `energie`), `discover()`, `add()`
  (relu sur le module, 409 en double), `settings()`, `remove()` ; journal `added`, `settings`, `removed`. Historique en tranches de 5 min
  `data/capteurs/<id>.jsonl` `{ ts, t, h, lx, mv }` (mv = minutes de mouvement), 30 jours, échantillon seulement si la dernière
  mesure date de moins de 30 min. Simulateur : profil `lampe` (ou `MOCK_BLU=1`), `/sim/blu`. Interface : textes communs dans
  `common.js` (`senWhen`, `senValues`, `senMotion`, `senIssue`, `senPill`, `senLim`, icônes `thermo` et `motion`) ; back-office
  `public/admin/capteurs.js` (`SEN`, `senRefresh` appelé par `refresh()`, `onSenClick` dans la chaîne d'`onClick`, fenêtres `#m-sensor` et
  `#m-senedit`), chargé avant `admin.js` ; supervision `app.js` (`places()` = équipements et capteurs pour les lieux, `senRow`,
  `updateSenRows`, `.bld[data-sids]`, `buildSenDetail`, `updateSenDetail`, `drawSenChart`, `#sen-sec`). Les lignes `.sen-row` restent sous
  les équipements (`sortRows()` insère avant `.sen-rows`) et un bâtiment ne se replie pas si un capteur demande attention.
- `lib/sites-locaux.js` — `LocalSites` : sites de cette passerelle. Le premier (`MAIN = 'principal'`) est la passerelle elle-même
  (`config.siteName`, `calendar`, `tariffPerKwh`) ; les autres dans `config.localSites = [{ id, name, calendar, occupancy,
  tariffPerKwh, addedAt }]` ; chaque appareil porte `site` (absent ou inconnu → premier site, `of(cfg)`). `calendar(id)` (un
  `Calendar` par site, en cache), `tariff(id)`, `check(id)` (400 « Site inconnu »), `publicView()`, `add({ name, hours:
  same|always, tariffPerKwh })`, `rename`, `setTariff`, `remove(id, used)` (409 si utilisé ou premier site). Dans `server.js` :
  `isOffHours(ts, site)`, `cfgOfId()`, `siteOfId()`, `setSite()`, `siteItems()`, `applySiteSettings()` (`b.site` : nom,
  semaine, tarif vont à ce site), `energyToday(now, site)` et caches par site ; `Economies` (`month(ym, now, site)`,
  `combine()` → `sites`, feuilles par site), `PowerMonitor` (`dark`, `openVolts` par site, `publicView(now, site)`),
  `PlanningEngine` (`calendarOf`), `ScenarioEngine` (hors horaires par centrale ou terminal). Interface : back-office
  `public/admin/sites-locaux.js` (`LS`, `lsSites`, `lsCal`, `lsQ` (`?site=` du site réglé), `lsSetCal`, `lsBody`, `lsLoad`,
  `lsRender`, `lsPick`, `lsPrepare` appelé par `openModal()`, `onLsClick`), chargé avant `plannings.js` ; supervision `app.js`
  (`siteList`, `curSite`, `onSite`, `siteCal`, `siteTariff`, `siteQ`, `S.all` = tous les sites et `S.devices`… = site affiché,
  `sitePillMulti()`, `siteChanged()`, `S.otherIds` pour le fil), `PW.site` de `courant.js`.
- `lib/calendrier.js` — `Calendar` : `config.calendar = { week: [7 listes de plages], holidays: [{ date, name, estimated }],
  periods: [{ id, name, from, to, week, estimated }] }` (index 0 = dimanche, 3 plages au plus, fin `24:00` permise).
  L'ancienne forme `config.occupancy` est convertie au démarrage (`fromOccupancy`) puis tenue à jour comme résumé
  (`toOccupancy`, pour les anciens clients et `lib/mesures.js`). `day(ts)` (jour férié → fermé ; période : la plus
  récemment commencée l'emporte ; cache par jour), `isOffHours`, `today()` (bandeau), `publicView()`, `setWeek`,
  `addHoliday` (remplace la même date), `removeHoliday` (404), `addSenegal(year)` / `missingSenegal` / `suggest(year)`,
  `savePeriod`, `removePeriod`, `prune()` (400 jours). Jours fériés du Sénégal : fixes, mobiles d'après Pâques (Meeus),
  fêtes musulmanes par `Intl.DateTimeFormat('en-u-ca-islamic-civil')` (dates observées à ±1 jour, `estimated: true`) ;
  deux fêtes le même jour → une entrée « A et B » (`mergeSameDay`) ; une fête déjà saisie (par son nom, même à une autre
  date) ou une date prise ne sont jamais ajoutées. Ramadan : 1er ramadan → veille de la Korité.
- `lib/plannings.js` — `PlanningEngine` : `cfg.planning = { mode: 'site', offAfter, on, onBefore }` (arrêt à chaque
  fermeture + N min, allumage N min avant l'ouverture ; plages plus proches que les deux délais fusionnées) ou
  `{ mode: 'custom', week, on, holidays: 'closed'|'normal' }` (plage de nuit permise, la dernière du jour) ; `cfg.autoOffAt`
  (arrêt quotidien) en plus. `tick()` toutes les 30 s : actions dues dans le délai de rattrapage (`GRACE` : allumage 10 min,
  arrêt 60 min, arrêt quotidien 5 min), seule la dernière en retard compte, rien si déjà dans l'état voulu, module
  injoignable → nouvel essai au passage suivant ; `run()` marque l'action faite **avant** la commande (une seule fois, même en
  échec) puis `switchDevice(dev, on, label, on ? 'planning' : 'auto-off')` ; journal `auto-on`/`auto-off` ou `error`.
  `skipPast(cfg)` à l'enregistrement d'un planning (pas de rattrapage). `next(cfg)` → `nextAction` de `publicDevice` ;
  `ownHours(cfg, ts)` → `deviceOffHours`. `data/plannings.json` (`done`, 3 jours).
- Interface : `public/common.js` (`calDay`, `calOff`, `calDescribe`, `calTodayText`, `calWhen`, `calDate`, icônes `cal`, `x`) ;
  supervision `app.js` (`isOffHours` par le calendrier, bandeau du jour férié ou de la période, légende `#occ`, prochaine
  action dans `cardNote`, `/config` relu toutes les 5 min) ; back-office `public/admin/plannings.js` (préfixes `PLN`, `wk`,
  `cal`, `pln` : éditeur de semaine `.wk` réutilisé trois fois — `#set-week`, `#per-week`, `#plan-week` avec
  `data-overnight="1"` —, carte `#cal-card`, fenêtres `#m-period` et `#m-plan` avec aperçu `/plannings/preview`,
  `planLine(d)` sur la fiche), chargé avant `admin.js` ; ses clics de l'éditeur sont traités par un écouteur synchrone (pas
  dans la chaîne asynchrone d'`onClick`, la ligne serait déjà redessinée).
- `lib/arrets-module.js` — arrêts copiés dans le module (lot 4). `cfg.copyOffs` (case de la fenêtre *Planning*, route
  `POST /api/devices/:id/planning {planning, copyOffs}`), `cfg.moduleJobs = [{ id, timespec, calls }]` (plannings écrits par
  la passerelle, seuls touchés), `cfg.moduleJobsRev` (`sys.schedule_rev` après la dernière écriture). `wantedJobs(actions,
  { offsetSec, switchId })` : arrêts de `PlanningEngine.actions()` sur 7 jours glissants, + `AFTER_MS` (1 min), heure du
  module (`sys.utc_offset`, ou déduit de `sys.time` et `sys.unixtime` par `moduleClock()` de `server.js`, posé en
  `dev.sys` à chaque relevé), regroupés en `0 M H * * jours` avec un appel `Switch.Set {id, on: false}`. `ModuleOffs` :
  `tick()` toutes les 60 s, `due(host)` (voulu ≠ écrit, ou révision du module changée), `sync(host)` par module (canaux
  d'un 2PM ensemble) : `Schedule.List`, réemploi des siens (mise à jour d'un planning changé ailleurs, recréation d'un
  effacé), retraits puis mises à jour puis créations, refus sans écriture au-delà de 20 (`full`), erreur → nouvel essai
  10 min plus tard et une ligne au journal par message ; `kick(dev, by)` (route : copie faite avant la réponse, 6 s au
  plus), `clear(dev)` (retrait de l'équipement, renvoie le nombre resté), `view(dev)` → `offsCopy` de `publicDevice` (retiré
  par `frontDevice`). `allowedJob()` : seul planning permis sur une liaison par Internet (`allowed()` de `lib/liens.js` :
  `Schedule.List|Create|Update|Delete`, jamais `DeleteAll`). Journal `settings` (« arrêts copiés dans le module » avec
  l'auteur et les heures, « arrêts retirés du module », « arrêts du module recopiés ») et `error`. Interface :
  `copyState(d)` et `planLine(d)` de `public/admin/plannings.js`, bloc `#plan-copy` de `#m-plan`.
- `lib/auth.js` — `AuthManager` : comptes du back-office (`data/comptes.json` = `{ accounts, settings }`, scrypt N=32768, sel
  par compte), sessions en mémoire (cookie `yax_session` en HTTP, `__Host-yax_session` Secure en HTTPS, HttpOnly
  SameSite=Strict, liée à l'IP, sauf `roaming` = `HOSTED` : session ou ticket ouvert en HTTPS accepté en HTTPS depuis une
  autre adresse (`follows()`), noté au journal par `noteMove()` ; 30 min d'inactivité, 12 h au plus), blocages (5 erreurs par poste, 10 par identifiant → 5 min,
  423 ; un code de double authentification faux compte comme un mot de passe faux), premier compte (administrateur) par
  `setup(body, ip, allowed, where)` : `allowed` vient de `firstRunAccess(ip)` de `server.js` (`local` sans code, `code` pour
  un poste du réseau local, `null` sinon). Rôles `ROLES` (`admin` 3, `manager` 2, `operator` 1) et capacités `CAPS`
  (`operate`, `manage`, `admin`) : `can(sess, cap)`, `capError(cap)`, `setRole()` (pas le sien, jamais le dernier
  administrateur, ferme les sessions) ; comptes sans rôle migrés en `admin` au démarrage. Branchements posés par `server.js` :
  `mailReady()`, `siteName()`, `siteIds()`. **Adresse e-mail** : `email` (unique, 409), `setEmail`, `setOwnEmail` (mot de
  passe actuel). **Mot de passe oublié** : `forgot(login, ip, where)` (409 sans messagerie ; 5 demandes par poste et par heure
  → 429 ; 3 codes par compte et par heure, le dernier remplace les autres ; compte inconnu ou sans adresse → `null`, même
  réponse) → `{ email, username, code }` envoyé par `sendResetCode()` de `server.js` sans attendre ; `resetWithCode()` (30 min,
  5 essais, une fois, ferme les sessions). **Double authentification** : `a.totp = { secret, since, lastStep, backup: [empreintes] }` ;
  `login` renvoie `{ need2fa, ticket }` (ticket 5 min lié au poste, compteurs d'erreurs gardés) puis `login2({ ticket, code })` ;
  `checkSecond()` (code TOTP plus récent que `lastStep`, ou code de secours retiré de la liste) ; `startEnroll`, `enableTotp`
  (→ 10 codes, ferme ses autres sessions), `disableTotp`, `renewBackupCodes`, `resetTotp` (administrateur, autre compte) ;
  `settings.require2faAdmins` (`setPolicy`, exige de l'avoir soi-même) : un administrateur sans elle a une session
  `mustEnroll` que `session(req, ip)` ignore (seules les routes d'authentification la lisent avec `{ pending: true }`).
  **Accès support** : compte `support` (`SUPPORT_USER`, « Support fournisseur »), `openSupport({ days, role })` (1 à 7 jours,
  mot de passe de 16 signes rendu une fois), `closeSupport()`, retiré par `sweep()` à l'échéance ; jamais compté parmi les
  administrateurs ; `server.js` lui refuse tout non-GET sur `accounts`, `policy`, `support` ; il ne change ni son mot de passe
  ni son adresse. `publicAccount()` ajoute `email`, `totp`, `totpSince`, `backupLeft`, `support`, `expiresAt` (jamais la clé
  ni les empreintes des codes).
- `lib/codes.js` — codes à recopier : alphabet sans caractère ambigu (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`), `randomCode(n)`
  (`crypto.randomInt`), `formatCode` (groupes de 5 pour 10 signes, sinon de 4), `normCode` (majuscules, tirets et espaces
  retirés), `hashCode` (SHA-256), `matchHash` (comparaison à temps constant).
- `lib/totp.js` — RFC 6238 sans dépendance : `base32`/`unbase32`, `hotp`, `verify(secret, code, { now, lastStep, window: 1 })`
  (renvoie la période acceptée, refuse une période déjà utilisée), `newSecret()` (160 bits), `otpauthUri()` (émetteur
  « Yaxaanaal »), `groupSecret()`. Vecteurs de la RFC dans `tests/unite/comptes-securite.mjs`.
- `lib/qr.js` — QR code sans dépendance : `encode(text)` (mode octets, niveau M, Reed-Solomon, 8 masques avec pénalités) et
  `toSvg(text, { title })` (`fill="currentColor"`, fond transparent : la page pose `.tfa-qr`, foncé sur blanc dans les deux
  thèmes ; `.tfa-qr svg { stroke: none }` annule le trait de la règle générale des svg, qui noircit tout). Matrice vérifiée
  au lecteur de macOS (CoreImage), signature dans l'essai unitaire.
- `lib/mise-en-service.js` — `SetupCode` : code de 12 signes dans `data/mise-en-service.json` (0600, relu à chaque contrôle,
  exclu de la sauvegarde), créé au démarrage sans compte (`ensure()`) et écrit dans le journal de démarrage, effacé dès qu'un
  compte existe (`clear()`) ; `check(input, ip, where)` : 400 vide, 403 faux (essais restants), 423 après 5 erreurs par poste
  (5 min) ou 20 en 15 min en tout (15 min, journal). `tools/mise-en-service.js afficher|nouveau` (respecte `YAX_CONFIG`).
- `lib/fichiers.js` — `writeAtomic(file, data, { mode })` (fichier `.tmp` à côté, `fsync`, droits, `rename`, `fsync` du
  dossier ; suit un lien symbolique), `readJsonLines(file)` (ignore une ligne coupée par une coupure de courant). Utilisé
  pour `config.json` (`saveConfig()`, 0600) et tous les fichiers d'état de `lib/` ; seul `sauvegarde.js` garde un
  `writeFileSync` (essai d'écriture du dossier des sauvegardes).
- `lib/tls.js` — `TlsManager` : X.509 v3 écrit en DER à la main, signé par `crypto.sign` (ECDSA P-256) ; `data/tls/` :
  `ca.key`/`ca.crt` (autorité, 10 ans), `server.key`/`server.crt` (397 jours, SAN = localhost, nom du PC et `.local` sauf
  si c'est une IP, IPv4 du réseau local, 127.0.0.1, ::1), `server.json` (noms et adresses du dernier certificat) ;
  `custom.crt`/`custom.key` prioritaires s'ils sont valides. `ensure()` refait le certificat si les adresses changent, à
  30 jours de la fin ou si l'autorité change ; `refresh()` toutes les 10 min ; `onChange` → `setSecureContext`.
  `extra` (option du constructeur, `config.https.addresses` dans `server.js`) : adresses IP et noms ajoutés au certificat
  (adresse publique d'un serveur loué) ; `publicView()` propose les adresses IPv4 et les noms à point, sans `:443`.
- `lib/sauvegarde.js` — `BackupManager` et fonctions : `makeKey(phrase)` (paire X25519, clé privée scellée par scrypt
  N=2^17 + AES-256-GCM, AAD = clé publique ; `config.backup.key = { keyId, publicKey, sealed, createdAt }`), `seal()` /
  `open()` (fichier `YAXSAVE1` · longueur · en-tête JSON · contenu gzip chiffré AES-256-GCM, clé HKDF-SHA256 d'un échange
  X25519 éphémère, en-tête entier en AAD ; l'en-tête porte la clé scellée), `checkArchive()` (chemins `config.json` ou
  `data/…` seulement, jamais `..`), `summarize()` (chiffres seuls), `collect()` (exclut `go2rtc.json`, `tls/server.*`,
  `sauvegarde.json`, `restauration*.json`, `*.tmp`, `*.yaxsave`, `avant-restauration-*`, `restauration-echec-*`, liens).
  Restauration en deux temps : `restore()` → `stageRestore()` (`data/restauration-en-attente.gz`), réponse 202, `relaunch()`
  de `server.js` (sortie ; relance détachée `YAX_RELAUNCH=1` sauf sous systemd `INVOCATION_ID` ou pm2 `pm_id` ; le nouveau
  processus réessaie l'écoute 20 s), puis `applyPending()` **en tête de `server.js`, avant de lire `config.json`** →
  `applyRestore()` (données déplacées dans `avant-restauration-<date>[-n]`, port et `dataDir` gardés, retour arrière complet
  en cas d'erreur, témoin `restauration.json` lu par `afterRestart()`). `guard()` : 5 phrases fausses en 15 min → 423
  5 min. Automatique : `config.backup.auto = { enabled, frequency, hour, keep, dir }`, `tick()` toutes les 5 min (et 1 min
  après le démarrage), une tentative par créneau (`state.lastSlot`), rotation des seuls `yaxaanaal-auto-*.yaxsave`, envoi par
  `Notifier.sendBackup()` (destinataires `backup: true`). `data/sauvegarde.json` : état. Page `#page-backup`, fenêtres
  `#m-bkkey`, `#m-bkcheck`, `#m-bkrestore`, script `public/admin/sauvegarde.js` (`BK`, `loadBk`, `onBkClick`), chargé avant
  `admin.js` ; formulaire `#f-restore` de `connexion.html`.
- `lib/sites.js` — console centrale : `SiteConsole` (`data/sites.json`, 0600 : sites, empreinte du code d'invitation et du jeton,
  dernier état, totaux de 13 mois) ; `invite()` (clé `YAX1-` + base64url de `{ u: adresse, c: code 16 octets, f: empreinte SHA-256 de
  l'autorité, n: nom }`, 24 h, une fois ; `siteId` = nouvelle clé d'un site existant, l'ancien jeton vaut jusqu'au rattachement),
  `enroll()` (5 codes faux en 15 min → 423 5 min ; jeton 32 octets, seule l'empreinte est gardée), `bySiteToken()`, `report()`
  (`cleanReport()` : tout est relu, borné, IP retirées), `wait()` (attente longue 25 s, une par site), `command()` (relais
  seulement, site joignable et `report.commands`, abandon après 20 s et retrait de la file), `result()`, `requestRefresh()`
  (10 s), `tick()` (journal `offline`/`online`, `deviceId: 'sites'`), `notifyAlerts()` (alertes `remote: true`, `site`, `module`
  du site, `deviceId` `site:<id>:<équipement>` ; site injoignable après 3 min → alerte `critical`, dernières alertes gardées),
  `monthRows(ym)` (bilan). `lib/rattachement.js` — côté site : `CentralLink` (`config.central = { url, ca, siteId, token,
  consoleName, siteLabel, linkedAt, linkedBy, commands, siteUrl }`) ; `attach()` (autorité lue sans vérification, empreinte
  comparée, puis `ca` épinglé et `checkServerIdentity` neutre), `push()` chaque minute et sur changement d'alertes (`server.js`,
  10 s), `loop()` (attente longue, reprise 5 s → 60 s), `execute()` (refus sans `commands`, `switch` seulement), 401 →
  `revoke()` (plus aucun envoi, alerte `warning`), `alerts()` (console sans nouvelles depuis 10 min : `info`). Dans `server.js` :
  `siteReport()` (état envoyé, aussi ligne « ce site » de la console), `siteMonths()` (5 min), `remoteSwitch()` (`pendingBy`
  origine `remote`, libellé « console centrale », auteur « Nom · console »), routes `/api/lien/*` **avant** la redirection HTTPS et
  la session (HTTPS exigé), `remoteOnly(sess)` (compte sans `local` : 403 hors `auth`, `sites`, `config` ; supervision → `/admin/#sites` ;
  vidéo 403). `AuthManager` : `sites` par compte (`sitesOf()`, `checkSites()`, `setSites()`, `siteIds` fourni par `server.js`),
  jamais pour un administrateur (`dropSite()` au retrait d'un site). `Notifier` : `matches()` exige `r.sites` pour une alerte `remote`,
  `compose()` met le nom du site devant le titre, `forgetSite(id)` (appelé par `SiteConsole.forget` au retrait ou au détachement)
  oublie ses alertes sans « Rétabli ». `Economies` : `sitesReport(ym)` → `sitesRows()` (section « Tous les sites », feuille *Sites*). Interface :
  `public/admin/sites.js` (`ST`, `loadSites`, `renderSites`, `renderLink`, `openSite`/`renderSiteDetail`, `renderSitePick`, `openAccSites`,
  `onSiteClick`), page `#page-sites`, fenêtres `#m-site`, `#m-siteinv`, `#m-sitelink`, `#m-siteren`, `#m-acsites`, bouton `#site-pick` et
  `#site-menu` ; `html[data-scope="remote"]` pour un compte limité à d'autres sites.
- Dans `server.js` : `clientAddr()` (`local` seulement sans en-tête de relais ; sinon `relais <ip>`), `isLan()` (faux pour
  tout poste autre que le serveur quand `HOSTED`),
  `frontNeedsLogin(ip)` ; dans `handle()` : `secure`, redirection HTTPS, `frontLocked`, `can(cap)` / `refuse(cap)` sur
  chaque route ; `/certificat` ; `onRequest`/`onUpgrade` partagés par les serveurs HTTP et HTTPS (`httpsPort`, `httpsReady()`).
- `public/` — HTML/CSS/JS sans framework, Chart.js 4.4.1 embarqué dans `public/vendor/` :
  - `common.js` — outils partagés (`api`, `post`, `del`, `esc`, `nf`, `toast`, icônes, `alarmCard(a, admin)`…), chargé en
    premier par les deux interfaces ; `IS_ADMIN` vient de `<html data-app="admin|front">` ; en back-office un 401 renvoie
    vers `/connexion?expire=1` (`sessionLost()`). Relais : `CAN_CONTROL` (= `IS_ADMIN`, ou session ouverte sur la
    supervision), `relaySwitch`/`relayRow`/`relaysBox`, `camRelays(c)`, `doorHolds(t)`, `onRelay` (fenêtre `#m-relay` :
    code pour une centrale, confirmation pour une porte), attribut `data-relay="dev|alarm|cam|door"`. Sur la supervision,
    `api()` ajoute `vue=supervision` à chaque GET : le serveur renvoie la vue réduite même si une session est ouverte.
  - `index.html` + `app.js` — supervision, consultation seule (aucun ajout, réglage, export ni nom de personne) ; les
    interrupteurs des relais, *À traiter*, *Activité*, la cloche et le lien « Télécharger les mesures » n'y apparaissent qu'avec une session (`checkSession()` chaque minute, `#me-link`,
    `#front-logout`, `relayLost()` sur un 401). *À traiter* : fenêtre `#alerts-pop` (`openAlerts()`, `placePop()` sous la cloche
    sans sortir de l'écran ; fermée par Échap, la croix, un clic à côté) ; `announceAlerts()` : message pour une nouvelle alerte
    orange ou rouge. Bâtiments et pièces : `S.place = { building, room, group }` (`localStorage` `yax.place`), `matches()` (lieu +
    recherche), `renderSitePill()` (pastille `#site-pill` de l'en-tête, `select[data-place="building"]`), `renderPlaceBar()`
    (barre `[data-place-bar]` de *Domotique et énergie* : pièce et regroupement), `placeGroups()`, `placeSections()` (cartes en
    `.place-group` avec totaux `placeSum()`), `updateGroups()` ; un changement de regroupement refait les cartes et les
    courbes, un changement de lieu ne fait que filtrer. Tableau de bord (piste 4) : `buildingGroups()` (cartes `.bld`),
    `devRow()` / `devState()` (ligne `.dev-row[data-st=on|off|warn|bad]`, état avec « depuis » : `when()` donne « 18:30 »,
    « hier 18:30 » ou « le 7 déc. »), `sortRows()` (dans chaque bâtiment : hors ligne, hors horaires, en marche, éteint, puis
    l'ordre des noms `data-i` ; ne déplace que si l'ordre change, garde le focus), `renderEnergyBar()` (`#ebar`, `#ebar-l`, part hors
    horaires `offTodayWh()` = `offHoursTodayWh` du serveur, sinon calculée sur l'historique ; `fitEbarLabels()` passe les
    libellés en liste quand un chiffre serait coupé), `renderEvents()` (fil `#events` : journal du jour et passages, sans le
    détail, qui peut contenir une adresse), `renderDashAlarm()` / `accRenderDash()` (carte Sécurité), `gwDown()` / `gwUp()`
    (`#gw-down`, `html.is-stale`), `paintMenu()` (`#side-toggle`), `placeSideFoot()` (téléphone : `.side-foot` déplacé dans
    `#m-foot`). CSS propre à la supervision : toujours sous `html[data-app="front"]` (le back-office partage `style.css` et
    `.side`) ; règles du menu replié dans `@media (min-width: 861px)`.
  - `theme.js` — thème sombre (défaut) ou clair : chargé dans `<head>` de toutes les pages (avant l'affichage), `data-theme` sur
    `<html>`, `localStorage` `yax.theme`, `meta theme-color`, `window.yaxTheme`, événement `yax-theme` (les courbes de `app.js` se
    redessinent ; couleurs lues dans les variables CSS par `cv()`). Bouton `[data-theme-toggle]` et `paintThemeToggles()` dans
    `common.js` (`data-theme-label` : icône et libellé, pour le menu). Menu de la supervision : `data-menu="rail|open"` sur
    `<html>`, `localStorage` `yax.menu` (`rail` par défaut), `window.yaxMenu`, événement `yax-menu`. `sw.js` garde `theme.js`
    pour la page hors ligne (cache `yax-hors-ligne-3`).
  - `connexion.html` + `connexion.js` — connexion (`#f-login`, puis `#f-2fa` avec le ticket), activation imposée de la
    double authentification (`#f-enroll`, `#f-codes`), mot de passe oublié (`#f-forgot`, `#f-reset`), premier compte
    (`#f-setup`) et restauration (`#f-restore`) avec le champ `.setup-code` quand `me.firstRun === 'code'` (refus du code
    affiché sous le champ, `.code-err`). `submit(form, run)` : `run` renvoie `true` pour rester sur la page.
  - `admin/comptes.js` — *Mon compte* (`openMe()`, fenêtres `#m-me`, `#m-myemail`, `#m-2fa`, `#m-2fa-off`, `#m-2fa-new`,
    `#m-2fa-codes` qu'Échap et un clic à côté ne ferment pas), carte *Sécurité des comptes* (`renderSecurity()`, appelé par
    `renderAccounts()` ; `S.policy`, `S.mailReady`), accès support (`#m-support`, `#m-support-pass`), *Modifier* un compte
    (`openAccEdit()`, `#m-accedit` : adresse, rôle, sites, mot de passe, double authentification, suppression), `onCptClick`
    dans la chaîne d'`onClick` ; chargé avant `admin.js`. Le compte `support` n'est pas dans le tableau des comptes.
  - `admin/index.html`, `admin/access.js` (contrôle d'accès, préfixe `acc`), `admin/admin.js` (reste du back-office) —
    servis uniquement avec une session (sinon 302 vers `/connexion` pour le HTML, 401 pour le reste). *Domotique et énergie* :
    `devPlaces()` (bâtiment › pièce, triés), `buildDevs()` (`.dev-site` s'il y a plusieurs sites › `.dev-bld` › `.dev-rooms` › `.dev-room` avec `--n` = nombre de
    cartes, pour placer les pièces côte à côte), `devCard()`, `updateDevGroups()` (appelé par `updateDevs()` : groupes vides
    masqués, totaux). Fenêtres : `.modal` défile au-delà de la hauteur de l'écran, `.modal-a` en dernier est collée en bas
    (`--modal-pb`), `watchModal()` de `common.js` pose `.has-more`. Menu du back-office :
    les blocs communs (`#site-w`, `#to-front`, `#gw`, `#me-w`, `#side-theme`) n'existent qu'une fois ; `placeChrome()` les range
    dans la case (`.slot`, `display: contents`) qui convient (`CHROME` : menu déplié, replié, téléphone), au chargement, sur
    `yax-menu` et au passage de 860 px, pour garder identifiants et écouteurs. `paintMenu()` (`#side-toggle`), `.rail-tip`
    (info-bulle en position fixe), `openMePop()`/`closeMePop()`, `openSheet()`/`closeSheet()` (feuille `#mm`, focus gardé,
    Échap) ; liens de la feuille en `data-page-link` + `data-mm` (marqués par `go()`). CSS sous `html[data-app="admin"]`.
- `tools/mock-shelly.js` — simulateur de Shelly Gen3 (profils `lampe` / `clim` : 1PM ; `2pm` : deux relais ; `pm` : PM Mini,
  mesure seule ; mot de passe, minuterie, `?id=` par canal ; `MOCK_HOST` ; `/shelly` sans mot de passe, MAC propre à chaque
  port ; répond à mDNS `_shelly._tcp` en unicast aux seules requêtes venant du PC, adresse annoncée `MOCK_HOST`/`MOCK_IP`).
  Liaison sortante : `MOCK_LIEN=wss://…/m/<jeton>` et `MOCK_LIEN_CA=<autorité PEM ou DER>` (`NotifyFullStatus` à la
  connexion, `NotifyStatus` à chaque changement de relais, réponses RPC avec la source `WSS_out` comme un vrai module, reconnexion de 1 à 30 s,
  coupée par `/sim/power`) ; `rpc(method, q, via)` commun au HTTP et à la liaison. Outil de raccordement : `Ws.GetConfig|
  SetConfig|GetStatus` (le réglage prend effet au redémarrage : `wsCfg` écrit, `wsOn` en service ; `server: null` refusé et
  chaîne vide rendue null, comme un vrai module), `Shelly.PutUserCA`,
  `Shelly.SetAuth` (mot de passe modifiable), `Shelly.Reboot` (3 s sans réponse, puis `boot()` et `lienStart()`),
  `Mqtt.GetConfig` (`MOCK_MQTT_CA=1` : MQTT avec `user_ca.pem`), POST `/rpc`. Plannings : `Schedule.List|Create|Update|
  Delete|DeleteAll` (20 au plus, gardés au redémarrage, `sys.schedule_rev`), heure `sys.time`, `sys.unixtime` et
  `sys.utc_offset` (`MOCK_UTC_OFFSET` en secondes) ; `/sim/schedule` (liste), `/sim/schedule?fire=<id>` (exécute un
  planning comme à son heure, source `loopback` comme un vrai module ; refusé sans heure), `/sim/clock?lost=1|0` (heure perdue).
  `/sim/slow?ms=N` : `Shelly.GetStatus` (HTTP) servi N ms après la demande (4 s au plus), état lu au moment de répondre ;
  `GET /sim/slow` → `{ ms, pending }`.
  `mock-alarm.js` et `mock-access.js` (hikvision) répondent de même à SADP, `mock-access.js dahua` à DHDiscover.
- `lib/access-manager.js` — contrôle d'accès : terminaux, réconciliation base → terminaux, journal (`data/acces/journal.jsonl`,
  `accessLogDays`, 90 j), alertes, import, export Excel ; vues réduites pour la supervision (`frontTerminal`, `frontEvent`).
- `lib/access/vault.js` (base des personnes, chiffrement), `lib/access/http.js` (Digest, un seul essai puis pause),
  `lib/access/hikvision.js` (ISAPI), `lib/access/dahua.js` (CGI), `lib/access/zkteco.js` (`ZkHub` : serveur PUSH/ADMS sur
  `/iclock/*` du port de la passerelle, file de commandes `C:id:…` ; `ZkAccess`).
- `tools/mock-access.js` — terminaux simulés `hikvision` | `dahua` | `zkteco` (page `/simulateur` : passages, porte forcée,
  fin d'enrôlement ZKTeco ; verrouillage du compte après 5 mots de passe refusés ; `MOCK_HOST`).
- `config.json` — site, calendrier (`calendar`, et son résumé `occupancy`), tarif, appareils, caméras, centrales, terminaux d'accès, envoi des alertes
  (`notifications`) : contient les mots de passe des appareils, le **jeton du bot Telegram** et le **mot de passe SMTP** : ne
  pas publier. `data/acces/` (base des personnes, biométrie chiffrée, `cle.bin`) et `data/comptes.json` sont tout
  aussi sensibles. Hors du dépôt git (`.gitignore`) ; `config.exemple.json` = modèle sans secret, sans équipement.
- `tests/` — `lancer.mjs` (étapes `syntaxe` : `node --check` de tous les `.js`/`.mjs` hors `public/vendor`, `bash -n`, JSON ;
  `unite` : `tests/unite/*.mjs` sans réseau ; `api` : banc neuf par `banc.mjs` dans `BANC_DOSSIER` ou un dossier temporaire,
  `tests/api/*.mjs` avec `BANC_URL`, banc arrêté à la fin). `tests/api/outils.mjs` : `login(role)` (comptes lus dans
  `COMPTES` de `banc.mjs`), `call`, `check(nom, cond, détail)`, `sansSecret`, `sansIp`, `fin()` ; `base.mjs` (modèle : rôles,
  supervision, origine, extérieur, journal) ; `capteurs.mjs` (25 essais) ; `roles-https.mjs` (129 : rôles, HTTPS sur le port
  du banc, `/certificat`, extérieur par `X-Forwarded-For`, HTTPS obligatoire, connexion exigée, application installable) ;
  `sites-locaux.mjs` (59 : sites de la passerelle, rôles, chiffres et réglages par site, champ `site`, journal, retrait) ;
  `sites.mjs` (76 : console = banc, site = seconde passerelle lancée par l'essai sur les ports du banc + 1, clé, jeton,
  commandes, sites permis, redémarrage, détachement, retrait) ; `comptes-securite.mjs` (112 : passerelle neuve lancée par
  l'essai sur les ports du banc + 2 et vue d'un poste du réseau local par l'adresse IP du PC, code de mise en service,
  écritures en 0600, adresses e-mail, mot de passe oublié avec un faux serveur d'envoi et un compte d'essai au nom tiré au
  hasard, double authentification, réglage « exigée des administrateurs », accès support, refus communs) ;
  `sauvegarde.mjs` (107 : droits sur le banc sans rien y écrire ; passerelle en service lancée par `banc.mjs` sur les ports du
  banc + 3 : phrase jamais gardée ni renvoyée, téléchargement, contenu et exclusions, automatiques avec rotation et envoi à un
  faux Telegram (`YAX_TELEGRAM_API`) et un faux serveur d'envoi, restauration par l'administrateur et relance par elle-même
  (PID relancé retrouvé par `pgrep` + `ps eww`, inscrit dans `pids.json` pour que `banc.mjs arreter` l'arrête), 5 phrases
  fausses → 423 ; « PC neuf » sans compte sur les ports + 4, `YAX_SUPERVISED=1`, relancé par l'essai à travers un lanceur
  intermédiaire (un enfant direct resterait zombie pendant `banc.mjs arreter`), autorité du banc posée dans ses données :
  premier démarrage permis depuis le PC seul, relais renvoyé vers HTTPS (307) puis refusé en HTTPS (401), port et autorité
  gardés, deux restaurations dans la même minute → deux copies `avant-restauration-*`). Ces quatre-là se
  relancent eux-mêmes avec `NODE_EXTRA_CA_CERTS=<banc>/data/tls/ca.crt` (dossier : `BANC_DOSSIER`, sinon déduit par
  `GET /api/backup`). Postes extérieurs tirés au hasard dans 198.18/15 : un second passage sur le même banc n'hérite d'aucun
  blocage. Chaque essai d'API remet le banc en l'état. `tests/unite/comptes-securite.mjs` (52, sans réseau) ;
  `tests/unite/sites.mjs` (34, sans réseau : clé, `cleanReport`, injoignable, commandes, 5 clés fausses → 423, refus côté site ;
  `forgetSite` par la vraie chaîne `SiteConsole` → `Notifier` pour un site retiré et un site détaché, avec un témoin
  « Rétabli » ; scrub commun avec l'envoi des alertes).
  Gardiens de corrections passées vérifiés en retirant la correction sur une copie du projet (11 déc. 2026) : `forget` de
  `remove()` et de `detachBySite()`, corps de `forgetSite`, ancien scrub de la console, `freeName()` de la copie d'avant
  restauration, règle des relais de `clientAddr()`.
  `tests/unite/websocket.mjs` (16), `tests/unite/liens.mjs` (32), `tests/api/liens.mjs` (44 : simulateurs raccordés au port
  HTTPS du banc avec l'autorité téléchargée, rôles, origine, jeton absent des réponses, supervision, journal avec l'auteur,
  port HTTP refusé, autre module, coupure, nouvelle adresse, module à deux relais, retrait). Gardien vérifié en retirant la
  correction : jeton valide accepté depuis une adresse bloquée (`accept()` de `lib/liens.js`).
  `tests/unite/arrets-module.mjs` (47 : plannings voulus d'après le calendrier, heure du module, jour férié, plage de nuit,
  arrêt quotidien, deux relais, faux module avec la programmation d'une autre application, place limitée, changements faits
  ailleurs, échec au milieu, liste fermée) ; `tests/api/arrets-module.mjs` (32 : rôles, copie avant la réponse, heures
  attendues d'après l'aperçu, supervision, arrêt fait par le module (source `loopback`, pas d'auteur), heure perdue,
  effacé ailleurs puis recopié, case décochée, plus de place, module par Internet à UTC+1, retrait, module injoignable
  au retrait). `tests/api/releves-simultanes.mjs` (12 : simulateur lent, commande passée pendant le relevé régulier, une
  seule ligne au journal avec l'auteur ; 4 échecs sans la correction de `pollDevice()`, vérifié le 11 déc. 2026).
  `tests/unite/serveur-en-ligne.mjs` (64 : fonctions de `installer-serveur.sh`, adresses en plus du certificat,
  `localRanges()` sans adresse publique ; 2 échecs sans ce dernier filtre) ; `tests/api/serveur-en-ligne.mjs` (43 :
  passerelle `hosted` lancée sur les ports du banc + 5, simulateurs 8296 et 8297 raccordés par Internet ; sans la règle
  « seul le serveur est local », un voisin du réseau privé crée le premier compte avec le code : vérifié le 11 déc. 2026).
  `tests/unite/raccordement.mjs` (46 : fausse plateforme HTTPS et faux module, code, vérifications avant écriture, ordre
  des écritures, réglage gardé sans secret, adresses du réseau local, rétablissement sans `server: null` et retrait du mot
  de passe ajouté) ; `tests/api/raccordement.mjs` (46 : code rendu par
  le banc, page de l'outil lancé avec `--essai` et `YAX_RACCORDEMENT_FICHIER`, simulateurs 8291 à 8293 raccordés de bout en
  bout, refus sans écriture, nouvelle adresse, autre serveur, rétablissement).
- `.github/workflows/essais.yml` — CI : `node tests/lancer.mjs` sur `main`, `production` et les demandes de fusion, Node 24
  et 26, journaux du banc gardés 7 jours en cas d'échec.
- `deploiement/` — passerelle Linux : `yaxaanaal.service` (compte `yaxaanaal`, `YAX_CONFIG=/var/lib/yaxaanaal/config.json`,
  code dans `/opt/yaxaanaal`, `Restart=always`, `ProtectSystem=full`, `ProtectHome`), `yaxaanaal-maj.service` +
  `.timer` (5 min), `sudoers-yaxaanaal` (seulement `systemctl restart yaxaanaal.service`), `mettre-a-jour.sh` (bash 3.2
  compatible pour l'essayer sur le Mac ; `main()` lu en entier avant de s'exécuter, le script pouvant se mettre à jour
  lui-même ; serveur = `server.js`, `lib/`, `package.json` ; état dans `.git/` : `yax-attente`, `yax-refusee`,
  `yax-maj.lock` ; `YAX_RELANCE`, `YAX_SANTE`, `YAX_HEURE` pour les essais). Les deux services ont `TZ=Africa/Dakar` ;
  `yaxaanaal.service` a `AmbientCapabilities=CAP_NET_BIND_SERVICE` (ports 80 et 443). `installer-serveur.sh` (lot 5,
  serveur en ligne, lancé en root par l'utilisateur ; `YAX_INSTALL_FONCTIONS=1` : fonctions seules, pour les essais) :
  `lire_arguments` (`--depot git@github.com:…`, `--adresse` IPv4 publique, `--branche`), `verifier_machine` (Debian ou
  Ubuntu, x64 ou arm64), `installer_paquets`, `installer_node` (Node.js 20 ou plus gardé, sinon `latest-v24.x` de
  nodejs.org, SHA-256 de `SHASUMS256.txt`, `/opt/nodejs/courant`, lien `/usr/bin/node`), `preparer_compte` (compte,
  dossiers, clé de déploiement, clé ed25519 de github.com comparée à `GITHUB_ED25519` puis écrite dans `known_hosts`),
  `attendre_cle`, `recuperer_code` (`GIT_SSH_COMMAND` `BatchMode` et `StrictHostKeyChecking=yes`), `configurer`
  (`config_serveur` : `hosted`, `port` 80, `https` 443 et `addresses`, reste gardé, 0600), `installer_services`,
  `pare_feu` (ufw : port SSH lu par `sshd -T`, 80, 443), `controler` (réponses 80 et 443, résumé sans secret).

Pourquoi une passerelle locale : une page https publiée ne peut pas appeler un appareil `http://10.x`
(contenu mixte + CORS) ; la passerelle tourne sur le réseau local et sert la page elle-même.

## Skills du projet (`.claude/skills/`)
Méthodes de travail validées avec l'utilisateur, chargées par Claude Code quand il travaille dans ce dossier (copies
installables dans `../skills-yaxaanaal/*.skill`). Les tenir à jour quand une façon de faire change.
- `yaxaanaal-fonctionnalite` — ordre de travail d'une fonction, pièges connus, documentation, compte rendu attendu.
- `yaxaanaal-banc-essai` — banc de test (`scripts/banc.mjs demarrer|etat|arreter <dossier>`), modèle de test d'API
  (`scripts/test-api-modele.mjs`), vérification dans le navigateur intégré.
- `yaxaanaal-passerelle` — état et relance de la vraie passerelle (`scripts/passerelle.sh etat|arreter`, PID vérifié),
  fichiers sensibles, actions réservées à l'utilisateur.
- `yaxaanaal-interface` — design C+, thèmes par variables, motifs (fenêtres, barre de lieux), contrôle des contrastes
  (`scripts/contraste.mjs`).
- `yaxaanaal-securite` — liste de contrôle sécurité et vie privée avant de terminer une modification.
- `yaxaanaal-materiel` — modules, caméras, centrales, terminaux : règle du refus unique, démarche d'intégration, essai réel.

## Commandes
```bash
node server.js                               # démarre sur http://localhost:3000
node tools/mock-shelly.js 8081 "" lampe      # Shelly simulé (port, mot de passe, profil)
node tools/mock-shelly.js 8084 "" clim
node tools/mock-shelly.js 8082 "" 2pm        # deux relais · pm : mesure seule
node tools/mock-camera.js 8090 8554 admin demo1234 onvif   # caméra simulée (aussi : digest, rtsp)
node tools/mock-access.js hikvision 8096 admin demo1234      # terminal d'accès simulé (aussi : dahua 8097)
node tools/mock-access.js zkteco 8098 http://127.0.0.1:3000 ZK0001   # ZKTeco simulé : appelle la passerelle
YAX_CONFIG=/chemin/config-test.json node server.js   # autre fichier de config (tests)
HTTPS_PORT=3444 YAX_CONFIG=/chemin/config-test.json node server.js   # banc de test : HTTPS sur un autre port que 3443
node tools/sauvegarde.js lire|restaurer fichier.yaxsave              # sauvegarde en ligne de commande (passerelle arrêtée pour restaurer)
node tools/raccordement.js                   # outil de raccordement (PC portable du site) ; --essai --sans-navigateur sur le banc
node tests/lancer.mjs                        # tous les essais (syntaxe, unitaires, API sur un banc neuf) ; aussi : syntaxe unite api
BANC_DOSSIER=<scratchpad>/banc-essais node tests/lancer.mjs          # banc gardé dans le brouillon (journaux)
```
Tests HTTPS en Node : `NODE_EXTRA_CA_CERTS=<dataDir>/tls/ca.crt` pour que `fetch` reconnaisse l'autorité du banc ; un poste
extérieur se simule avec l'en-tête `X-Forwarded-For: 8.8.8.8` sur une requête venue de 127.0.0.1.
Plusieurs sites sur un même PC (banc) : console et site sur deux ports, `HTTPS_PORT` différents (3444, 3445) ; les cookies ne
distinguent pas les ports : ouvrir l'une par `127.0.0.1` et l'autre par `localhost` dans le navigateur.
Vidéo : `bin/go2rtc` doit exister (non versionné, voir README § 9). En test, éviter les ports 8555 (WebRTC) et 1984 (API
go2rtc) : `"video": { "apiPort": 1985, "webrtcPort": 8556 }` dans la config de test, RTSP simulé sur 9554.
Pour tester sans matériel : copier `config.json`, remplacer les `host` par `127.0.0.1:8081` / `127.0.0.1:8084`,
changer `dataDir` et `port`, lancer avec `YAX_CONFIG`.

## API (voir README.md pour le détail)
Toute écriture, tout export et toute route de gestion exigent une session du back-office (401 sinon) et le rôle voulu (403
sinon) ; GET en direct libre mais réduit pour la supervision, et fermé sans session depuis l'extérieur.
`/api/auth/accounts` (admin) : `GET` → `{ accounts, roles }` · `POST {…, role}` · `POST :u/role {role}` ·
`GET|POST /api/https {force, frontLogin}` (admin) · `GET /certificat`, `/certificat/info.json`, `/certificat/yaxaanaal-autorite.crt` (libres)
`/api/backup` (admin ; `inspect` et `restore` aussi sans compte au premier démarrage, depuis `localhost`) : `GET ''` · `POST key {passphrase, replace}` ·
`POST key/check` · `POST download` · `POST auto {enabled, frequency, hour, keep, dir}` · `POST run` · `GET files/:nom` ·
`POST inspect` (corps = fichier, phrase dans `X-Yax-Phrase`) → `{token, summary}` · `POST restore {token}` → 202 et redémarrage
`/api/sites` (session) : `GET ''` · `GET :id` · `POST :id/switch {deviceId, on}` (operate) · admin : `POST invite {name, url}` · `POST :id/key` ·
`POST|DELETE :id` · `POST|DELETE link` · `POST link/options {commands, siteUrl}` ; `POST /api/auth/accounts/:u/sites {sites}` (admin) ;
`/api/lien` (HTTPS, sites seulement) : `POST rattacher` · jeton : `POST etat` · `GET attente` · `POST resultat` · `POST detacher`
`/api/auth` : `GET me` (`firstRun`, `reset`, `user.mustEnroll`) · `POST login` (→ `{ need2fa, ticket }` ou cookie) · `POST login2
{ticket, code}` · `POST setup {…, email, code}` · `POST forgot {login}` (toujours `{ ok }`) · `POST reset {login, code, password}` ·
`POST logout|touch|password` · `POST email {email, current}` · `POST 2fa/start {current}` · `POST 2fa/enable {code}` → `{ codes }` ·
`POST 2fa/disable {current, code}` · `POST 2fa/codes {current}` · admin : `GET|POST accounts` (`policy`, `mail` ; `email`) ·
`DELETE accounts/:u` · `POST accounts/:u/password` · `POST accounts/:u/email {email}` · `DELETE accounts/:u/2fa` ·
`POST policy {require2faAdmins}` · `POST|DELETE support {days, role}` · `POST /api/settings {siteName, week, tariffPerKwh, tariffPlan, currency}` (`occupancy` encore accepté)
`GET /api/config | /api/devices` (libres) · `GET /api/alerts | /api/events` (session) ·
`GET /api/export.xlsx | export.csv ?devices=&from=&to=&step=&slot=&slotStart=&slotEnd=&days=` · `GET /api/export/info` (session)
`GET /api/devices/:id/history?hours= | export.xlsx | export.csv`
`POST /api/devices` (ajout, connexion testée, un équipement par canal → `{…, added}`) · `POST /api/devices/:id/channels` ·
`DELETE /api/devices/:id`
`POST /api/devices/:id/switch {on}` · `/timer {minutes}` (→ `Switch.Set toggle_after`) · `/settings {autoOffAt,name,room,building,type}`
`POST /api/devices/discover | /api/alarms/discover | /api/access/terminals/discover {networks?}` (recherche, admin ; `networks`
enregistre `config.deviceNetworks`, communs aux trois ; `config.scanLocal: false` : pas d'analyse du réseau de la passerelle) ·
`POST /api/devices/:id/address | /api/alarms/:id/address | /api/access/terminals/:id/address {address}` (admin, adresse retrouvée par la dernière recherche) ·
`GET /api/cameras` · `POST /api/cameras/discover {networks?}` (recherche, session ; `networks` enregistre les VLAN) ·
`POST /api/cameras {host,username,password,name?,room?,rtspPort?,batch?}` (détection puis ajout ; échec `reason` auth|duplicate|probe) ·
`POST /api/cameras/:id/settings {name?,room?}` ·
`GET /api/cameras/:id/snapshot` (image relayée, cache 1 s) · `DELETE /api/cameras/:id` ·
`POST /api/cameras/:id/relays` (nouvelle détection) · `POST /api/cameras/:id/relays/:jeton {active}`
`GET /api/video` (état de go2rtc) · WebSocket `/api/cameras/:id/live?stream=main|sub` · `GET /go2rtc/video-rtc.js`
`/api/access` : `GET ''` (état) · `GET events` · `POST export.xlsx` · `GET|POST users` ·
`POST|DELETE users/:id` · `GET|POST|DELETE users/:id/face` · `POST users/:id/fingers` · `DELETE users/:id/fingers/:n` ·
`POST terminals` · `DELETE terminals/:id` · `POST terminals/:id/open|import|sync|address` · `POST terminals/:id/hold {door, on}` · PUSH ZKTeco sur `/iclock/*`
`GET attendance?date=` · `GET attendance/month?ym=` · `GET|POST attendance/settings {tolerance, service, week}` ·
`POST attendance/fix {userId, date, arrival, departure, reason, note}` · `POST attendance/export.xlsx {ym}` (manage)
`/api/notifications` (session) : `GET ''` · `POST '' {enabled}` · `POST telegram {token}` (vide : retirer) · `POST telegram/chats` ·
`POST email {host,port,secure,username,password?,fromAddress,fromName}` (host vide : retirer) · `POST recipients {channel,to,name,level,modules,report}` ·
`POST|DELETE recipients/:id` (`enabled` pour suspendre ; `backup` : reçoit les sauvegardes) · `POST recipients/:id/test` ; erreur de réglage 400, service injoignable 502
`/api/scenarios` (session) : `GET ''` (scénarios + `options` + `notify`) · `POST ''` · `POST|DELETE :id` (`{enabled}` pour suspendre) ·
`POST :id/run` (exécution à la demande → `result`)
`/api/savings` : `GET summary` (libre, tuile de la supervision, 60 s de cache) · `GET ?month=AAAA-MM` · `GET report.xlsx|report.pdf?month=&site=` ·
`POST report/send {month}` (session ; 400 sans destinataire du bilan, 409 envoi des alertes désactivé)
`/api/power` : `GET ''` (libre ; `restart` en back-office seulement) · `POST restart {ids, on}` (session) ;
`POST /api/settings {power: {lowV, highV, restartDelaySec, restartStepSec}}` · `POST /api/devices/:id/settings {restartAfterCut}`
`/api/calendar` : `GET ''` (libre : `week`, `weekText`, `holidays`, `periods`, `today`) · session : `GET suggest?year=` · `POST holidays {date, name}` ·
`POST holidays/senegal {year}` (→ `added`) · `DELETE holidays/:date` · `POST periods` · `POST|DELETE periods/:id`
`POST /api/plannings/preview {planning, autoOffAt}` (session) · `POST /api/devices/:id/planning {planning|null, copyOffs}` (409 sans relais ;
`offsCopy` dans la fiche) · `DELETE /api/devices/:id` → `offsLeft` si des arrêts sont restés dans un module injoignable
`/api/local-sites` (manage) : `GET ''` → `{ sites, items }` · admin : `POST '' { name, hours: same|always, tariffPerKwh, buildings }` ·
`DELETE :id` (site vide) · `POST :id/attach { ids }` ; `?site=` sur `/api/calendar…`, `/api/energy/today`, `/api/savings…`, `/api/power` ;
`site` dans `/api/settings` et les fiches et ajouts d'appareils (400 si inconnu)
`/api/sensors` : `GET ''` (libre, réduit pour la supervision) · `GET :id/history?hours=` (libre) · admin : `POST discover` · `POST '' {addr, host,
name, building, room}` · `DELETE :id` · manage : `POST :id/settings {name, building, room, tempMin, tempMax}`
Modules par Internet (admin) : `POST /api/devices {internet: true, name, type, building, room, site}` → 201 `{…, added, linkUrl,
linkCode, linkCa, linkLocal}` (409 sans HTTPS) · `POST /api/devices/:id/link` → `{ linkUrl, linkCode, linkCa, linkLocal }` ·
`/address` → 409 · WebSocket `/m/<jeton>` du port HTTPS (module seulement)
Serveur en ligne : `GET /api/config` → `hosted` ; `HOSTED_OFF` est vide ; 409 sur les recherches de la passerelle (celles
d'un boîtier sont permises), sur les nouvelles adresses de modules et sur l'ajout d'un module, d'une caméra, d'une centrale ou
d'un terminal sans boîtier (`via`, sauf module par Internet), ainsi que d'un terminal ZKTeco

## Règles à respecter
- **CORS (16 déc. 2026)** : aucune réponse de la passerelle ne porte d'en-tête `Access-Control-*` (`app.send`, `core/controller/http.js`) ; les pages sont
  servies par elle-même. Avant, `*` laissait une page d'un autre site, ouverte sur un poste du réseau local, lire l'état réduit des équipements,
  la consommation et les horaires. Ne jamais le rétablir ; une écriture d'une autre origine reste refusée (`sameOrigin`, 403). Essai
  `tests/api/cors.mjs` (31, 28 échouent sans la correction). **Non vérifié** : le comportement réel des navigateurs. HSTS et CSP `script-src` absents.
- **Rôles** : toute nouvelle route se range dans une capacité — `operate` (consultation, commandes de relais, minuterie,
  alarme, portes), `manage` (réglages, horaires, plannings, fiches, scénarios, personnes, rapports, exports), `admin` (comptes,
  ajouts et retraits de modules, envoi des alertes, accès à distance, sauvegarde) — avec `if (!can('…')) return refuse('…')` côté serveur ;
  côté interface, `data-need="manage|admin"` ou le sélecteur central de `style.css` (`html[data-role]`), `can()` dans le JS.
- **Sauvegarde** : la phrase n'est jamais écrite (ni config, ni journal, ni réponse) ; l'API ne renvoie jamais la clé scellée
  ni la clé publique (`keyId` seulement) ; le résumé avant restauration ne donne que des chiffres. Restauration : administrateur,
  ou premier démarrage **et** `localhost` ; jamais d'écriture directe dans les données pendant que la passerelle tourne (dépôt
  puis `applyPending()` au démarrage) ; rien n'est effacé (copie `avant-restauration-*`). Tout nouveau fichier d'état propre à
  un PC (comme `go2rtc.json`) s'ajoute aux exclusions de `collect()`.
- **Plusieurs sites** : la liaison `/api/lien/*` est en HTTPS seulement et n'accepte que le jeton d'un site (jamais une session) ;
  la console ne garde que l'empreinte des codes et des jetons et ne renvoie jamais `tokenHash` ni `invite` (`publicSite()`) ; le
  site ne renvoie jamais son jeton ni l'autorité épinglée (`publicView()`). L'état envoyé ne contient ni nom de personne, ni
  adresse IP, ni vidéo, ni mot de passe ; toute donnée reçue passe par `cleanReport()`. Les commandes de la console : relais
  seulement, refusées tant que le site ne les permet pas, `pendingBy` posé, jamais rejouées après 20 s ; pas d'alarme ni de
  porte depuis la console. Un administrateur voit toujours tous les sites ; un compte sans `local` n'a que la page Sites.
  Une console ne se rattache pas à une autre (409 dans les deux sens).
- **HTTPS et extérieur** : jamais de redirection pour le PC de la passerelle, `/certificat` ni `/iclock` ; un poste derrière
  un relais n'est jamais « local » ; rien de libre depuis l'extérieur sans session (pages, API, vidéo). `data/tls/ca.key` est
  aussi sensible que `data/comptes.json`.
- **Supervision = lecture seule.** Toute nouvelle commande, tout ajout, réglage ou export va dans le back-office et passe
  par `need()`/`deny()` côté serveur (401 sans session). Seule exception voulue : les interrupteurs des relais, affichés sur
  la supervision quand `CAN_CONTROL` est vrai ; la route reste protégée par la session et la vue reste réduite
  (`full = session && vue !== 'supervision'`). Les requêtes non-GET exigent `sameOrigin` (403 sinon) et prolongent la
  session ; les GET de sondage ne la prolongent pas (le client appelle `POST /api/auth/touch` à l'activité).
- **À traiter et Activité sont réservés aux sessions** : `/api/alerts` et `/api/events` renvoient 401 sans session ; la
  supervision ne les affiche (avec la cloche) que si `CAN_CONTROL` est vrai (`#dash-aside`, `mine()` dans `refresh()`).
- **Aucune marque de module dans les interfaces** : ni « Shelly » ni autre dans les textes affichés, messages d'erreur, alertes,
  journal et exports. Dire « module » (le boîtier) et « équipement » (un appareil suivi, un par relais). Les identifiants de code
  (`ShellyClient`, `lib/shelly.js`, `shellyId`) et la documentation peuvent garder la marque.
- Relais : un module sans `switch:N` (PM Mini) est `meterOnly` ; `switch`, `timer` et `autoOffAt` lui renvoient 409
  (`hasRelay()`). ONVIF ne lit pas l'état d'une sortie : `cam.relayState` garde la dernière commande, et une sortie
  monostable repasse au repos après sa durée. Les commandes de relais suivent la même règle que le reste : un refus de mot
  de passe, puis pause de 5 min, jamais de boucle.
- **Rien de personnel ni de technique sur la supervision** : pas de nom, matricule, service, badge ni auteur
  (`frontEvent`, `names: false`), pas d'identifiant, d'adresse de flux ou d'interface web (`frontCamera`, alarmes réduites),
  pas d'événements des types `PRIVATE_KINDS` (`login`, `account`, `site`, `user`, `admin`) ni de champ `by`. Pas d'adresse
  IP, de MAC, de numéro de série ni d'identifiant ou de code de module (`frontDevice`, `frontCamera`, `frontAlarm` de
  `server.js`, utilisés quand `full` est faux) ; `lastError`, notes des caméras, textes d'*À traiter* et détails du journal
  passent par `noIp()` (`scrub` de `lib/sites.js`). Toute nouvelle route lue par la supervision suit la même règle.
- Journal : `logEvent(deviceId, kind, text, detail, by)` avec `by = "<nom> · <poste>"` pour chaque action du back-office.
- Ne jamais renvoyer de mot de passe, de hachage ni de sel de compte (`publicAccount()`), ni créer le premier compte
  autrement que depuis `localhost` ou un poste du réseau local avec le code de mise en service (jamais depuis l'extérieur
  ni derrière un relais). La clé TOTP ne sort qu'une fois (`2fa/start`), les codes de secours et le mot de passe de l'accès
  support aussi, à leur création ; le code de mise en service et les codes de réinitialisation ne sortent jamais (ni réponse,
  ni journal, ni sauvegarde). `data/mise-en-service.json` est aussi sensible que `data/comptes.json`.
- **Comptes** : mot de passe oublié par **code** à recopier, jamais par lien (en-tête Host falsifiable) ; même réponse que le
  compte existe ou non ; message sans adresse IP ni nom de personne. Tout changement de mot de passe, retrait de la double
  authentification ou fermeture de l'accès support ferme les sessions du compte. L'accès support ne gère aucun compte, ne
  peut pas se prolonger et ne compte pas parmi les administrateurs. Une session `mustEnroll` n'ouvre que les routes
  d'authentification.
- **Écritures sur le disque** : tout fichier de configuration ou d'état s'écrit par `writeAtomic()` de `lib/fichiers.js`
  (jamais `fs.writeFileSync` direct), un journal `.jsonl` se lit par `readJsonLines()`. Un fichier qui contient un secret
  est écrit en 0600.
- **Zéro dépendance npm** côté passerelle tant que c'est possible (installation simple sur un PC de l'EPT
  ou un Raspberry Pi). Si une dépendance devient vraiment nécessaire (SQLite, MQTT…), le signaler.
- API Shelly Gen2+ uniquement en RPC (`/rpc/<Méthode>`), jamais l'ancienne API Gen1 (`/status`, `/relay/0`).
- **Messages envoyés (Telegram, e-mail) : ni nom de personne ni adresse IP**, comme la supervision ; jamais d'emoji. Ne jamais
  renvoyer le jeton du bot ni le mot de passe SMTP (`publicView()` : `hasPassword` seulement). Jamais d'envoi en boucle : une
  alerte part une fois, la file s'arrête après 1 h.
- **Scénarios** : aucun enchaînement (un déclencheur n'est jamais un changement de relais), anti-rebond, un seul nouvel essai,
  jamais de boucle sur un équipement ou une caméra ; les images ne partent qu'aux destinataires des alertes du module
  concerné, sans nom de fichier ni légende contenant une adresse IP.
- **Économies** : seules les coupures de la plateforme comptent (scénario, arrêt programmé, minuterie posée par la plateforme,
  commande à distance hors horaires), jamais l'interrupteur mural ni l'application du fabricant ; estimation prudente (temps
  hors horaires seulement, 12 h au plus, rien pendant un trou de mesure). Toute nouvelle commande de relais faite par la
  passerelle doit poser `dev.pendingBy = { who, label, origin, at }` avant l'appel au module. La tuile de la supervision ne
  donne que des chiffres ; le bilan envoyé et le classeur n'ont ni nom de personne (jamais l'auteur d'une commande à
  distance) ni adresse IP.
- **Accès depuis Internet** : toute nouvelle route qui rend le contenu de la vidéo, de l'alarme ou du contrôle d'accès (image,
  zones, passages, personnes, commandes) passe par `internetGuard` ou une vue `state*` ; un compte limité ne voit jamais d'adresse,
  de nom de personne ni de passage ; un administrateur et le réseau local ne sont jamais limités.
- **Courant** : ne jamais modifier le réglage d'un module (`initial_state` ou autre) sans une action explicite de l'utilisateur
  sur cet équipement, et toujours garder l'ancien réglage pour le rétablir. Le redémarrage échelonné ne rallume qu'un
  équipement qui marchait avant la coupure, pendant les horaires d'occupation, le jour même, un à la fois ; jamais de
  boucle. Toute commande de la passerelle pose `pendingBy` (origine `restart` ici).
- **Plannings** : une action part une seule fois (marquée faite avant la commande), jamais de nouvel essai après un échec,
  rien n'est envoyé à un équipement déjà dans l'état voulu, une commande à la main est respectée jusqu'à l'action suivante,
  un planning enregistré ne rattrape pas les actions passées. Toute commande pose `pendingBy` (origine `planning` pour un
  allumage, `auto-off` pour un arrêt, compté dans les économies). Les dates des fêtes musulmanes restent « estimées » tant
  qu'elles n'ont pas été corrigées à la main. « Hors horaires » d'un équipement à horaires propres = hors de ses plages
  (alertes, scénarios), jamais pour les économies.
- **Sites de cette passerelle** : tout nouvel appareil, toute nouvelle règle d'horaires, de tarif, d'alerte ou de chiffre
  du tableau de bord tient compte du site de l'appareil (`localSites.of(cfg)`, `deviceOffHours`, `?site=`) ; jamais les
  horaires du premier site pour un appareil d'un autre site. Un site ne se retire que vide ; le premier ne se retire pas.
  Avec un seul site, rien ne change à l'écran (champ *Site* masqué, pas de préfixe). La cloche de la supervision garde les
  alertes de tous les sites (préfixées du nom du site).
- **Modules raccordés par Internet** : le mot de passe du module ne protège pas le WebSocket sortant (documentation du
  fabricant) ; la liaison n'est donc protégée que par le HTTPS, le jeton et la liste fermée. Liaison `/m/` en HTTPS
  seulement ; jeton tiré au hasard, rendu une seule fois (création ou nouvelle adresse), jamais gardé en clair, jamais dans
  une réponse, le journal ou la supervision ; identité du premier module retenue puis exigée ; seules les méthodes
  d'`allowed()` partent vers le module (relevés, relais, `initial_state`) : toute nouvelle commande envoyée à un module doit
  y être ajoutée explicitement, jamais Wi-Fi, mise à jour, script, `Ws.SetConfig`, redémarrage ni réinitialisation ; les
  plannings permis sont seulement ceux de `allowedJob()` (éteindre un relais à une heure), jamais `Schedule.DeleteAll`.
- **Arrêts copiés dans le module** : seulement avec la case cochée pour cet équipement ; jamais d'allumage ; la passerelle
  ne touche qu'aux plannings qu'elle a écrits (`cfg.moduleJobs`), jamais à ceux de l'application du fabricant ; pas assez
  de place → rien n'est écrit ; retirés avec la case, le planning ou l'équipement, et un retrait impossible se dit
  (message et journal). Un arrêt fait par le module seul n'est jamais compté dans les économies. Un jeton
  valide n'est jamais bloqué par la limite des jetons inconnus (modules d'un site derrière la même adresse).
- **Outil de raccordement** (`tools/raccordement.js`, règle validée par l'utilisateur le 11 déc. 2026) : toutes les
  vérifications (plateforme, module, mot de passe, MQTT, autre serveur) avant la première écriture dans le module ;
  ancien réglage toujours gardé et rétablissable ; mots de passe, code et jeton jamais gardés, renvoyés ni écrits dans le
  terminal ; adresses du réseau local seulement (le mot de passe et l'adresse passent en HTTP simple) ; page sur
  127.0.0.1 avec clé, nom d'hôte et origine vérifiés.
- Piège : `s.replace(a, b)` avec une **chaîne** `b` transforme `$$` en `$` (et `$&`, `$1`…). Pour insérer du code qui
  contient `$$(...)`, passer par `slice`, `split/join` ou une fonction (`s.replace(a, () => b)`).
- `publicDevice()` donne aussi `modelLabel` (nom du modèle sans marque) et `offHoursTodayWh` (énergie hors horaires depuis
  minuit, tranches au-dessus du seuil de marche), `stateSince` (dernier changement du relais : `dev.stateSince`, posé par
  `pollDevice()`, relu au premier relevé dans le journal par `lastSwitchTs()` ; `null` si le journal ne le connaît pas ou dit
  l'inverse) et `offHoursSince` (`deviceOffSince()` : début de la période hors horaires en cours, jamais avant l'allumage ;
  heure d'allumage inconnue → seulement si la fermeture a eu lieu après le premier relevé « en marche », `dev.seenSince`).
  Jamais d'heure inventée : sans source, pas de « depuis ».
- `energyToday(now)` de `server.js` (route `GET /api/energy/today`, libre, 60 s de cache) : énergie par heure depuis
  minuit (`offWh` : tranches au-dessus du seuil de marche et hors horaires de l'équipement), pointe = somme des
  puissances moyennes d'une même tranche de 5 min, comparaison avec J−7 jusqu'à la même heure **seulement** si 1 h de
  mesures au moins, 80 % des tranches attendues pour chaque équipement les deux jours et 50 Wh au moins la semaine
  précédente ; sinon `compare: null` (jamais d'écart calculé sur des trous). `summary()` d'`Economies` donne aussi
  `offWh`/`offCost` du mois, le même chiffre que le bilan. Interface : `loadEnergy()`, `renderProfile()` (`#prof`),
  `renderOffBand()` (`#oh-band`), `openOffModal()`, `foldBuildings()` (`S.openBld`), `renderDashCams()` dans `app.js`.
- **Affichage mural** (`/mural`, `html[data-app="mural"]`) : échelle propre validée par l'utilisateur le 9 déc. 2026 (lecture
  à 3 m) : **24, 32, 48 et 64 px seulement**, espacements par pas de 4 px, mêmes variables de couleur. Lit les routes de la
  supervision avec `vue=supervision` ; même accès que `/` (`frontPage` de `server.js` : connexion exigée depuis
  l'extérieur) ; aucune commande, aucun nom, aucune adresse.
- Ne jamais renvoyer `password` dans l'API (`publicDevice()` et `publicCamera()` le retirent ; `hideSecrets()` masque
  aussi les identifiants éventuellement présents dans les adresses de flux).
- **Recherches sur le réseau** (caméras, modules, centrales, terminaux) : jamais d'identifiant envoyé, rien de modifié sur
  les appareils, une seule recherche à la fois, réseaux privés seulement et 1 024 adresses au plus par plage ; les
  simulateurs ne répondent qu'aux sondes venant du PC lui-même.
- Caméras : beaucoup bloquent le compte après 5 à 7 mots de passe erronés (Hikvision : 30 min). Ne jamais boucler sur
  des identifiants : au plus un refus par protocole pendant la détection, et pause de 5 min de l'image **et de la vidéo**
  après un refus (`CameraClient.pauseAfterRefusal()`, la passerelle refuse alors le WebSocket en 423 sans contacter go2rtc).
- go2rtc : son API renvoie les adresses des caméras avec mot de passe et accepte n'importe quelle source. Elle reste sur
  127.0.0.1 avec mot de passe aléatoire et `local_auth` ; ne jamais la relayer, seulement le WebSocket d'une caméra
  enregistrée (nom du flux choisi par la passerelle) et `video-rtc.js`. Journaux go2rtc passés par `hideCreds()`.
- Tout texte affiché en français, avec accents ; nombres au format `fr-FR` (virgule décimale) ; unités toujours affichées.
- Garder les écrans de démo clairement marqués « démo » tant qu'ils ne sont pas branchés sur du réel.

## Design validé : piste « C+ — Yaxaanaal sobre »
Maquette de référence : https://claude.ai/artifact/EfouKRvG6TbHCxrZuCknpx (artboard « C+ »).
- Fond `#0A1220`, menu `#0C1626`, cartes `#0F1A2B` (bordure `#1A2840`, rayon 14 px), surfaces `#13233A`.
- Texte `#E7EDF5`, secondaire `#A3B2C6`, discret `#8C9CB2`.
- **Un seul accent** `#2BC4E0` (données, état actif, bouton principal, texte du bouton `#04212A`).
- Orange `#F2B655` **réservé** aux alertes et à la consommation hors horaires ; rouge `#FF8A80` aux erreurs ; vert `#3CCB8B` à « en ligne ».
- Titres Manrope 700/800, texte Inter, chiffres en `tabular-nums`.
- Icônes : SVG au trait (stroke 2), **jamais d'emoji**, pas de dégradés décoratifs, pas d'effets néon.
- Zones cliquables ≥ 40–44 px, contrastes de texte ≥ 4,5:1, interrupteurs en `role="switch"`.
Les variables CSS sont en tête de `public/style.css`.
**Thème clair** (`html[data-theme="light"]`, mêmes rôles de couleur) : fond `#F3F6FA`, cartes et menu `#FFFFFF`, bordures `#DDE4ED`,
texte `#0F1B2D` / `#4B5B70`, accent assombri `#09788F` (texte du bouton blanc), orange `#A15C00`, rouge `#C2282D`, vert `#157B4C`
(contrastes ≥ 4,5:1 sur tous les fonds, vérifiés par `.claude/skills/yaxaanaal-interface/scripts/contraste.mjs --css public/style.css`) ; la vidéo reste sur fond sombre (`--video`). **Aucune couleur en dur** dans les règles et les
scripts : toujours une variable (`--hover`, `--sel`, `--chip`, `--track`, `--chart-*`…) définie pour les deux thèmes.

## Pistes suivantes (par ordre de priorité proposé)
1. Version mobile : faite pour la supervision et le back-office ; reste à l'essayer sur de vrais téléphones (Android, iPhone),
   et à revoir les tableaux larges du back-office (*Comptes*, *Personnes*), qui défilent en largeur sur téléphone.
2. Plusieurs sites sur une même passerelle, lot 2 : destinataires des alertes par site et comptes limités faits (17 déc. 2026) ;
   l'affichage mural par site et le détail par site sur la console sont faits (17 déc. 2026).
   Mise en service sur Linux : premier passage de la CI (dépôt envoyé le 12 déc. 2026), installation de `deploiement/`
   (systemd, sudo, mise à jour continue), restauration de la configuration du Mac sous systemd. Version déployée affichée
   dans le back-office. Sauvegarde : essai d'un vrai remplacement de PC, sous pm2.
   Vente en SaaS, étape 1 : lot 4 (mises à jour signées : archive par version signée Ed25519 par la CI, clé publique sur le
   boîtier, refus d'une archive modifiée ou plus ancienne), lot 3 (boîtier Linux standard, dès que le matériel est acheté),
   lots 5 et 6 (console à travers Internet, matériel réel et offre de départ) pendant le pilote à l'EPT. Comptes : essai
   avec une vraie messagerie et de vraies applications d'authentification ; tableau *Comptes* lisible sur téléphone (le
   bouton *Modifier* est au bout d'un défilement en largeur).
   Modules raccordés par Internet (lots validés le 11 déc. 2026 ; lots 2, 3 et 4 faits : outil de raccordement, essai
   sur la Lampe de Ma maison, arrêts copiés dans le module) : reste du lot 3, coexistence avec le cloud pendant la liaison, heure après une coupure sans
   Internet, la Lampe de l'EPT, l'outil sous Windows et Linux ;
   lot 4 (arrêts copiés dans le module) essayé sur la Lampe de Ma maison : reste l'heure du module après une coupure de
   courant sans Internet, et un essai par la liaison par Internet ;
   lot 5 (serveur en ligne) codé et essayé sur le Mac, dépôt envoyé le 12 déc. 2026 : serveur installé le 12 déc. 2026 : reste
   le raccordement de la Lampe au serveur et un essai depuis la 4G ; nom de domaine et certificat public
   plus tard ; lot 6, moins de données (changements envoyés par le module au lieu de l'état complet toutes les
   10 s : environ 15 Mo par jour et par module mesurés au lot 3).
   Plusieurs sites : essai entre deux PC, puis à travers Internet (redirection de port) et Tailscale ; vidéo d'un site
   relayée par la console ; consoles en cascade. HTTPS : essai d'installation de l'autorité et de l'application sur de vrais téléphones Android et iPhone.
3. Vidéosurveillance : modification des identifiants d'une caméra sans la retirer, enregistreurs (NVR) multi-canaux,
   changement de l'adresse IP d'une caméra depuis la recherche (SADP/DHDiscover, mot de passe exigé), enregistrement sur détection de mouvement, essai sur une vraie caméra (H.265 à vérifier).
4. Essai de l'envoi des alertes et du bilan mensuel avec un vrai bot
   et une vraie messagerie. Économies : essai sur le matériel réel, bilan en PDF prêt à imprimer, objectif mensuel.
   Scénarios : essai sur le matériel réel ; plages horaires propres à un scénario ; compteurs gardés au redémarrage.
   Plannings : essai sur le matériel réel ; copie d'un planning vers plusieurs équipements ; annonce officielle des fêtes
   musulmanes à saisir chaque année (rappel automatique quelques jours avant la date estimée).
   Courant : essai d'une vraie coupure sur les Shelly (vérifier `Switch.SetConfig initial_state` et l'uptime au retour),
   module témoin sur onduleur pour dater exactement les coupures, suivi triphasé (Shelly Pro 3EM).
5. Réception push des Shelly (WebSocket sortant ou MQTT) au lieu du sondage toutes les 10 s (la liaison des modules par
   Internet existe déjà, `lib/liens.js` : lot 6 de la piste 2).
   Capteurs Bluetooth : essai sur la vraie passerelle (points non vérifiés ci-dessus) ; association d'un capteur depuis la
   plateforme (aujourd'hui depuis l'interface web du module) ; capteurs sur l'affichage mural ; scénarios déclenchés par
   la pile ou le bouton d'un capteur ; export des mesures des capteurs.
6. Contrôle d'accès : essai sur de vrais terminaux (points non vérifiés ci-dessus), HTTPS, modification des identifiants d'un
   terminal sans le retirer, plages horaires par porte, réception des événements en push (ISAPI `alertStream`). Alarme : essai sur une vraie AX PRO, modification des identifiants sans retirer la centrale, autres marques, réception des événements en push (`alertStream` ISAPI) au lieu du sondage.

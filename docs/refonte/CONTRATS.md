# Refonte V8 : fonctions serveur à ajouter

La maquette (`Yaxaanaal_V8/reference/index.html`) montre des fonctions que la passerelle n'a pas encore. Ce document fixe leurs routes et
la forme de leurs réponses. Les écrans et le serveur s'écrivent chacun de leur côté d'après ce texte.

Règles valables partout :

- Les routes et réponses existantes ne changent pas : un champ peut s'ajouter, jamais disparaître ni changer de sens. `tests/api/contrat.mjs`
  reste vert ; un champ ajouté s'y déclare, la référence ne se régénère pas.
- Contrôleur (`controller/`), règles (`service/`), données (`core/repository/stockage.js` seulement). Une nouvelle route se branche dans
  `core/controller/routeur.js`.
- Droits vérifiés par le serveur : `operate`, `manage`, `admin` (403), 401 sans session, 403 si la requête vient d'une autre origine.
- `?site=` : identifiant du site de la passerelle (`principal` pour le premier). Un compte limité par site ne reçoit que ses sites
  (`modules/comptes/service/acces-sites.js`, liste blanche ; ce qui n'y est pas est refusé).
- La vue réduite (`?vue=supervision`, ou sans session) ne donne ni adresse, ni identifiant, ni nom de personne, ni marque de module.
- Toute commande de relais passe par `app.switchDevice(dev, on, label, origin)` ou pose `dev.pendingBy` avant l'appel au module.
- Une mesure absente vaut `null`. Jamais de valeur supposée.

## 1. Scènes rapides

`modules/alertes/service/scenes.js`, `modules/alertes/controller/scenes.js`. Quatre scènes fixes par site, dans l'ordre de la maquette :

| id | nom | détail |
|---|---|---|
| `arrival` | Retour à la maison | Lumières et confort |
| `night` | Mode nuit | Éclairage réduit |
| `away` | Mode absence | Éteindre et armer |
| `eco` | Éco énergie | Réduire les usages |

Une scène ne fait rien tant qu'un gestionnaire ne l'a pas réglée : aucun équipement réel n'est commandé par défaut.

`GET /api/scenes?site=` (session, `operate`)

```json
{ "site": "principal",
  "scenes": [ { "id": "arrival", "name": "Retour à la maison", "detail": "Lumières et confort", "configured": true,
    "description": "Allume l'éclairage (3)", "on": { "types": ["light"], "devices": [] }, "off": { "types": [], "devices": [] },
    "arm": null, "needsCode": false, "suggested": { "on": { "types": ["light"], "devices": [] }, "off": { "types": [], "devices": [] }, "arm": null },
    "active": false, "last": { "at": 1766400000000, "by": "Nom", "ok": true, "result": "2 équipements allumés" } } ],
  "options": { "types": [ { "id": "light", "label": "Éclairage", "count": 3 } ], "devices": [ { "id": "", "name": "", "type": "light", "room": "", "building": "" } ],
    "alarms": [ { "id": "", "name": "", "subsystems": [ { "id": 1, "name": "" } ] } ] } }
```

- `active` : vrai pour la dernière scène appliquée sur ce site. `last` : `null` si jamais appliquée ; `by` absent hors vue complète.
- `arm` : `{ "alarm": "<id>", "subsystem": "all" | <numéro>, "mode": "away" | "stay" }` ou `null` ; seulement pour `away` et `night`.
- `options` : équipements avec relais et centrales **du site** seulement.

`POST /api/scenes/:id { site, on, off, arm }` (`manage`) : règle la scène, rend la même réponse que `GET`. Tout vide : la scène redevient non
réglée. Un même équipement ne peut pas être à la fois allumé et éteint (400). Journal `site`, avec l'auteur.

`POST /api/scenes/:id/run { site, code? }` (`manage`) : applique la scène.

```json
{ "ok": true, "result": "3 équipements éteints, alarme armée", "done": 3, "already": 1, "failed": [ { "id": "", "name": "", "error": "" } ],
  "skipped": [ { "id": "", "name": "", "reason": "protégé par un code de commande" } ], "armed": true }
```

- 409 : scène non réglée. 403 `reason: "code"` : code de l'alarme absent ou faux (rien n'est commandé), 423 après 5 codes faux.
- L'armement est demandé d'abord ; s'il échoue pour une autre raison (centrale injoignable), les équipements sont quand même éteints et
  `ok` vaut faux.
- Équipement protégé par un code de commande : jamais commandé, listé dans `skipped`. Hors ligne : `failed`, sans nouvel essai.
- Origine `remote` et auteur dans `pendingBy` (économies : comptée comme une commande à distance). Pas deux scènes à la fois sur un site (409).
- Compte limité depuis Internet pour l'alarme : une scène qui arme est refusée (403).
- Fermé aux comptes limités par site, comme les scénarios.

## 2. Déclencheur « à une heure donnée » des scénarios

`modules/alertes/service/scenarios.js` : nouvelle sorte `time`, libellé « À une heure donnée ».

`when: { "kind": "time", "at": "19:00", "days": [0, 1, 2, 3, 4, 5, 6] }` (0 = dimanche ; absent ou vide : tous les jours).

Actions : allumer ou éteindre des équipements, comme les autres (pas d'images). Une fois par jour choisi, à la minute dite ; rattrapage de
5 min au plus après un arrêt de la passerelle ; jamais au moment de l'enregistrement si l'heure est passée. `offHoursOnly` permis.
Phrase : « Chaque jour à 19:00 : allumer l'éclairage (2) », « Lun., mar. à 07:30 : … ».

## 3. Interventions

`modules/systeme/service/interventions.js`, `modules/systeme/controller/interventions.js`, `data/interventions.json`. Administrateur.

`GET /api/interventions?site=`

```json
{ "list": [ { "id": "", "title": "Contrôle du compteur principal", "date": "2026-12-28", "status": "todo", "statusLabel": "À planifier",
    "site": "principal", "siteName": "", "deviceId": null, "deviceName": null, "note": "", "createdAt": 0, "createdBy": "", "doneAt": null } ],
  "statuses": [ { "id": "todo", "label": "À planifier" }, { "id": "planned", "label": "Planifiée" }, { "id": "doing", "label": "En cours" },
    { "id": "done", "label": "Terminée" }, { "id": "cancelled", "label": "Annulée" } ] }
```

- `POST /api/interventions { title, date, site, deviceId?, note?, status? }` → 201, l'intervention. Titre de 1 à 80 caractères, date
  `AAAA-MM-JJ`, note de 500 caractères au plus, équipement du même site.
- `POST /api/interventions/:id { title?, date?, status?, note?, deviceId? }` → l'intervention. `DELETE /api/interventions/:id` → `{ "ok": true }`.
- Ordre : à faire d'abord (date croissante), puis terminées et annulées (les plus récentes en tête). 500 au plus : les plus anciennes
  terminées sont retirées, sinon 409. Équipement retiré : `deviceName` garde le dernier nom connu.
- Journal `admin` avec l'auteur.

## 4. Diagnostic à la demande

`modules/systeme/service/diagnostic-site.js`, route dans `modules/systeme/controller/`. Administrateur. Lecture seule, aucun réglage changé,
aucun essai de mot de passe (un appareil en pause après un refus est dit « en pause », pas interrogé).

`POST /api/diagnostic { site? }` (une seule à la fois, 409 sinon) et `GET /api/diagnostic` (dernier résultat, `{ "at": null, "checks": [] }` sinon) :

```json
{ "at": 0, "by": "", "site": "principal", "counts": { "ok": 0, "warn": 0, "bad": 0 },
  "checks": [ { "id": "dev:lampe-hall", "group": "equipements", "groupLabel": "Équipements", "name": "Lampe hall", "status": "ok", "text": "Joignable, signal -52 dBm", "deviceId": "lampe-hall" } ] }
```

Groupes, dans l'ordre : `passerelle` (disque, base, certificat, sauvegarde, service vidéo : mesures de `Surveillance` et `BackupManager`),
`compteurs`, `equipements` (relevé frais, signal Wi-Fi faible sous -75 dBm, surchauffe, mise à jour du module disponible), `capteurs` (pile,
silence), `cameras`, `alarme`, `acces`. `status` : `ok`, `warn`, `bad`. Résultat gardé dans `data/diagnostic.json`. Journal `admin`.

## 5. Événements lus

`GET /api/events/read` → `{ "at": 0 }` (`null` si jamais) · `POST /api/events/read` → `{ "at": <maintenant> }`. Session, par compte
(`data/lecture-journal.json`). Un événement est « nouveau » quand `ts > at`. Ouvert aux comptes limités par site.

## 6. Graphique de consommation

`GET /api/energy/chart?site=&period=day|week|month&source=auto|meter|devices|solar` (libre, comme `/api/energy/today`) :

```json
{ "period": "day", "source": "meter", "name": "Compteur général", "from": 0, "to": 0,
  "bars": [ { "ts": 0, "end": 0, "kwh": 1.24, "offKwh": 0.2, "peakKwh": 0.4, "future": false } ],
  "kwh": 8.42, "coverage": 100, "since": null, "previous": { "kwh": 9.57, "coverage": 98 }, "cmpPct": -12, "cost": 1180, "currency": "FCFA" }
```

- `day` : 12 barres de 2 h depuis minuit. `week` : 7 barres, du lundi au dimanche de la semaine en cours. `month` : une barre par jour du mois.
- `kwh` vaut `null` pour une barre à venir (`future`) ou sans mesure.
- `auto` : le compteur général du site s'il existe, sinon les équipements suivis. Les relais ne s'ajoutent jamais au compteur.
- `cmpPct` : face à la période précédente sur la **même durée écoulée** ; `null` si l'une des deux est mesurée à moins de 80 %.
- `since` : premier instant mesuré quand la période n'est pas mesurée depuis son début, sinon `null`. `cost` : `null` sans tarif.
- `offKwh` (hors horaires) : `null` pour le compteur ; `peakKwh` (heures de pointe) : `null` pour les équipements.

## 7. Compteur monophasé

`cfg.phases` d'un compteur : `1` ou `3` (absent : 3). Toujours choisi par une personne, jamais déduit d'une phase absente.

- `POST /api/meters { …, phases }` et `POST /api/meters/:id/settings { phases }` (administrateur). Le module doit donner la mesure
  correspondante, sinon 422 et rien n'est changé : triphasé `em:0` ; monophasé `em1:0`, `pm1:0`, `switch:0` avec puissance, ou `em:0`
  (première phase, total du module).
- Énergie : `emdata:0.total_act`, `em1data:0.total_act_energy`, `pm1:0.aenergy.total`, `switch:0.aenergy.total`.
- Vue du compteur : `phaseCount` (1 ou 3), `phases` d'une ou trois lignes, déséquilibre `null` en monophasé. Vue complète seulement :
  `brand` (« Shelly »), `modelLabel` (« Pro 3EM »), `protocol` (« HTTP », « WebSocket par Internet », « HTTP par boîtier de site »).
- Rapports, délestage, abonnement, factures et alertes marchent de même en monophasé. Simulateur : profils `em1` et `pm`.
- Détail par phase (24 déc. 2026) : chaque tranche de 10 min garde `ph: [[kW, V, A], …]`, moyennes de la tranche, une ou trois entrées,
  `null` pour une mesure absente. `GET /api/meters/:id/curve` : `points[].phases` = `[{ kw, v, a }, …]`, ou `null` pour une tranche plus
  ancienne ou d'un autre type. Rien n'est reconstruit. L'export CSV du compteur ajoute ces colonnes à la fin ; le rapport du mois a une section
  et une feuille par phase.
- Écran : le type est à choisir à l'ajout, sans choix d'office.
- Données au pas demandé (24 déc. 2026, `service/compteur-export.js`) : `GET /api/meters/:id/export.csv|export.xlsx?from=&to=&step=` et `report.xlsx?month=&step=`
  (gestionnaire). `step` : minutes, multiple de 5 jusqu'à 1 440, ou `1d` à `31d` ; sinon 400. Sans `step`, `export.csv` et `report.xlsx` sont inchangés.
  Multiple de 10 min ou jours : tranches de 10 min. Autres pas : tranches de 5 min (`data/compteurs/<id>.5min.jsonl`, 400 jours), gardées depuis cette version.
  Aucune ligne pour une tranche non mesurée ; aucune mesure sur la période : 409 avec la raison. Colonnes ajoutées avec `step` : fin de la tranche et part mesurée.
- Vue complète du compteur : `since` et `fineSince`, première tranche de 10 min et de 5 min gardées (`null` sans mesure). Jamais sur la supervision.
- Compteur Wi-Fi à clé locale (25 déc. 2026, `adapter/cle-locale.js`, lecture seule, port 6668, versions 3.3 à 3.5) : corps
  `{ protocol: "cle-locale", host, deviceId, password, version?, via? }` pour `POST /api/meters`, `POST /api/solar` et leurs `settings` (`password` = clé
  locale de 16 signes, jamais rendue). Monophasé seulement, 422 sinon ou si les mesures ne sont pas reconnues (le message donne les points reçus).
  Vue complète : `localKey`, `deviceId`, `protocol` (« Clé locale, version 3.3 »).
- Valeurs calculées (26 déc. 2026) : ces compteurs n'envoient ni puissance apparente ni, en général, facteur de puissance. La passerelle les déduit de la tension, du
  courant et de la puissance (facteur `null` sous 20 VA) et les nomme dans `extra.calculated` (`["kva", "pf"]`), champ absent pour les autres compteurs. L'écran et le
  rapport le disent. `powerKw` et `avgKw` sont arrondis à 10 W (100 W avant), pour tous les compteurs.
- Énergie calculée (26 déc. 2026) : le profil `simple` (KE6309W) envoie l'énergie ajoutée depuis l'envoi précédent, pas un cumul. L'énergie est la moyenne de deux relevés × leur écart, 2 min au
  plus ; au-delà, rien n'est compté. `extra.calculated` contient alors `"kwh"`, `extra.inKwh` est `null`, et chaque tranche gardée porte `ms`, la durée réellement comptée,
  dont se déduisent `coverage` et la part mesurée des exports. Compteurs à énergie cumulée inchangés (ni `ms`, ni `kwh`).
- Compteur lu par le service en ligne de son fabricant (26 déc. 2026, `adapter/service-en-ligne.js`, `service/compteur-differe.js`, lecture seule, sans boîtier) : corps
  `{ protocol: "service-en-ligne", centre, accessId, password, deviceId, name, site, phases: 1 }` pour `POST /api/meters` (`password` = Access Secret) ; `settings` : mêmes
  champs, vides = gardés, accès essayé de nouveau seulement s'il change. `centre` : `us-ouest`, `us-est`, `eu-centre`, `eu-ouest` ; toute autre valeur, 400. 422 si triphasé ou si
  l'appareil ne donne pas les mesures d'un compteur ; 502 avec la raison pour un refus du service ; 409 si l'appareil est déjà enregistré. Permis sur un serveur en ligne. Refusé par `POST /api/solar`.
  Vue complète : `onlineService`, `centre`, `centreLabel`, `deviceId` ; l'Access ID et l'Access Secret ne sont jamais rendus.
- Mesures relues après coup : `delayed: true`, `lastSeen` (heure de la dernière mesure) et `countedTo` (dernier envoi d'énergie), absents des autres compteurs. `avgKw` est la dernière
  mesure connue, valable 60 min. Une lecture toutes les 5 min, 24 h relues à l'ajout, 7 jours rattrapés au plus après un arrêt ; suivi gardé dans `compteurs.json` (`follow`). L'énergie d'un envoi se
  répartit sur son intervalle selon la puissance connue ; une tranche se ferme à l'envoi d'énergie suivant, 6 h au plus. Refus du service : lecture suspendue 5 ou 60 min, alerte « Lecture de … refusée ».
- Délestage d'un compteur relu après coup : `GET /api/meters/:id/shed` donne `mode: "off"` et `unavailable` (la raison), `POST` répond 409.
- Essais : `YAX_SERVICE_COMPTEUR_API` remplace l'adresse du service (`tools/mock-service-compteur.js`), jamais posée en production ; `banc.mjs` la pose toujours. Vérification de l'accès réel :
  `tools/essai-compteur-internet.js`. Guide [../compteur-service-en-ligne.md](../compteur-service-en-ligne.md).
- Essai d'un vrai compteur : `YAX_TRACE_COMPTEUR=1` écrit les points reçus dans la console, une fois par minute, sans clé, identifiant ni adresse.
- `POST /api/meters/discover` (administrateur, 15 s d'écoute, rien d'envoyé) : `{ items: [{ address, deviceId, version, supported, known? }], seconds }` ; 409 sur
  un serveur en ligne. Simulateur `tools/mock-compteur.js`, guide [../compteur-cle-locale.md](../compteur-cle-locale.md).

## 8. Production solaire

`modules/energie/service/solaire.js` : un compteur de production par site, **à part** des compteurs généraux et des équipements (jamais
compté comme une consommation). Même classe `Meters` que le compteur général, données dans `data/solaire/`, `config.solar`.

`GET /api/solar?site=` (libre, réduit sans session)

```json
{ "configured": true, "id": "", "name": "Production solaire", "online": true, "state": "ok", "lastSeen": 0, "powerKw": 0.84, "todayKwh": 3.21,
  "monthKwh": 61.4, "peakKwp": 3, "phaseCount": 1, "selfUse": { "kwh": 2.9, "pct": 90 }, "injectedKwh": 0.31, "battery": null }
```

- Sans source : `{ "configured": false }`. `selfUse` et `injectedKwh` (aujourd'hui) : `null` si le compteur général ne mesure pas l'énergie
  réinjectée. `battery` : `null`, aucune batterie n'est prise en charge.
- Vue complète : `host`, `via`, `boxName`, `internet`, `lastError`, `brand`, `modelLabel`, `protocol`.
- `POST /api/solar { site, name?, host, password?, via?, internet?, phases, peakKwp? }` (administrateur, connexion essayée ; même réponse que
  l'ajout d'un compteur par Internet) · `POST /api/solar/:site/settings { name?, peakKwp?, phases?, host?, password?, via? }` · `DELETE /api/solar/:site`.
- Alerte « injoignable » comme un compteur (module énergie). Graphique : `/api/energy/chart?source=solar`.

## 9. Intensité et volets

Modules avec `light:N` (variateur) ou `cover:N` (volet). Ajout par `POST /api/devices` comme un relais ; `cfg.comp` vaut `light` ou `cover`.

- Fiche : `control` (`brightness`, `cover` ou `null`), `level` (0 à 100 ou `null`) ; volet : `cover: { "state": "open|closed|opening|closing|stopped", "position": 65, "canPosition": true }`.
- `POST /api/devices/:id/level { "brightness": 1..100, code? }` (`operate`) → la fiche. Règle l'intensité sans changer l'état allumé ou éteint.
- `POST /api/devices/:id/cover { "action": "open|close|stop" }` ou `{ "position": 0..100, code? }` (`operate`) → la fiche. 409 si le volet n'est
  pas calibré pour une position.
- Un variateur s'allume et s'éteint comme un relais partout (interrupteur, minuterie, planning, scénario, scène, délestage). La copie des
  arrêts dans le module et le redémarrage échelonné lui sont refusés (409, message clair).
- Un volet n'est pas un relais : `relay: false`, absent des plannings, scénarios, scènes et économies.
- Code de commande de l'équipement demandé comme pour l'interrupteur. Méthodes ajoutées à la liste fermée des liaisons par Internet :
  `Light.Set`, `Cover.Open`, `Cover.Close`, `Cover.Stop`, `Cover.GoToPosition`. Simulateur : profils `dimmer` et `cover`.

## 10. Site : ville et type ; interface par défaut

- `POST /api/settings { site, clientId? }` (`manage`) : référence du client, 30 signes au plus (lettres, chiffres, espace et ponctuation simple, 400 sinon),
  vide pour la retirer. Rendue par `GET /api/config` en vue complète seulement, jamais à la supervision ni sans session. En tête des rapports.
- `POST /api/settings { site, city?, kind? }` (`manage`) : `city` de 60 caractères au plus ; `kind` : `residential` (« Résidentiel »),
  `professional` (« Professionnel »), `public` (« Établissement public ») ou `null`. `GET /api/config` : `sites[].city`, `sites[].kind`, `sites[].kindLabel`.
- `POST /api/settings { ui }` (`admin`) : `home`, `nexus`, `business` ou `null`. `GET /api/config` : `ui`. C'est l'interface d'un poste qui n'a
  rien choisi.

## 11. Son propre nom

- `POST /api/auth/name { name, current }` (session, tous les rôles) : nom et prénom du compte connecté, 60 caractères au plus, mot de passe
  actuel exigé (403 sinon). Refusé à l'accès support, et le nom « Support fournisseur » est réservé. L'identifiant ne change pas. Réponse : la
  fiche du compte, comme `POST /api/auth/email`. Journal de type `account` (privé) : ancien nom → nouveau.

## 12. Jumeaux numériques

`/api/twins` : session et autorisation du compte pour le site exigées à chaque lecture (`interieurs`), sinon 401 ou 403. Écriture : gestionnaire
autorisé, jamais avec `vue=supervision`. Une écriture rend la fiche (`GET /api/twins/:id`).

- `GET /api/twins?site=` → `{ items: [{ id, site, name, building, rooms, scan, updatedAt, marks }], access: { "<site>": null | "grant" | "internet" } }`.
  Gestionnaire : `published`, `current`, `archived`, `toLink` en plus. Les autres ne reçoivent que les pièces publiées.
- `POST /api/twins?site=&name=&building=&rooms=<JSON>&scan=` (corps : GLB) → 201 ; `POST /api/twins/package?site=&name=&building=&rooms=&twin=` (corps : paquet) →
  `{ already, restored, report, twin }`. Avec `check=1` : contrôle seul, rien n'est écrit ; `existing.lost` compte les fichiers absents. Déjà importé sur ce site : 200, `already: true`,
  `restored` fichiers remis en place.
- `:id` : `POST { name, building, rooms, scan }`, `DELETE`, `POST undo`, `POST publish { v | null }`, `POST version { v }`, `POST archive { archived }`, `DELETE versions/:v`, `POST floor { correct }`.
- `GET :id/model?v=&source=1`, `GET :id/furnished?v=`, `GET :id/package` ; `POST :id/model?scan=` (nouveau scan, en brouillon). Fichier absent : 410.
- Photos (26 déc. 2026) : aucune route, aucun champ. Celles d'un paquet sont gardées avec la pièce et ne ressortent que par `GET :id/package` (gestionnaire autorisé), pour que le paquet
  rendu soit celui qui a été importé.
- `POST :id/marks { version, label, xyz, deviceId? }`, `POST :id/marks/:m { version, rev, xyz | reset | confirm, label, deviceId, sensors }`, `DELETE :id/marks/:m`. `version` ou `rev` dépassé :
  409, `conflict: true`. Équipement d'un autre site ou d'une autre pièce, ou déjà associé : 409.
- `GET :id/marks/export`, `POST :id/marks/import { version, data, links? }` (sans `links` : contrôle seul). `POST :id/views { version, name, view }`, `DELETE :id/views/:v`.
- `POST /api/auth/accounts/:u/interiors { sites }` (administrateur) : sites dont ce compte voit les pièces ; `interieurs` dans `GET /api/auth/me` et `accounts`. Module `interieurs` ajouté à
  `/api/internet-access` et aux exceptions d'un compte.
- Journal de type `admin` (privé), `deviceId` `jumeaux`.

État d'un repère : `ok`, `free` (à associer), `check` (nouveau scan, position à contrôler), `missing` (équipement retiré), `site`, `room` (rangé ailleurs) ; `gone` remplace les trois derniers pour un
compte qui n'est pas gestionnaire.

**Scène** (`yaxaanaal-scene`, version 1), repère local, mètres, Y vertical :

```json
{ "format": "yaxaanaal-scene", "version": 1, "unit": "m", "axis": "Y-up", "frame": { "origin": [0, 0, 0], "yaw": 0 }, "floor": "sol",
  "groups": [{ "id": "mur-nord", "structure": true, "wall": true, "cut": { "views": ["plan"], "facing": [[[0, 1, 0.05]]] } }, { "id": "cadres", "with": "mur-nord" }],
  "views": [{ "id": "ensemble", "label": "Ensemble", "yaw": -0.7, "pitch": 0.85, "target": [0, 1, 0], "width": 8, "height": 6, "photo": "p0" }],
  "marks": [{ "id": "lampe", "label": "Lampe", "role": "lamp", "at": [1, 2.4, 0], "view": "ensemble" }],
  "states": [{ "node": "abat-jour", "group": "lampes", "mark": "lampe", "on": "#fff2c8", "off": "#d8d2c4" }],
  "light": { "ambient": 1, "axes": [], "sources": [{ "at": [1, 0], "gain": 0.4, "fall": 0.2, "mark": "lampe" }], "bands": [] },
  "scanWalls": { "mur-nord": [3] }, "contacts": [{ "at": [0, 0], "half": [0.4, 0.4], "gain": 0.3, "fall": 8 }] }
```

- `groups` : un élément du modèle aménagé par nom. `cut.views` : vues où il est retiré. `cut.facing` : retiré quand, pour un des ensembles de `[x, z, seuil]`, `x·sin(yaw) + z·cos(yaw) > seuil` partout.
  `with` : suit un autre groupe ; `instead` : visible seulement quand l'autre est retiré ; `flat: false` : absent des vues de dessus.
- `role` : `lamp`, `fridge`, `water`, `tv` ou `other`. `scanWalls` : éléments du scan d'origine qui suivent les mêmes règles de coupe.
- Limites : 200 groupes, 16 vues, 24 repères, 32 éléments allumés, 8 sources, 40 ombres. Un champ non prévu ne passe pas.

**Paquet** (`yaxaanaal-jumeau`, version 1, 64 Mo, `.yaxjumeau.json`) : `{ format, version, twin: { name }, scan: { ref, glb }, furnished, scene, photos: [{ id: "p0", title, image, thumb }] }`, fichiers en
base64. `furnished` et `scene` vont ensemble, ou manquent tous les deux. Aucun équipement ni capteur n'y figure.

## 13. Protection contre les arrêts

- `GET /api/devices/:id/guard` (session) → `{ on, mine }` ; administrateur : `allow`, `idleMin` et `accounts` en plus. `mine` : ce compte peut éteindre l'équipement.
- `POST /api/devices/:id/guard { on, allow, idleMin }` (administrateur). `idleMin` : minutes sans consommation avant l'alerte, 0 (jamais) ou de 15 à 1440, 120 d'office ; un champ absent ne change pas. Fiche d'un équipement : `guarded`.
- `POST /api/devices/:id/switch { on: false, confirm }` : équipement protégé, 403 `reason: guard` si le compte n'est pas autorisé, 409 `reason: confirm` sans `confirm: true`. Une demande sans `on` est
  traitée comme un arrêt. L'allumage ne change pas.
- 409 `reason: guard` : minuterie, planning, arrêt quotidien, délestage, redémarrage échelonné. Scénario et scène : équipement laissé en marche et nommé dans le résultat, sans échec.
- Associer le repère d'un réfrigérateur pose la protection. 409 avec la raison si une minuterie ou un redémarrage échelonné est en place.
- Alertes (`GET /api/alerts`, critiques, module énergie) : `<nom> éteint` (`action: "on"`, tout de suite, ou 30 min après un arrêt à la main par un compte autorisé), `<nom> injoignable` (gardée même quand
  tous les modules le sont), `<nom> ne consomme plus` (allumé, sous `onThresholdW` pendant `idleMin`). Un trou de plus de 10 min dans les mesures remet cette durée à zéro. L'anomalie `sansconso`
  ne juge pas un équipement protégé.

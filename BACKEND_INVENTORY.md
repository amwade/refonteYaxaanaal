# Yaxaanaal : inventaire du backend

Document préparé pour l'audit et la refonte du frontend (archive `Yaxaanaal_Audit.zip`). Établi le 22 déc. 2026 à partir du code
(`backend/core/controller/routeur.js`, les 30 contrôleurs de `backend/modules/*/controller/`, `backend/core/repository/schema.js`) et de
`CLAUDE.md`. Les routes ont été relevées en lisant les contrôleurs : il n'existe **pas de fichier OpenAPI**. Le contrat de lecture
de l'API est figé dans `backend/tests/contrat/reference.json` (champs de chaque réponse de lecture).

Conventions : « libre » = sans session ; « session » = n'importe quel compte connecté ; `operate`, `manage`, `admin` = capacités (§ 5).
Corps JSON sauf mention contraire. Toutes les erreurs sont `{ "error": "message en français" }` avec le code HTTP adapté.
Les noms de champs des corps sont ceux lus par le code ; les structures complètes sont dans les fichiers de service cités.

---

## 1. Architecture

- **Monolithe modulaire** Node ≥ 18, un seul processus. Seule dépendance npm : `pg` (PostgreSQL). Pas de framework HTTP : `http`/`https` natifs.
- `backend/server.js` assemble une application `app` (objet partagé) en appelant dans l'ordre les fonctions `exports.fonctions`/`demarrer`
  de ~40 fichiers de service (`amorcage`, `journal`, `releves`, `cameras`, `alarmes`, `acces`, `comptes`, `envoi`, `bilans`…). Pas d'injection formelle :
  les services s'attachent à `app` (`app.auth`, `app.notifier`, `app.devices`, `app.cameras`, `app.alarms`, `app.access`, `app.meters`…).
- Couches par module : `controller/` (HTTP, droits, lecture du corps), `service/` (règles métier), `adapter/` (protocoles matériel), `repository/`.
- **Un seul routeur** : `core/controller/routeur.js` (`app.handle`). Il enchaîne des contrôleurs qui retournent `SUIVANT` s'ils ne sont pas concernés ;
  fin : 404 `Route inconnue`. Ordre des contrôles : ZKTeco (`/iclock`) → liaison entre sites (`/api/lien`) → redirection HTTPS → session → `/certificat`
  → (`/api/*`) contrôle d'origine (non-GET) → supervision verrouillée → compte « autres sites seulement » → serveur en ligne → `siteGuard` (comptes limités par site)
  → `internetGuard` (accès depuis Internet) → photo mobile → contrôleurs.
- **Stockage** (`core/repository/stockage.js`, seul accès aux données) : fichiers JSON/JSONL dans `backend/data/` par défaut ; avec `stockage.json`,
  mêmes chemins en **PostgreSQL** (un schéma par module) et biométrie chiffrée dans **S3/MinIO**. Écritures en arrière-plan, nouvelle tentative si la base est coupée.
- Interfaces servies par la passerelle elle-même (pas de CORS : aucune en-tête `Access-Control-*`) : supervision `/`, mural `/mural`, mur de caméras `/mur-cameras`,
  connexion `/connexion`, back-office `/admin/` (session obligatoire), `/photo`, `/certificat`.
- Modes : réseau local (PC ou Raspberry Pi), **serveur en ligne** (`config.hosted`, vidéo/recherche réseau limitées), **console centrale** (agrège plusieurs sites),
  **boîtier de site** (Raspberry Pi qui ouvre un WebSocket sortant).
- Tenant : pas de multi-tenant en base. « Site » = unité logique interne (`localSites`) ; une passerelle = un client.

### Dépendances entre modules (sens : A utilise B)

```
comptes   → sites (sites permis), systeme (HTTPS, sessions), alertes (e-mail du mot de passe oublié)
energie   → sites (site de l'appareil, horaires, tarif), alertes (messages, alertes), comptes (auteur), systeme/stockage
alertes   → energie, alarme, acces, video, sites, systeme (alertes() agrège tout via liste.js) ; scénarios commandent energie et video
alarme    → alertes (scénarios, notifications), video (intrusions : images des caméras par zone), sites
acces     → alertes, comptes (sessions pour les noms), sites, video (aucun lien direct)
video     → sites, alertes (images envoyées), systeme (go2rtc), recherche, boîtiers
sites     → comptes (accès par site), energie/alertes (rapport envoyé à la console), systeme (HTTPS, certificat)
recherche → energie, video, alarme, acces (découverte réseau seulement)
systeme   → tout (sauvegarde = config.json + data/ ; surveillance lit l'état de tous les modules)
core      → utilisé par tous : routeur, http, stockage, journal, pdf/xlsx, tunnel, websocket, via
```

---

## 2. Modules métier et fonctionnalités

Statut : **R** = réel (essayé sur du matériel réel), **S** = simulé seulement (essayé sur simulateurs `backend/tools/mock-*.js`), **P** = partiel/incomplet.
« Non vérifié » = écrit d'après la documentation du fabricant, jamais essayé sur l'appareil.

### 2.1 `energie` (domotique et énergie), le plus gros module
| Fonction | Statut | Notes |
|---|---|---|
| Modules relais/mesure Gen2/3/4 (RPC, digest SHA-256), un équipement par canal | **R** (2 modules 1PM Gen3 sur le réseau) | `service/releves.js`, `adapter/shelly.js`, sondage toutes les 10 s |
| Commandes relais : interrupteur, minuterie, arrêt quotidien, code de commande par équipement | R/S | route `switch` : 403 `reason:'code'`, 423 après 5 codes faux |
| Planning hebdomadaire par équipement (horaires du site ou propres, pauses, copie des arrêts dans le module) | R (copie essayée sur une Lampe) | `plannings.js`, `arrets-module.js` |
| Calendrier du site (semaine, jours fériés du Sénégal, périodes) | S (fêtes musulmanes estimées) | `calendrier.js` |
| Mesures, historique 30 j, export XLSX/CSV/PDF | S | `mesures.js`, `export.js`, `rapport-mesures.js` |
| Économies et bilan mensuel (PDF, XLSX, envoi automatique le 1er à 8 h) | S (faux Telegram/SMTP) | `economies.js`, `rapport-bilan.js` |
| Objectif de consommation du mois | S | `economies.js` (`progress`) |
| Courant électrique : coupures, tensions, redémarrage échelonné | S | `courant.js` |
| Capteurs Bluetooth relayés (température, humidité, mouvement, luminosité) | P (un capteur réel vu, rythmes d'envoi inconnus) | `capteurs.js`, `capteurs-releves.js` |
| Compteur général triphasé (puissance souscrite, heures de pointe 19–23 h, qualité du courant) | S (Pro 3EM jamais vu : noms de champs d'après la doc) | `compteurs.js` |
| Délestage du compteur général | S (mode `sim` par défaut ; actif essayé sur simulateurs) | `delestage.js` |
| Détection d'anomalies de consommation | S (seuils non calibrés) | `anomalies.js` |
| Rapprochement avec la facture Senelec | S | `factures.js` |
| Groupe électrogène (contact d'inverseur, entretien, carburant estimé) | S | `groupe.js` ; lecture seule de `input:N` |
| Grille tarifaire paramétrable, Woyofal (prépayé), recharges, prévision | S (taxes non officielles) | `tarifs.js`, `woyofal.js` |
| Modules raccordés par Internet (WebSocket sortant `/m/<jeton>`) | R (une Lampe, réseau local) | `adapter/liens.js`, `adapter/raccordement.js` |
| Historique d'énergie par période (1j, semaine, mois, 12 mois), profil du jour | S | `statistiques.js` |

### 2.2 `video` (vidéosurveillance)
| Fonction | Statut |
|---|---|
| Ajout de caméra toute marque (ONVIF, repli RTSP, détection par IP + identifiants), recherche réseau, ajout groupé | S (19 caméras Hikvision de l'utilisateur, jamais essayées) |
| Vidéo en direct WebRTC/MSE par go2rtc (WebSocket `/api/cameras/:id/live`), image fixe relayée (`snapshot`) | S (caméra simulée H.264) |
| PTZ (ONVIF et ISAPI), préréglages, arrêt de sécurité 1,5 s | S, non vérifié |
| Réglages d'image (luminosité, contraste, jour/nuit…) | S, non vérifié |
| Sorties relais des caméras | S, non vérifié |
| Reconnaissance (personnes, véhicules, plaques) par moteur Python ONNX local (`backend/ia/`) | P (photos publiques seulement) |
| Boîtiers de site (Raspberry Pi, tunnel WebSocket `/b/<jeton>`) | S (aucun Raspberry réel) |
| Mur de caméras (front) | S |

### 2.3 `alarme`
Centrales Hikvision AX PRO (ISAPI, session `sessionLogin`, sondage 3 s) : état, zones, partitions, armement/désarmement/bypass, sorties relais, code de commande
(scrypt, 4–8 chiffres, 5 erreurs → blocage 5 min). **S** (jamais sur une vraie centrale). Alarme liée à la vidéo (`intrusions.js`) : images des caméras par zone à l'intrusion, conservées 30 jours. **S**.

### 2.4 `acces` (contrôle d'accès)
Terminaux Hikvision (ISAPI), Dahua (CGI), ZKTeco (PUSH/ADMS sur `/iclock/*`) : base des personnes centralisée (photo, empreintes, badge, code, portes, validité),
synchronisation, passages toutes les 3 s, ouverture à distance, « porte maintenue ouverte », import, export XLSX/PDF, pointage (horaires par service). **S**
(le DS-K1T342MFWX-E1 réel a servi à diagnostiquer deux erreurs : capture du visage HTTP 400, enregistrement d'empreinte ; **corrections non revérifiées**). Photo par téléphone (QR code, sans session, jeton 10 min).
Biométrie chiffrée AES-256-GCM. Autorisation CDP requise avant usage réel.

### 2.5 `alertes`
Alertes calculées (`service/liste.js` agrège les `alerts()` de tous les modules), envoi **Telegram** et **e-mail SMTP** (`notifications.js`, `envoi.js` : file par destinataire, nouvel
essai, regroupement, niveau/modules/sites par destinataire, second niveau avec escalade), accusé de réception/sommeil, **scénarios** entre modules (`scenarios.js`, `scenarios-moteur.js`),
**rapports programmés** (`rapports-programmes.js`). **S** (faux Telegram et faux SMTP, jamais un vrai bot ni une vraie messagerie).

### 2.6 `comptes`
Comptes, rôles, sessions, double authentification TOTP + codes de secours, mot de passe oublié par code, accès support temporaire, limitation par site, accès aux contenus depuis Internet par module et rôle.
**S**/réel sur le banc ; vraie messagerie et vraies applications TOTP non vérifiées.

### 2.7 `sites`
Plusieurs sites sur une passerelle (`localSites`), **console centrale** (rattachement par clé à usage unique, état poussé chaque minute, commandes de relais à distance), identité du site (adresse, téléphone, logo).
**S** (deux passerelles sur le même PC ; pas entre deux PC).

### 2.8 `systeme`
HTTPS (autorité locale créée par la passerelle ou certificat fourni), sauvegarde chiffrée `.yaxsave` (X25519 + AES-256-GCM, phrase jamais gardée), restauration, sauvegardes automatiques,
surveillance de la plateforme (disque, base, envoi, certificat, vidéo, démarrages), relance. **S**.

### 2.9 `recherche`
Découverte réseau sans identifiants : mDNS, SADP (37020), DHDiscover (37810), XMeye, WS-Discovery, balayage TCP des VLAN configurés. Fonctionne dans les routes `discover`. **R** en lecture seule sur le réseau de l'utilisateur.

---

## 3. Endpoints

Préfixe `/api` sauf mention contraire. Droit minimal indiqué ; **« filtré »** = la vue renvoyée dépend de la session (`full` = session ET sans `?vue=supervision`).
La supervision ajoute `vue=supervision` à ses GET : vue réduite (jamais de nom de personne, d'IP, de MAC, d'identifiant d'appareil).

### 3.0 Contrôles transversaux
- Toute requête non-GET d'une autre origine → 403. Une session voit son délai prolongé par les non-GET (et par `POST /auth/touch`).
- Sans session et poste extérieur (ou « connexion exigée partout ») : tout `/api` → 401 sauf `/auth/*`, `/photo`, `/backup` au premier démarrage.
- Compte « autres sites seulement » : 403 hors `auth`, `sites`, `config`. Compte limité par site : liste blanche (`siteGuard`), `?site=` forcé.
- Serveur en ligne (`hosted`) : les non-GET qui demandent un boîtier → 409.
- Accès depuis Internet : images, commandes, réglages vidéo/alarme/accès refusés (403) aux comptes limités (`internetGuard`).

### 3.1 Authentification et comptes (`comptes/controller/auth.js`, `acces-internet.js`)
| Méthode & route | Droit | Corps / paramètres | Réponse |
|---|---|---|---|
| `GET /auth/me` | libre | | `{ firstRun: 'local'\|'code'\|null, reset: bool, user: { …compte, mustEnroll, can:{operate,manage,admin} } \| null }` |
| `POST /auth/login` | libre | `{ username, password }` | `{ user }` + cookie, ou `{ need2fa: true, ticket }` |
| `POST /auth/login2` | libre | `{ ticket, code }` (TOTP ou code de secours) | cookie + `{ user }` |
| `POST /auth/setup` | libre (PC local, ou réseau local avec code de mise en service) | `{ username, password, name?, email?, code? }` | crée l'administrateur |
| `POST /auth/forgot` | libre | `{ login }` | toujours `{ ok: true }` |
| `POST /auth/reset` | libre | `{ login, code, password }` | `{ ok }` |
| `POST /auth/logout`, `POST /auth/touch` | session | | `{ ok }` / `{ until }` |
| `POST /auth/2fa/start` | session | `{ current }` (mot de passe) | secret TOTP + `otpauth` (rendu une fois) |
| `POST /auth/2fa/enable` | session | `{ code }` | `{ codes: [10 codes de secours] }` |
| `POST /auth/2fa/disable` · `/2fa/codes` | session | `{ current, code }` / `{ current }` | `{ ok }` / `{ codes }` |
| `POST /auth/email` · `POST /auth/password` | session | `{ email, current }` / `{ current, password }` | |
| `GET /auth/accounts` | admin | | `{ accounts, roles, sites, policy, mail… }` |
| `POST /auth/accounts` | admin | `{ username, password, name, role, email?, sites? }` | 201 compte |
| `DELETE /auth/accounts/:u` | admin | | `{ ok }` |
| `POST /auth/accounts/:u/{password,email,role,sites,internet}` · `DELETE /auth/accounts/:u/2fa` | admin | `{ password }`, `{ email }`, `{ role }`, `{ sites: [...] }`, `{ internet: { video\|alarme\|acces: 'allow'\|'state' } }` | |
| `POST /auth/policy` | admin | `{ require2faAdmins }` | |
| `POST\|DELETE /auth/support` | admin | `{ days: 1..7, role }` | mot de passe rendu une fois |
| `GET\|POST /internet-access` | admin | `{ site, module, role, allowed }` | règles d'accès depuis Internet |

Sessions : cookie `yax_session` (HTTP) ou `__Host-yax_session` (HTTPS), HttpOnly, SameSite=Strict, liée à l'IP, 30 min d'inactivité / 12 h au plus. Blocages : 5 erreurs par poste, 10 par identifiant → 423.

### 3.2 Configuration, sites, console (`sites/controller/*`)
| Route | Droit | Détail |
|---|---|---|
| `GET /config` | libre (champs adresse/téléphone réservés à la vue complète) | nom du site, calendrier, tarif, `hosted`, sites, `power`, `pollIntervalSeconds`… |
| `POST /settings` | manage | `{ siteName, week, tariffPerKwh, tariffPlan, currency, site, objectiveKwh, power:{lowV,highV,restartDelaySec,restartStepSec}, address, phone, … }` |
| `GET\|POST\|DELETE /site-logo?site=` | manage | corps = image brute JPEG/PNG ≤ 500 Ko |
| `GET /local-sites` · `POST /local-sites` · `DELETE /local-sites/:id` · `POST /local-sites/:id/attach` | manage / admin / admin / manage | `{ name, hours: 'same'\|'always', tariffPerKwh, buildings }` ; `{ ids }` |
| `GET /sites` · `GET /sites/:id` | session | sites permis, état frais d'un site |
| `POST /sites/:id/switch` | operate | `{ deviceId, on }` (si le site permet les commandes) |
| `POST /sites/invite` · `POST /sites/:id/key` · `POST /sites/:id` · `DELETE /sites/:id` | admin | `{ name, url }` → clé `YAX1-…` ; `{ url }` ; `{ name }` |
| `POST /sites/link` · `POST /sites/link/options` · `DELETE /sites/link` | admin | `{ key }` ; `{ commands, siteUrl }` |
| `POST /lien/rattacher` · `POST /lien/etat` · `GET /lien/attente` · `POST /lien/resultat` · `POST /lien/detacher` | jeton de site (HTTPS seulement) | liaison console ⇄ site ; `attente` = attente longue 25 s |

### 3.3 Équipements, énergie, tarifs (`energie/controller/*`)
| Route | Droit | Corps / notes |
|---|---|---|
| `GET /devices` · `GET /devices/:id` | libre, filtré | liste ou fiche (`frontDevice` sans adresse ni code) |
| `GET /devices/:id/history?hours=` | libre | tranches de 5 min |
| `POST /devices/discover` | admin | `{ networks? }` recherche de modules |
| `POST /devices` | admin | `{ host, password?, name, type, room, building, site, switchId?, via? }` ou `{ internet: true, name, type, … }` → 201 avec `added[]` (+ `linkUrl, linkCode, linkCa` pour Internet) |
| `DELETE /devices/:id` | admin | |
| `POST /devices/:id/{address,password,link,channels}` | admin | `{ address }`, `{ password }`, nouvelle adresse de raccordement, canaux supplémentaires |
| `POST /devices/:id/switch` | operate | `{ on, code? }` ; 403 `reason:'code'`, 423 verrouillé, 409 sans relais |
| `POST /devices/:id/timer` | operate | `{ minutes }` |
| `POST /devices/:id/planning` | manage | `{ planning \| null, copyOffs }` |
| `POST /devices/:id/settings` | manage (`controlCode` : admin) | `{ name, type, room, building, site, autoOffAt: "HH:MM"\|null, onThresholdW: 0..5000\|null, restartAfterCut, shed:{priority 1..3}, controlCode }` |
| `GET /devices/:id/export.xlsx\|export.csv` | manage | |
| `POST /plannings/preview` | manage | `{ planning, autoOffAt }` aperçu 7 jours |
| `GET /calendar` | libre | `?site=` |
| `GET /calendar/suggest?year=` · `POST /calendar/holidays` · `POST /calendar/holidays/senegal` · `DELETE /calendar/holidays/:date` · `POST /calendar/periods` · `POST\|DELETE /calendar/periods/:id` | manage | `{ date, name }`, `{ year }`, `{ name, from, to, week, estimated }` |
| `GET /energy/today` · `GET /energy/history?period=1d\|…&site=` | libre | profil et historique ; 60 s de cache |
| `GET /power` · `POST /power/restart` · `GET /power/report.pdf\|xlsx?month=&site=` | libre / manage / manage | `{ ids, on }` |
| `GET /savings/summary` | libre | chiffres seuls |
| `GET /savings?month=AAAA-MM&site=` · `GET /savings/report.xlsx\|pdf` · `POST /savings/report/send {month}` | manage | 400 sans destinataire, 409 envoi désactivé |
| `GET /export.xlsx\|csv\|pdf` · `GET /export/info` | manage | `?devices=&from=&to=&step=&slot=&slotStart=&slotEnd=&days=` ; 250 000 lignes au plus |
| `GET /sensors` · `GET /sensors/:id/history?hours=` | libre (réduit) | |
| `POST /sensors/discover` · `POST /sensors` · `DELETE /sensors/:id` | admin | `{ addr, host, name, building, room, site }` |
| `POST /sensors/:id/settings` | manage | `{ name, building, room, tempMin, tempMax }` |
| `GET /meters` | libre (réduit : `shed:{mode,count}`) | compteurs généraux |
| `GET /meters/:id/curve?hours=24\|168` · `/profile?days=7\|30` | libre | |
| `POST /meters` · `POST /meters/:id/settings` · `POST /meters/:id/link` · `DELETE /meters/:id` | admin | `{ host, password, name, site, via, internet }`, `{ alertPct, … }` |
| `POST /meters/:id/contract` | manage | `{ subscribedKw, peakStart, peakEnd, tariff… }` |
| `GET /meters/:id/export.csv?from=&to=` · `report.pdf\|xlsx?month=` | manage | |
| `GET\|POST /meters/:id/invoices` · `DELETE /meters/:id/invoices/:factureId` | manage | période, kWh, pointe, hors pointe, puissance max, souscrite, prime fixe, pénalités, taxes, total |
| `GET\|POST /meters/:id/shed` | manage | `{ mode: off\|sim\|on, startPct, backPct, holdMin, pauseSec }` |
| `GET /generator` · `POST /generator/{settings,serviced,refill}` | libre (état) / manage | `{ levelL }` pour `refill` |
| `GET /anomalies?site=&status=open\|ignored\|resolved` · `/anomalies/count` · `/anomalies/:id/series` | session | |
| `POST /anomalies/run\|settings` · `POST /anomalies/:id/ignore\|reopen` | manage | `{ days: 7\|30\|90, reason }` |
| `GET /tariff-grid` · `POST\|DELETE /tariff-grid` | manage / admin | grille CRSE paramétrable |
| `GET /recharges?site=` · `POST /recharges` · `POST /recharges/simulate` · `POST /recharges/reading` · `DELETE /recharges/:id` · `GET /recharges/summary` | manage (`summary` libre) | recharges Woyofal |

### 3.4 Vidéosurveillance (`video/controller/*`)
| Route | Droit | Détail |
|---|---|---|
| `GET /video` | libre | état go2rtc |
| `GET /cameras` · `GET /cameras/:id` | libre, filtré | sans flux ni IP en supervision |
| `POST /cameras/discover` | admin | `{ networks? }` |
| `POST /cameras` | admin | `{ host, username, password, name?, room?, rtspPort?, site?, via?, batch? }` ; échec `reason: auth\|duplicate\|probe` |
| `DELETE /cameras/:id` | admin | |
| `POST /cameras/:id/settings` | manage | `{ name, room, … }` |
| `POST /cameras/:id/controls` | admin | |
| `POST /cameras/:id/ptz` | operate | commande de mouvement |
| `GET\|POST /cameras/:id/presets` · `POST …/presets/:p/goto` · `DELETE …/presets/:p` | session / manage / operate / manage | |
| `GET\|POST /cameras/:id/image` · `POST …/image/restore` | manage | réglages d'image |
| `POST /cameras/:id/relays` · `POST /cameras/:id/relays/:jeton` | admin / session | `{ active }` |
| `GET /cameras/:id/snapshot` | libre, filtré | JPEG, cache 1 s |
| **WebSocket** `/api/cameras/:id/live?stream=main\|sub` | session si poste extérieur | relayé vers go2rtc |
| `GET /go2rtc/video-rtc.js` | libre | lecteur |
| `GET\|POST /detection` · `GET /detection/events?genre=&camera=&plaque=&avant=` · `GET /detection/events/:id/image` · `DELETE /detection/events` · `POST /detection/vehicles` · `DELETE /detection/vehicles/:id` | operate ; POST/véhicules : manage ; DELETE events : admin | `{ actif, joursGardes, alertes, cameras }` ; `{ plaque, libelle }` |
| `GET /boxes` · `POST /boxes` · `POST /boxes/:id/code` · `POST /boxes/:id/scan` · `DELETE /boxes/:id` | manage / admin | `{ name }` → code rendu une fois ; scan `{ kind: modules\|cameras\|alarm\|access }` |
| `GET /intrusions` · `POST /intrusions/links/:alarmId` · `GET /intrusions/:id/:n` · `DELETE /intrusions/:id` | manage | `{ zones: { "<zone>": ["<caméra>"] } }` |

### 3.5 Alarme (`alarme/controller/alarmes.js`)
`GET /alarms` (libre, filtré) · `GET /alarms/:id` · `POST /alarms/discover` (admin) · `POST /alarms` (admin ; `{ host, username, password, name, site, via }`) · `DELETE /alarms/:id` (admin ; `{ code }`) ·
`POST /alarms/:id/command` (session + `operate`) `{ action: arm|disarm|bypass|output, subsystem, mode: away|stay, zone, bypass, output, on, code }` (code 4–8 chiffres obligatoire) · `POST /alarms/:id/address` (admin).

### 3.6 Contrôle d'accès (`acces/controller/acces.js`, `zkteco.js`)
| Route | Droit | Détail |
|---|---|---|
| `GET /access` | libre, filtré (sans nom) | terminaux et état |
| `GET /access/events` | libre, filtré | passages |
| `GET /access/attendance-today` | libre | chiffres du jour seulement |
| `GET /access/attendance?date=` · `/attendance/month?ym=` · `GET\|POST /attendance/settings` · `POST /attendance/fix` · `POST /attendance/export.xlsx` | manage | `{ userId, date, arrival, departure, reason, note }` ; `{ tolerance, service, week }` |
| `POST /access/export.xlsx` · `POST /access/export.pdf` | manage | `{ days }` |
| `GET\|POST /access/users` · `POST\|DELETE /access/users/:id` | manage | personne : nom, matricule, service, badge, code, portes, validité, suspension |
| `GET\|POST\|DELETE /access/users/:id/face` · `POST /access/users/:id/link` | manage | photo ; `link` crée le QR de la photo mobile |
| `POST /access/users/:id/fingers` · `DELETE /access/users/:id/fingers/:n` | manage | `{ terminal, finger }` |
| `POST /access/terminals/discover` · `POST /access/terminals` · `DELETE /access/terminals/:id` | admin | `{ host, username, password, brand: hikvision\|dahua\|zkteco, site, via }` |
| `POST /access/terminals/:id/{open,hold,import,sync,address}` | manage/admin | `{ door }`, `{ door, on }` |
| `GET\|POST /photo` (sans session) | jeton `X-Yax-Lien` | `{ photo }` |
| `/iclock/*` | terminaux ZKTeco | protocole PUSH/ADMS, hors `/api` |

### 3.7 Alertes, notifications, scénarios, rapports (`alertes/controller/*`)
| Route | Droit | Détail |
|---|---|---|
| `GET /alerts` | session | « À traiter » ; réduit pour la supervision |
| `POST /alerts/ack\|unack\|snooze` | operate (snooze : manage) | `{ key, hours }` ; jamais pour une critique d'alarme/accès |
| `GET /events` | session | journal ; `login`/`account` réservés aux administrateurs ; types privés masqués en supervision |
| `GET /notifications` · `POST /notifications` | admin | `{ enabled }` |
| `POST /notifications/telegram` · `…/telegram/chats` · `…/email` · `…/escalation` | admin | `{ token }` ; `{ host, port, secure, username, password?, fromAddress, fromName }` ; `{ scope: off\|security\|critical }` |
| `POST /notifications/recipients` · `POST\|DELETE /…/:id` · `POST /…/:id/test` | admin | `{ channel: telegram\|email, to, name, level, modules, report, backup, sites, escalateAfter, enabled }` |
| `GET\|POST /scenarios` · `POST\|DELETE /scenarios/:id` · `POST /scenarios/:id/run` | manage | `{ name, enabled, when:{kind, alarm, subsystem, mode, terminals, minutes, …}, offHoursOnly, then:{switch, types, devices, cameras} }` |
| `GET\|POST /scheduled-reports` · `POST\|DELETE /scheduled-reports/:id` · `POST …/:id/run` | manage | rapport, fréquence, heure, format, destinataires |

### 3.8 Système (`systeme/controller/*`)
`GET /https` · `POST /https { force, frontLogin }` (admin) · `GET /certificat/info.json` · `GET /certificat/yaxaanaal-autorite.crt` (libres) ·
`GET /backup` · `POST /backup/key { passphrase, replace }` · `POST /backup/key/check` · `POST /backup/download` · `POST /backup/auto { enabled, frequency, hour, keep, dir }` · `POST /backup/run` · `GET /backup/files/:nom` · `POST /backup/inspect` (corps = fichier brut, phrase dans `X-Yax-Phrase`) · `POST /backup/restore { token }` → 202 + redémarrage (tous admin ; `inspect`/`restore` aussi au premier démarrage depuis `localhost`) ·
`GET /health` · `POST /health/settings { diskWarnPct, diskCritPct }` (admin).

---

## 4. Temps réel

Il n'y a **pas de WebSocket ni de SSE vers les interfaces pour les données** : les écrans interrogent l'API par sondage (relevés toutes les 10 s côté serveur ; l'interface relit
selon l'écran : état des équipements, alarmes toutes les quelques secondes, `/config` toutes les 5 min, session chaque minute). Seuls canaux persistants :

| Canal | Sens | Auth | Usage |
|---|---|---|---|
| `WS /api/cameras/:id/live?stream=main\|sub` | navigateur → passerelle → go2rtc (127.0.0.1) | session si poste extérieur ; garde par site et accès Internet ; 423 si identifiants refusés | vidéo WebRTC/MSE |
| `WS /m/<jeton>` (HTTPS seulement) | module → passerelle | jeton aléatoire (empreinte gardée), liste fermée de méthodes RPC | modules raccordés par Internet |
| `WS /b/<jeton>` (HTTPS seulement) | boîtier → passerelle | jeton | tunnel TCP multiplexé (`core/tunnel.js`) vers caméras/centrale/terminaux d'un site |
| `GET /lien/attente` | site → console | jeton de site | attente longue 25 s pour recevoir des commandes |
| `/iclock/*` | terminal ZKTeco → passerelle | IP enregistrée | PUSH |
| WebRTC UDP 8555 | navigateur ↔ go2rtc | | média |

Conséquence pour la refonte : l'interface ne dispose d'aucun flux d'événements ; un frontend réactif doit soit garder le sondage, soit demander l'ajout d'un canal (SSE) côté backend.

---

## 5. Rôles et permissions

| Capacité | Rôles qui l'ont | Exemples |
|---|---|---|
| (libre) | tout le monde, mais vue réduite (supervision) et fermée depuis l'extérieur sans session | `GET /devices`, `/config`, `/energy/*`, `/savings/summary`, `/calendar`, `/meters` (réduit) |
| session | tout compte connecté | `/alerts`, `/events`, `/sites`, `/anomalies` |
| `operate` | opérateur, gestionnaire, administrateur | relais (`switch`, `timer`), alarme (`command`), PTZ, ouverture de porte, détection (lecture), accusé de réception |
| `manage` | gestionnaire, administrateur | réglages du site, plannings, calendrier, fiches, scénarios, rapports, exports, personnes et pointage, compteurs (contrat, facture, délestage), intrusions |
| `admin` | administrateur | comptes, ajout/retrait de modules, caméras, centrales, terminaux, capteurs, envoi des alertes, HTTPS, sauvegarde, accès Internet, console centrale, `health` |

Règles ajoutées : le compte `support` (accès temporaire) ne gère aucun compte ; un compte `local:<site>` est limité à des sites de la passerelle ; un compte sans `local` n'a que la page *Sites* ;
la supervision (`vue=supervision`) ne montre jamais de nom, matricule, IP, MAC, identifiant de module ; les routes d'`/api/auth/*` ne réclament pas de session, sauf celles listées plus haut.
La double authentification est exigée des administrateurs si la politique `require2faAdmins` est active (session `mustEnroll` limitée aux routes d'authentification).

---

## 6. Modèles de données

Pas d'ORM : documents JSON. Tables PostgreSQL (`backend/core/repository/schema.js`) : un schéma par module (`sites, comptes, energie, mesures, video, alarme, acces, alertes, journal`).

| Sorte | Tables | Contenu |
|---|---|---|
| Document `(espace, chemin, contenu json, maj)` | `sites.documents`, `comptes.documents`, `energie.documents`, `alertes.documents`, `acces.documents` | `economies.json`, `courant.json`, `plannings.json`, `notifications.json`, `scenarios.json`, `sites.json`, `anomalies.json`, `delestage.json`, `groupe.json`, `factures.json`, `intrusions.json`, `rapports-programmes.json`, `recharges.json`… |
| Liste `(espace, position, id, donnees json)` | `energie.equipements, capteurs, compteurs, liaisons` · `video.cameras` · `alarme.centrales` · `acces.terminaux, personnes` · `alertes.scenarios` · `sites.sites_locaux` · `comptes.comptes` | issues de `config.json` (`devices`, `sensors`, `meters`, `links`, `cameras`, `alarms`, `accessTerminals`, `scenarios`, `localSites`) |
| Lignes `(espace, chemin, n, ts, donnees json)` | `journal.evenements`, `acces.passages`, `mesures.releves`, `mesures.capteurs`, `video.detections` | JSONL : événements, passages, mesures par tranche de 5 min (30 j) |
| Autres | `sites.espaces`, `acces.fichiers` ; objets S3 : biométrie chiffrée | |

Formes principales (pas de schéma formel ; voir `config.exemple.json` et `tests/contrat/reference.json`) :
- **Équipement** (`config.devices[]`) : `id, name, host (ou "lien:<id>"), password, type (ac|light|…), room, building, site, switchId, meterOnly, via, autoOffAt, planning{mode,…,pauses}, copyOffs, moduleJobs, onThresholdW, restartAfterCut, controlCode(Salt|Hash), shed{priority}`.
- **Caméra** : `id, name, host, username, password, streams[], room, site, via, relayState, imageBefore, zoneCameras…`. **Centrale** : `id, name, host, username, password, codeHash/codeSalt, site, zoneCameras`. **Terminal** : `id, host, brand, site, via…`.
- **Compte** (`comptes.json`) : `username, name, role, hash/salt (scrypt), email, totp{secret,since,lastStep,backup[]}, sites[], internet{}, support`.
- **Destinataire** : `id, channel, to, name, level, modules[], report, backup, sites[], escalateAfter, enabled`.
- **Personne (accès)** : base chiffrée AES-256-GCM (`data/acces/cle.bin`), photo/empreintes en objets chiffrés.
- Pas de migrations versionnées : `CREATION` du schéma est idempotent (`CREATE … IF NOT EXISTS`) et un import des fichiers existants a lieu au premier démarrage avec la base.

---

## 7. Intégrations IoT et matériel

| Appareil | Protocole | Fichiers | Statut |
|---|---|---|---|
| Modules relais/mesure Gen2+ | HTTP RPC `/rpc/<Méthode>`, digest SHA-256 ; WebSocket sortant | `energie/adapter/shelly.js`, `liens.js` | R (2 modules + une Lampe) |
| Compteur triphasé Pro 3EM | RPC `EMData`, `EM` | `energie/service/compteurs-releves.js` | S |
| Capteurs Bluetooth (BTHome) | via `Shelly.GetComponents` d'un module | `capteurs.js` | P |
| Caméras IP | ONVIF (SOAP + WS-Security), RTSP Digest, ISAPI image/PTZ, go2rtc | `video/adapter/camera.js, ptz.js, image.js, go2rtc.js` | S |
| Centrales AX PRO | ISAPI local | `alarme/adapter/ax-pro.js` | S |
| Terminaux d'accès | ISAPI (Hikvision), CGI (Dahua), PUSH (ZKTeco) | `acces/adapter/*` | S (partiellement diagnostiqué sur un lecteur réel) |
| Moteur de reconnaissance | Python ONNX local, appelé par la passerelle | `backend/ia/moteur.py`, `video/adapter/ia.js` | P |
| Boîtier de site | WebSocket sortant + tunnel TCP | `core/tunnel.js`, `video/adapter/boitiers.js`, `tools/boitier.js` | S |
| Telegram, SMTP | HTTPS `api.telegram.org`, SMTP (STARTTLS/SSL) écrit à la main | `alertes/service/notifications.js` | S (faux services) |

Simulateurs : `backend/tools/mock-shelly.js`, `mock-camera.js`, `mock-alarm.js`, `mock-access.js`. Outils : `raccordement.js`, `diagnostic.js` (lecture seule), `boitier.js`, `sauvegarde.js`.

---

## 8. Synthèse : réel, simulé, incomplet

- **Réel** : modules relais (lecture, commandes, planning copié), recherche réseau, interface web, HTTPS local, déploiement d'un serveur en ligne, essai d'un module raccordé par Internet.
- **Simulé seulement** : caméras (aucune vraie ajoutée), alarme, accès, compteur triphasé, envoi Telegram/e-mail, sauvegarde sur un vrai PC neuf, plusieurs sites entre deux PC, boîtier sur Raspberry Pi, délestage actif, groupe électrogène, capteurs sur la vraie passerelle.
- **Incomplet / à noter pour le frontend** : pas de flux d'événements (sondage) ; pas de fichier OpenAPI ; incompatibilité entre `frontend/pages/` (anciens écrans, référence des comparaisons) et `frontend/src/` (Vue 3) ; bouton de prise en charge dans Telegram non fait ; « Voir les caméras de la zone » depuis l'alerte d'intrusion non fait ; compte limité par site sans carte d'intrusions ; pas de PDF pour le pointage ; 1 seul groupe électrogène par site ; thème clair et 375 px de plusieurs écrans non vus ; tout ce que `CLAUDE.md` marque « Non vérifié ».
- **Sécurité connue** : HSTS et CSP `script-src` absents ; audit complet dans `docs/audit-securite-2026-12.md`.

---

## 9. Contenu de l'archive

`CLAUDE.md` (contexte et historique détaillé de chaque fonction), `README.md`, `docs/` (architecture, audit de sécurité, catalogue, vérification du matériel, mise en service, offre, contrat, guide utilisateur sans captures),
`backend/` (code source, `config.exemple.json`, `stockage.exemple.json`, tests d'API et unitaires qui servent de spécification, `tests/contrat/reference.json`), `frontend/` (sources Vue 3 `src/`, anciennes pages `pages/`, tests), `deploiement/`, `docker/`, `.github/`, `.claude/` (agents et méthodes).
Exclus : `node_modules`, `bin/` (go2rtc), `backend/ia/modeles` et `.venv`, `config.json`, `data/`, `stockage.json`, `*.yaxsave`, `frontend/dist`, certificats et clés, captures du guide utilisateur, `.git`.

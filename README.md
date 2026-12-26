# Yaxaanaal — passerelle Shelly, caméras, alarmes et contrôle d'accès

Petit serveur à lancer sur un PC (ou un Raspberry Pi) **du même réseau que le Shelly**.
Il interroge le Shelly toutes les 10 s, calcule des moyennes par tranches de **5 minutes**,
garde l'historique sur le disque (30 jours) et affiche le tableau de bord Yaxaanaal.
Il relaie aussi la vidéo en direct et l'image des caméras IP du réseau, toutes marques (§ 9),
pilote les centrales d'alarme Hikvision AX PRO / AX Hybrid PRO (§ 10) et gère le contrôle d'accès : terminaux à
reconnaissance faciale, empreinte, badge ou code Hikvision, Dahua et ZKTeco, avec la base des personnes autorisées (§ 11).

```
Navigateur ──► http://<PC>:3000 ──► passerelle (Node.js) ──► http://10.10.130.1/rpc/...  (lampe)
                                                           └─► http://10.10.130.4/rpc/...  (climatiseur)
```

Pourquoi une passerelle ? Une page web publiée sur Internet (https) ne peut pas appeler directement
un appareil en `http://10.10.130.x` du réseau local : le navigateur le bloque. La passerelle sert la page
et parle au Shelly depuis le réseau local.

## 1. Vérifier les Shelly (2 minutes)

Deux Shelly sont préconfigurés : **Lampe** (10.10.130.1) et **Climatiseur** (10.10.130.4).
Depuis un navigateur du même réseau, ouvrez pour chacun (ici la lampe ; remplacez par `.4` pour le climatiseur) :

- `http://10.10.130.1` → l'interface web du Shelly doit s'afficher
- `http://10.10.130.1/rpc/Shelly.GetDeviceInfo` → doit contenir `"gen": 3` et `"app": "S1PMG3"`
- `http://10.10.130.1/rpc/Switch.GetStatus?id=0` → doit contenir `apower` (W), `voltage` (V), `aenergy.total` (Wh)

> Note : `.1` est souvent l'adresse de la box/du routeur. Si la page affichée n'est pas celle du Shelly,
> retrouvez sa vraie adresse dans l'application Shelly (Paramètres de l'appareil → Wi-Fi) ou dans la liste DHCP du routeur.
> Pensez à réserver l'adresse (bail DHCP fixe) pour qu'elle ne change pas.

## 2. Installer et lancer

Prérequis : **Node.js 18 ou plus récent** (https://nodejs.org). Le plus simple : `node backend/demarrer.js`, qui prépare tout puis lance la passerelle. Sans base de données, aucune dépendance npm ; avec PostgreSQL et S3
(§ 25), lancer une fois `npm ci` dans `backend/`.
Pour la vidéo en direct des caméras : le programme **go2rtc** dans `bin/` (voir § 9). Sans lui, tout fonctionne avec l'image fixe.

```bash
cd yaxaanaal-shelly
cp config.exemple.json config.json            # première fois seulement : config.json n'est pas dans le dépôt
node server.js
```

Puis ouvrez **http://localhost:3000** (ou `http://<IP-du-PC>:3000` depuis un autre poste ou un téléphone du réseau).
La même application répond aussi en **HTTPS** sur le port **3443** (`https://<IP-du-PC>:3443`), après installation du
certificat de la passerelle sur chaque appareil (§ 17).
Sous Windows, autorisez Node.js dans le pare-feu quand il le demande (ports 3000 et 3443).

### Supervision et espace client

L'interface a deux parties :

| | Adresse | Accès | Contenu |
|---|---|---|---|
| **Supervision** | `http://<PC>:3000/` | libre sur le réseau local ; connexion exigée depuis l'extérieur (et partout si l'option est cochée, § 17) | Consultation seule, en direct : énergie et courbes, vidéo, état des alarmes et des zones, état des portes et pointage **sans le nom des personnes**. Les interrupteurs montrent la position des relais, sans commande possible. Alertes et journal seulement si le poste a une session ouverte (voir ci-dessous) |
| **Espace client** | `http://<PC>:3000/admin/` | après connexion sur `/connexion`, selon le **rôle** du compte | Toutes les commandes et la gestion : allumer, éteindre, programmer l'arrêt, armer et désarmer, ouvrir une porte ; ajouter, modifier ou retirer modules, caméras, centrales, terminaux et personnes ; rapports et exports ; réglages des sites ; comptes |

**Guides d'utilisation** : un par profil (supervision, opérateur, gestionnaire de site, administrateur, super administrateur
de la console), en pages web et en PDF, dans `docs/guides/` (ouvrir `index.html`). Textes dans `contenu/`, assemblés par
`node docs/guides/generer.mjs`.

**Trois présentations** : l'espace client s'affiche en **Connect Home** (clair, menu en haut), **Nexus** (sombre, menu à
gauche) ou **Control Center** (clair, menu à gauche). Elles se choisissent dans le bandeau noir du haut ; le choix est gardé sur chaque poste, et
l'administrateur règle celle proposée d'office (*Administration → Passerelles et intégrations*). Connect Home ne montre pas
*Administration*.

**Menus** : *Tableau de bord*, *Sites et espaces*, *Domotique*, *Énergie*, *Automatisations*, *Sécurité*, *Alertes*,
*Rapports*, *Maintenance*, *Administration*. Chaque menu a ses sections ; un compte ne voit que celles que son rôle permet.
La nouvelle place des anciennes fonctions est décrite dans `docs/refonte/SUIVI.md`.

**Premier compte** : ouvrez **http://localhost:3000/connexion sur le PC de la passerelle lui-même**. Tant qu'aucun compte
n'existe, la page propose de créer le premier (nom, identifiant, adresse e-mail facultative, mot de passe de 8 caractères au
moins). Pour un boîtier sans écran, la page s'ouvre aussi depuis un **poste du réseau local** : elle demande alors le **code de
mise en service** (12 signes, créé au premier démarrage, voir § 22). Ce premier compte ne peut jamais être créé depuis
l'extérieur, ni à travers un tunnel ou un proxy installé sur le PC. Il est **administrateur**. Les comptes suivants se créent
dans *Administration → Utilisateurs et rôles*, avec leur rôle :

| Rôle | Peut faire |
|---|---|
| **Opérateur** | Consulter l'espace client (vue d'ensemble, équipements, caméras, alarme, passages et terminaux), traiter les alertes, allumer, éteindre, poser une minuterie, armer et désarmer (code de la centrale en plus), ouvrir ou maintenir une porte |
| **Gestionnaire de site** | En plus : paramètres du site, horaires, jours fériés, plannings et arrêts quotidiens, fiches des équipements et des caméras, scénarios, personnes du contrôle d'accès, rapports, bilan et exports, redémarrage échelonné |
| **Administrateur** | Tout : en plus, comptes et rôles, ajout et retrait des modules, caméras, centrales et terminaux, recherche des caméras, envoi des alertes (Telegram, e-mail), accès à distance et HTTPS, sauvegarde et restauration, interfaces web des appareils |

Les comptes créés avant les rôles sont devenus administrateurs. Il reste toujours au moins un administrateur et personne ne
change son propre rôle ; changer le rôle d'une personne ferme ses sessions. Le journal des connexions et des comptes n'est
montré qu'aux administrateurs.

**Mot de passe oublié** : *Mot de passe oublié* sur la page de connexion envoie un code valable 30 minutes à l'adresse e-mail
du compte, par la messagerie réglée dans *Alertes → Destinataires* (§ 22). Sans adresse ni messagerie, un administrateur le
réinitialise dans *Administration → Utilisateurs et rôles → Modifier*. S'il n'y a qu'un compte et aucune adresse : arrêtez la passerelle,
supprimez `data/comptes.json`, redémarrez et recréez le premier compte depuis `http://localhost:3000/connexion` (les
appareils, la base des personnes et l'historique sont conservés).

**Vocabulaire de l'interface** : les interfaces ne nomment pas la marque des modules de mesure et de relais. Elles parlent de
« module » (le boîtier Wi-Fi) et d'« équipement » (chaque appareil suivi, un par relais). La marque reste dans ce README et
dans le code (`lib/shelly.js`).

### Relais et interrupteurs

Chaque module qui dispose d'un relais a son interrupteur :

| Module | Interrupteur | Particularités |
|---|---|---|
| **Shelly** | un par canal de relais : 1PM, 2PM (2), Pro 4PM (4)… | À l'ajout d'un Shelly à plusieurs relais, chaque canal devient un équipement (« Bureau — relais 1 », « Bureau — relais 2 »). Un canal retiré se rajoute depuis la carte d'un autre canal du même Shelly (« Ajouter le relais 2 »). Les Shelly de mesure seule (PM Mini) n'ont pas d'interrupteur : étiquette « mesure seule » |
| **Centrale d'alarme** | une par sortie relais (modules de sortie AX PRO : gâche, éclairage…) | Le code de la centrale est demandé à chaque commande, comme pour armer |
| **Caméra** | une par sortie d'alarme ONVIF, toutes marques | Une sortie « impulsion » (monostable) revient seule au repos après sa durée. ONVIF ne permet pas de lire l'état : la plateforme affiche celui de la dernière commande |
| **Terminal d'accès** | « Porte maintenue ouverte » par porte (Hikvision, Dahua, ZKTeco) | Confirmation demandée. Tant que la porte est maintenue ouverte, une alerte reste dans *À traiter* |

Les commandes sont dans l'espace client seulement. La **supervision** montre tous les équipements avec leur interrupteur et
leur état, mais aucun ne se manœuvre depuis cet écran, avec ou sans session (demande de l'utilisateur, 24 déc. 2026). Une
session ouverte ajoute la cloche, *À traiter* et le journal ; sans session, l'API les refuse (401). Même connectée, la
supervision n'affiche ni nom de personne ni auteur des actions. Chaque commande est inscrite au journal avec son auteur.

**Objectif de consommation du mois** (*Sites et espaces → Sites et bâtiments*, gestionnaire ou administrateur) : un nombre de kWh
par site. La case *Consommé en <mois>* du tableau de bord montre la part atteinte et, à partir de 5 journées de mesures,
la consommation attendue en fin de mois au rythme actuel. Une alerte part à 80 %, une autre au dépassement (*À traiter*,
Telegram et e-mail des destinataires du module énergie), et le bilan mensuel reprend l'objectif. Le chiffre ne compte que
les équipements suivis par un module : ce n'est pas la consommation de la facture du bâtiment.

**Filtrer les équipements** (*Domotique → Équipements*) : *Tous*, *En marche*, *Hors horaires*, *Hors ligne*, chacun avec son
nombre parmi les équipements du bâtiment, de la pièce et de la recherche en cours. Le choix revient à *Tous* au
rechargement de la page.

**Éteindre une pièce ou un bâtiment** (supervision, poste connecté) : bouton *Éteindre* sur le titre d'un bâtiment du
tableau de bord et d'un groupe de *Domotique → Équipements* (regroupement par bâtiment ou par pièce) ; sans regroupement,
choisir une pièce fait apparaître *Éteindre la pièce* dans la barre. Une liste à cocher précède l'arrêt : les éclairages
et les climatiseurs en marche sont cochés, les autres équipements non (réfrigérateur, serveur…). Les équipements hors
ligne ne sont pas proposés et ceux sans relais sont signalés, à éteindre sur place.

**À vérifier sur le matériel** (fonctionnel sur les simulateurs, pas encore essayé sur un appareil réel) : sorties relais
des centrales AX PRO (`/ISAPI/SecurityCP/status/outputStatus` et `/ISAPI/SecurityCP/control/outputs/{id}`), sorties ONVIF
des caméras (`GetRelayOutputs`, `SetRelayOutputState`), porte maintenue ouverte chez Hikvision (`alwaysOpen` puis
`resume`), Dahua (`AccessControl[n].State`) et ZKTeco (`CONTROL DEVICE`). Les noms de commandes varient selon le
firmware : si une commande est refusée, le message d'erreur s'affiche et rien n'est modifié dans la plateforme.

## 3. Configuration (`config.json`)

| Clé | Rôle |
|---|---|
| `devices[].host` | Adresse IP du Shelly (lampe `10.10.130.1`, climatiseur `10.10.130.4`) |
| `devices[].type` | Appareil branché : `light`, `ac`, `outlet`, `heater`, `pump`, `other` (icône et libellé) |
| `devices[].onThresholdW` | Puissance au-delà de laquelle l'appareil compte comme « allumé » (3 W par défaut) |
| `devices[].password` | Mot de passe si vous avez activé la protection sur le Shelly (utilisateur `admin`, authentification digest SHA-256) |
| `devices[].switchId` | Canal du relais (0 pour un 1PM ; 0 et 1 pour un 2PM, un équipement par canal) |
| `devices[].meterOnly` | `true` pour un Shelly de mesure seule (PM Mini), sans relais : posé automatiquement à l'ajout |
| `pollIntervalSeconds` | Fréquence de lecture (10 s par défaut) |
| `bucketMinutes` | Taille des tranches de la courbe (5 min) |
| `retentionDays` | Durée de conservation de l'historique |
| `tariffPerKwh` | Prix du kWh (ex. tarif Senelec de votre contrat). `null` = coût non affiché |
| `calendar` | Calendrier du site (§ 16) : `week` (horaires d'ouverture par jour, 3 plages au plus), `holidays` (jours fériés), `periods` (ramadan, vacances…). Sert à repérer la consommation hors horaires |
| `occupancy` | Ancienne forme (`start`, `end`, `days`) : convertie en `calendar.week` au premier démarrage, puis tenue à jour comme résumé |
| `siteName` | Nom du site affiché dans le menu |
| `devices[].autoOffAt` | Arrêt automatique chaque jour à cette heure (se règle aussi depuis l'espace client) |
| `devices[].planning` | Planning hebdomadaire de l'équipement (§ 16) : suivre les horaires du site ou horaires propres |
| `video.go2rtc` | Chemin du programme go2rtc (par défaut `bin/go2rtc`, `bin/go2rtc.exe` sous Windows) |
| `video.webrtcPort` | Port WebRTC de la vidéo en direct (8555 par défaut, TCP et UDP) |
| `video.apiPort` | Port interne de go2rtc, sur 127.0.0.1 seulement (1984 par défaut) |
| `alarmPollSeconds` | Fréquence de lecture de l'état des centrales d'alarme (3 s par défaut) |
| `accessTerminals` | Terminaux de contrôle d'accès, ajoutés depuis l'espace client (contient leurs mots de passe) |
| `accessLogDays` | Durée de conservation du journal des passages (90 jours par défaut) |
| `https` | HTTPS (§ 17) : `enabled` (`false` pour le couper), `port` (3443 par défaut ; `HTTPS_PORT` dans l'environnement le remplace), `force` (HTTPS obligatoire sur le réseau local, se règle dans l'espace client) |
| `security.frontLogin` | `true` : connexion exigée pour la supervision même sur le réseau local (se règle dans l'espace client) |

Le nom du site, les horaires d'ouverture, les jours fériés, les périodes particulières, le tarif et la monnaie se règlent aussi dans *Sites et espaces → Sites et bâtiments* et *Domotique → Horaires et plannings*.
Les comptes de l'espace client sont dans `data/comptes.json` (mots de passe hachés scrypt, adresses e-mail, clés de la double
authentification, empreintes des codes de secours ; fichier lisible par le seul compte qui lance la passerelle), pas dans
`config.json`. Le code de mise en service est dans `data/mise-en-service.json` (0600), effacé dès que le premier compte existe.
Ces fichiers, `config.json` et les fichiers d'état de `data/` s'écrivent d'un bloc (fichier temporaire, écriture sur le disque,
puis renommage) : une coupure de courant pendant l'écriture laisse l'ancienne version entière.

Les autres Shelly (Gen2/Gen3/Gen4) s'ajoutent depuis l'espace client : **Domotique → Équipements → Ajouter**.
La fenêtre cherche d'elle-même les modules du réseau (voir « Recherche sur le réseau » au § 5) : un clic sur l'un d'eux
remplit son adresse. La passerelle teste la connexion avant d'enregistrer l'appareil dans `config.json`.

## 4. Ce qui est mesuré

À chaque lecture (`Shelly.GetStatus`) : état du relais, puissance active, tension, courant, fréquence,
facteur de puissance, température interne, compteur d'énergie cumulée, signal Wi-Fi, durée de fonctionnement.

Pour chaque tranche de 5 min : puissance moyenne et maximale, énergie consommée (différence du compteur
`aenergy.total` du Shelly, donc exacte même entre deux lectures), tension, courant et température moyens.
Les données sont dans `data/<id>.jsonl` (une ligne par tranche) et exportables en CSV depuis l'interface.

## 5. Fonctions de la plateforme

Tout ce qui se consulte est sur la supervision ; tout ce qui agit (commande, ajout, réglage, export) est dans l'espace client.

- **Jumeaux numériques (déc. 2026)** : dans *Domotique*, l'onglet *Jumeau numérique* de la pièce choisie la montre en 3D, avec un repère numéroté par
  équipement, son état, sa puissance et ses commandes. Une pièce s'ajoute depuis l'écran, par un scan GLB ou un paquet, sans toucher au code. Aucune photo
  n'est affichée ; les pièces ne sont vues que des comptes autorisés, site par site ; personne ne l'est d'office. Mode d'emploi : [docs/jumeaux-numeriques.md](docs/jumeaux-numeriques.md) ; fonctionnement,
  déploiement et retour arrière : [docs/refonte/JUMEAUX.md](docs/refonte/JUMEAUX.md).
- **Protection contre les arrêts (déc. 2026)** : un équipement qui doit rester alimenté (réfrigérateur, serveur) se protège depuis sa fiche. Aucun arrêt
  groupé, planning, minuterie, scénario, délestage ni commande de la console centrale ne l'éteint plus ; seuls les comptes choisis le peuvent, à la main et
  avec confirmation. L'interrupteur du mur et le module lui-même ne sont pas bloqués. Une alerte critique part s'il est éteint, injoignable, ou allumé sans
  consommer depuis 2 h (délai réglable).
- **Délestage (déc. 2026)** : sur la fiche du compteur général, le bloc *Délestage* coupe des équipements désignés
  (priorité 1 à 3, champ *Délestage* de leur fenêtre *Modifier*) quand la puissance appelée reste au-dessus de 95 % de la
  puissance souscrite pendant 2 minutes, un à la fois, puis les rallume quand elle redescend sous 80 %. Trois modes :
  désactivé, **simulation** (mode de départ : les décisions sont notées, rien n'est coupé) et actif. Garde-fous : 3 coupures
  par heure au plus, 60 minutes au plus par équipement, un rallumage à la main respecté 30 minutes, aucune décision sur une
  mesure absente ou ancienne. Les coupures ne sont pas comptées dans les économies. Laissez la simulation tourner au moins
  deux semaines avant de passer en actif.
- **Anomalies de consommation (déc. 2026)** : la page *Énergie → Anomalies* signale une puissance en hausse
  (+25 % pendant 3 jours face à la médiane des 28 jours précédents), une marche plus longue que le même jour des semaines
  précédentes (+50 % et 2 h au moins), un équipement allumé sans consommer depuis 30 min, et, avec un compteur général, une
  consommation de fond nocturne en hausse. Chaque fiche montre la courbe des 35 derniers jours, le coût mensuel estimé si
  cela continue et le geste à faire sur place ; une anomalie peut être ignorée 7, 30 ou 90 jours. Un message par anomalie
  (Telegram, e-mail), calcul chaque jour dès 6 h. Seuils réglables dans *Réglages* ; une règle sans assez de mesures le dit.
  Les chiffres sont des estimations d'après les mesures de la passerelle.
- **Tableau de bord** : puissance, énergie du jour, économies, compteur général, puis les équipements avec leur état en
  clair et son heure (« Allumé depuis 07:30 »), la sécurité, le courant et les alertes. Avec plusieurs bâtiments, une liste
  sous le nom du site en choisit un. Quand des équipements marchent hors horaires, une bande les compte ; un poste connecté
  peut les éteindre après une fenêtre de confirmation (une case par équipement, arrêt compté dans les économies). La
  supervision ne montre ni adresse IP, ni MAC, ni numéro de série. Si la passerelle ne répond plus, un bandeau le dit et
  les commandes sont désactivées.
- **Mur de caméras** (`/mur-cameras`, bouton *Mur de caméras* de *Vidéosurveillance*) : 1, 4, 6, 9 ou 16 caméras à
  l'écran. *Placement* choisit la caméra de chaque case ; un clic sur une case l'agrandit (Échap pour revenir) ; quand il y a
  plus de caméras que de cases, pages à la main (flèches) ou défilement toutes les 10, 30 ou 60 s ; vidéo en direct ou images
  fixes ; plein écran. La disposition reste enregistrée sur le poste. Mêmes règles d'accès que la supervision.
- **Réglages d'image** (*Sécurité → Vidéosurveillance → Réglages d'image*, gestionnaire ou administrateur, caméras
  ONVIF) : luminosité, contraste, saturation, netteté, jour ou nuit. Ils modifient la caméra elle-même ; les valeurs d'avant
  le premier changement fait ici peuvent être rétablies.
- **Affichage mural** (`/mural`) : écran de hall ou de poste de garde, lu à 3 m (textes de 24 à 64 px) : puissance, énergie
  du jour, économies du mois, énergie heure par heure, équipements en marche hors horaires (quatre au plus) et horaires du
  site ; rien de personnel ni de technique, aucune commande. Mêmes règles d'accès que la supervision ; actualisé toutes les
  10 s, bandeau si la passerelle ne répond plus. Avec plusieurs sites sur la passerelle, `/mural?site=<identifiant du site>`
  n'affiche que ce site (nom, horaires, équipements, énergie, économies) ; un identifiant inconnu donne « Site inconnu ».

- **Courbe de consommation** sur 6 h, 24 h, 7 jours ou 30 jours, totale ou par équipement. Les plages hors horaires sont grisées et le tracé passe en orange quand un équipement consomme hors horaires.
- **À traiter** (postes connectés seulement) : équipement injoignable (ou tous les modules à la fois : coupure de courant ou Wi-Fi), surchauffe du module, sous-tension ou surtension, équipement en marche hors horaires, consommation hors horaires répétée, mise à jour du firmware disponible. Sur la supervision d'un poste connecté, *À traiter* n'occupe pas la page : la **cloche** en haut de l'écran donne le nombre d'alertes et ouvre une fenêtre au premier plan (fermée par Échap, la croix ou un clic à côté) ; une nouvelle alerte orange ou rouge est aussi annoncée par un court message en bas de l'écran. Chaque alerte renvoie à l'espace client, où se trouvent « Éteindre maintenant » et « Éteindre à chaque fermeture du site ».
- **Bâtiments et pièces** : chaque équipement peut avoir un **bâtiment** et une **pièce** (*Domotique → Équipements*,
  *Modifier* ou *Ajouter* ; les noms déjà saisis sont proposés). La liste *Regroupement* range les équipements par bâtiment
  ou par pièce, avec pour chaque groupe les équipements en marche, la puissance et l'énergie du jour. Les choix sont gardés
  sur chaque poste.
- **Modules raccordés par Internet** (espace client, administrateur, § 23) : *Ajouter un module → Par Internet* ajoute un
  module installé sur un site **sans passerelle**. Le module se connecte lui-même à la passerelle par Internet, sans réglage
  du routeur du site ; l'équipement se commande et se mesure comme les autres. Le **code de raccordement**, montré une
  seule fois, se colle dans l'**outil de raccordement** (`node tools/raccordement.js`, sur un PC portable branché au réseau
  du site), qui règle le module ; *Modifier → Nouvelle adresse de raccordement* le remplace.
- **Recherche sur le réseau** (espace client, administrateur) : les fenêtres *Ajouter un module*, *Ajouter une centrale
  d'alarme* et *Ajouter un terminal* cherchent d'elles-mêmes les appareils du réseau, **sans aucun identifiant** (rien n'est
  modifié sur les appareils), comme *Ajouter une caméra*. *Choisir* remplit l'adresse (et la marque d'un terminal), puis il
  ne reste que le mot de passe. Modules : annonce mDNS (`_shelly._tcp`), puis analyse des adresses du réseau de la passerelle
  (1 024 au plus autour d'elle : sur un réseau plus grand, les autres plages s'indiquent à la main) ; chaque module répond
  sans mot de passe à `/shelly` (modèle, nombre de relais, MAC, version, mot de passe activé ou non). Centrales et
  terminaux : recherche Hikvision (SADP) et Dahua (DHDiscover), classés d'après le modèle annoncé (centrales `DS-PWA`/`DS-PHA`,
  terminaux `DS-K1T`…, `ASI`…) ; les caméras et enregistreurs sont écartés. *Autres réseaux (VLAN)* : plages analysées
  adresse par adresse, communes aux trois fenêtres (distinctes de celles des caméras) ; un terminal ZKTeco s'y repère à son
  port 4370 (il s'ajoute ensuite par son serveur ADMS). La liste signale un appareil **déjà ajouté**, un appareil **déjà
  ajouté sous une autre adresse** (même MAC ou même numéro de série : son adresse a changé, souvent par le DHCP), hors du
  réseau de la passerelle, non activé, ou un module de première génération (non pris en charge). Pour un appareil dont
  l'adresse a changé, **Mettre à jour l'adresse** lui donne la nouvelle sans rien changer d'autre (nom, réglages,
  historique, personnes envoyées au terminal) ; pour un module, tous ses relais suivent. La passerelle n'accepte que
  l'adresse où sa dernière recherche (moins de 15 min) a retrouvé le même appareil : jamais une adresse saisie à la main.
- **Interrupteurs des relais** : Shelly (chaque canal), sorties des centrales et des caméras, portes maintenues ouvertes (voir « Relais et interrupteurs » au § 2).
- **Programmer l'arrêt** (espace client) : dans 30 min, 1 h ou 2 h (minuterie interne du Shelly, qui fonctionne même si la passerelle s'arrête) ou chaque jour à une heure donnée (géré par la passerelle).
- **Horaires du site et plannings** (§ 16) : horaires d'ouverture différents selon le jour (jusqu'à 3 plages, ex. vendredi 08:00 – 13:00 et 15:00 – 17:30), jours fériés du Sénégal ajoutés d'un clic, périodes particulières (ramadan, vacances) ; **planning de la semaine** par équipement : suivre les horaires du site (arrêt à chaque fermeture, allumage avant l'ouverture) ou horaires propres (éclairage extérieur 19:00 → 06:00).
- **Activité** (postes connectés seulement) : allumages et extinctions avec leur origine (interrupteur mural, espace client, application du fabricant, minuterie), coupures réseau, arrêts programmés. Le journal de l'espace client indique en plus **qui** a agi et depuis quel poste ; la supervision d'un poste connecté ne montre ni les auteurs ni les connexions.
- **Téléchargement des mesures** (après connexion) : *Rapports → Rapports et exports*, ou « Télécharger les mesures » sous la courbe de la supervision d'un poste connecté. On choisit :
  - les **équipements** (tous ou certains) ;
  - la **période** : raccourcis (aujourd'hui, hier, 7 derniers jours, cette semaine, ce mois-ci, mois dernier, 30 derniers jours) ou dates et heures libres, dans la limite des mesures conservées (`retentionDays`, 30 jours) ;
  - le **pas** (une ligne par 5 min, 15 min, 30 min, heure, jour, semaine ou mois, calé sur l'heure locale) ;
  - la **plage horaire** : toute la journée, heures d'occupation, hors heures d'occupation, ou plage personnalisée (heures de début et de fin, jours de la semaine ; 22:00 – 06:00 court jusqu'au lendemain).

  Le classeur Excel contient un « Résumé » (énergie, part hors horaires, coût, puissance moyenne et maximale, heures de marche), un « Comparatif » (énergie de chaque équipement par pas, et total) et une feuille par équipement (énergie, hors horaires, coût, puissances, tension, courant, température, temps de marche). Le CSV (point-virgule, virgule décimale, dates JJ/MM/AAAA HH:MM, s'ouvre directement dans Excel) donne une ligne par équipement et par pas. Énergie en Wh pour les pas de moins d'une heure, en kWh au-delà.
- **Vidéosurveillance** : caméras réelles, toutes marques (voir § 9). Vidéo en direct de chaque caméra (flux secondaire en vignette, flux principal en plein cadre d'un clic), ou image fixe actualisée toutes les 2 s.
- **Alarme** : centrales Hikvision réelles (voir § 10). État de chaque partition et de chaque zone sur la supervision ;
  armement total ou partiel, désarmement et contournement dans l'espace client ; alarmes et sabotages dans *À traiter* et le journal.
- **Contrôle d'accès** : terminaux Hikvision, Dahua et ZKTeco réels (voir § 11). Sur la supervision : état des terminaux et
  passages (heure, porte, mode, résultat) sans nom. Dans l'espace client : base des personnes (photo du visage, empreintes,
  badge, code, portes autorisées, dates de validité), envoi automatique aux terminaux, journal nominatif, ouverture des
  portes à distance, export Excel.
- **Alertes envoyées hors de l'écran** (*Alertes → Destinataires*) : les alertes « À traiter » partent par
  **Telegram** ou par **e-mail** vers les personnes ou groupes choisis, même quand personne ne regarde l'écran (voir § 12).
- **Scénarios entre modules** (*Automatisations → Scénarios et règles*) : la passerelle agit d'elle-même. Alarme armée ou dernier départ :
  couper climatiseurs et éclairage ; appareil oublié hors horaires : l'éteindre ; intrusion ou porte forcée : allumer
  l'éclairage et envoyer l'image des caméras par Telegram ou e-mail (voir § 13).
  Un capteur ajouté peut aussi déclencher un scénario : mouvement détecté, plus de mouvement depuis 5 à 240 min (pièce vide :
  éteindre), température, humidité ou luminosité (celle du détecteur de mouvement) au-dessus ou en dessous d'un seuil (0 à 30 min de durée). Un capteur muet ou retiré ne déclenche rien.
- **Économies et bilan mensuel** : la supervision affiche « Économisé en <mois> » (en FCFA) : l'énergie évitée par les
  coupures de la plateforme (scénarios, arrêt programmé, minuterie, coupure à distance hors horaires). *Énergie → Économies d'énergie* : bilan de chaque mois, classeur Excel justificatif, envoi automatique le 1er du
  mois par Telegram et e-mail (voir § 14).
- **Courant électrique** (délestages) : journal des coupures de courant (repérées au redémarrage des modules), des
  sous- et surtensions et des pannes du Wi-Fi, avec alertes et message « Courant rétabli » ; **redémarrage échelonné des
  climatiseurs** au retour du courant, pour éviter le pic de démarrage et protéger les compresseurs (voir § 15). Carte
  *Courant électrique* sur la supervision (tableau de bord) et dans *Énergie → Qualité électrique*.
- **Sauvegarde chiffrée** (*Administration → Système et sauvegardes*, administrateur) : un fichier `.yaxsave` qui contient toute la
  passerelle (configuration, comptes, personnes, historique), chiffré par une phrase que la passerelle ne garde pas ;
  sauvegardes automatiques dans un dossier (clé USB, disque réseau) et envoi par Telegram ou e-mail ; restauration sur un
  PC neuf depuis la page de connexion, sans rien ressaisir (voir § 18).
- **Plusieurs sites** (*Sites et espaces → Sites et bâtiments*) : une passerelle par bâtiment et une **console centrale** qui les regroupe :
  état de chaque site, alertes, consommation, économies, coupures de courant, alarme, sauvegardes ; commandes à distance si
  le site les permet ; comptes limités à certains sites ; alertes des sites par Telegram et e-mail ; bilan mensuel de tous
  les sites (voir § 19).
- **Plusieurs lieux sur une même passerelle** (*Sites et espaces → Sites et bâtiments*) : un
  établissement et une maison suivis par le même PC, chacun avec son nom, ses horaires, son tarif du kWh et sa partie du
  bilan ; le tableau de bord de la supervision montre un site à la fois (voir § 21).
- **Comptes** (*Administration → Utilisateurs et rôles* et *Mon compte*) : adresse e-mail par compte, mot de passe oublié par code envoyé par
  e-mail, double authentification par application (Google Authenticator, Microsoft Authenticator, FreeOTP…) avec 10 codes de
  secours, réglage qui l'exige des administrateurs, accès support ouvert pour quelques jours par l'administrateur du client ;
  code de mise en service pour créer le premier compte d'un boîtier sans écran (voir § 22).

## 6. API de la passerelle

**Règle générale** : les lectures (GET) de l'état en direct sont libres, mais réduites pour la supervision (pas de nom de
personne, pas d'auteur ni d'identifiant d'appareil). Toute écriture (POST, DELETE), tout export et toute route de gestion
exigent une **session de l'espace client** (cookie `yax_session` en HTTP, `__Host-yax_session` avec `Secure` en HTTPS ;
HttpOnly, SameSite=Strict, lié à l'adresse du poste, sauf sur un serveur en ligne, § 24) : sans elle, réponse 401. Une session dont le **rôle** ne suffit pas
reçoit 403 avec le rôle exigé (« Action réservée : il faut le rôle Administrateur »). Une requête qui modifie quelque chose
depuis une page d'un autre site est refusée (403). Depuis l'extérieur du réseau local (ou si la connexion est exigée partout),
même les lectures libres exigent une session (401), sauf `/api/auth/*` et `/certificat`.

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/auth/me` | Compte connecté (ou `null`) avec `role`, `roleLabel`, `email`, `totp`, `backupLeft`, `mustEnroll`, `can { operate, manage, admin }` ; `local`, `lan`, `secure`, `frontLogin` ; `firstRun` (`local` : premier compte sans code, `code` : poste du réseau local, code de mise en service demandé, `null`) ; `reset` (mot de passe oublié proposé) |
| POST | `/api/auth/setup` `{ name, username, password, email, code }` | Premier compte : PC de la passerelle, ou poste du réseau local avec le code de mise en service (`code`, 400 sans, 403 faux, 423 après 5 erreurs) ; jamais depuis l'extérieur |
| POST | `/api/auth/login` `{ username, password }` · `/api/auth/logout` | Connexion (pose le cookie) ; avec la double authentification : `{ need2fa, ticket }` sans cookie · déconnexion |
| POST | `/api/auth/login2` `{ ticket, code }` | Second temps de la connexion : code de l'application (6 chiffres) ou code de secours ; ticket de 5 min lié au poste, 5 codes faux au plus |
| POST | `/api/auth/forgot` `{ login }` · `/api/auth/reset` `{ login, code, password }` | Mot de passe oublié (identifiant ou adresse) : toujours `{ ok: true }`, code envoyé par e-mail s'il y a lieu ; 409 sans messagerie, 429 après 5 demandes par poste et par heure · nouveau mot de passe avec le code (ferme les sessions du compte) |
| POST | `/api/auth/touch` · `/api/auth/password` `{ current, password }` | Prolonger la session · changer son mot de passe |
| POST | `/api/auth/email` `{ email, current }` | Sa propre adresse e-mail (mot de passe actuel exigé ; vide : retirer) |
| POST | `/api/auth/2fa/start` `{ current }` · `/api/auth/2fa/enable` `{ code }` | Double authentification : clé, adresse `otpauth://` et QR code (SVG) · activation avec un premier code → `{ codes }` (10 codes de secours, montrés une fois) |
| POST | `/api/auth/2fa/disable` `{ current, code }` · `/api/auth/2fa/codes` `{ current }` | Désactiver (409 si elle est exigée des administrateurs) · nouveaux codes de secours |
| GET · POST | `/api/auth/accounts` `{ name, username, password, role, email }` | Comptes et rôles (`{ accounts, roles, policy, mail }`) · ajout (`operator` par défaut) — administrateur |
| POST | `/api/auth/accounts/:u/email` `{ email }` · DELETE `/api/auth/accounts/:u/2fa` | Adresse e-mail d'un compte (409 si une autre l'a déjà) · retirer sa double authentification (téléphone perdu ; ferme ses sessions) |
| POST | `/api/auth/policy` `{ require2faAdmins }` | Double authentification exigée des administrateurs (409 tant que l'administrateur qui coche ne l'a pas lui-même) |
| POST · DELETE | `/api/auth/support` `{ days, role }` | Ouvrir l'accès support (1 à 7 jours, rôle `admin` par défaut) → `{ account, password }`, mot de passe montré une fois · fermer (404 s'il n'y en a pas). L'accès support ne gère aucun compte (403) |
| GET · POST | `/api/internet-access` · `{ site, module: video\|alarme\|acces, role: manager\|operator, allowed }` | Accès depuis Internet par site, module et rôle (administrateur) |
| POST | `/api/auth/accounts/:u/internet` `{ video, alarme, acces : role\|allow\|state }` | Exception d'un compte (administrateur ; 409 pour un administrateur) |
| POST | `/api/auth/accounts/:u/role` `{ role }` | Changer le rôle (`admin`, `manager`, `operator`) ; ferme ses sessions ; 409 pour son propre rôle ou le dernier administrateur |
| POST | `/api/auth/accounts/:u/sites` `{ sites }` | Sites permis (console centrale) : `null` = tous, sinon liste d'identifiants (`local` = cette passerelle) ; ferme ses sessions ; 409 pour un administrateur (toujours tous les sites) |
| GET · POST | `/api/https` `{ force, frontLogin }` | Accès à distance (administrateur) : certificat, adresses, réglages. `force: true` seulement depuis une page en HTTPS (409 sinon) |
| GET | `/certificat` · `/certificat/info.json` · `/certificat/yaxaanaal-autorite.crt` | Libres, en HTTP comme en HTTPS : page d'installation, empreinte, certificat de l'autorité locale (DER) |
| DELETE · POST | `/api/auth/accounts/:u` · `/api/auth/accounts/:u/password` `{ password }` | Supprimer un compte · réinitialiser son mot de passe |
| POST | `/api/settings` `{ site, siteName, clientId, address, phone, week, tariffPerKwh, objectiveKwh, currency, power }` | Paramètres du site (`site` : un autre site de la passerelle, § 21 ; nom, semaine et tarif vont alors à ce site, monnaie et courant restent communs) ; `week` : 7 listes de plages `[["08:00", "17:30"]]`, index 0 = dimanche (l'ancienne forme `occupancy` est encore acceptée) ; `power` : `lowV` (150 à 229 V), `highV` (231 à 290 V), `restartDelaySec` (0 à 1 800), `restartStepSec` (5 à 600) |
| GET | `/api/calendar` | Calendrier du site (libre ; `?site=` sur toutes les routes du calendrier : autre site de la passerelle, 400 s'il est inconnu) : `week`, `weekText`, `holidays`, `periods`, `today` (jour férié ou période en cours, `text` pour le bandeau) |
| GET | `/api/calendar/suggest?year=2027` | Jours fériés du Sénégal de l'année (`present`, `missing`) et ramadan estimé (session) |
| POST · DELETE | `/api/calendar/holidays` `{ date, name }` · `/api/calendar/holidays/:date` | Ajouter (remplace la même date) · retirer un jour férié (404 s'il n'existe pas) |
| POST | `/api/calendar/holidays/senegal` `{ year }` | Ajoute les jours fériés du Sénégal qui manquent → `added` |
| POST · DELETE | `/api/calendar/periods` · `/api/calendar/periods/:id` `{ name, from, to, week, estimated }` | Période particulière : ajout, modification (`POST /:id`), retrait. Un an au plus |
| POST | `/api/plannings/preview` `{ planning, autoOffAt }` | Description et 14 prochaines actions sur 7 jours, sans rien enregistrer (session) |

Session : fermée après **30 minutes sans activité** et au plus tard **12 heures** après la connexion. Après **5 mots de
passe erronés**, le poste est bloqué 5 minutes ; après 10 erreurs sur un même identifiant (quel que soit le poste), cet
identifiant est bloqué 5 minutes (réponse 423).

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/devices` | Liste des appareils + dernières mesures. `relay` (le canal a un relais), `channel`, `channelCount`, `missingChannels` (canaux du même Shelly pas encore ajoutés), `planning`, `planningText`, `nextAction` (prochaine action programmée `{ ts, on, label }`), `offHoursNow`, `stateSince` (heure du dernier allumage ou arrêt du relais, `null` si inconnue), `offHoursSince` (début de la période hors horaires en cours pour un équipement en marche, `null` si inconnu). Avec `vue=supervision` ou sans session : ni `host`, `mac`, `shellyId`, `model`, `app`, `gen`, et `lastError` sans adresse IP |
| GET | `/api/devices/:id/history?hours=24` | Tranches de 5 min |
| GET | `/api/sensors` | Capteurs Bluetooth (§ 20) : valeurs, pile, mouvement, état (`ok`, `silent`, `missing`, `module`, `removed`, `error`, `wait`), seuils. Supervision : sans adresse Bluetooth, module relais, signal ni message technique |
| GET | `/api/sensors/:id/history?hours=24` | Tranches de 5 min `{ ts, t, h, lx, mv }` (°C, %, lx, minutes de mouvement), 720 h au plus |
| POST | `/api/sensors/discover` | Capteurs associés aux modules de la plateforme (`known` : déjà ajouté) et modules en erreur — administrateur |
| POST | `/api/sensors` `{ addr, host, name, building, room, site }` | Ajout (vérifié sur le module ; 409 déjà ajouté, 400 absent du module) — administrateur |
| POST | `/api/sensors/:id/settings` `{ name, building, room, site, tempMin, tempMax }` | Fiche et seuils de température (vide ou `null` : pas d'alerte) — gestionnaire de site |
| DELETE | `/api/sensors/:id` | Retrait de la plateforme (rien n'est changé dans le module ; l'historique reste sur le disque) — administrateur |
| GET | `/api/energy/today?site=` | Libre, un site de la passerelle ou tous (60 s de cache) : `hours` (24 heures `{ h, wh, offWh, measured }`), `wh`, `offWh`, `peak` `{ w, ts }` (pointe sur 5 min), `compare` `{ wh, prevWh, pct }` avec le même jour de la semaine précédente jusqu'à la même heure, ou `null` si les mesures ne suffisent pas |
| GET | `/api/energy/history?period=1d\|7d\|30d\|12m\|month&site=` | Libre (60 s de cache) : `1d` = aujourd'hui heure par heure (`previous` = hier sur les mêmes heures) ; énergie par jour (7, 30 jours, mois en cours comparé aux mêmes jours du précédent) ou par mois (12 mois) et par équipement `buckets[].d = { id: [wh, offWh] }`, équipements avec lieu, tarif et `cmp` (journées complètes face aux mêmes durées avant, `ok` si les mesures sont complètes), `previous` (les jours d'avant, dans l'ordre des barres). Mêmes totaux que le bilan du mois |
| GET | `/api/energy/chart?site=&period=day\|week\|month&source=auto\|meter\|devices\|solar` | Libre (30 s de cache), graphique d'une seule source : barres de 2 h (jour) ou par jour (semaine de lundi à dimanche, mois), `kwh` absent (`null`) à venir ou sans mesure, `coverage`, `since`, `previous` et `cmpPct` sur la même durée écoulée (80 % de mesures des deux côtés), `cost`. `auto` : compteur général du site, sinon équipements suivis (jamais les deux). 404 si la source demandée n'existe pas sur le site |
| GET | `/api/export.xlsx` · `/api/export.csv` | Mesures (session). Paramètres : `devices=id1,id2` (tous par défaut), `from`, `to` (ms ou ISO ; défaut : 7 derniers jours), `step` (`5`, `10`, `15`, `30`, `60`, `day`, `week`, `month`), `slot` (`all`, `occ`, `off`, `custom` avec `slotStart`, `slotEnd` en HH:MM et `days=1,2,3,4,5`, 0 = dimanche). 400 si un paramètre est invalide ou s'il y a plus de 250 000 lignes. Anciens liens acceptés : `hours=24&device=id` |
| GET | `/api/export/info` | Plus ancienne mesure conservée, durée de conservation, pas possibles (session) |
| GET | `/api/devices/:id/export.xlsx` · `export.csv` | Même export, limité à un équipement |
| POST | `/api/devices/:id/timer` `{ "minutes": 60 }` | Arrêt dans N minutes (0 = annuler) |
| POST | `/api/devices/:id/planning` `{ planning, copyOffs }` | Planning de la semaine (`null` pour le retirer) : `{ mode: 'site', offAfter, on, onBefore }` (minutes, 0 à 120 ; avec `pauses` (7 jours de plages) et `pausesOn` : arrêts propres de l'équipement en plus des horaires du site, rallumage à la fin tant que le site est ouvert) ou `{ mode: 'custom', week, on, holidays: 'closed'\|'normal' }` ; 409 sans relais. `copyOffs` : copier aussi les arrêts dans le module (§ 16), copie faite avant la réponse si le module répond. La fiche renvoyée contient `planningText`, `nextAction` et `offsCopy` (`{ on, count, text, state: ok\|pending\|wait\|error\|full, error, clock }`, espace client seulement) ; `DELETE /api/devices/:id` renvoie `offsLeft` si des arrêts sont restés dans un module injoignable |
| POST | `/api/devices/:id/settings` `{ "autoOffAt": "18:30" }` | Arrêt quotidien (`null` pour supprimer), nom, pièce (`room`), bâtiment (`building`, 60 caractères au plus, vide pour le retirer), type, `site` (site de la passerelle, § 21), `restartAfterCut` (redémarrage échelonné : modifie le réglage de démarrage du module, 502 s'il est injoignable, 409 sans relais) |
| GET | `/api/generator` | Groupe électrogène : libre = état seulement (`configured`, `state` run|stop|unknown|off, `since`) ; session de l'espace client = réglages, heures, entretien, carburant estimé, 30 dernières marches. Gestionnaire : `POST /api/generator/settings {enabled, deviceId, inputId, closedIsRunning, offGridMin, everyH, initialH, tankL, lph, warnH}`, `POST /api/generator/serviced`, `POST /api/generator/refill {levelL}` |
| GET | `/api/health` | État de la passerelle (administrateur) : disque, base, envoi des alertes, certificat, vidéo, démarrages. `POST /api/health/settings {diskWarnPct, diskCritPct}` : seuils du disque (1 à 50 %, critique sous l'avertissement) |
| POST | `/api/alerts/ack`, `/api/alerts/unack`, `/api/alerts/snooze` | Prise en charge d'une alerte (`{key}`, `operate`), retrait, mise en sommeil de 1, 4 ou 24 h (`{key, hours}`, `manage`, refusée pour une alerte critique d'alarme ou de contrôle d'accès). `GET /api/alerts` donne `key`, `ack`, `canSnooze` ; un destinataire a `escalateAfter` (minutes, second niveau) ; `POST /api/notifications/escalation {scope: off|security|critical}` (administrateur) |
| GET | `/api/alerts`, `/api/events` | Alertes en cours, journal d'activité : **session exigée** (401 sans). Avec `vue=supervision` : sans nom, sans auteur ni connexion, textes et détails sans adresse IP ; sinon avec les auteurs, les connexions et `limit` ≤ 500 |
| POST | `/api/devices/:id/switch` `{ "on": true, "code"? }` | Allumer / éteindre (sans corps : bascule). 409 pour un Shelly de mesure seule, comme `timer` et `autoOffAt`. Équipement protégé par un code de commande : 403 `reason: code` sans code ou avec un code faux (5 codes faux : 423 pendant 5 min). Le code se pose, se change ou se retire par `POST /api/devices/:id/settings { controlCode: "4821" \| null }` (administrateur) ; `codeLock` (booléen) dans la fiche, jamais le code ni son hachage. Arrêts automatiques et minuterie non concernés ; la console centrale ne commande pas un équipement protégé |
| POST | `/api/devices/:id/level` `{ "brightness": 1..100, "code"? }` | Intensité d'un variateur (`control: brightness`, `level`), sans l'allumer ni l'éteindre. 409 pour un autre équipement. Un variateur s'allume, s'éteint et se programme comme un relais ; ni copie des arrêts dans le module, ni redémarrage échelonné (409) |
| POST | `/api/devices/:id/cover` `{ "action": "open\|close\|stop" }` ou `{ "position": 0..100 }`, `"code"?` | Volet (`control: cover`, `cover: { state, position, canPosition }`). 409 pour une position si le volet n'est pas calibré. Un volet n'est pas un relais : ni planning, ni scénario, ni délestage |
| POST | `/api/devices/discover` `{ networks? }` | Rechercher les modules (administrateur, sans identifiants) : mDNS, puis adresses du réseau de la passerelle (`config.scanLocal: false` pour s'en passer) et de `networks`. Réponse `{ at, durationMs, networks, swept, scanned, items, savedNetworks }` ; chaque `item` : `address`, `label`, `relays`, `meterOnly`, `gen`, `supported`, `mac`, `firmware`, `authEnabled`, `via`, `onLan`, `hint`, `known` (`{ id, name, moved? }`) |
| POST | `/api/devices/:id/address` `{ address }` | Nouvelle adresse du module (administrateur), tous ses relais : seulement une adresse où la dernière recherche (15 min) a retrouvé la même MAC ; 409 sinon, si le module n'a pas répondu depuis le démarrage ou s'il est raccordé par Internet |
| POST | `/api/devices` `{ name, building, room, host, password }` | Ajouter un module : un équipement par canal de relais, renvoyés dans `added` (409 s'il est déjà enregistré) |
| POST | `/api/devices` `{ internet: true, name, type, building, room, site }` | Ajouter un module raccordé par Internet (administrateur, § 23) : équipement créé « en attente de raccordement » (201), `linkCode` = code de raccordement pour l'outil (`YAXM1-…` : adresse, empreinte de l'autorité, nom), `linkUrl` = adresse de raccordement, `linkCa` = autorité locale à déposer dans le module, **rendus cette seule fois** ; `linkLocal` = adresse joignable seulement sur un réseau local (§ 24) ; 409 sans HTTPS ou au-delà de 1 000 raccordements |
| POST | `/api/devices/:id/link` | Nouvelle adresse de raccordement (administrateur) : l'ancienne cesse aussitôt, le module se déconnecte ; `{ linkCode, linkUrl, linkCa }` ; 409 pour un module du réseau local |
| POST | `/api/devices/:id/channels` | Ajouter les canaux du même Shelly qui manquent (409 s'il n'en manque aucun) |
| DELETE | `/api/devices/:id` | Retirer un Shelly |
| GET | `/api/cameras` | Liste des caméras (marque, modèle, flux, état) — sans mot de passe |
| POST | `/api/cameras/discover` `{ networks? }` | Rechercher les caméras (sans identifiants) : réseau local, puis adresse par adresse dans `networks` (texte, ex. `10.10.10.0/24`, enregistré dans `cameraNetworks` ; absent : réseaux enregistrés) → `{ at, durationMs, networks, swept, scanned, savedNetworks, cameras: [{ ip, address, brand, model, mac, via, onvif, activated, mask, gateway, onLan, hint, known, refusedAt? }] }` (`refusedAt` : refus du mot de passe à l'ajout depuis moins de 30 min) ; 400 si réseau public, invalide ou plus de 1 024 adresses |
| POST | `/api/cameras` `{ host, username, password, name?, room?, rtspPort?, batch? }` | Détecter puis enregistrer une caméra. Échec : `{ error, reason }`, `reason` = `duplicate` (409), `auth` (identifiants refusés, 502) ou `probe` (502). `batch: true` (ajout groupé) : vidéo relancée une seule fois, 3 s après le dernier ajout. Nom par défaut : marque et modèle, sinon « Caméra 11 » pour 10.10.10.11 |
| POST | `/api/cameras/:id/settings` `{ name?, room?, site? }` | Renommer une caméra, changer son emplacement ou son site |
| GET | `/api/cameras/:id/snapshot` | Dernière image de la caméra (JPEG ou PNG), relayée par la passerelle |
| DELETE | `/api/cameras/:id` | Retirer une caméra |
| POST | `/api/cameras/:id/relays` | Rechercher à nouveau les sorties relais ONVIF de la caméra |
| POST | `/api/cameras/:id/relays/:jeton` `{ "active": true }` | Activer / désactiver une sortie (`/api/cameras` donne `relays` : jeton, nom, mode `Bistable` ou `Monostable`, durée, état connu) |
| GET | `/api/video` | État de la vidéo en direct (go2rtc installé, en marche, version, erreur) |
| POST | `/api/devices/:id/password` | Mot de passe d'un module déjà ajouté, vérifié auprès de lui (administrateur) |
| GET, POST | `/api/cameras/:id/image` (et `…/image/restore`) | Réglages d'image ONVIF (gestionnaire) |
| WebSocket | `/api/cameras/:id/live?stream=main\|sub` | Vidéo en direct d'une caméra (relayée vers go2rtc : WebRTC ou MSE) |
| GET | `/go2rtc/video-rtc.js` | Script du lecteur vidéo fourni par go2rtc |
| GET | `/api/alarms` | Centrales d'alarme : partitions, zones, périphériques, état — sans mot de passe ni code |
| POST | `/api/alarms/discover` `{ networks? }` | Rechercher les centrales (administrateur, sans identifiants) : SADP et DHDiscover, puis adresses de `networks`. `items` : `address`, `brand`, `brandId`, `model`, `sure` (modèle lu), `mac`, `serial`, `activated`, `via`, `onLan`, `hint`, `known` ; `ignored` = autres appareils écartés |
| POST | `/api/alarms/:id/address` `{ address }` | Nouvelle adresse de la centrale (administrateur) : même MAC ou numéro de série retrouvé là par la dernière recherche ; 409 sinon |
| POST | `/api/alarms` `{ host, username, password, code, name?, room? }` | Connecter puis enregistrer une centrale (`code` : 4 à 8 chiffres) |
| GET | `/api/alarms/:id` | Une centrale |
| POST | `/api/alarms/:id/command` `{ action, code, … }` | `arm` (`subsystem`: n° ou `"all"`, `mode`: `away` total / `stay` partiel), `disarm` (`subsystem`), `bypass` (`zone`, `bypass`: `true` contourner / `false` rétablir), `output` (`output`: n° de sortie, `on`: `true` / `false`) |
| DELETE | `/api/alarms/:id` `{ code }` | Retirer une centrale |

Sur la supervision, `/api/cameras` et `/api/alarms` ne renvoient ni identifiant ni adresse de flux ou d'interface web.
Armer, désarmer et commander une sortie exigent à la fois la session de l'espace client et le code de la centrale.
`/api/alarms` donne `outputs` : n°, nom, état, défaut.

**Contrôle d'accès** (`/api/access`). Les routes marquées « session » exigent une session de l'espace client (401 sinon).

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/access` | État : compteurs et terminaux (nom, marque, en ligne, dernier passage). Avec une session : synchronisation, terminaux ZKTeco détectés, adresses ADMS |
| GET | `/api/access/events?limit=&terminal=&user=&refused=1` | Journal des passages (200 au plus par appel, 500 au maximum). Sans session : heure, terminal, mode et résultat seulement, sans nom ni matricule |
| POST | `/api/access/export.xlsx` `{ days }` | Classeur Excel : passages et personnes, sans donnée biométrique (session) |
| GET | `/api/access/users` | Personnes : identité, badge, portes, validité, état, présence d'un visage et des empreintes, état d'envoi par terminal (session) |
| POST | `/api/access/users` `{ name, id?, department?, card?, pin?, validFrom?, validTo?, doors?, status?, photo? }` | Ajouter une personne (session). `doors` : `"all"` ou liste d'identifiants de terminaux ; `photo` : JPEG en base64, 200 ko au plus |
| POST · DELETE | `/api/access/users/:id` | Modifier · supprimer une personne et ses données biométriques (session) |
| GET · POST · DELETE | `/api/access/users/:id/face` | Photo du visage : lire, `{ photo }` importer ou `{ terminal }` capturer, supprimer (session) |
| POST | `/api/access/users/:id/face/link` | Lien et QR code pour prendre la photo avec un téléphone (gestionnaire) |
| GET · POST | `/api/photo` `{ photo }` | Page du téléphone, sans session : jeton du lien dans l'en-tête `X-Yax-Lien`, une seule photo |
| POST · DELETE | `/api/access/users/:id/fingers` `{ terminal, finger }` · `/fingers/:n` | Enregistrer une empreinte sur un terminal (doigt 0 à 9), en supprimer une (session) |
| POST | `/api/access/terminals/:id/address` `{ address? }` | Sans `address` : confirmer la nouvelle adresse d'un ZKTeco. Avec : nouvelle adresse d'un Hikvision ou Dahua retrouvé là par la dernière recherche (administrateur ; 409 sinon) |
| POST | `/api/access/terminals/discover` `{ networks? }` | Rechercher les terminaux (administrateur), comme les centrales ; `zk: true` = port 4370 ouvert (ZKTeco probable) |
| POST | `/api/access/terminals` `{ brand, host, username, password, name?, location? }` ou `{ brand: "zkteco", serial }` | Ajouter un terminal (session). `brand` : `auto`, `hikvision`, `dahua`, `zkteco` |
| DELETE | `/api/access/terminals/:id` | Retirer un terminal (session) |
| GET | `/api/access/attendance-today` | Pointage du jour en chiffres (présents, retards, absents, absences justifiées, attendus), sans nom ni matricule ; libre, pour la supervision sans session ; 403 si le contrôle d'accès est coupé depuis Internet |
| GET | `/api/access/attendance?date=AAAA-MM-JJ` · `/attendance/month?ym=AAAA-MM` | Pointage d'un jour ou d'un mois (gestionnaire) |
| GET · POST | `/api/access/attendance/settings` `{ tolerance?, service?, week? }` | Tolérance de retard et horaires d'un service ; sans `week`, le service reprend les horaires du site (gestionnaire) |
| POST | `/api/access/attendance/fix` `{ userId, date, arrival?, departure?, reason, note? }` · `/export.xlsx` `{ ym }` | Corriger un jour, exporter le mois (gestionnaire) |
| POST | `/api/access/terminals/:id/hold` `{ door, on }` | Porte maintenue ouverte (`on: true`) ou retour au fonctionnement normal (session). `/api/access` donne `canHold` et `holdOpen` (portes maintenues et depuis quand) |
| POST | `/api/access/terminals/:id/open` `{ door }` · `/import` · `/sync` · `/address` | Ouvrir une porte, importer les utilisateurs du terminal, relancer l'envoi, confirmer la nouvelle adresse d'un ZKTeco (session) |
| GET · POST | `/iclock/*` | Protocole PUSH (ADMS) appelé par les terminaux ZKTeco |

**Alertes → Destinataires** (`/api/notifications`) : toutes les routes exigent une session de l'espace client (401 sinon). Ni le jeton du
bot ni le mot de passe SMTP ne sont jamais renvoyés.

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/notifications` | Réglages : `enabled`, `telegram { configured, bot, botName }`, `email` (sans mot de passe, `hasPassword`), `recipients` (canal, adresse ou conversation, niveau, modules, suspendu, dernier envoi réussi, dernière erreur, messages en attente) |
| POST | `/api/notifications` `{ enabled }` | Activer ou suspendre tout envoi |
| POST | `/api/notifications/telegram` `{ token }` | Connecter le bot (jeton vérifié par `getMe`) ; jeton vide : retirer le bot |
| POST | `/api/notifications/telegram/chats` | Conversations récentes du bot (personnes qui lui ont écrit `/start`, groupes où il a été ajouté) |
| POST | `/api/notifications/email` `{ host, port, secure, username, password?, fromAddress, fromName }` | Serveur d'envoi. `secure` : `starttls`, `tls` ou `none` (sans mot de passe). Mot de passe absent : l'ancien est gardé si serveur et identifiant ne changent pas ; `host` vide : retirer |
| POST | `/api/notifications/recipients` `{ channel, to, name, level, modules, report, backup }` | Ajouter un destinataire. `channel` : `telegram` (`to` = n° de conversation) ou `email` ; `level` : `critical`, `warning` ou `info` ; `modules` : parmi `energie`, `video`, `alarme`, `acces` ; `report` : reçoit aussi le bilan mensuel de l'énergie ; `backup` : reçoit aussi chaque sauvegarde automatique chiffrée ; `sites` : reçoit aussi les alertes des autres sites (console centrale) |
| POST · DELETE | `/api/notifications/recipients/:id` | Modifier (aussi `{ enabled }` pour suspendre ou reprendre) · retirer un destinataire |
| POST | `/api/notifications/recipients/:id/test` | Envoyer un message d'essai ; 400 si la cause est un réglage (jeton, adresse, mot de passe), 502 si le service ne répond pas |

**Scénarios** (`/api/scenarios`) : toutes les routes exigent une session de l'espace client (401 sinon).

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/scenarios` | Scénarios (`summary` : phrase lisible, `last` : dernière exécution, `targets` : équipements visés) et choix possibles (`options` : déclencheurs, centrales et partitions, terminaux, équipements à relais, caméras, types) ; `notify` : envoi des alertes actif, nombre de destinataires |
| POST | `/api/scenarios` `{ name, when, then, offHoursOnly }` | Ajouter. `when.kind` : `armed` (`alarm`, `subsystem` : n°, `''` n'importe laquelle ou `all` toutes, `mode` : `away`, `stay`, `any`), `disarmed`, `intrusion`, `forced` (`terminals`), `last-passage` (`terminals`, `minutes`), `offhours-on` (`minutes`, 5 à 240). `then` : `switch` (`off`, `on` ou `''`), `types`, `devices`, `cameras` (6 au plus ; alarme et porte forcée seulement) Capteurs : `motion`, `still` (`minutes` 5 à 240), `temp-high`, `temp-low` (`threshold` de -20 à 80 °C), `hum-high`, `hum-low` (0 à 100 %), `lux-high`, `lux-low` (0 à 100 000 lux), tous trois avec `minutes` 0 à 30, tous avec `sensor` (identifiant d'un capteur de la bonne sorte, `''` pour tous) ; les images de caméras sont permises pour `motion` et les températures. |
| POST · DELETE | `/api/scenarios/:id` | Modifier (ou `{ enabled }` pour suspendre ou reprendre) · retirer |
| POST | `/api/scenarios/:id/run` | Exécuter tout de suite (essai) ; renvoie `result` |

Déclencheur `time` : `when: { kind: 'time', … }` part une fois par jour choisi, avec 5 min de rattrapage au plus.

**Scènes, interventions, diagnostic, lecture du journal** (détail et réponses : `docs/refonte/CONTRATS.md`) ; fermés aux comptes limités par site, sauf la lecture du journal.

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/scenes?site=` | Quatre scènes du site, réglage proposé, choix possibles (opérateur) |
| POST | `/api/scenes/:id` `{ site, on, off, arm }` | Régler une scène (gestionnaire) ; tout vide : non réglée, elle ne commande rien |
| POST | `/api/scenes/:id/run` `{ site, code? }` | Appliquer (gestionnaire) ; 409 non réglée ou déjà en cours, 403 `reason: "code"` et 423 pour le code de l'alarme |
| GET · POST | `/api/interventions` ; `POST` et `DELETE :id` | Carnet des interventions (administrateur) |
| GET · POST | `/api/diagnostic` `{ site? }` | Dernier diagnostic · en lancer un, en lecture seule (administrateur, un à la fois) |
| GET · POST | `/api/events/read` | Heure de dernière lecture du journal, par compte |

**Grille tarifaire et recharges Woyofal** (gestionnaire pour la lecture, administrateur pour la grille) :

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/tariff-grid` | Grille en vigueur, celle de la plateforme, `custom`, `outdated` |
| POST, DELETE | `/api/tariff-grid` | Administrateur : remplace la grille (validée et bornée, 400 sinon) ou revient à celle de la plateforme ; journal `tarifs` |
| GET | `/api/recharges?site=` | Cumul du mois, tranche, journal, mois précédents, conseil (409 si le site n'est pas au prépaiement Woyofal) |
| GET | `/api/recharges/summary?site=` | Libre (supervision) : carte du tableau de bord, `{ active: false }` hors prépaiement ; crédit estimé, `next` (date de recharge), `reading`, conseils ; `month` : achats du mois, FCFA payés, prix du prochain kWh, kWh avant la tranche suivante, redevance (donnés à tous, supervision comprise, pour la carte Recharges Woyofal) ; montants des conseils seulement avec une session hors vue supervision ; 30 s de cache |
| POST | `/api/recharges/simulate?site=` | `{amount}` ou `{kwh}` : énergie ou montant selon le cumul du mois |
| POST | `/api/recharges?site=` | `{amount, at, kwh?}` : note une recharge ; écart avec le ticket rendu |
| POST | `/api/recharges/reading?site=` | `{kwh}` : crédit restant lu au compteur (code 801) |
| DELETE | `/api/recharges/:id?site=` | Retire une recharge |

**Économies et bilan mensuel** (`/api/savings`) : seule la tuile de la supervision est libre ; le reste exige une session de l'espace client (401 sinon).

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/savings/summary?site=` | Libre : mois en cours (un site de la passerelle, ou tous), `savedWh`, `savedCost` (null sans tarif), `cuts`, `openCuts`, `offWh` et `offCost` (consommé hors horaires depuis le 1er, comme le bilan), `tariff`, `currency` ; chiffres seuls, aucun nom (60 s de cache) |
| GET | `/api/savings?month=AAAA-MM&site=` | Bilan d'un mois (mois en cours par défaut) ; sans `site` et avec plusieurs sites, `sites` donne la partie de chacun (tarif, totaux, mois précédent) : `totals` (consommation, hors horaires, économisé, montants), `previous` (mois précédent et évolutions en %), `byOrigin`, `devices`, `days`, `cuts` (heure, équipement, origine, puissance avant la coupure, minutes comptées, énergie évitée, raison de la fin), `months` (mois disponibles), `report` (destinataires du bilan, dernier envoi, prochain envoi automatique) |
| GET | `/api/savings/report.xlsx?month=AAAA-MM[&site=]` | Classeur du bilan : Synthèse (en-tête du site, interprétation, graphiques Excel), Bilan, une feuille par site de la passerelle s'il y en a plusieurs, Équipements, Par jour, Coupures, Méthode |
| GET | `/api/savings/report.pdf?month=AAAA-MM[&site=]` | Bilan en PDF : en-tête du site, indicateurs, interprétation, courbes, tableaux (gestionnaire) |
| GET | `/api/export.pdf?devices=&from=&to=&step=&slot=…` | Export des mesures en PDF (mêmes paramètres que `export.xlsx`) : indicateurs, interprétation, courbes (gestionnaire) |
| GET | `/api/meters` | Compteurs généraux (libre, réduit pour la supervision). `phases` : par phase `v`, `a`, `kw`, `kva`, `pf`, `hz` ; `extra` : `hz`, `neutralA`, `totalA`, `totalKva`, `inKwh`, `outKwh` (énergies cumulées du compteur), `imbalancePct` (écart maximal des courants à leur moyenne, `null` sous 1 A) ; une valeur que le module ne donne pas vaut `null` |
| POST | `/api/meters` `{ …, phases }` · `/api/meters/:id/settings` `{ phases }` | `phases` : 1 (monophasé) ou 3 (absent : 3), choisi par l'administrateur, jamais déduit ; 422 si le module ne donne pas cette mesure. Réponse : `phaseCount` ; vue complète : `brand`, `modelLabel`, `protocol` |
| POST | `/api/meters {protocol: "cle-locale", host, deviceId, password, phases: 1}` · `/api/meters/discover` | Compteur Wi-Fi à clé locale (`docs/compteur-cle-locale.md`), lecture seule ; recherche par écoute du réseau pendant 15 s (administrateur) |
| POST | `/api/meters {protocol: "service-en-ligne", centre, accessId, password, deviceId, phases: 1}` | Compteur lu par le service en ligne de son fabricant, sans boîtier (`docs/compteur-service-en-ligne.md`), lecture seule, mesures datées (`delayed`, `lastSeen`, `countedTo`) ; l'Access ID et l'Access Secret (`password`) ne sont jamais rendus (administrateur) |
| GET | `/api/solar?site=` | Production solaire d'un site (libre, réduite sans session) : `configured`, `powerKw`, `todayKwh`, `monthKwh`, `peakKwp`, `selfUse` et `injectedKwh` (du jour, `null` si le compteur général ne mesure pas l'énergie réinjectée). Jamais comptée comme une consommation |
| POST | `/api/solar` `{ site, name?, host \| internet, password?, via?, phases, peakKwp? }` · `/api/solar/:site/settings` | Ajout (connexion essayée) et réglages (administrateur) ; une source par site (409) |
| DELETE | `/api/solar/:site` | Retire la source et ses mesures (administrateur) |
| GET | `/api/meters/:id/curve?hours=24\|168` · `profile?days=7\|30` | Courbe par tranche de 10 min (puissance, et `phases` : puissance, tension et courant de chaque phase, `null` avant que ce détail soit enregistré) et profil par heure du compteur général (libres, réduits pour la supervision) |
| GET | `/api/anomalies?site=&status=open\|ignored\|resolved` · `count` · `:id/series` | Anomalies de consommation : liste et réglages, nombre d'anomalies ouvertes, courbe d'une fiche (session) |
| POST | `/api/anomalies/run` · `settings` · `:id/ignore {days: 7\|30\|90, reason}` · `:id/reopen` | Recalculer, régler les règles (`config.anomalies`), ignorer ou rouvrir une anomalie (gestionnaire) |
| GET | `/api/meters/:id/shed` | Délestage du compteur : réglages, équipements délestables avec priorité et état, dernières décisions (gestionnaire) |
| POST | `/api/meters/:id/shed {mode: off\|sim\|on, startPct, backPct, holdMin, pauseSec}` | Réglages du délestage ; quitter le mode actif rallume les équipements coupés (gestionnaire) |
| GET | `/api/intrusions` | Alarme et vidéo liées : intrusions gardées (30 jours, 50 au plus), centrales avec leurs zones et caméras liées, caméras (gestionnaire ; fermée aux comptes limités par site et à ceux dont l'alarme ou la vidéo est coupée depuis Internet) |
| POST | `/api/intrusions/links/:centrale {zones: {"<zone>": ["<caméra>", …]}}` | Lie 1 à 4 caméras à chaque zone (gestionnaire) |
| GET | `/api/intrusions/:id/:n` · DELETE `/api/intrusions/:id` | Image JPEG d'un événement ; supprime l'événement et ses images (gestionnaire) |
| GET | `/api/scheduled-reports` | Rapports programmés : programmes (rapport, fréquence, destinataires, dernier et prochain envoi) et choix possibles (rapports, destinataires sans adresse, sites, compteurs) (gestionnaire) |
| POST | `/api/scheduled-reports {kind: bilan\|compteur\|courant\|acces, freq: monthly\|weekly, day, weekday, hour, formats, recipients, site, meterId}` | Ajoute un programme ; `weekly` seulement pour `acces` ; 20 au plus (gestionnaire) |
| POST | `/api/scheduled-reports/:id {…\|enabled}` · `/:id/run` · DELETE `/:id` | Modifie ou suspend, envoie maintenant, retire (gestionnaire) |
| GET | `/api/meters/:id/invoices` | Factures Senelec saisies pour ce compteur, chacune comparée au compteur général sur les mêmes dates : écarts d'énergie, de pointe, de puissance maximale et de montant, énergie non suivie ; « comparaison impossible » sous 80 % de mesures ou période non terminée (gestionnaire) |
| POST | `/api/meters/:id/invoices {from, to, kwh, peakKwh, offKwh, maxKw, subscribedKw, fixed, penalty, taxes, total}` | Saisit une facture (dates `AAAA-MM-JJ`, 130 jours au plus, au moins l'énergie, la puissance maximale ou le montant) ; 36 par compteur (gestionnaire) |
| DELETE | `/api/meters/:id/invoices/:factureId` | Retire une facture (gestionnaire) |
| GET | `/api/meters/:id/export.csv\|export.xlsx?from=&to=&step=` | Données du compteur, une ligne par pas, période libre de 400 jours au plus. `step` : minutes (`5`, `15`, `60`, tout multiple de 5 jusqu'à 1 440) ou jours (`1d` à `31d`) ; CSV sans `step` : tranches de 10 min. Les pas qui ne sont pas multiples de 10 min partent des tranches de 5 min, gardées depuis le 24 déc. 2026 : 409 si la période n'en a aucune (gestionnaire) |
| GET | `/api/meters/:id/report.pdf\|report.xlsx?month=AAAA-MM[&step=]` | Rapport mensuel du compteur général : énergie, pointe, puissance maximale, dépassements ; avec `step`, le classeur a une feuille *Mesures* à ce pas (gestionnaire) |
| GET | `/api/power/report.pdf\|report.xlsx?month=AAAA-MM[&site=]` | Rapport mensuel de la qualité du courant : coupures, tensions anormales, pannes du réseau, redémarrages (gestionnaire) |
| POST | `/api/access/export.pdf {days}` | Rapport chiffré du contrôle d'accès (passages, refus, portes, heures) sans nom ni donnée biométrique ; `export.xlsx` s'ouvre désormais sur une feuille *Synthèse* (gestionnaire) |
| GET · POST · DELETE | `/api/site-logo[?site=]` | Logo du site (gestionnaire) : POST = image JPEG ou PNG de 500 Ko au plus envoyée telle quelle |
| POST | `/api/savings/report/send` `{ month }` | Envoyer tout de suite le bilan du mois aux destinataires qui le reçoivent ; 400 s'il n'y en a aucun, 409 si l'envoi des alertes est désactivé |

**Courant électrique** (`/api/power`) : l'état est libre (noms d'équipements seulement) ; le réglage exige une session.

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/power?site=` | Un site de la passerelle ou tous : `state` (`normal`, `dark` tous les modules du site injoignables, `low`, `high`), `since`, `limits`, `now` (tension moyenne, mini, maxi, fréquence, nombre de modules), `month` (coupures, partielles, durée totale, la plus longue, début inconnu, sous- et surtensions, modules redémarrés, pannes du réseau, équipements rallumés), `events` (30 derniers jours, 50 au plus). Espace client seulement : `restart` (`enabled`, `candidates` = climatiseurs à relais non réglés, `queue`) |
| POST | `/api/power/restart` `{ ids, on }` | Activer (`on: true`) ou désactiver le redémarrage échelonné de plusieurs équipements, un module après l'autre → `{ done, failed, power }` |

**Sauvegarde et restauration** (`/api/backup`) : administrateur (403 sinon). Seules `inspect` et `restore` sont aussi permises
**sans compte au premier démarrage, depuis le PC de la passerelle** (`localhost`), pour remplacer un PC sans rien ressaisir, ou
depuis un poste du réseau local avec le code de mise en service (en-tête `X-Yax-Code` pour `inspect`, champ `code` pour `restore`).

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/backup` | `key` (`keyId`, date ; jamais la clé elle-même), `auto` (`enabled`, `frequency` `weekly`/`daily`, `hour`, `keep`, `dir`, `effectiveDir`, `next`), `lastManual`, `lastAuto` (réussite, taille, envoi ; ou erreur), `files` (sauvegardes du dossier), `recipients` (destinataires qui les reçoivent), `restored`, `supervised` |
| POST | `/api/backup/key` `{ passphrase, replace }` | Choisir la phrase de sauvegarde (12 caractères au moins) ; `replace: true` pour la remplacer (409 sinon). Les sauvegardes déjà faites gardent l'ancienne phrase |
| POST | `/api/backup/key/check` `{ passphrase }` | Vérifier la phrase notée (403 si elle est fausse ; 5 refus en 15 min → 423 pendant 5 min) |
| POST | `/api/backup/download` | Sauvegarde faite à l'instant → fichier `yaxaanaal-<site>-<date>.yaxsave` (409 sans phrase) |
| POST | `/api/backup/auto` `{ enabled, frequency, hour, keep, dir }` | Sauvegardes automatiques ; `dir` : chemin complet hors du dossier des données, essai d'écriture avant d'enregistrer |
| POST | `/api/backup/run` | Sauvegarde automatique tout de suite (dossier, rotation, envoi) → `result` |
| GET | `/api/backup/files/:nom` | Télécharger une sauvegarde du dossier (noms `yaxaanaal-….yaxsave` seulement) |
| POST | `/api/backup/inspect` | Corps : le fichier `.yaxsave` (`application/octet-stream`, 200 Mo au plus) ; phrase dans l'en-tête `X-Yax-Phrase` (encodée en URI) → `{ token, summary }` (chiffres seulement, aucun nom). 400 fichier étranger ou modifié, 403 phrase fausse |
| POST | `/api/backup/restore` `{ token }` | Restaurer la sauvegarde vérifiée (jeton valable 10 min, pour la même session) → 202 ; la passerelle redémarre |

**Plusieurs sites** (`/api/sites`, session ; voir § 19). Consultation : tout compte, limitée à ses sites permis. Commandes :
`operate`. Ajout, clés, renommage, retrait, rattachement : administrateur.

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/sites` | `mode` (`none`, `console`, `site`), `local` (état de cette passerelle, si permis), `sites` (sites permis : `state` `ok`, `down`, `invited`, `expired`, `detached`, `lastSeen`, `commands`, `siteUrl`, `report`), `link` (rattachement de ce site), `restricted`, `https`, `defaultUrl` |
| GET | `/api/sites/:id` | Un site ; demande au site un état frais (au plus toutes les 10 s) |
| POST | `/api/sites/:id/switch` `{ deviceId, on }` | Allumer ou éteindre un équipement du site (409 si le site ne le permet pas ou ne répond pas, 504 sans réponse en 20 s) |
| POST | `/api/sites/invite` `{ name, url }` | Ajouter un site → `{ site, key, expires }` : clé de rattachement `YAX1-…` (une fois, 24 h) ; 409 sans HTTPS |
| POST | `/api/sites/:id/key` `{ url }` | Nouvelle clé pour un site (PC du site remplacé sans sauvegarde) ; l'ancienne liaison vaut jusqu'à son utilisation |
| POST · DELETE | `/api/sites/:id` `{ name }` | Renommer · retirer (son jeton ne vaut plus rien) |
| POST · DELETE | `/api/sites/link` `{ key }` | Rattacher ce site à une console · le détacher |
| POST | `/api/sites/link/options` `{ commands, siteUrl }` | Permettre ou refuser les commandes de la console ; adresse de cet espace client montrée par la console |

**Sites de cette passerelle** (`/api/local-sites`, § 21) : gestionnaire de site ; ajout et retrait : administrateur.

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/local-sites` | `sites` (`id`, `name`, `main`, `tariffPerKwh`, `calendar`, `today`) et `items` (modules, capteurs, caméras, centrales, terminaux : `id`, `kind`, `kindLabel`, `name`, `building`, `room`, `site`) |
| POST | `/api/local-sites` `{ name, hours, tariffPerKwh, buildings }` | Ajouter un site → 201 `{ …, added, moved }` ; `hours` : `same` (horaires, jours fériés et périodes du premier site copiés) ou `always` (toujours occupé) ; `buildings` : bâtiments dont les appareils passent sur ce site. 409 nom déjà pris |
| POST | `/api/local-sites/:id/attach` `{ ids }` | Rattacher des appareils au site (`principal` : le premier site) → `{ …, moved }` ; 400 appareil inconnu, 404 site inconnu |
| DELETE | `/api/local-sites/:id` | Retirer un site vide (409 s'il a encore des appareils ; le premier site ne se retire pas) |

Champ `site` (facultatif, 400 si inconnu) à l'ajout d'un module, d'une caméra, d'une centrale, d'un terminal et d'un capteur ; les
vues `/api/devices`, `/api/cameras`, `/api/sensors`, `/api/alarms`, `/api/access` (terminaux) donnent le `site` de chaque appareil.
`/api/config` donne `sites` (nom, tarif, calendrier de chacun) et `hosted` (serveur en ligne, § 24). Sur un serveur en ligne,
les écritures des caméras, alarmes, contrôle d'accès, recherches et modules du réseau local répondent 409.

**Jumeaux numériques** (`/api/twins`) et **protection contre les arrêts** (`/api/devices/:id/guard`) : session exigée à la lecture comme à
l'écriture, et compte autorisé pour les pièces. Routes, formats et codes de refus : [docs/refonte/CONTRATS.md](docs/refonte/CONTRATS.md), § 12 et 13.

**Liaison entre passerelles** (`/api/lien`, HTTPS seulement, 403 en HTTP) : appelée par les sites, jamais par un navigateur.
`POST rattacher { code, siteName, version }` → `{ siteId, token }` (5 codes faux en 15 min → 423 pendant 5 min) ; avec le jeton
du site (`Authorization: Bearer …`) : `POST etat` (état du site, 2 Mo au plus), `GET attente` (attente longue, 25 s : commandes et
demandes d'état frais), `POST resultat`, `POST detacher`. Un jeton de site n'ouvre rien d'autre (401).

## 7. Tester sans le Shelly

**Essais automatiques** (aussi lancés par GitHub à chaque envoi, § 8) :
```bash
node tests/lancer.mjs                         # syntaxe, essais unitaires, essais d'API sur un banc neuf
node tests/lancer.mjs syntaxe unite           # sans le banc
```
Le banc d'essai (`.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs`) lance les simulateurs et une passerelle de test sur
127.0.0.1:3001 (HTTPS 3444) avec des comptes de test ; jamais la vraie passerelle ni les vrais appareils. Ports occupés
(autre banc en marche) : rien n'est lancé. `tests/unite/` : sans réseau ; `tests/api/` : un fichier par fonction, outils
communs dans `tests/api/outils.mjs`, modèle `tests/api/base.mjs`. Node 22 ou plus pour les essais.

Simulateurs à la main :
```bash
node tools/mock-shelly.js 8081 "" lampe   # lampe LED simulée
node tools/mock-shelly.js 8084 "" clim    # climatiseur simulé (2e argument : mot de passe, vide = aucun)
node tools/mock-shelly.js 8082 "" 2pm     # Shelly 2PM : relais 1 = lampe, relais 2 = climatiseur
node tools/mock-shelly.js 8083 "" pm      # Shelly PM Mini : mesure seule, sans relais
node tools/mock-shelly.js 8085 "" em1     # compteur monophasé (aussi : 3em triphasé, relais sans mesure, dimmer variateur, cover volet)
node tools/mock-compteur.js 6668 0123456789abcdef 3.3 phase   # compteur Wi-Fi à clé locale
node tools/mock-service-compteur.js 3009  # service en ligne d'un fabricant de compteurs, pour le banc (port du banc + 8)
```
puis ajoutez-le dans l'espace client avec l'adresse `127.0.0.1:8081`. `MOCK_HOST=127.0.0.1` limite un simulateur à ce PC
(Shelly, caméra, centrale, terminal ; sinon, il répond à tout le réseau local). Chaque Shelly simulé répond sans mot de passe
à `/shelly` et à la recherche mDNS (`_shelly._tcp`) ; la centrale et les terminaux simulés répondent à SADP (Hikvision) ou
DHDiscover (Dahua). Ces réponses ne partent que vers les sondes venant du PC lui-même, en unicast, et annoncent l'adresse
`MOCK_HOST` (sinon celle du PC, ou `MOCK_IP`) : ils apparaissent ainsi dans les fenêtres d'ajout de l'espace client.

Capteurs Bluetooth simulés : le profil `lampe` relaie un capteur de température et d'humidité et un détecteur de mouvement
(`MOCK_BLU=1` pour un autre profil, `MOCK_BLU=0` pour aucun), lus par `Shelly.GetComponents` en pages de 9 comme sur un 1PM
Gen3 en 1.3.3. `/sim/blu?motion=1|0` (mouvement vu, fini), `temp=31.5`, `battery=12`, `silent=ht|motion|none` (plus aucun
envoi), `remove=ht|motion|none` (capteur retiré du module).

Essais du courant sur un Shelly simulé (sans mot de passe) :
- `http://127.0.0.1:8084/sim/power?off=150` : coupure de 150 s (plus aucune réponse, puis redémarrage : uptime à zéro,
  relais selon son réglage de démarrage `initial_state`) ; lancez-la sur tous les simulateurs pour une coupure du site ;
- `/sim/power?off=70&net=1` : panne du réseau de 70 s (plus de réponse, sans redémarrage) ;
- `/sim/voltage?v=195` : tension fixée à 195 V (`v=0` : retour à 228-232 V) ;
- `/sim/slow?ms=2500` : relevés (`Shelly.GetStatus`) servis 2,5 s après la demande, comme un module lent (`ms=0` : retour
  à la normale ; sans paramètre : délai et relevés en attente).

Caméra simulée (ONVIF, RTSP avec vraie vidéo H.264 et image fixe ; identifiant `admin`, mot de passe `demo1234` par défaut) :
```bash
node tools/mock-camera.js 8090 8554 admin demo1234 onvif    # ONVIF avec WS-Security
node tools/mock-camera.js 8091 9554 admin demo1234 digest   # ONVIF protégé par HTTP Digest
node tools/mock-camera.js 8092 9555 admin demo1234 rtsp     # sans ONVIF : chemins RTSP Hikvision
```
puis *Sécurité → Vidéosurveillance → Ajouter une caméra* avec l'adresse `127.0.0.1:8090`. Pour le mode `rtsp`, passer par l'API
avec `"rtspPort": 9555`, car le formulaire suppose le port RTSP standard 554. Évitez le port 8555, pris par la vidéo WebRTC.
La vidéo simulée (640 × 352 et 320 × 176, 10 images/s) n'est pas compressée : quelques Mbit/s, réservée aux essais.
La caméra simulée a deux sorties relais ONVIF : `AlarmOut_1` (bistable) et `AlarmOut_2` (impulsion de 5 s).
En modes `onvif` et `digest`, elle répond aussi à la recherche ONVIF (WS-Discovery, port UDP 3702) des sondes venant du PC
lui-même : elle apparaît dans la liste de *Ajouter une caméra* avec l'adresse du PC et son port HTTP (variable `MOCK_IP` pour une autre adresse).
En mode `rtsp`, elle se présente comme une Hikvision sans ONVIF (page d'accueil vers `/doc/index.html`, défi ISAPI
`IP Camera(SIM01)`). `MOCK_HOST=127.0.0.1` la limite à ce PC (les ports 80 et 554 exigent les droits administrateur sur
une adresse précise : la recherche par adresses s'essaie alors avec `sweepOptions: { webPort, rtspPort }` de `discoverCameras()`).

Centrale d'alarme simulée (Hikvision AX PRO : 2 partitions, 8 zones, sirène, clavier, répéteur) :
```bash
node tools/mock-alarm.js 8095 admin demo1234 10   # port, identifiant, mot de passe, temporisation en secondes
```
puis *Sécurité → Alarme intrusion → Ajouter une centrale* : elle apparaît dans la liste (recherche SADP) avec l'adresse `127.0.0.1:8095`. La page http://127.0.0.1:8095/simulateur permet
d'ouvrir une porte, déclencher un détecteur, simuler un sabotage, une pile faible ou un détecteur hors ligne, et de faire
expirer les sessions, et de basculer ses deux sorties relais (gâche du portail, éclairage extérieur) comme le ferait un
clavier. Comme une vraie centrale, le simulateur verrouille le compte 5 min après 5 mots de passe refusés.
`MOCK_HOST=127.0.0.1` limite le simulateur à ce PC (sinon, il répond à tout le réseau local).

Terminaux de contrôle d'accès simulés (chacun avec quelques personnes déjà enregistrées, à importer) :
```bash
node tools/mock-access.js hikvision 8096 admin demo1234   # Hikvision (ISAPI) : visage, empreinte, badge, code
node tools/mock-access.js dahua 8097 admin demo1234       # Dahua : visage, badge, code
node tools/mock-access.js zkteco 8098 http://127.0.0.1:3000 ZK0001   # ZKTeco : appelle la passerelle (ADMS)
```
Hikvision et Dahua apparaissent dans la liste de *Ajouter un terminal* (recherches SADP et DHDiscover) et s'ajoutent avec
l'adresse `127.0.0.1:8096` ou `127.0.0.1:8097`. Le ZKTeco simulé apparaît de lui-même dans
*Contrôle d'accès → Terminaux* (« Terminal ZKTeco détecté »). La page http://127.0.0.1:8096/simulateur (8097, 8098)
simule un passage (visage, empreinte, badge, code, personne ou badge inconnus), une porte forcée ou restée ouverte, le
bouton de sortie, et pour le ZKTeco la fin d'un enrôlement (« Poser le doigt »). Elle indique aussi si la porte est
maintenue ouverte. Hikvision et Dahua verrouillent le compte
5 min après 5 mots de passe refusés, comme les vrais terminaux.

## 8. Lancer en permanence et mettre à jour

- **Linux / Raspberry Pi** : services systemd de `deploiement/`, avec mise à jour continue depuis le dépôt (ci-dessous).
- **Windows** : `npm i -g pm2 pm2-windows-startup`, puis `pm2 start server.js --name yaxaanaal && pm2 save`

Après une restauration (§ 18), la passerelle s'arrête pour redémarrer : systemd (`Restart=always`) et pm2 la relancent ;
lancée à la main (`node server.js`), elle se relance elle-même en arrière-plan.

La passerelle d'un site complet doit rester sur le réseau des appareils (modules, caméras, terminaux en `10.x`) : elle ne
s'héberge pas dans un nuage. Seule exception : la formule « modules raccordés par Internet », sur un serveur loué (§ 24). Elle va donc chercher elle-même les nouvelles versions sur GitHub (aucune connexion entrante).

### Dépôt et branches

- Dépôt GitHub **privé**. `.gitignore` exclut `config.json` (mots de passe des appareils, jeton du bot, mot de passe SMTP),
  `data/`, `bin/` et les `*.yaxsave` ; `config.exemple.json` est le modèle sans secret.
- `main` : travail courant. `production` : ce qui tourne sur le site, protégée sur GitHub (*Settings → Branches* : fusion par
  demande de fusion seulement, essais réussis exigés).
- Intégration continue `.github/workflows/essais.yml` : à chaque envoi sur `main` ou `production` et à chaque demande de
  fusion, `node tests/lancer.mjs` (§ 7) sous Node 24 et 26. Aucun secret n'est nécessaire.

Routine sur le PC de développement :
```bash
node tests/lancer.mjs                         # essais en local (banc d'essai, § 7)
git push                                      # sur main : GitHub relance les essais (onglet Actions)
```
Puis sur GitHub, demande de fusion `main` → `production`, fusionnée quand les essais sont verts. Le site prend la version
dans les 5 min, ou la nuit si elle change le serveur.

### Installation sur la passerelle (Debian, Raspberry Pi OS)

Machine reliée par câble au réseau des appareils, **adresse fixe réservée dans le DHCP**, Node.js 24 LTS (paquets
NodeSource, ou https://nodejs.org), `git` et `curl`. Code dans `/opt/yaxaanaal`, configuration et données hors du code dans
`/var/lib/yaxaanaal` : une mise à jour ne les touche jamais.
```bash
sudo timedatectl set-timezone Africa/Dakar
sudo useradd --system --create-home --home-dir /home/yaxaanaal --shell /usr/sbin/nologin yaxaanaal
sudo install -d -o yaxaanaal -g yaxaanaal -m 0700 /var/lib/yaxaanaal
sudo install -d -o yaxaanaal -g yaxaanaal /opt/yaxaanaal
sudo -u yaxaanaal install -d -m 0700 /home/yaxaanaal/.ssh
sudo -u yaxaanaal ssh-keygen -t ed25519 -N "" -f /home/yaxaanaal/.ssh/id_ed25519 -C "passerelle yaxaanaal"
sudo cat /home/yaxaanaal/.ssh/id_ed25519.pub
```
Coller cette clé publique dans GitHub : dépôt → *Settings → Deploy keys*, **sans** cocher l'écriture. Puis :
```bash
sudo -u yaxaanaal git clone -b production git@github.com:<compte>/<dépôt>.git /opt/yaxaanaal
sudo -u yaxaanaal cp /opt/yaxaanaal/backend/config.exemple.json /var/lib/yaxaanaal/config.json
sudo -u yaxaanaal /opt/yaxaanaal/deploiement/mettre-a-jour.sh --interface   # compile les pages (npm, quelques minutes au plus)
cd /opt/yaxaanaal/deploiement
sudo cp yaxaanaal.service yaxaanaal-maj.service yaxaanaal-maj.timer /etc/systemd/system/
sudo install -m 0440 sudoers-yaxaanaal /etc/sudoers.d/yaxaanaal && sudo visudo -cf /etc/sudoers.d/yaxaanaal
sudo systemctl daemon-reload
sudo systemctl enable --now yaxaanaal.service yaxaanaal-maj.timer
```
Au premier `git clone`, comparer l'empreinte affichée avec celles publiées par GitHub (*GitHub's SSH key fingerprints*).
Vidéo : go2rtc pour Linux (ARM64 sur un Raspberry Pi 4 ou 5) dans `/opt/yaxaanaal/bin/go2rtc` (§ 9) ; `bin/` est hors du
dépôt, une mise à jour ne le touche pas.

**Reprendre la configuration d'un autre PC** : sur l'ancien, *Administration → Système et sauvegardes* → télécharger un fichier `.yaxsave`.
Sur la nouvelle passerelle, **avant de créer un compte**, ouvrir sa page de connexion depuis la machine elle-même, par
exemple par un tunnel depuis un poste : `ssh -L 3000:localhost:3000 <compte>@<adresse-de-la-passerelle>`, puis
http://localhost:3000/connexion → *Restaurer une sauvegarde*. Configuration, comptes, historique et autorité HTTPS sont
repris ; le port et le dossier des données de la nouvelle machine sont gardés. Ensuite **arrêter l'ancienne passerelle** :
deux passerelles actives enverraient chacune les commandes programmées et les alertes. Les postes et téléphones doivent
utiliser la nouvelle adresse.

### Mise à jour continue

`yaxaanaal-maj.timer` lance `deploiement/mettre-a-jour.sh` toutes les 5 min (compte `yaxaanaal`) :

| Nouvelle version sur `production` | Ce qui se passe |
|---|---|
| Pages, outils, essais ou documentation seulement | Appliquée tout de suite, sans redémarrage (les pages sont lues sur le disque ; recharger la page) |
| Change le serveur (`server.js`, `backend/server.js`, `backend/core/`, `backend/modules/`, `backend/package.json`) | Attend la fenêtre de nuit (`YAX_FENETRE`, 21 h à 6 h), car le redémarrage ferme les sessions ; rien d'autre n'est appliqué entre-temps |
| Erreur de syntaxe dans le serveur | Refusée sans redémarrage, la passerelle reste sur sa version |
| Serveur qui ne répond pas 30 s après la relance | Retour à la version précédente et nouvelle relance ; version refusée |
| Historique réécrit (envoi forcé) ou fichier modifié sur la passerelle | Rien n'est appliqué, à régler à la main |
| Dépôt injoignable | Nouvel essai au passage suivant |

L'interface (`frontend/`) est compilée sur la passerelle (`npm ci`, puis `vite build`, Node.js 20.19 ou plus) : les pages
compilées ne sont pas dans le dépôt. La compilation demande l'accès au registre npm. En cas d'échec, les pages précédentes
restent en place (détail : `/opt/yaxaanaal/.git/yax-interface.log`) ; nouvel essai à la version suivante ou avec `--maintenant`.

Une version refusée n'est pas réessayée : en publier une corrigée. Le compte `yaxaanaal` n'a qu'un droit d'administrateur :
`systemctl restart yaxaanaal.service` (`/etc/sudoers.d/yaxaanaal`).
```bash
journalctl -u yaxaanaal-maj -n 20             # dernières mises à jour
journalctl -u yaxaanaal -f                    # journal de la passerelle
git -C /opt/yaxaanaal log -1 --oneline        # version en place
sudo -u yaxaanaal /opt/yaxaanaal/deploiement/mettre-a-jour.sh --maintenant   # appliquer tout de suite (ferme les sessions)
```
Les fichiers de `deploiement/` copiés dans `/etc` ne suivent pas les mises à jour : après une modification, les recopier,
puis `sudo systemctl daemon-reload`.

### Mises à jour signées (YAX_MAJ=signee)

Option à la place du `git pull` : la passerelle n'exécute que du code signé par vous, même si le dépôt ou le compte GitHub était compromis.

1. **Signature par la CI.** `.github/workflows/publier.yml` : quand le workflow *Essais* réussit sur `production`, il compile les pages, fabrique
   `yaxaanaal.tar.gz`, le signe en Ed25519 (`deploiement/signature.js`) avec le secret `YAX_SIGNATURE_CLE` et publie une *release* du dépôt privé :
   `yaxaanaal.tar.gz`, `manifeste.json` (version = secondes depuis 1970, commit, taille, SHA-256) et `manifeste.json.sig`.
2. **Vérification sur la passerelle.** `deploiement/mettre-a-jour-signee.sh` lit la dernière release avec un jeton en lecture seule, vérifie la
   signature du manifeste avec la clé publique, puis l'empreinte de l'archive. Refus, sans rien changer : signature absente ou invalide, archive
   modifiée ou tronquée, version plus ancienne que celle en place, chemins douteux (`..`, `/`), archive sans serveur ni pages compilées,
   erreur de syntaxe du serveur. Une version refusée n'est pas réessayée. Les règles de `mettre-a-jour.sh` restent : une version qui change le
   serveur attend la fenêtre de nuit (`YAX_FENETRE`), relance, contrôle de santé, retour arrière (code précédent dans `.yax/ancien`).
   `bin/`, `config.json`, `data/`, `node_modules/` et `.git` ne sont jamais touchés.
3. **Mise en service** (une fois par passerelle ; rien ne change tant que `YAX_MAJ` n'est pas réglé) :
   - sur le Mac : `node deploiement/signature.js cle ~/yaxaanaal-signature` ; ajouter le contenu de `signature-privee.pem` au secret GitHub
     `YAX_SIGNATURE_CLE` (*Settings → Secrets and variables → Actions*) ; garder une copie de la clé privée hors de GitHub (perdue, aucune
     passerelle ne peut plus être mise à jour) ;
   - sur la passerelle : `signature-publique.pem` copiée en `/etc/yaxaanaal/cle-publique.pem` ; jeton GitHub à grain fin, accès en lecture
     seule au contenu de ce seul dépôt, dans `/etc/yaxaanaal/jeton-lecture` (0600, propriétaire `yaxaanaal`) ; `/etc/yaxaanaal/maj.env` avec
     `YAX_MAJ=signee` et `YAX_DEPOT=<propriétaire>/<dépôt>` ;
   - le workflow `publier.yml` doit être sur la branche par défaut (`main`) pour se déclencher.
4. Revenir au mode précédent : retirer `YAX_MAJ` ; le dossier du code doit alors être remis à la version de `production` (`git reset --hard`).

### Vérification sur matériel réel

`docs/verification-materiel.md` : fiche des points « non vérifié » (modules, compteur, caméras, centrale, terminaux, boîtier, services
externes), avec la méthode, le résultat attendu et ce qu'il faut transmettre. `node backend/tools/diagnostic.js <type> <adresse>`
relève en lecture seule les réponses d'un appareil réel (`module`, `compteur`, `camera-hikvision`, `acces-hikvision`, `acces-dahua`,
`alarme-hikvision`) et écrit un rapport JSON nettoyé (mot de passe, adresses IP et MAC, adresses de serveurs et jeton de liaison, numéros de
série, noms et coordonnées masqués ; à relire avant l'envoi). Le mot de passe se saisit au clavier ou dans `YAX_DIAG_MOT_DE_PASSE`, jamais
dans la commande ; un seul refus de mot de passe arrête le relevé et bloque toute relance pendant 5 minutes. Adresses privées et Digest seulement.

### Équipe d'agents

`.claude/agents/` : 15 sous-agents de Claude Code (développement, design, tests, devops, sécurité, juridique, rédaction) et `docs/equipe-agents.md`
(qui fait quoi, enchaînement conseillé). Ce sont des instructions de travail ; elles ne changent rien au fonctionnement de la plateforme.

### Mise en service chez un client

`docs/mise-en-service-client.md` : parcours dans l'ordre (choix de la formule, préparation, installation, premier compte et double
authentification, HTTPS, paramètres du site, appareils, alertes, rattachement à la console, sauvegarde, réception, remise, suivi) avec
ce qui montre que chaque étape est réussie, et la fiche du client à remplir. Il ne contient ni prix ni engagement.

`docs/gabarit-contrat.md` : brouillon de contrat de service (20 articles et 3 annexes : service par formule, données personnelles, prix).
Il décrit ce que la plateforme fait et ne fait pas ; prix, durées, engagements chiffrés, droit applicable et responsabilité restent entre
crochets. À faire relire par un juriste du Sénégal avant toute signature.

`docs/offre-depart.md` : fiche de l'offre de départ à remettre à un prospect (quatre formules, ce qui est inclus ou non, prérequis, limites,
tableau des prix). Prix, durée d'engagement et support restent entre crochets ; une dernière section, à retirer avant l'envoi, rappelle les coûts
connus et ce qui n'est pas vérifié.

## 9. Caméras (vidéosurveillance)

**Sécurité → Vidéosurveillance → Ajouter une caméra** : adresse IP, identifiant et mot de passe de la caméra, quelle que soit la marque.
Le nom et l'emplacement sont facultatifs.

### Recherche des caméras du réseau

À l'ouverture de *Ajouter une caméra*, la passerelle cherche pendant 4 s les caméras du réseau local, **sans envoyer aucun
identifiant** (le bouton *Rechercher de nouveau* relance la recherche) :

| Protocole | Caméras trouvées |
|---|---|
| ONVIF WS-Discovery (multicast 239.255.255.250:3702) | la plupart des caméras, quand ONVIF est activé |
| Hikvision SADP (239.255.255.250:37020) | Hikvision et dérivées, même sans ONVIF, non activées ou réglées sur un autre réseau |
| Dahua DHDiscover (239.255.255.251:37810 et diffusion) | Dahua et dérivées |
| XMeye (diffusion UDP 34569) | caméras « génériques » à puce Xiongmai |

Chaque caméra trouvée affiche sa marque, son modèle, son adresse et sa MAC. Cocher une caméra (case ou clic sur la ligne)
remplit l'adresse (avec le port ONVIF s'il n'est pas 80) : il ne reste qu'à saisir le mot de passe. La liste signale aussi :
- **Déjà ajoutée** : la caméra est déjà sur la passerelle ;
- **hors du réseau de la passerelle** : la caméra est branchée sur le même switch mais son adresse IP appartient à un autre
  réseau (son masque et sa passerelle sont affichés). Donnez-lui une adresse du réseau de la passerelle avec l'outil du
  fabricant (SADP, ConfigTool) ou sa page web, ou faites relier les deux réseaux par le routeur ;
- **non activée** (Hikvision) : créez d'abord son mot de passe sur sa page web (lien *Activer*) ou avec SADP ;
- **mot de passe refusé à …** : un ajout de cette caméra a reçu un refus du mot de passe depuis moins de 30 min (lu dans le
  journal, donc gardé après un redémarrage).

**Ajout groupé.** Cochez plusieurs caméras (ou *Tout sélectionner*) : un seul identifiant, un seul mot de passe et un
emplacement facultatif pour toutes. Pour ne bloquer aucun compte (Hikvision : 30 min après quelques mots de passe erronés) :
1. les identifiants sont d'abord essayés sur **une seule caméra à la fois**, en commençant par celles qui n'ont pas refusé
   de mot de passe récemment ; **au premier refus, l'ajout s'arrête** et aucune autre caméra n'est contactée ;
2. une fois acceptés par une caméra, les suivantes sont ajoutées trois à la fois (au plus un refus par caméra, comme pour un
   ajout seul) ; une caméra injoignable ou sans flux n'arrête pas l'ajout.

Chaque ligne montre l'avancement (en attente, en cours, ajoutée, échec et sa raison). *Arrêter* termine les caméras en cours
puis s'arrête. Les caméras non ajoutées restent cochées : corrigez le mot de passe et relancez pour elles seules. Les
caméras reçoivent un nom d'office tiré de leur adresse (« Caméra 11 » pour 10.10.10.11, jamais l'adresse entière, car le nom
est montré sur la supervision) : renommez-les ensuite avec *Modifier* sur leur fiche (nom et emplacement). La vidéo en direct
(go2rtc) n'est relancée qu'une fois, 3 s après le dernier ajout.

**Caméras dans un autre réseau (VLAN routé).** Le multicast ne traverse pas les routeurs : indiquez les réseaux des caméras
dans le champ *Autres réseaux de caméras* (ex. `10.10.10.0/24`, `10.10.10.1-254`, `10.10.10.11`, séparés par une virgule).
La passerelle les retient (`config.json`, clé `cameraNetworks`) et les analyse **adresse par adresse** à chaque ouverture de
la fenêtre, toujours sans identifiants :
1. ports TCP 554 (RTSP) et 80 (page web) de chaque adresse, 64 adresses à la fois, 0,8 s d'attente au plus ; sonde ONVIF en
   unicast (UDP 3702) ;
2. pour les appareils qui répondent : ports 8000 (Hikvision), 37777 (Dahua) et 34567 (XMeye) ;
3. reconnaissance sans mot de passe : page d'accueil, nom du défi d'authentification ISAPI (ex. `IP Camera(…)` d'une
   Hikvision), réponse ONVIF `GetSystemDateAndTime`, en-tête du serveur RTSP.

Seuls les réseaux privés sont acceptés (10.x.x.x, 172.16 à 172.31, 192.168.x.x), 1 024 adresses au plus par recherche
(un /22 ; un /24 prend environ 4 s). Le routeur doit laisser passer, depuis le réseau de la passerelle, au moins les ports
TCP 80 et 554 (et 8000 pour une Hikvision). Une caméra d'un autre réseau trouvée par multicast n'est signalée « hors du
réseau » que si elle est vraiment injoignable.

> **Le PC de la passerelle doit rester sur un seul réseau.** S'il passe tout seul d'un Wi-Fi à un autre, son adresse change
> et les caméras d'un VLAN routé seulement vers l'un des deux deviennent injoignables. Préférez un câble, ou retirez les
> autres Wi-Fi des réseaux préférés du PC.

Une caméra peut ne pas répondre si elle est éteinte, si son réseau n'est pas relié à celui de la passerelle, si ONVIF est
désactivé et qu'elle est dans un réseau non indiqué, ou si le PC est en Wi-Fi sur un réseau qui filtre le multicast : saisissez
alors son adresse IP. Les recherches Hikvision, Dahua et XMeye utilisent les ports UDP 37020, 37810 et 34569 du PC de la
passerelle pendant la recherche.

### Reconnaissance de la caméra

La passerelle reconnaît la caméra toute seule :

1. **ONVIF** (Hikvision, Dahua, Uniview, Axis, Hanwha, Reolink, TP-Link, Imou, Ezviz…) : ports essayés 80, 8000, 8080, 2020,
   8899, 5000, 10080 et 888 (ou celui indiqué, ex. `10.10.130.20:8000`). Elle récupère la marque, le modèle, le firmware,
   les flux RTSP (principal et secondaire, avec résolution et codec) et l'adresse de l'image fixe.
2. **Sinon RTSP** (port 554) : essai des chemins habituels des grandes marques (Hikvision, Dahua, Uniview, Reolink, Tapo,
   Axis, Hanwha, Foscam…), puis de l'image fixe propre à la marque quand elle existe (Hikvision ISAPI, Dahua, Axis).

Le mot de passe RTSP est envoyé sur la connexion même qui a reçu le défi de la caméra, comme le font VLC ou go2rtc : les
Hikvision refusent sinon un mot de passe pourtant juste.
Si le port RTSP refuse la connexion (changement de réseau, limite de connexions de la caméra), la passerelle réessaie une fois
1,5 s plus tard : sans risque pour le compte, puisqu'aucun identifiant n'a été transmis. Un ajout qui échoue est inscrit au
journal de l'espace client avec son message d'erreur (jamais sur la supervision).

La connexion est testée avant l'enregistrement. La caméra est enregistrée dans `config.json` (clé `cameras`), **mot de passe compris** :
ne diffusez pas ce fichier. L'API ne renvoie jamais le mot de passe.

- **Hikvision** : ONVIF est souvent désactivé d'usine. Sans ONVIF, la caméra est ajoutée par son flux RTSP. Pour tout récupérer,
  activez-le dans la caméra : *Configuration → Réseau → Paramètres avancés → Protocole d'intégration*, et créez un utilisateur ONVIF.
- **Blocage du compte** : beaucoup de caméras bloquent le compte après 5 à 7 mots de passe erronés (30 min sur Hikvision).
  La détection s'arrête au premier refus de chaque protocole (3 essais refusés au plus), et si le mot de passe est refusé
  plus tard, l'aperçu est suspendu 5 min avant de réessayer.
- **Blocage du compte, vidéo** : si la caméra refuse le mot de passe pendant la vidéo, la passerelle suspend aussi la vidéo
  5 min et refuse elle-même les reconnexions du lecteur : un seul essai refusé, même si la page reste ouverte.
- Le bouton *Copier le lien* donne l'adresse RTSP à ouvrir dans VLC ou un enregistreur (le lecteur demande le mot de passe).
- Les caméras injoignables apparaissent dans *À traiter* et dans le journal d'activité (vérification toutes les 30 s).

### Vidéo en direct (go2rtc)

Le navigateur ne sait pas lire le RTSP des caméras. La passerelle s'appuie sur **go2rtc** (programme libre, licence MIT,
https://github.com/AlexxIT/go2rtc), qui transmet la vidéo de la caméra au navigateur **sans la réencoder** (peu de calcul,
adapté à un Raspberry Pi) : en WebRTC (latence d'environ 0,5 s), sinon en MSE par la connexion de la passerelle.

**Installation** (une fois, testé avec la version 1.10.0) : sur https://github.com/AlexxIT/go2rtc/releases, téléchargez
le fichier correspondant à la machine de la passerelle, puis placez le programme dans `bin/` :

| Machine | Fichier à télécharger | Programme à placer |
|---|---|---|
| Windows 64 bits | `go2rtc_win64.zip` (à décompresser) | `bin/go2rtc.exe` |
| Raspberry Pi (système 64 bits) | `go2rtc_linux_arm64…` | `bin/go2rtc` |
| Raspberry Pi (système 32 bits) | `go2rtc_linux_arm…` | `bin/go2rtc` |
| PC Linux | `go2rtc_linux_amd64…` | `bin/go2rtc` |
| Mac Apple Silicon | `go2rtc_darwin_arm64…` | `bin/go2rtc` |

Sous Linux et macOS : `chmod +x bin/go2rtc`. Relancez la passerelle : la console affiche « Vidéo en continu : go2rtc… ».

- **Fonctionnement** : la passerelle lance go2rtc elle-même dès qu'une caméra est enregistrée, lui donne les flux (principal
  et secondaire) et le relance s'il s'arrête. Chaque flux n'est lu qu'une fois sur la caméra, quel que soit le nombre de spectateurs.
  Les vidéos hors de l'écran (autre page, onglet caché) sont coupées au bout de 5 s.
- **Pare-feu** : autorisez le port **8555** (TCP et UDP) pour WebRTC. S'il est bloqué, la vidéo passe quand même (MSE, par le
  port 3000), avec un peu plus de latence.
- **Codec** : réglez les flux des caméras en **H.264**. Le H.265 (souvent activé d'usine sur Hikvision et Dahua, « H.265+ »)
  n'est lu que par certains navigateurs ; le lecteur l'indique le cas échéant.
- **Sécurité** : l'interface de go2rtc n'écoute que sur 127.0.0.1, avec un mot de passe aléatoire à chaque démarrage. La
  passerelle ne relaie que la vidéo des caméras enregistrées. Le fichier `data/go2rtc.json` (régénéré à chaque démarrage)
  contient les mots de passe des caméras : il n'est lisible que par l'utilisateur qui lance la passerelle, ne le diffusez pas.
- Sans go2rtc, ou s'il ne démarre pas, la page affiche l'image fixe de chaque caméra (actualisée toutes les 2 s) et le dit.
  Le bouton *Vidéo en direct / Images fixes* permet aussi de choisir l'image fixe (réseau lent).

## 10. Alarme (Hikvision AX PRO)

Centrales compatibles : **Hikvision AX PRO** (sans fil) et **AX Hybrid PRO**. La passerelle leur parle directement sur le
réseau local, par l'API ISAPI (celle de la page web de la centrale) : pas de Hik-Connect ni de cloud.

**Avant l'ajout**
- La centrale doit être sur le même réseau que la passerelle, avec une **adresse IP fixe** (réservation DHCP sur la box ou
  le routeur), sinon la passerelle la perd au prochain changement d'adresse.
- Vérifiez que vous ouvrez sa page web avec `http://<ip>` et le compte **admin** de la centrale : c'est ce compte qu'il faut
  donner. Seul le HTTP est pris en charge (port 80 par défaut ; indiquez `ip:port` sinon).

**Ajout** : *Sécurité → Alarme intrusion → Ajouter une centrale*, avec l'adresse IP, l'identifiant, le mot de passe et un **code de commande**
de 4 à 8 chiffres, propre à Yaxaanaal (ce n'est pas le code du clavier). La fenêtre liste d'elle-même les centrales du
réseau (recherche SADP, sans identifiants) : *Choisir* remplit l'adresse. La passerelle se connecte, lit le modèle, le numéro
de série, le firmware, les partitions et les zones, puis enregistre la centrale dans `config.json`.

**Ce que fait la page Alarme** (les boutons de commande ne sont que dans l'espace client ; la supervision affiche l'état)
- Pour chaque partition active : état (désarmée, armement en cours, armée totale ou partielle, ALARME), boutons *Désarmer*,
  *Armer partiel*, *Armer total* ; *Armer tout* et *Désarmer tout* pour l'ensemble.
- Pour chaque zone : détecteur, type de zone (temporisée, instantanée, incendie…), état (fermée, ouverte, déclenchée,
  hors ligne, autoprotection), pile ; *Contourner* une zone (détecteur en panne, fenêtre restée ouverte), puis *Rétablir*.
- Avant d'armer, la page signale les zones ouvertes. La centrale refuse l'armement tant qu'une zone est ouverte et non contournée.
- Sirènes, claviers et répéteurs, avec leur état et leur pile.
- *À traiter* : alarme en cours, centrale injoignable, autoprotection, détecteur en défaut, pile faible, mot de passe refusé,
  commandes bloquées. Le journal d'activité indique si une commande vient de l'espace client (avec le compte et le
  poste) ou d'ailleurs (clavier, badge, application Hik-Connect).
- L'état est relu toutes les 3 s : une alarme apparaît sur le tableau de bord en quelques secondes.

**Sécurité**
- **Code de commande** : armer, désarmer, contourner une zone et retirer la centrale demandent ce code. Il est enregistré
  haché (scrypt), jamais en clair. Après **5 codes erronés**, les commandes de cette centrale sont bloquées **5 minutes**,
  même avec le bon code, et un avertissement apparaît dans *À traiter*.
- **Mot de passe de la centrale** : une centrale AX PRO verrouille son compte après quelques mots de passe erronés. La
  passerelle ne fait qu'**un essai refusé**, puis s'arrête 5 min, et ne réessaie jamais pendant que la centrale signale
  le compte verrouillé. Après un changement de mot de passe sur la centrale, retirez-la puis ajoutez-la à nouveau.
- Le mot de passe de la centrale est dans `config.json` (comme ceux des Shelly et des caméras) : ne diffusez pas ce fichier.
  L'API ne renvoie jamais le mot de passe ni le code.

**Limites actuelles** : testé uniquement avec le simulateur (`tools/mock-alarm.js`), pas encore sur une vraie centrale ;
Hikvision seulement ; HTTP seulement ; pas d'import de l'historique propre à la centrale (le journal commence à l'ajout).

## 11. Contrôle d'accès (Hikvision, Dahua, ZKTeco)

**Principe** : la passerelle tient la **base des personnes** (identité, photo du visage, empreintes, badge, code personnel,
portes autorisées, dates de validité). Elle l'envoie d'elle-même à chaque terminal autorisé, retire les personnes
suspendues, expirées ou supprimées, et relève les passages de chaque terminal toutes les 3 s. Une personne ajoutée une fois
est donc envoyée à toutes ses portes, quelle que soit leur marque.

| Marque | Liaison | Visage | Empreinte | Capture depuis la plateforme |
|---|---|---|---|---|
| Hikvision (gamme DS-K1T…) | La passerelle appelle le terminal (ISAPI, HTTP Digest) | oui | oui | visage et empreinte |
| Dahua (gamme ASI…) | La passerelle appelle le terminal (CGI, HTTP Digest) | oui | à enregistrer sur le terminal | non : importer une photo |
| ZKTeco (SpeedFace, ProFace, MB…) | Le terminal appelle la passerelle (PUSH / ADMS) | oui | oui | visage et empreinte (sur le terminal) |

Les modèles d'empreinte sont propres à chaque marque : une empreinte enregistrée sur un Hikvision n'est envoyée qu'aux
Hikvision, une empreinte ZKTeco qu'aux ZKTeco. La photo du visage, elle, est envoyée à tous les terminaux.

**Où se fait la gestion** : dans *Sécurité → Contrôle d'accès* (ouverture des portes à distance, personnes, terminaux)
et *Rapports → Rapports et exports* (export du journal). La supervision montre l'état des terminaux et les passages
sans le nom des personnes ; la base des personnes, les photos et le journal nominatif ne sont visibles que dans l'espace client.

**Ajouter un terminal Hikvision ou Dahua** : adresse IP fixe (réservation DHCP), compte administrateur du terminal, HTTP
(port 80 ou `ip:port`). *Sécurité → Contrôle d'accès → Terminaux → Ajouter un terminal* : la fenêtre liste les terminaux
du réseau (SADP, DHDiscover, sans identifiants) et *Choisir* remplit la marque et l'adresse ; sinon, marque « Détection automatique » : la passerelle reconnaît la
marque sans envoyer le mot de passe, puis ne fait qu'**un essai** ; en cas de refus, elle attend 5 minutes avant tout nouvel
essai pour ne pas faire verrouiller le compte.

**Ajouter un terminal ZKTeco** : sur le terminal, *Menu → COMM. → Serveur cloud (ADMS)* : adresse du serveur = adresse IP
du PC de la passerelle, port = port de la passerelle (3000), HTTPS et nom de domaine désactivés. Le terminal apparaît dans
*Terminaux* sous « Terminal ZKTeco détecté » : *Ajouter ce terminal*. Seuls les terminaux ajoutés, appelant depuis leur
adresse enregistrée, sont acceptés ; si l'adresse change (DHCP), la page demande de la confirmer.

**Personnes** : *Personnes → Ajouter une personne*. Matricule de 1 à 9 chiffres (attribué automatiquement si vide), nom de
32 caractères au plus (limite des terminaux), service, numéro de badge, code personnel (4 à 8 chiffres), dates de validité,
portes (toutes, y compris celles ajoutées plus tard, ou une sélection), accès actif ou suspendu. Ensuite, dans la fiche :
- **Visage** : *Prendre la photo avec*, trois choix (la photo est réduite en JPEG de 200 ko au plus) :
  - *Ordinateur* : webcam (adresse en https, ou le PC de la passerelle) ou fichier importé ;
  - *Téléphone* : la fiche affiche un QR code. N'importe quel téléphone qui atteint l'adresse de la plateforme le scanne, sans
    compte, prend la photo et l'envoie. Le lien sert une fois, pendant 10 minutes, pour cette seule personne ;
  - *Lecteur d'accès* : la personne se place devant le terminal (Hikvision, ZKTeco). Les micrologiciels Hikvision n'attendent
    pas tous la même demande : la passerelle essaie les formes connues ;
- **Empreintes** : choisir le terminal et le doigt. Hikvision lit l'empreinte immédiatement ; ZKTeco demande à la personne
  de poser le doigt trois fois, puis l'empreinte arrive dans la fiche ;
- l'état d'envoi sur chaque terminal (à jour, envoi en cours, erreur) ; une erreur est réessayée toutes les 2 minutes. Sur un
  Hikvision, la passerelle vérifie que le lecteur a bien gardé le visage et les empreintes, et affiche son refus sinon.

Un visage ou une empreinte enregistrés directement sur le lecteur y restent tant que la plateforme n'en envoie pas
d'autres ; les supprimer dans la fiche les retire aussi du lecteur.
Supprimer une personne efface sa fiche et ses données biométriques, puis la retire de tous les terminaux.

**Personnes déjà enregistrées dans un terminal** : *Terminaux → Importer ses utilisateurs* récupère les fiches, les badges,
les photos et les empreintes (selon la marque) ; une fiche existante est complétée, jamais écrasée.

**Passages et alertes** : journal (heure, personne, terminal, mode d'identification, autorisé ou refusé avec la raison),
filtres par terminal et « Refus et alarmes de porte », export Excel sur 7, 30 ou 90 jours. *À traiter* signale un terminal
injoignable ou un mot de passe refusé, une porte forcée ou restée ouverte, des refus répétés (5 en 5 minutes), des
personnes non envoyées. Les alertes de la supervision ne citent pas de nom.

**Pointage** : *Contrôle d'accès → Pointage* (administrateur et gestionnaire de site).
- L'arrivée est le premier passage autorisé du jour sur un terminal, le départ le dernier. Le départ d'aujourd'hui
  s'affiche après la fin de l'horaire (moins la tolérance), pour ne pas compter une sortie de pause.
- Horaires : ceux du site où se trouve le terminal, avec ses jours fériés et ses périodes. *Horaires de pointage* donne à un
  service ses propres horaires (le nom du service est celui des fiches) et règle la tolérance de retard (10 min par défaut,
  0 à 120).
- États : présent, en retard, absent, absence justifiée, attendu, repos, hors jour de travail. Vue d'un jour ou d'un mois.
- *Corriger* ajoute une heure oubliée ou justifie une absence (congé, mission, maladie, permission, oubli, autre). La
  correction est notée au journal avec son auteur ; tout vider la retire.
- *Exporter le mois en Excel* : feuilles *Récapitulatif* et *Détail*.
- Le premier et le dernier passage de chaque jour sont gardés 400 jours dans `data/acces/pointage.json`. Supprimer une
  personne efface aussi son pointage.

**Stockage** (dossier `data/acces/`, fichiers lisibles par le seul compte qui lance la passerelle) : `utilisateurs.json`,
`biometrie/` (photos et empreintes **chiffrées** AES-256-GCM), `journal.jsonl`, `synchro.json`, et la clé `cle.bin`. Les codes
personnels sont chiffrés eux aussi. Sauvegardez `cle.bin` avec le reste : sans elle, photos et empreintes sont illisibles.
L'API ne renvoie jamais de mot de passe, de code, de modèle d'empreinte ; la photo n'est servie qu'à une session de l'espace client.

**Données personnelles (Sénégal)** : photos du visage et empreintes sont des données biométriques. Au Sénégal, leur
traitement relève de la loi n° 2008-12 sur la protection des données à caractère personnel et demande une **autorisation
préalable de la CDP** (Commission de Protection des Données Personnelles) avant la mise en service. Informez les personnes
concernées, limitez les comptes de l'espace client et gardez une durée de conservation raisonnable (`accessLogDays`).

**Limites actuelles** : testé uniquement avec les simulateurs (`tools/mock-access.js`), pas encore sur un vrai terminal.
Points à vérifier sur le matériel : chez Hikvision, l'envoi et la capture des empreintes et la capture du visage (selon le
firmware) ; chez Dahua, les commandes d'ajout de personnes, de badges et de visages et l'ouverture de porte ; chez ZKTeco,
l'envoi des empreintes et des photos, l'enrôlement à distance et l'ouverture de porte (selon le modèle et la version du
protocole PUSH). HTTP seulement pour Hikvision et Dahua.
Quand un Hikvision refuse une capture du visage ou une lecture d'empreinte, le message donne son code de refus
(`subStatusCode`) et le code HTTP : les relever pour le dépannage.

## 12. Alertes envoyées hors de l'écran (Telegram, e-mail)

*Alertes → Destinataires.* La passerelle relit les alertes « À traiter » toutes les 5 secondes et envoie les
nouvelles aux destinataires choisis. Elle doit avoir **accès à Internet** (api.telegram.org en HTTPS, ou le serveur SMTP).

**Telegram (conseillé : gratuit, immédiat, groupes possibles)**
1. Dans Telegram, écrire à **@BotFather** : `/newbot`, choisir un nom (ex. « Alertes école ») et un identifiant finissant
   par « bot ». BotFather donne un **jeton**.
2. Coller le jeton dans la carte *Telegram*, puis **Connecter le bot**.
3. Chaque personne à prévenir ouvre le bot et écrit `/start` ; pour un groupe (ex. « Sécurité »), ajouter le bot au groupe.
4. **Ajouter un destinataire** → *Telegram* : la passerelle liste les conversations du bot ; en choisir une, puis **Essai**.

Un bot ne peut pas écrire à une personne qui ne lui a jamais écrit : c'est voulu par Telegram. Si un groupe devient un
supergroupe, la passerelle suit le changement d'elle-même.

**E-mail** : serveur d'envoi (SMTP) de l'établissement ou d'une messagerie. Pour Gmail : `smtp.gmail.com`, STARTTLS,
port 587, identifiant = adresse Gmail ; activer la validation en deux étapes du compte puis créer un **mot de passe
d'application** (le mot de passe habituel est refusé). Le mot de passe ne part que chiffré (STARTTLS ou SSL/TLS) : la
passerelle refuse de l'envoyer sur une connexion en clair. Le certificat du serveur est vérifié.

**Pour chaque destinataire** : le niveau (*Urgentes seulement*, *Urgentes et avertissements*, *Toutes*), les modules
concernés (domotique et énergie, vidéosurveillance, alarme, contrôle d'accès) et, au choix, le *Bilan mensuel de
l'énergie* (§ 14). *Suspendre* arrête l'envoi sans retirer le
destinataire ; l'interrupteur en haut de la page suspend tout.

**Quand un message part**

| Alerte | Délai avant envoi |
|---|---|
| Intrusion, porte forcée (alerte urgente de l'alarme ou du contrôle d'accès) | aussitôt |
| Autre alerte de l'alarme ou du contrôle d'accès (sabotage, porte maintenue…) | 15 s |
| Module, caméra, centrale ou terminal injoignable | 2 min (une coupure de quelques secondes n'est pas signalée) |
| Appareil en marche hors horaires | 5 min |
| Le reste | 1 min |

- Chaque alerte n'est envoyée **qu'une fois**, même après un redémarrage de la passerelle (`data/notifications.json`).
  Quand elle a disparu depuis 1 min, un message « Rétabli : … (après N min) » part. Si la même alerte revient dans les
  30 min, elle n'est pas renvoyée, sauf une intrusion ou une porte forcée.
- Les alertes du même moment partent **dans un seul message** par destinataire.
- Si Internet ou le service coupe, le message attend et l'envoi est réessayé (30 s, puis de plus en plus espacé, jusqu'à
  15 min) pendant **1 heure** ; au plus 30 messages en attente. Un échec et le retour à la normale sont inscrits au journal
  de l'espace client ; la page montre, pour chaque destinataire, le dernier envoi réussi et la dernière erreur.

**Confidentialité** : les messages ne contiennent **ni nom de personne ni adresse IP** (comme la supervision) ; seulement
le site, le niveau, le module, l'appareil et l'heure. Le jeton du bot et le mot de passe SMTP sont dans `config.json` et ne
sont jamais réaffichés. Un message Telegram transite par les serveurs de Telegram, un e-mail par ceux de la messagerie.

Un scénario (§ 13) peut aussi envoyer l'**image des caméras** choisies (photo ou album Telegram, pièces jointes de l'e-mail)
aux destinataires concernés par le module (alarme ou contrôle d'accès) ; un seul nouvel essai 30 s plus tard en cas d'échec.

**Limites actuelles** : testé avec des services simulés (faux serveur Telegram et faux serveur SMTP en STARTTLS et SSL/TLS),
pas encore avec un vrai bot ni une vraie messagerie. Pas de SMS ni de WhatsApp (services payants ou validation de
Meta).

## 13. Scénarios entre modules

*Automatisations → Scénarios et règles.* Un scénario dit **quand** agir et **quoi** faire ; la passerelle l'exécute d'elle-même et inscrit
chaque exécution au journal (les allumages et extinctions portent le nom du scénario). Cinq modèles sont proposés en tête de
page ; tout reste modifiable.

| Quand | Précisions |
|---|---|
| Alarme armée | Une centrale ou toutes ; une partition, n'importe laquelle, ou **toutes** (quand la dernière est armée) ; armement total, partiel, ou les deux |
| Alarme désarmée | Mêmes choix (toutes : quand la dernière est désarmée) |
| Intrusion | Dès que la centrale passe en alarme |
| Porte forcée | Un terminal, plusieurs ou tous |
| Dernier passage hors horaires | Hors horaires d'occupation, quand plus personne n'est passé depuis N minutes (passage accepté, bouton de sortie, ouverture à distance) |
| Équipement en marche hors horaires | Chaque équipement surveillé qui consomme hors horaires depuis N minutes est éteint ; rallumé, il l'est de nouveau après N minutes |

**Alors** : éteindre ou allumer des équipements, **par type** (tous les climatiseurs, tout l'éclairage, y compris ceux
ajoutés plus tard) ou un par un ; pour l'alarme et les portes forcées, envoyer l'**image de 1 à 6 caméras** aux
destinataires des alertes (§ 12). Option *Seulement hors horaires d'occupation* pour les déclencheurs de l'alarme et des
portes. **Exécuter** lance un scénario une fois, tout de suite, pour l'essayer.

Exemples : « Fermeture » (toutes les partitions armées en total : éteindre les climatiseurs et l'éclairage),
« Dernier départ » (15 min sans passage hors horaires : idem), « Climatiseur oublié » (en marche hors horaires depuis
15 min : l'éteindre), « Intrusion » (allumer l'éclairage et envoyer l'image des caméras du hall et de la cour).

**Garde-fous**
- Un scénario n'en déclenche jamais un autre : les déclencheurs sont l'alarme, les portes et le temps, jamais un relais.
- Un même scénario ne se relance pas dans la minute (armement de plusieurs partitions à la fois).
- Un équipement injoignable reçoit un seul nouvel essai, une minute plus tard ; l'échec est inscrit au journal et sur la carte
  du scénario.
- Un module de mesure seule (sans relais) n'est jamais commandé. Un équipement éteint par un scénario se rallume normalement
  à l'interrupteur mural.
- Les terminaux ne disent pas si l'on entre ou si l'on sort : « Dernier passage » compte tout passage. Une personne restée à
  l'intérieur après le dernier passage peut rallumer à l'interrupteur mural.

**Limites actuelles** : testé uniquement avec les simulateurs (modules, centrale, terminal, caméra, faux Telegram et faux
SMTP), pas encore sur le matériel réel. Les compteurs « en marche depuis » et « dernier passage » repartent de zéro au
redémarrage de la passerelle.

## 14. Économies et bilan mensuel

La plateforme chiffre ce que ses propres coupures ont fait économiser, pour le justifier auprès de l'établissement.

**Ce qui compte comme une coupure de la plateforme**

| Origine | Comptée |
|---|---|
| Scénario (§ 13) | à toute heure |
| Arrêt programmé : planning de la semaine (§ 16) ou arrêt quotidien (« Éteindre chaque jour à … ») | à toute heure |
| Minuterie posée depuis la plateforme (« Programmer l'arrêt ») | à toute heure |
| Extinction à distance (espace client) | seulement hors horaires d'occupation |
| Interrupteur mural, application du fabricant, programmation faite dans le module | jamais |

**Calcul (estimation prudente)** : énergie évitée = puissance mesurée avant la coupure × temps passé éteint **hors
horaires**, jusqu'au premier de ces moments : rallumage, reprise des horaires d'occupation, 12 h après la coupure.
- Puissance de référence : moyenne des tranches de 5 min des 30 minutes précédentes, à partir de la première où l'appareil
  marchait (un climatiseur dont le compresseur s'arrête par moments est compté à sa vraie moyenne) ; à défaut, le dernier
  relevé. Un appareil en veille (sous le seuil de marche) ne compte pas.
- Pendant un trou dans les mesures (module injoignable, passerelle arrêtée), rien n'est compté. Une coupure en cours reprend
  après un redémarrage de la passerelle.
- L'économie est rattachée au jour de la coupure. Montant = énergie × tarif du kWh (*Sites et espaces → Sites et bâtiments*) ; sans tarif,
  le bilan reste en kWh.

**Où le voir**
- **Abonnement Senelec** (*Énergie → Senelec et Woyofal*) : au lieu d'un prix unique, choisissez le type d'abonnement. Basse tension
  (DPP, DMP, PPP, PMP, facturé ou Woyofal) : le prix est celui de la tranche atteinte, calculée d'après le compteur général
  s'il y en a un, sinon la tranche indiquée. Grande puissance et moyenne tension (DGP, PGP, TCU, TG, TLU) : moyenne des prix
  de pointe (19 h à 23 h) et hors pointe, selon la part mesurée en pointe ; c'est un prix moyen, pas un calcul heure par
  heure. Les prix préremplis viennent de la grille du 1er janvier 2026 reprise de la presse (document officiel non lu) :
  à comparer avec une facture.
- **Grille tarifaire** (*Énergie → Senelec et Woyofal*, administrateur) : prix par tranche, seuils, TVA, redevance, taxe communale,
  droit de timbre, recharge minimale et réglages du conseil d'achat sont des données, pas du code. Une modification vaut tout de
  suite pour tous les sites de la passerelle qui n'ont pas saisi leurs propres prix ; *Rétablir celle de la plateforme* revient à la
  grille livrée avec la version (mise à jour par les versions signées ; un avis s'affiche si la grille modifiée date d'une version
  plus ancienne). Il n'y a pas de rôle « super administrateur » : l'administrateur de la passerelle règle la sienne.
- **Recharges Woyofal** (*Énergie → Senelec et Woyofal*, site au compteur prépayé) : notez chaque recharge (date, montant, kWh du
  ticket si vous voulez comparer). Les tranches se comptent sur les kWh **achetés** dans le mois civil et repartent de zéro le
  1er ; une recharge qui franchit un seuil est calculée par parts, la redevance n'est prise qu'au premier achat du mois, le crédit
  non consommé est reporté. La carte montre le cumul du mois, la tranche, le prix du kWh suivant, les mois précédents, et un
  **conseil d'achat** : montant minimal pour tenir jusqu'au 1er (d'après la consommation mesurée et le crédit restant lu au code 801),
  et, en fin de mois, l'intérêt de reporter une partie de l'achat après le 1er pour rester en tranche 1. Les redevance et taxe communale
  viennent de la presse, aucun document officiel ne les donne : comparer avec un ticket. Journal dans `data/recharges.json`.
- **Compteur prépayé** (*Énergie → Vue d'ensemble* et *Senelec et Woyofal*, seulement pour un site au compteur Woyofal) :
  crédit estimé en kWh (dernière lecture du code 801 moins la consommation moyenne mesurée depuis), date avant laquelle
  recharger (crédit moins la marge de sécurité de la grille ; « À recharger maintenant » en orange sous 3 jours de crédit),
  achats du mois et tranche, deux à quatre conseils. Sans lecture ou sans consommation mesurée, la page le dit au lieu
  d'estimer. La supervision ne reçoit que des kWh et des dates ; les montants en FCFA des conseils ne vont qu'à l'espace
  client. Quand le crédit passe sous un seuil (7 jours de crédit estimé, ou 20 kWh lus quand la consommation n'est pas
  mesurée ; les deux se règlent dans la grille, bloc *Conseil d'achat*), une bande en tête du tableau de bord le signale.
  Le bouton *Noter une recharge* n'existe que dans l'espace client.
- Supervision : bandeau du tableau de bord, **Économisé en <mois>** (montant, kWh évités, nombre de coupures), sans aucun nom.
- Espace client : *Tableau de bord* (même chiffre) et *Énergie → Économies d'énergie* : choix du mois, économisé,
  consommation, hors horaires, jours mesurés, comparaison avec le mois précédent, économies par règle, tableau par
  équipement, dernières coupures, **Télécharger le bilan (Excel)**, **Télécharger le bilan (PDF)** et **Envoyer maintenant**.
- Classeur : *Bilan*, *Équipements*, *Par jour*, *Coupures* (chaque coupure, son origine, sa puissance, sa durée comptée et
  la raison de la fin), *Courant* (coupures de courant, tensions anormales et climatiseurs rallumés du mois, § 15), *Méthode*
  (les règles ci-dessus, pour le lecteur du rapport). Le message reprend aussi les coupures de courant du mois.

**Rapports professionnels (16 déc. 2026, lot 1 : le bilan mensuel)** : en tête, le logo du client à gauche, celui de Yaxaanaal
à droite, au centre le nom du site, l'ID client, l'adresse et le téléphone (24 déc. 2026), puis la période et la date d'édition, puis des repères : horaires d'ouverture, abonnement Senelec, prix du kWh,
nombre d'équipements, de caméras, de centrales et de terminaux (un repère sans valeur n'est pas affiché). ID client, adresse,
téléphone et logo se règlent dans *Sites et espaces → Sites et bâtiments* (un jeu par site) ; le logo (PNG ou JPEG, 500 Ko au plus) est envoyé aussitôt,
et n'est jamais dans la vue réduite de la supervision. Le PDF (`core/pdf.js`, sans dépendance : texte Helvetica avec accents,
traits, images) donne les indicateurs, l'**interprétation**, la consommation par jour (dont hors horaires), le cumul du mois
face au mois précédent, l'énergie évitée par jour, la répartition par équipement, les tableaux et la méthode. Le classeur
commence par une feuille *Synthèse* (même en-tête, même interprétation, graphiques Excel natifs liés aux feuilles *Par jour*
et *Équipements*). L'interprétation suit des règles chiffrées, sans IA : chaque phrase reprend un chiffre mesuré ; la
comparaison avec le mois précédent se fait sur les mêmes jours écoulés et seulement si 80 % des jours sont mesurés des deux
côtés ; le jour en cours (mesures partielles) n'entre pas dans l'analyse ; sans mesure, le rapport le dit. Le bilan envoyé
(Telegram, e-mail) joint le classeur **et** le PDF. Restent pour les lots suivants : export des mesures, compteur général,
courant et contrôle d'accès en PDF.

**Envoi automatique** : le **1er de chaque mois à 8 h**, le bilan du mois écoulé (résumé et classeur joint) part aux
destinataires de *Alertes → Destinataires* qui ont coché *Bilan mensuel de l'énergie* (Telegram : message puis classeur ;
e-mail : classeur en pièce jointe). Passerelle arrêtée à ce moment : il part à son redémarrage. Un seul envoi par mois,
un seul nouvel essai 10 min plus tard pour un destinataire en échec. Ni nom de personne ni adresse IP.

**Conservation** : les tranches de mesure ne sont gardées que 30 jours ; chaque jour écoulé est donc résumé (énergie, hors
horaires, temps de marche par équipement) dans `data/economies.json`, avec le registre des coupures, pendant 400 jours.

**Limites actuelles** : testé avec les simulateurs (coupure à distance, minuterie, scénario, arrêt programmé, planning) et un faux
Telegram et SMTP, pas encore sur le matériel réel. C'est une estimation : l'appareil serait peut-être resté éteint sans la
plateforme ; la règle des 12 h et l'arrêt à la reprise des horaires limitent ce biais.

## 15. Courant électrique : coupures, tension, redémarrage échelonné

Les modules mesurent la tension et la fréquence ; la passerelle en tire un journal des délestages et des tensions
anormales, et rallume les climatiseurs un par un au retour du courant.

**Repérage d'une coupure** : un module privé de courant redémarre, et son compteur de fonctionnement (uptime) repart de
zéro. Au premier relevé qui suit, la passerelle calcule l'heure de démarrage (relevé − uptime) : si elle est postérieure
au relevé précédent, le module a été privé de courant (ou redémarré). Les modules redémarrés à moins de 3 min d'intervalle
forment un même événement, compté par module physique (un module à deux relais compte une fois) :

| Modules redémarrés | Événement |
|---|---|
| tous ceux qui marchaient juste avant (au moins deux) | **Coupure de courant** |
| plusieurs, mais pas tous | **Coupure partielle** (une phase, un disjoncteur) |
| un seul | **Module redémarré** (journal de l'équipement, pas de message) |
| aucun, alors que tous étaient injoignables | **Panne du réseau** (Wi-Fi, routeur), pas de coupure de courant |

- Début = dernier relevé avant la coupure (à un intervalle de relevé près, 10 s) ; fin = démarrage du premier module revenu.
- Si la passerelle était arrêtée aussi (PC sans onduleur), elle le repère à son redémarrage : le début est inconnu et la
  durée est donnée « au plus » (entre son dernier relevé et le retour du courant).
- Un module qui revient en retard (Wi-Fi lent) est rattaché à l'événement déjà enregistré.

**Pendant la coupure** : quand tous les modules (deux au moins) sont injoignables en même temps, *À traiter* montre une
seule alerte « Tous les modules injoignables » au lieu d'une par équipement ; elle part par Telegram et e-mail après 2 min
comme les autres alertes « injoignable », mais sans message « Rétabli » : au retour des modules, la passerelle envoie
**Courant rétabli** (coupure ou coupure partielle d'au moins 2 min, ou de début inconnu : durée, heures, redémarrage prévu)
ou **Modules de nouveau joignables** (panne du réseau d'au moins 2 min). Ces messages vont aux destinataires des alertes
de niveau « avertissement » du module domotique et énergie.

**Tension** : seuils réglables dans *Énergie → Qualité électrique* (par défaut 207 et 253 V, soit 230 V ± 10 %). Trois relevés de
suite hors du seuil ouvrent une alerte **Sous-tension** ou **Surtension** (tension actuelle, modules concernés, conseil) ;
trois relevés revenus à la normale avec 3 V de marge la ferment, et le journal garde la tension la plus basse ou la plus
haute. Une seule alerte par sorte pour tout le site. Un relevé sans tension (0 V) est ignoré.

**Redémarrage échelonné** (par équipement, à activer) : au retour du courant, tous les climatiseurs démarrent en même temps ;
le pic d'appel de courant peut faire disjoncter, et un compresseur relancé aussitôt après son arrêt s'abîme. Une fois
activé (*Domotique → Équipements → Modifier → Redémarrage échelonné après une coupure de courant*, ou **Activer pour les N
climatiseurs** dans la carte *Courant électrique*) :
1. la passerelle règle le module pour qu'il **reste éteint au retour du courant** (`Switch.SetConfig`, `initial_state:
   "off"`) et garde l'ancien réglage (`initialStateBefore`) ; il est rétabli si vous décochez ou retirez l'équipement.
   Rien n'est modifié dans un module sans cette action explicite ;
2. après une coupure, elle rallume ceux qui **marchaient juste avant**, 3 min après le retour du courant puis **un toutes
   les 30 s** (réglable dans *Énergie → Qualité électrique*) ;
3. **seulement pendant les horaires d'occupation**, et seulement si le courant est revenu le jour même : hors horaires ou
   le lendemain, l'équipement reste éteint (« laissé éteint » au journal) ;
4. module injoignable à l'heure prévue : nouvel essai toutes les 15 s pendant 10 min ; échec de la commande : un seul
   nouvel essai 1 min après. Jamais de boucle.

Le journal dit « Climatiseur … allumé · redémarrage échelonné après la coupure ». Un rallumage ne compte pas dans les
économies (§ 14) ; l'extinction au retour du courant non plus.

**Où le voir** : supervision, carte du courant sur le tableau de bord (état et tension, coupures du mois, date de la
dernière ; « Tension non mesurée » tant qu'aucun module n'est joignable) ; espace client, *Énergie → Qualité électrique*
(chiffres du mois, événements des 30 derniers jours et redémarrage échelonné) ; bilan mensuel.

**Conservation** : `data/courant.json` (dernier relevé et heure de démarrage de chaque module, événements), 400 jours.

**Limites actuelles** : testé avec les simulateurs (coupure de tout le site, panne du réseau, sous-tension, redémarrage
échelonné), pas encore sur les Shelly réels. Une coupure plus courte que l'intervalle de relevé est repérée quand même
(l'uptime est revenu à zéro) ; si la passerelle et les modules perdent le courant ensemble, la durée n'est connue qu'« au
plus ». Les seuils de tension s'appliquent à la tension mesurée par chaque module (monophasé).

## 16. Horaires du site, jours fériés et plannings des équipements

**Horaires d'ouverture (semaine type)** — *Domotique → Horaires et plannings* : chaque jour ouvert ou fermé, avec jusqu'à
3 plages (ex. lundi à jeudi 07:30 – 18:30, vendredi 08:00 – 13:00 et 15:00 – 17:30, samedi 09:00 – 12:00). « Recopier le
lundi du mardi au vendredi » évite la saisie répétée. Une fin à 00:00 veut dire minuit. Ces horaires décident de ce qui est
« hors horaires » partout : courbes grisées, alertes, scénarios, économies, exports (« heures d'occupation »), redémarrage
échelonné.

**Jours fériés** — carte *Jours fériés et périodes particulières* : choisir l'année, puis « Ajouter les jours fériés du
Sénégal » ajoute ceux qui manquent : Jour de l'an, Fête de l'Indépendance (4 avril), Fête du Travail, Assomption,
Toussaint, Noël, Lundi de Pâques, Ascension, Lundi de Pentecôte (calculés d'après Pâques), Korité, Tabaski, Tamkharit,
Grand Magal de Touba et Maouloud. Les fêtes musulmanes sont calculées d'avance avec le calendrier hégirien (celui de
Node, sans dépendance), qui donne les dates observées au Sénégal à un jour près : elles portent la mention **date
estimée** et se corrigent à l'annonce officielle (« Corriger la date » : seule la fête musulmane est déplacée si elle
tombait le même jour qu'une autre). Une fête déjà saisie, même à une autre date, n'est jamais ajoutée une seconde fois.
Deux fêtes le même jour forment une seule entrée (2027 : « Lundi de Pentecôte et Tabaski », « Assomption et Maouloud »).
On peut aussi ajouter un jour propre à l'établissement. Un jour férié est **fermé toute la journée**.

**Périodes particulières** : ramadan, vacances scolaires, horaires d'été… Une période remplace la semaine type du premier
au dernier jour inclus (un an au plus) ; les jours fériés restent fermés. « Ramadan AAAA » ouvre la fenêtre déjà remplie
avec les dates estimées et la semaine type, à réduire (ex. 08:00 – 15:00). Si deux périodes se chevauchent, celle qui
commence le plus tard l'emporte.

**Planning de la semaine d'un équipement** — fiche de l'équipement (*Domotique → Équipements → Planning*), fenêtre
« Programmer l'arrêt » ou alerte « a consommé hors horaires » :
- **Suivre les horaires du site** : arrêt à chaque fermeture (+ 0 à 120 min), et si on le veut allumage avant chaque
  ouverture (0 à 120 min avant : climatiseur prêt à l'arrivée). Les jours fermés et fériés, rien n'est allumé. Une pause
  plus courte que les deux délais (déjeuner) ne coupe pas l'équipement. Pendant le ramadan, ce sont les horaires de la
  période qui comptent.
- **Horaires propres** : plages propres à l'équipement, jusqu'à 3 par jour ; une plage peut finir le lendemain matin
  (éclairage extérieur 19:00 → 06:00, marquée « le lendemain ») ; allumage au début de chaque plage ou seulement arrêt à la
  fin ; jours fériés compris ou non. Pour ces équipements, « hors horaires » (alertes « en marche hors horaires »,
  scénario « Climatiseur oublié ») suit **leurs** plages : un éclairage de nuit allumé la nuit n'est pas un oubli. Les
  économies restent comptées sur les horaires du site (estimation prudente).

L'aperçu de la fenêtre donne les prochaines actions sur 7 jours avant d'enregistrer ; la fiche de l'équipement et la
supervision montrent la prochaine (« Arrêt programmé aujourd'hui à 18:40 »).

**Règles d'exécution** (`lib/plannings.js`, toutes les 30 s) :
- chaque action part **une seule fois**, à son heure ; un équipement déjà dans l'état voulu ne reçoit rien ;
- un appareil rallumé à la main reste allumé jusqu'à l'action suivante ;
- passerelle arrêtée ou module injoignable à l'heure dite : rattrapage pendant **10 min** pour un allumage, **1 h** pour
  un arrêt (5 min pour l'arrêt quotidien) ; plusieurs actions en retard : seule la dernière compte ;
- un planning tout juste enregistré n'agit qu'à partir de sa prochaine heure (rien n'est « rattrapé » à l'enregistrement) ;
- échec de la commande : une ligne au journal, pas de nouvel essai (jamais de boucle) ;
- actions faites gardées dans `data/plannings.json` (rien n'est renvoyé après un redémarrage).

L'arrêt quotidien (« Chaque jour à … » dans *Programmer l'arrêt*) reste disponible et s'ajoute au planning, comme filet
de sécurité. Journal : `auto-on` / `auto-off` « … allumé / éteint automatiquement » avec la règle en détail ; `schedule`
pour un planning enregistré ou retiré (avec l'auteur) ; `site` pour le calendrier.

**Arrêts copiés dans le module** (case *Copier aussi les arrêts dans le module* de la fenêtre *Planning*, cochée d'office
pour un module raccordé par Internet, décochée pour un module du réseau local ; `lib/arrets-module.js`). Les arrêts des
7 prochains jours (planning et arrêt quotidien) sont aussi écrits dans le module, qui éteint alors seul même quand la
passerelle ne le joint pas (Internet coupé, PC de la passerelle arrêté ou en veille) :
- arrêts seulement, jamais d'allumage ; **1 min après** l'heure de la passerelle : en temps normal la passerelle éteint
  d'abord (journal, économies) et le module ne change rien à un relais déjà éteint ;
- un planning du module par heure (« 18:31 du lundi au vendredi »), à l'heure locale du module ; tenus à jour seuls
  (planning, arrêt quotidien, horaires du site, jours fériés, périodes), au plus tard une minute après un changement ;
- 20 plannings au plus par module, partagés avec ceux de l'application du fabricant, qui ne sont jamais touchés ; pas
  assez de place : rien n'est écrit, message sur la fiche et au journal, nouvel essai 10 min plus tard ;
- arrêts de la passerelle changés ou effacés dans l'application du fabricant : recopiés, avec une ligne au journal ;
- case décochée, planning retiré, équipement retiré : retirés du module ; équipement retiré alors que le module est
  injoignable : ils y restent, ce que disent le message et le journal ;
- un arrêt fait par le module seul est noté « programmation ou script du module » au journal (source `loopback`, relevée
  sur un vrai module) et n'est **pas compté** dans les économies, comme une programmation faite dans l'application du
  fabricant ;
- la fiche dit « 2 arrêts copiés dans le module », « copie en attente » (module injoignable), « copie impossible », ou
  « module sans heure » : un module qui n'a pas l'heure (après une coupure de courant sans Internet, à vérifier) ne fait
  partir aucun de ses plannings avant de l'avoir reprise.

**Limites actuelles** : testé avec les simulateurs, pas encore sur les Shelly réels, sauf les arrêts copiés dans le module,
essayés le 11 déc. 2026 sur un Mini 1PM Gen3 (copie, arrêt fait par le module seul à la seconde près, passerelle arrêtée,
retrait) ; l'heure du module après une coupure de courant sans Internet reste à vérifier. Les dates des fêtes
musulmanes sont estimées (à confirmer chaque année). Sans la case, le planning est exécuté par la passerelle seule : si elle
est arrêtée plus longtemps que le délai de rattrapage, l'action est perdue (la minuterie interne du module, « dans 1 h »,
fonctionne, elle, sans passerelle).

## 17. Rôles, HTTPS, accès à distance et application installable

**Rôles** : voir § 2. Le serveur vérifie le rôle à chaque requête (403) ; l'interface masque seulement ce qui n'est pas permis.

**Accès depuis Internet** (*Administration → Utilisateurs et rôles → Accès depuis Internet*, administrateur). Pour chaque site, module (vidéosurveillance, alarme,
contrôle d'accès) et rôle (gestionnaire, opérateur), l'administrateur choisit si le contenu est visible depuis Internet.
Sans autorisation, le compte voit l'état (en ligne, armée, porte) et ne peut rien commander : ni image ni vidéo, ni
zones, ni passages, ni personnes, ni ouverture de porte, ni armement. Par défaut tout est autorisé. Le réseau local, le PC
de la passerelle et les administrateurs ne sont jamais limités ; sur un serveur en ligne, tout poste autre que le serveur
compte comme Internet. Une exception par compte (*Utilisateurs et rôles → Modifier → Accès depuis Internet*) choisit pour chaque module
*Suivre le rôle*, *Autoriser le contenu* ou *État seulement*, pour tous les sites du compte, et peut donc accorder comme
retirer l'accès. Les changements sont inscrits au journal avec leur auteur. Les personnes, le pointage et la détection
sont refusés dès qu'un site est limité pour le module.

**HTTPS** (`lib/tls.js`, sans dépendance). Au premier démarrage, la passerelle crée dans `data/tls/` :
- une **autorité de certification locale** « Yaxaanaal - autorité locale » (`ca.key` 0600, `ca.crt`, ECDSA P-256, 10 ans),
  gardée tant que le dossier existe : les appareils qui l'ont installée restent reconnus ;
- un **certificat du serveur** (`server.key` 0600, `server.crt`, 397 jours) pour `localhost`, le nom du PC, `<nom>.local`
  et toutes ses adresses IPv4 du réseau local. Il est refait de lui-même (sans redémarrage) quand une adresse change (DHCP),
  30 jours avant sa fin, ou si l'autorité change.

Chaque téléphone ou PC installe **une fois** le certificat de l'autorité : ouvrir `http://<IP-du-PC>:3000/certificat`
(bouton de téléchargement, empreinte SHA-256 à comparer avec *Administration → Passerelles et intégrations → Accès à distance et HTTPS*,
étapes pour Android, iPhone, Windows et Mac). Sans lui, le navigateur affiche une alerte de sécurité. Sur iPhone, il faut en
plus activer la confiance (*Réglages → Général → Informations → Réglages des certificats*).

**Certificat fourni** (nom de domaine, autre autorité) : déposer `data/tls/custom.crt` et `data/tls/custom.key` (PEM) ; ils
sont utilisés à la place s'ils sont valides et vont ensemble (vérifié toutes les 10 min), et la page `/certificat` dit alors
qu'il n'y a rien à installer.

**Redirections** (jamais pour le PC de la passerelle, ni pour `/certificat`, ni pour les terminaux ZKTeco sur `/iclock`) :
- un poste **extérieur** au réseau local qui arrive en HTTP est toujours renvoyé vers HTTPS (302, ou 307 pour un envoi :
  aucun mot de passe ne passe en clair) ;
- sur le réseau local, seulement si **HTTPS obligatoire** est coché (à n'activer que depuis une page déjà en HTTPS, preuve que
  le poste accepte le certificat).

**Accès depuis l'extérieur** : réseau local = PC de la passerelle, adresses privées (10/8, 172.16/12, 192.168/16), lien local,
100.64/10 (VPN de type Tailscale), IPv6 privées. Tout autre poste doit se connecter, même pour la supervision et la vidéo
(page `/connexion?retour=supervision`, puis retour à la supervision). Une requête relayée par un tunnel ou un proxy installé
sur le PC de la passerelle (en-têtes `X-Forwarded-For`, `Forwarded`, `X-Real-IP`, `CF-Connecting-IP`) compte comme
extérieure, jamais comme le PC lui-même. Pour un accès à distance : sur la box, rediriger un port vers le **port HTTPS**
(3443) du PC, ou passer par un VPN ; ne jamais ouvrir le port HTTP (3000) sur Internet. La vidéo en WebRTC ne passe pas
par Internet (port 8555 non ouvert) : à distance, le lecteur bascule de lui-même en MSE à travers la passerelle.

**Application installable** : `manifest.webmanifest` (nom, couleurs, icônes 192 et 512 px, icône « maskable », raccourcis
Supervision et Espace client) et `sw.js`, qui ne garde aucune donnée : il montre seulement la page `hors-ligne.html` quand la
passerelle est injoignable. L'installation demande HTTPS avec le certificat accepté : sur Android (Chrome), menu *⋮ →
Installer l'application* ; sur iPhone (Safari), *Partager → Sur l'écran d'accueil*.

## 18. Sauvegarde chiffrée et restauration

*Administration → Système et sauvegardes* (administrateur). But : remplacer le PC de la passerelle (panne, vol, nouveau matériel) **sans rien
ressaisir**.

**Contenu d'une sauvegarde** (`lib/sauvegarde.js`) : `config.json` (site, horaires, tarif, modules, caméras, centrales et
terminaux avec leurs mots de passe, envoi des alertes avec le jeton du bot et le mot de passe SMTP, scénarios) et tout le
dossier des données : comptes de l'espace client, base des personnes du contrôle d'accès avec photos, empreintes et leur clé
`cle.bin`, mesures, journal, économies, coupures, plannings, autorité du certificat HTTPS (les téléphones qui l'ont
installée restent reconnus). Ne sont pas sauvegardés : le certificat du serveur et `go2rtc.json` (refaits au démarrage),
l'état des sauvegardes, les copies d'avant restauration, **les modèles 3D et les photos des pièces** (`data/jumeaux/`, trop lourds) : garder leurs
fichiers d'origine. Les fiches et les repères, eux, sont sauvegardés ; importer de nouveau le même fichier remet ce qui manque.

**Chiffrement** : à la première utilisation, l'administrateur choisit une **phrase de sauvegarde** (12 caractères au moins ;
le bouton *Proposer une phrase* tire 6 mots au hasard). La passerelle crée une paire de clés X25519 ; la clé privée est
chiffrée par la phrase (scrypt N = 2¹⁷, AES-256-GCM) et **la phrase n'est gardée nulle part**. Chaque sauvegarde est
chiffrée en AES-256-GCM avec une clé tirée d'un échange X25519 éphémère : la passerelle chiffre seule, même la nuit, mais
seule la phrase permet de lire. Le fichier `.yaxsave` contient la clé privée chiffrée : il se restaure avec la seule phrase,
sur n'importe quel PC. Toute modification du fichier est détectée (tag GCM sur l'en-tête et le contenu). **Phrase perdue :
sauvegardes illisibles**, personne ne peut les ouvrir. Changer la phrase crée une nouvelle clé ; les anciennes sauvegardes
gardent l'ancienne phrase (n° de clé affiché, ex. `2672-900E`).

**Sauvegardes automatiques** : chaque lundi ou chaque jour, à l'heure choisie (3 h par défaut), dans un dossier (par défaut
`sauvegardes/` à côté de `config.json` ; de préférence une clé USB, un disque externe ou un dossier partagé, car une
sauvegarde sur le même disque ne survit pas à une panne du PC). Les `N` dernières sont gardées (8 par défaut) ; les autres
fichiers du dossier ne sont jamais touchés. Un créneau manqué (passerelle arrêtée) est rattrapé une minute après le
démarrage, une seule tentative par créneau. Les destinataires qui ont coché *Sauvegardes chiffrées* (*Alertes → Destinataires*)
reçoivent le fichier (Telegram jusqu'à 45 Mo, e-mail jusqu'à 20 Mo), sans nom de personne ni adresse IP dans le message.
Alerte « Sauvegarde automatique en échec » (dossier inaccessible…) ou « Aucune sauvegarde récente » (plus de deux périodes
sans réussite), envoyée comme les autres. État dans `data/sauvegarde.json`.

**Restaurer** :
- *Sur un PC neuf* : installer Node et le dossier de la passerelle, lancer `node server.js`, ouvrir
  `http://localhost:3000/connexion` **sur ce PC**, puis *Restaurer une sauvegarde* (au lieu de créer un compte) : fichier,
  phrase, résumé (date, site, nombre d'équipements, de personnes, de comptes), confirmation. On se connecte ensuite avec un
  compte de la sauvegarde. Permis seulement tant qu'aucun compte n'existe, depuis le PC lui-même ou, pour un boîtier sans
  écran, depuis un poste du réseau local avec le code de mise en service (§ 22).
- *Sur une passerelle en service* : *Administration → Système et sauvegardes → Restaurer une sauvegarde* (administrateur).
- *En ligne de commande*, passerelle arrêtée : `node tools/sauvegarde.js lire <fichier>` (vérifie et résume) ou
  `node tools/sauvegarde.js restaurer <fichier>` (phrase demandée au clavier ; refuse si le port de la passerelle est occupé).

La restauration est déposée (`data/restauration-en-attente.gz`) puis la passerelle redémarre et la pose **avant de lire quoi
que ce soit** : les données actuelles sont déplacées dans `data/avant-restauration-<date>/` (rien n'est effacé, à retirer à
la main une fois la restauration vérifiée), les fichiers de la sauvegarde écrits (0600), la configuration restaurée garde le
port et le dossier des données du PC. En cas d'échec, tout est remis comme avant et l'archive mise de côté
(`restauration-echec-<date>.gz`). Le journal note « Sauvegarde restaurée » et l'auteur. Les sessions ouvertes sont fermées.
Après une restauration sur un autre PC, vérifier l'adresse IP du nouveau PC (terminaux ZKTeco qui appellent la passerelle,
redirections de port de la box). Rien n'est à réinstaller sur les téléphones et les PC : l'autorité HTTPS est la même.

## 19. Plusieurs sites : console centrale

*Sites et espaces → Sites et bâtiments*. Une passerelle par bâtiment (chacun a son réseau local) et une **console centrale** qui les regroupe.
La console est une passerelle Yaxaanaal comme les autres : un PC au siège, ou un serveur hébergé. Elle garde ses propres
équipements (ligne « ce site »).

**Sites internes d'un site rattaché** : quand la passerelle d'un site en suit plusieurs (une maison et un établissement, par exemple), sa fiche
dans la console ajoute le tableau *Sites de cette passerelle* : équipements en marche, énergie du jour, économies du mois et alertes de chacun.
Le rapport reste borné par `cleanReport()` : des chiffres et des noms de sites, ni nom de personne ni adresse IP.

**Liaison** (`lib/sites.js` côté console, `lib/rattachement.js` côté site) : ce sont **les sites qui appellent la console**, en
HTTPS ; rien n'est à ouvrir sur les sites. Il suffit que la console soit joignable depuis chaque site : même réseau, VPN de
type Tailscale, ou port HTTPS de la box du siège redirigé vers le PC de la console. Chaque site envoie son état chaque minute,
et tout de suite quand une alerte apparaît ou disparaît ; il garde une **attente longue** ouverte vers la console, qui lui
transmet aussitôt les commandes. Un site sans nouvelles depuis 3 minutes est dit **injoignable** (alerte « <site> injoignable » :
coupure de courant ou d'Internet sur place, ou passerelle arrêtée), et ses dernières alertes restent affichées.

**Ajouter un site** (administrateur de la console, HTTPS en service) : *Ajouter un site* → nom du site et adresse de la console
vue depuis le site (ex. `https://192.168.1.10:3443`, ou l'adresse publique et le port redirigé) → **clé de rattachement**
`YAX1-…`, valable 24 h, une seule fois. Sur le site : *Sites et espaces → Sites et bâtiments → Rattacher ce site à une console* (administrateur),
coller la clé. La clé contient l'adresse, un code aléatoire (la console n'en garde que l'empreinte) et **l'empreinte de
l'autorité de certification de la console** : le site télécharge l'autorité, vérifie l'empreinte, puis ne parle à la console
qu'avec cette autorité épinglée. Mauvaise passerelle ou connexion détournée : refus, rien n'est envoyé. La console remet au
site son propre **jeton** (32 octets) et n'en garde que l'empreinte SHA-256 (`data/sites.json`, 0600) ; le site le garde dans
`config.central` (avec l'autorité épinglée). Ce jeton n'ouvre que la liaison de ce site, jamais l'espace client.

**Ce que le site envoie** : nom, version, horaires du jour ; équipements (nom, pièce, type, en marche, puissance, énergie du
jour) ; consommation du jour ; économies du mois ; totaux du mois en cours et du précédent (pour le bilan) ; courant
(normal, coupure, sous- ou surtension, coupures du mois) ; alertes *À traiter* **sans nom de personne** ; état des centrales
d'alarme et de leurs partitions ; nombre de terminaux, de passages et de refus du jour ; nombre de caméras en ligne ; état des
sauvegardes. Jamais : vidéo, images, base des personnes, journal nominatif, mots de passe, adresses IP (retirées par le
site et par la console ; seule exception, l'adresse de l'espace client du site si son administrateur choisit de la donner).
La vidéo se regarde sur le site lui-même.

**Commandes à distance** : refusées tant que l'administrateur **du site** ne les permet pas (*Sites et espaces → Sites et bâtiments → Commandes de la
console*). Ensuite, un compte de la console (rôle opérateur ou plus, site permis) peut allumer et éteindre les équipements du
site depuis sa fiche. Le journal du site note « console centrale » et l'auteur ; une coupure faite ainsi hors horaires compte
dans les économies, comme une commande à distance. Une commande non exécutée en 20 s est abandonnée (jamais rejouée plus
tard). Pas d'alarme ni d'ouverture de porte depuis la console : elles se font sur le site.

**Comptes** : un administrateur de la console voit tous les sites. Pour un gestionnaire ou un opérateur : *Utilisateurs et rôles → Sites permis* (tous les sites, ou certains ; « ce site » = la console elle-même). Un compte sans « ce site » ne voit que la page
*Sites* (le reste de l'espace client, la supervision et la vidéo de la console lui sont fermés, 403).

**Alertes et bilan** : sur la console, un destinataire qui coche *Alertes des autres sites* (*Alertes → Destinataires*) reçoit
aussi les alertes de chaque site, précédées du nom du site, selon son niveau et ses modules (mêmes délais, même « Rétabli »).
Le bilan mensuel envoyé par la console comprend une section *Tous les sites* (économisé et consommation par site, total) et
une feuille *Sites* dans le classeur. Chaque site garde aussi ses propres destinataires et son propre bilan.

**Sur la console**, la page *Sites et bâtiments* donne pour chaque site : état et dernier contact, alertes, équipements en marche,
consommation du jour, économisé ce mois, courant, alarme, sauvegarde ; la fiche du site détaille alertes, équipements
(interrupteurs si permis), alarme, accès, vidéo, sauvegarde, et un lien *Ouvrir son espace client* si le site a donné son
adresse (utile seulement si la console peut le joindre, par VPN par exemple). Le sélecteur *Site* du menu passe d'un site à
l'autre.

**Retirer ou remplacer** : *Retirer* (console) invalide le jeton : le site affiche « Rattachement retiré par la console » et
n'envoie plus rien. *Détacher de la console* (site) prévient la console et efface le jeton. PC du site remplacé : la
sauvegarde chiffrée (§ 18) contient le rattachement, rien à refaire ; sans sauvegarde, *Nouvelle clé* sur la console. PC de
la console remplacé : restaurer sa sauvegarde (elle contient `sites.json` et l'autorité HTTPS, les sites continuent sans
rien changer) ; si l'adresse de la console change, il faut rattacher les sites de nouveau.

Limites actuelles : une console ne se rattache pas à une autre ; la console doit être jointe directement sur son port HTTPS
(pas derrière un relais HTTPS qui remplace son certificat) ; la vidéo des sites ne passe pas par la console.

### Console sur un serveur en ligne

La console peut tourner sur le serveur loué (§ 24, `config.hosted`) : les passerelles de site s'y rattachent à travers Internet, sans port à
ouvrir sur les sites (ce sont eux qui appellent, en HTTPS, `/api/lien/*`).

1. Sur le serveur, *Sites et espaces → Sites et bâtiments* → *Ajouter un site* : l'adresse proposée est l'adresse publique du certificat (`config.https.addresses`, avec le
   port s'il n'est pas 443), plus une adresse du réseau du serveur. Modifiable.
2. La clé porte l'empreinte de l'autorité du serveur (autorité locale) : le site télécharge `/certificat/yaxaanaal-autorite.crt`, compare
   l'empreinte, puis n'envoie rien avant. Avec un certificat public (Let's Encrypt, `docker/https.sh`), la clé n'a pas d'empreinte et le site
   utilise les autorités du système.
3. Sur le PC du site : *Sites et espaces → Sites et bâtiments* → *Rattacher ce site à une console*, coller la clé (valable 24 h, une fois). La console voit le site « Joignable »
   dans la minute ; sans nouvelles depuis 3 min il est « injoignable », après 10 min le site signale lui-même l'absence de la console.
4. Reprise : après une coupure d'Internet ou un redémarrage de la console, le site réessaie seul (5 s puis jusqu'à 60 s).
5. Cinq clés fausses depuis le même poste verrouillent les inscriptions 5 min (423) ; la liste des sites exige une session.

Essai : `backend/tests/api/console-en-ligne.mjs`. Non vérifié : un vrai site derrière une box, une vraie coupure d'Internet.

## 20. Capteurs Bluetooth relayés par les modules

Un module Gen3 ou Gen4 peut relayer des capteurs Bluetooth (température et humidité, mouvement et luminosité). Le capteur
s'associe **d'abord au module, depuis l'interface web du module** (ajout d'un appareil Bluetooth). Ensuite, dans l'espace client,
*Domotique → Capteurs → Ajouter un capteur* lit les capteurs associés à chaque module de la plateforme ; on en choisit
un, on lui donne un nom, un bâtiment et une pièce (proposés d'après le module relais). Rien n'est modifié dans le module.

- **Lecture** : à chaque relevé des modules (10 s), un appel `Shelly.GetComponents` (`dynamic_only`, config et état, pages de
  9 composants) par module qui relaie un capteur ajouté. Le firmware 1.3.3 ne met pas ces valeurs dans `Shelly.GetStatus`.
- **Fiche** (espace client) : valeurs, pile, signal reçu par le module, dernière mesure, module relais, seuils de température.
- **Supervision** : une ligne par capteur dans la carte de son bâtiment (« 26,2 °C · 37 % », « Mouvement il y a 1 min » et
  « 96 lx ») ; page *Domotique → Capteurs* : valeurs et courbes sur 24 h (tranches de 5 min), 7 et 30 jours (par heure).
- **Alertes** (*À traiter*, Telegram et e-mail des destinataires du module domotique et énergie) : pile sous 20 %, aucune nouvelle
  depuis 30 min (température et humidité) ou 24 h (mouvement, qui n'envoie surtout que lorsqu'il voit un mouvement),
  capteur plus associé au module, module relais retiré, température hors des seuils de la fiche (fin de l'alerte à 0,5 °C du
  seuil).
- **Historique** : `data/capteurs/<id>.jsonl`, tranches de 5 min, 30 jours, seulement quand le capteur a envoyé une mesure
  récente (pas de valeur répétée pendant un silence). L'heure d'un mouvement est celle vue par la passerelle : après un
  redémarrage, elle reste inconnue jusqu'au mouvement suivant.

## 21. Plusieurs lieux sur une même passerelle

**Lot 2, première partie (17 déc. 2026).**
- *Destinataires des alertes par site* : un destinataire peut ne recevoir que les alertes de certains sites (`localSites`, vide = tous ; fenêtre du
  destinataire, champ *Sites* visible quand la passerelle suit plusieurs sites). Le filtre vaut pour les alertes, les « Rétabli », les événements
  (courant rétabli, modules de nouveau joignables, détections hors horaires) et les images des scénarios (limitées quand toutes les caméras sont du même
  site). Un site retiré sort de la liste ; le destinataire qui n'avait que lui est suspendu, jamais élargi à tous les sites.
- *Comptes limités à certains sites* : *Utilisateurs et rôles → Modifier → Sites permis* propose chaque site de la passerelle. Un gestionnaire ou un opérateur limité
  ne voit et ne commande que les modules, capteurs, compteurs, caméras, centrales, terminaux, chiffres, alertes et journal de ses sites ; `?site=` absent
  donne son premier site, un autre site ou un appareil d'un autre site donne 403. Fermés à ces comptes : personnes, pointage, scénarios, détection,
  redémarrage échelonné, ajouts et recherches, ligne « ce site » de la console. Un administrateur n'est jamais limité.


Une passerelle peut suivre plusieurs lieux qui n'ont pas les mêmes horaires : un établissement et une maison, par exemple,
quand le PC de la passerelle voit les deux réseaux. Chaque **site de la passerelle** a son nom, sa semaine type, ses jours
fériés et périodes, son tarif du kWh et sa partie du bilan mensuel. Pour plusieurs bâtiments d'un même établissement, un
seul site suffit : renseigner le bâtiment de chaque appareil. Pour des lieux éloignés, avec chacun son PC, voir § 19.

- **Créer un site** : *Sites et espaces → Sites et bâtiments → Ajouter un site* (administrateur). Horaires : ceux
  du premier site, copiés et modifiables ensuite, ou « toujours occupé » (logement : rien ne compte hors horaires). Les
  bâtiments cochés passent d'un coup sur le nouveau site.
- **Rattacher des appareils** : *Rattacher des appareils* (gestionnaire), ou le champ *Site* des fenêtres *Ajouter* et
  *Modifier* (modules, capteurs, caméras, centrales, terminaux). Ce champ n'apparaît qu'avec deux sites ou plus ; à
  l'ajout, il prend le site du bâtiment saisi s'il est déjà connu.
- **Régler un site** : choisir le site dans la carte, puis le formulaire et la carte des jours fériés règlent ce site. La
  monnaie et les seuils de tension restent communs.
- **Ce qui suit le site d'un appareil** : hors horaires (alertes, scénarios, statistiques), planning « suivre les horaires
  du site », économies (tarif et hors horaires), coupures de courant et alerte « tous les modules injoignables » (jugées
  site par site), nom du site devant le titre des alertes et des messages Telegram et e-mail.
- **Supervision et espace client** : la liste en haut de l'écran choisit le site ; le tableau de bord et les pages suivent
  le site choisi (équipements, puissance, énergie, hors horaires, économies, courant, sécurité). Les alertes de la cloche
  restent celles de tous les sites. Le choix est gardé sur le poste.
- **Espace client** : *Domotique → Équipements* range les équipements par bâtiment ou par pièce ; le bilan mensuel donne
  l'ensemble et chaque site (sélecteur *Ensemble des sites*), le classeur une feuille par site.
- **Retirer un site** : seulement vide (rattacher d'abord ses appareils ailleurs) ; le premier site ne se retire pas.

Configuration : le premier site reste `siteName`, `calendar` et `tariffPerKwh` ; les autres sont dans `localSites`
(`[{ id, name, calendar, occupancy, tariffPerKwh, addedAt }]`) et chaque appareil porte `site` (absent : le premier site).
Les jours déjà écoulés gardent, dans le bilan, la répartition par équipement : un appareil changé de site emporte sa
consommation du mois dans sa nouvelle partie.

Pas encore fait : destinataires des alertes par site, comptes limités à certains sites de la passerelle, affichage mural
d'un seul site, détail par site sur la console centrale.

## 22. Comptes : mise en service, mot de passe oublié, double authentification, accès support

Ces fonctions préparent la passerelle à être installée chez un client par un tiers : boîtier livré sans écran, comptes
nominatifs, accès du fournisseur limité dans le temps.

**Code de mise en service** (`lib/mise-en-service.js`). Au premier démarrage sans compte, la passerelle crée un code de
12 signes (lettres et chiffres sans caractère ambigu) dans `data/mise-en-service.json` (0600) et l'écrit dans son journal de
démarrage. Pour le relire ou en tirer un nouveau sur le boîtier : `node tools/mise-en-service.js afficher|nouveau`
(respecte `YAX_CONFIG`). Le code se colle sur le boîtier ou se remet avec lui. Depuis un poste du réseau local, la page de
connexion le demande pour créer le premier compte ou restaurer une sauvegarde ; le PC de la passerelle n'en a pas besoin ;
un poste extérieur ne peut rien faire, même avec le code. 5 codes faux bloquent le poste 5 min, 20 codes faux en 15 min
bloquent tous les postes 15 min. Le code est effacé dès que le premier compte existe ; il ne part jamais dans une réponse,
le journal ou une sauvegarde.

**Adresse e-mail** : facultative, une par compte (deux comptes ne partagent pas une adresse). L'administrateur la saisit
dans *Utilisateurs et rôles → Modifier* ; chacun change la sienne dans *Mon compte* (mot de passe actuel demandé).

**Mot de passe oublié** : la page de connexion propose *Mot de passe oublié* dès que la messagerie de *Alertes → Destinataires*
est réglée. On saisit son identifiant ou son adresse ; la réponse est la même que le compte existe ou non. Si le compte a
une adresse, un code de 10 signes y part (valable 30 minutes, une seule fois, 5 essais) ; le message donne l'identifiant et
le nom du site, ni adresse IP ni nom de personne. Limites : 3 codes par compte et par heure (le dernier envoyé remplace les
précédents), 5 demandes par poste et par heure. Le nouveau mot de passe ferme toutes les sessions du compte. La double
authentification reste demandée à la connexion suivante. Le code est à recopier sur la page de connexion : un lien dans le
message dépendrait de l'adresse par laquelle la demande est arrivée, qu'un tiers peut falsifier.

**Double authentification** (`lib/totp.js`, RFC 6238 : codes de 6 chiffres toutes les 30 s, SHA-1, la seule variante lue par
toutes les applications). *Mon compte → Double authentification → Activer* : mot de passe actuel, QR code (dessiné par la
passerelle, `lib/qr.js`, sans service extérieur) ou clé à saisir, premier code, puis 10 codes de secours à noter (montrés une
seule fois, chacun ne sert qu'une fois). À la connexion, après le mot de passe, la page demande le code de l'application ou
un code de secours ; 5 codes faux bloquent le poste comme 5 mots de passe faux ; un code déjà utilisé est refusé. Téléphone
perdu : un administrateur la retire dans *Utilisateurs et rôles → Modifier*. *Utilisateurs et rôles → Exiger la double authentification des administrateurs* : un administrateur sans elle n'ouvre plus l'espace client tant qu'il ne l'a pas
activée (la page de connexion l'y conduit) et ne peut plus la désactiver.

**Accès support** (*Administration → Utilisateurs et rôles → Accès support*) : compte `support` (« Support fournisseur »),
de 1 à 7 jours, rôle choisi (administrateur par défaut), mot de passe de 16 signes montré une seule fois, à transmettre par
un canal sûr. Le compte se ferme seul à l'échéance, ou plus tôt par *Fermer l'accès* ; ses sessions se ferment avec lui. Il
ne crée, ne modifie ni ne supprime aucun compte, ne touche pas aux réglages de sécurité et ne change pas son mot de passe ;
il ne compte pas parmi les administrateurs. Ouverture, connexions et fermeture sont dans le journal.

**Essais** : `tests/unite/comptes-securite.mjs` (écritures sûres, code de mise en service, vecteurs TOTP de la RFC 6238, QR
code relu par le lecteur de macOS, accès support échu) et `tests/api/comptes-securite.mjs` (boîtier neuf lancé par l'essai,
poste du réseau local, faux serveur d'envoi, double authentification, accès support).

## 23. Modules raccordés par Internet (site sans passerelle)

Un module Wi-Fi Gen2, Gen3 ou Gen4 installé sur un site qui n'a pas de passerelle ouvre lui-même une liaison vers la
passerelle (WebSocket sortant du module, `Ws.SetConfig`). Comme pour l'application du fabricant, aucune redirection de
port ni réglage du routeur du site n'est nécessaire : seule la passerelle doit être joignable depuis Internet, sur son
port HTTPS.

**Ajout** (*Domotique → Équipements → Ajouter → Par Internet*, administrateur) : nom, type, bâtiment, pièce.
L'équipement est créé tout de suite, *En attente de raccordement* : aucune alerte tant qu'il ne s'est jamais connecté. La
fenêtre suivante donne le **code de raccordement** (`YAXM1-…`), montré une seule fois, à coller dans l'outil de
raccordement (ci-dessous). *Réglage à la main dans le module* donne aussi l'**adresse de raccordement**
`wss://<passerelle>:<port HTTPS>/m/<jeton>` et le lien de l'autorité, pour un réglage dans l'interface web du module
(WebSocket sortant, vérification du certificat). Le module redémarre, se connecte et l'équipement passe en ligne. Mesures, commandes, minuterie, plannings, scénarios,
économies, coupures de courant et capteurs Bluetooth marchent comme pour un module du réseau local. Pour un module à deux
relais, le second s'ajoute après le premier raccordement (*Ajouter le relais 2* sur la carte).

L'adresse de raccordement reprend le nom par lequel l'espace client est ouvert (en-tête Host, lié à l'origine de la page) et
le port HTTPS. Pour un module d'un autre site, ouvrir l'espace client par le nom public de la passerelle, jamais par
`localhost`. Le module doit reconnaître le certificat de la passerelle. Avec l'autorité locale (§ 17), il faut la déposer
dans le module comme certificat utilisateur. Avec un certificat public, le module le reconnaît déjà.

États : *En attente de raccordement* (gris) ; en ligne (*connecté depuis HH:MM* dans l'espace client) ; *Liaison par
Internet coupée depuis HH:MM* (courant ou Internet coupé sur le site, module éteint), avec l'alerte « injoignable »
habituelle. *Mettre à jour l'adresse* et *Interface du module* ne s'appliquent pas à ces modules.

**Sécurité.** Le mot de passe du module ne protège pas cette liaison : le module exécute les commandes de la passerelle à
laquelle il se connecte. D'où :
- liaison en HTTPS seulement (403 sur le port HTTP) ;
- un jeton de 24 octets tirés au hasard par adresse de raccordement ; la passerelle n'en garde que l'empreinte SHA-256
  (`config.links`) ; le jeton n'apparaît dans aucune réponse hors de sa création, ni dans le journal ;
- le premier module connecté est retenu ; un autre module qui présente la même adresse est refusé et inscrit au journal
  (une fois par 10 min) ;
- **liste fermée des commandes** envoyées au module : relevés (`Shelly.GetStatus`, `Shelly.GetDeviceInfo`,
  `Shelly.GetComponents`), relais (`Switch.Set`, `Switch.Toggle`, `Switch.GetConfig`) et réglage de démarrage seul
  (`Switch.SetConfig` avec `initial_state`), arrêts copiés dans le module (`Schedule.List`, `Schedule.Create|Update` d'un
  planning « éteindre le relais à telle heure » seulement, `Schedule.Delete` un par un ; § 16). Jamais de Wi-Fi, mise à
  jour, script, redémarrage, réinitialisation ni `Schedule.DeleteAll` ;
- messages de 256 Ko au plus, 400 messages par 10 s, module muet pendant 95 s : liaison fermée. Jetons inconnus : 20 essais
  par adresse et par 10 min, puis 429. Un jeton valide passe toujours, car les modules d'un site partagent la même
  adresse publique ;
- *Modifier → Nouvelle adresse de raccordement* (administrateur) : l'ancienne cesse aussitôt, le module se déconnecte,
  l'équipement repasse *En attente de raccordement*. À faire si l'adresse a été divulguée, ou pour remplacer le module.
  Retirer le dernier équipement d'un module retire son adresse.

### Outil de raccordement (PC portable)

`node tools/raccordement.js` sur un PC portable branché au réseau du site (Node 18 ou plus, aucun paquet à installer). Il
ouvre dans le navigateur une page servie par ce PC seulement (`http://127.0.0.1:<port>/ouvrir?cle=…`, adresse aussi
affichée dans le terminal ; Ctrl+C pour arrêter) :
- **Modules trouvés sur ce réseau** : même recherche que l'espace client (mDNS et analyse des adresses, sans identifiant),
  ou adresse saisie à la main. Seules les adresses du réseau local sont acceptées.
- **Raccorder** : coller le code de l'espace client, puis le mot de passe du module, ou un nouveau mot de passe (8 à 64
  caractères) s'il n'en a pas. L'outil vérifie tout avant d'écrire quoi que ce soit :
  1. la plateforme : il télécharge son autorité, compare son empreinte avec celle du code, puis vérifie le certificat et le
     nom (`/certificat/info.json`) ;
  2. le module : `/shelly`, mot de passe (un seul essai), MQTT qui utiliserait déjà l'autorité déposée (refus), module
     réglé vers un autre serveur (confirmation demandée) ;
  3. puis il écrit le mot de passe (`Shelly.SetAuth`), l'autorité (`Shelly.PutUserCA`) et l'adresse (`Ws.SetConfig`,
     vérification par `user_ca.pem`, ou par les autorités publiques `ca.pem` pour un certificat public), redémarre le
     module (`Shelly.Reboot`) et attend que le module soit connecté à la plateforme (`Ws.GetStatus`). Le défi
     d'authentification d'un module est son heure, qui se règle au redémarrage : un mot de passe juste peut alors être
     refusé. L'outil tolère 5 refus, espacés de 5 s, à ce moment-là seulement.
- **Rétablir l'ancien réglage** : le réglage du WebSocket sortant d'avant le premier raccordement est gardé sur ce PC
  (`~/.yaxaanaal/raccordements.json`, 0600, par identifiant du module ; jamais le jeton, le code ni un mot de passe).
  L'outil le remet, retire le mot de passe s'il l'avait lui-même défini (un mot de passe d'origine reste), redémarre le
  module et oublie le réglage gardé. L'autorité reste dans le module. Une adresse d'origine vide (`server: null`, que
  `Ws.SetConfig` refuse) est remise en chaîne vide.
  Un module déjà raccordé se raccorde de nouveau avec un nouveau code ; le réglage d'origine gardé ne change pas.

Page de l'outil : écoute sur 127.0.0.1 seulement, nom d'hôte vérifié, clé tirée au hasard à chaque lancement (puis cookie
HttpOnly SameSite=Strict), même origine exigée pour toute écriture, une opération à la fois. Les mots de passe et le code
ne sont ni gardés, ni renvoyés, ni écrits dans le terminal. Entre le PC et le module, le mot de passe et l'adresse passent
en HTTP simple, comme dans l'interface web du module : d'où le refus des adresses hors du réseau local.
Options : `--port N`, `--sans-navigateur`, `--essai` (banc : simulateurs de ce PC seulement, codes « localhost » permis,
attentes raccourcies) ; `YAX_RACCORDEMENT_FICHIER` = autre fichier des réglages gardés.

**Essais** : `tests/unite/websocket.mjs` (WebSocket RFC 6455 sans dépendance, `lib/websocket.js`), `tests/unite/liens.mjs`
(`lib/liens.js`), `tests/api/liens.mjs` (simulateur raccordé au banc), `tests/unite/raccordement.mjs` (fausse plateforme
HTTPS et faux module : code, vérifications, ordre des écritures, réglage gardé) et `tests/api/raccordement.mjs` (outil
lancé avec `--essai` sur trois simulateurs, ports 8291 à 8293, raccordés de bout en bout au banc). Simulateur raccordé :
`MOCK_LIEN=wss://127.0.0.1:3444/m/<jeton> MOCK_LIEN_CA=<autorité .crt> node tools/mock-shelly.js 8191 "" clim`. Le
simulateur répond aussi à `Ws.GetConfig|SetConfig|GetStatus`, `Shelly.PutUserCA`, `Shelly.SetAuth`, `Shelly.Reboot` (3 s
sans réponse) et `Mqtt.GetConfig`, en GET ou en POST `/rpc` ; `MOCK_MQTT_CA=1` simule un MQTT qui utilise l'autorité
déposée.

**Essai sur un vrai module (11 déc. 2026)** : Mini 1PM Gen3, firmware 2.2.1, raccordé par l'outil au banc d'un Mac du
même réseau, puis rétabli. Vérifié : `Shelly.SetAuth`, `Shelly.PutUserCA` en un appel et `POST /rpc` ; jeton dans le chemin
et autorité `user_ca.pem` acceptés ; le module refuse un certificat de la bonne autorité qui ne porte pas le nom ou
l'adresse de la plateforme ; une commande reçue par la liaison porte la source `WSS_out` ; nouvel essai de connexion
environ toutes les 55 s, retour 6 s après un redémarrage ; environ 160 octets/s reçus et 13 octets/s envoyés avec un
relevé toutes les 10 s (environ 15 Mo par jour et par module) ; `Ws.SetConfig` refuse `server: null` (l'outil envoie une
chaîne vide, que le module garde comme null). Pour suivre les connexions d'un vrai module sur le banc :
`YAX_TRACE_LIENS=1` (connexions TCP, poignées de main TLS refusées, liaisons ouvertes et fermées, jamais le jeton). Une
passerelle sur un PC portable s'arrête quand il se met en veille (couvercle fermé) : les modules ne la joignent plus.

**Non vérifié** : la coexistence avec le cloud du fabricant pendant que la liaison est ouverte, la reprise de l'heure
après une coupure sans Internet, un 1PM Gen3 et les autres modèles, l'outil sous Windows et Linux.

## 24. Serveur en ligne (formule « modules raccordés par Internet »)

Pour un client sans boîtier sur son site, la plateforme tourne sur un **serveur loué** (Europe, une copie par client) et
ses modules s'y raccordent par Internet (§ 23). L'espace client et la supervision s'ouvrent alors de partout, sans PC
allumé chez le client. Décisions du 11 déc. 2026 : adresse IP du serveur sans nom de domaine (autorité locale à installer
sur chaque téléphone et PC), commandes lancées par l'utilisateur sur le serveur, code par le dépôt GitHub privé, domotique
et énergie seulement.

**Réglage `hosted: true`** (posé par le script d'installation) :
- pages marquées `<html data-hosted="1">` par le serveur : menus *Vidéosurveillance*, *Alarme*, *Contrôle d'accès*, leurs
  chiffres de la vue d'ensemble et la carte *Sécurité* de la supervision masqués ; *Ajouter un module* ne propose que
  *Par Internet* ;
- routes d'écriture refusées (409, message clair) : caméras, alarmes, contrôle d'accès, recherche sur le réseau, ajout et
  adresse d'un module du réseau local. Les lectures restent permises (listes vides) ;
- **seul le serveur lui-même est « local »** : le réseau privé d'un hébergeur est partagé avec d'autres clients. Aucun
  premier compte ni restauration depuis un voisin, même avec le code de mise en service ; supervision fermée sans session
  et redirection vers HTTPS pour tous les autres postes.

**Session et adresse Internet** : sur Internet, l'adresse d'un même poste change (4G, relais privé du navigateur, réseau à
plusieurs sorties). Avec `hosted`, une session ou un ticket de double authentification ouvert en HTTPS reste donc valable
depuis une autre adresse ; chaque nouvelle adresse est inscrite au journal (« Session continuée depuis une autre adresse »,
20 au plus par session). Une session ouverte en HTTP par le tunnel SSH reste liée à son adresse, et une passerelle de site
garde la règle stricte. Conséquence : un cookie de session volé servirait depuis un autre poste ; restent le HTTPS
obligatoire, le cookie illisible par les pages, 30 min d'inactivité, 12 h au plus et la double authentification.

Dans tous les modes, la recherche sur le réseau de la passerelle ignore désormais une carte réseau à adresse publique
(ce seraient les voisins de l'hébergeur ou des inconnus).

**Certificat** : `config.https.addresses` ajoute des adresses ou des noms au certificat de la passerelle (adresse publique
d'un serveur que l'hébergeur ne met pas sur la carte réseau). Ports 80 et 443 : la redirection et l'adresse de
raccordement omettent alors `:443`. La page `/certificat` reste servie en HTTP (port 80) pour installer l'autorité ;
comparer l'empreinte affichée avec celle du résumé de l'installation.

**Avertissement** : quand l'espace client est ouvert par une adresse du réseau local (adresse privée, `localhost`, nom
`.local`), la fenêtre du code de raccordement le dit : le module ne joindrait la passerelle que sur ce réseau (vu le
11 déc. 2026 avec la passerelle d'un Mac qui avait changé de réseau). Champ `linkLocal` des réponses.
« Tous les modules injoignables » devient, quand tous les modules du site sont raccordés par Internet, « coupure de
courant ou d'Internet sur le site » (au lieu de « panne du Wi-Fi ») : alerte, supervision, carte du courant (`darkWhy` de
`/api/power`).

### Installation (`deploiement/installer-serveur.sh`)

Serveur Debian 12 ou Ubuntu 24.04 neuf (1 processeur, 2 Go, adresse IPv4 publique ; environ 5 € par mois). Le dépôt doit
exister avec sa branche `production` (§ 8). Depuis le Mac :
```bash
scp deploiement/installer-serveur.sh <compte>@<adresse>:
ssh <compte>@<adresse>
sudo bash installer-serveur.sh --depot git@github.com:<compte>/<dépôt>.git --adresse <adresse IP publique>
```
Le script se relance sans risque. Il installe `git`, `curl`, `ufw`, `sudo`, met le fuseau `Africa/Dakar`, garde un Node.js
20 ou plus déjà présent, sinon installe la dernière version 24 de nodejs.org (empreinte SHA-256 de la liste officielle
vérifiée), crée le compte `yaxaanaal` et sa **clé de déploiement** (affichée, à coller dans GitHub en lecture seule ; le
script attend), vérifie la clé de github.com par son empreinte publiée, récupère la branche `production`, écrit la
configuration (`hosted`, port 80, HTTPS 443, adresse publique ; une configuration existante est complétée, rien d'autre
n'est touché), installe les services de `deploiement/` (`AmbientCapabilities=CAP_NET_BIND_SERVICE` pour les ports 80 et
443 sans root, `TZ=Africa/Dakar`, mise à jour continue) et ouvre le pare-feu sur SSH, 80 et 443. Il finit par un **résumé
sans secret** (versions, services, pare-feu, adresses du certificat, empreinte de l'autorité) et la suite :
1. ouvrir aussi 80 et 443 dans le pare-feu de l'hébergeur, s'il en a un ;
2. premier compte depuis le Mac par un tunnel : `ssh -L 3080:localhost:80 <compte>@<adresse>`, puis
   http://localhost:3080/connexion (double authentification des administrateurs conseillée, § 22) ;
3. autorité sur chaque téléphone et PC : `http://<adresse>/certificat` ;
4. équipements *Par Internet* créés dans l'espace client du serveur (`https://<adresse>/admin/`), modules raccordés par
   l'outil (§ 23).

Limites : sans nom de domaine, chaque nouveau téléphone doit installer l'autorité, et un changement d'adresse IP du
serveur oblige à raccorder les modules de nouveau. Environ 15 Mo par jour et par module sur l'Internet du site. Serveur
ou Internet coupé : plus de commande à distance, mais les arrêts copiés dans les modules (§ 16) continuent. Données hors
du Sénégal : déclaration à la CDP.

**Essais** : `tests/unite/serveur-en-ligne.mjs` (fonctions du script sans réseau : adresse publique, dépôt, archive de
Node.js, empreinte de github.com, configuration, arguments ; adresses du certificat ; recherche limitée aux adresses
privées) et `tests/api/serveur-en-ligne.mjs` (passerelle `hosted` lancée sur les ports du banc + 5 : pages marquées,
refus, premier compte depuis le serveur seul, voisin du réseau privé refusé, certificat, deux simulateurs raccordés,
coupure). Script lancé le 12 déc. 2026 sur un vrai serveur Ubuntu 24.04 (x64) : installation complète, ports 80 et 443 joignables ; pas encore essayé sous Debian ni sur arm64.

## 25. Stockage en base de données (PostgreSQL et S3)

Sans réglage, la passerelle garde ses données dans des fichiers. Pour les mettre en base, poser `stockage.json` à côté de
`config.json` (modèle : `backend/stockage.exemple.json`, mots de passe dans des fichiers à part, lisibles du seul compte de
la passerelle), puis `npm ci` dans `backend/`.

| Donnée | Où |
|---|---|
| Configuration, appareils, comptes, personnes, scénarios, réglages | PostgreSQL, un schéma par module |
| Mesures, journal, passages | PostgreSQL |
| Photos et empreintes (déjà chiffrées) | S3 (MinIO) |
| Modèles 3D et photos des pièces (non chiffrés, compartiment privé) | S3 (MinIO), fiches dans PostgreSQL |
| Clé de la biométrie, certificats HTTPS, sauvegardes | fichiers |

- **Premier démarrage** : les fichiers existants sont importés et gardés tels quels. Ensuite la passerelle ne les met plus à
  jour, et modifier `config.json` à la main ne change plus rien.
- **Revenir aux fichiers** : retirer `stockage.json` ramène aux données d'avant le passage en base. Pour garder les données
  récentes, faire une sauvegarde, retirer `stockage.json`, puis la restaurer.
- **Base injoignable** : la passerelle continue avec les données en mémoire et réessaie d'écrire. Si elle s'arrête avant le
  retour de la base, ces écritures sont perdues. Au démarrage, elle attend la base 1 min.
- **Sauvegarde** : *Administration → Système et sauvegardes* prend les données dans la base. Les mesures sauvegardées couvrent la durée
  gardée par la passerelle (30 jours ; 400 jours pour le compteur principal et la production solaire), la base gardant tout.
- Ne pas effacer `data/stockage.id`, qui désigne les données de cette passerelle dans la base.
- Les données de plusieurs sites ne sont pas cloisonnées dans la base.
- Le script de mise en service Linux (`deploiement/`) n'installe pas encore PostgreSQL ni MinIO.

## 26. Contrôle des caméras et reconnaissance

### Contrôle (*Sécurité → Vidéosurveillance → Contrôler*)

- La fenêtre montre la caméra en direct (ou image par image) et permet de prendre une photo.
- **Caméra orientable (PTZ)** : détectée toute seule. Flèches et zoom tant que le bouton est tenu (ou flèches et + / − du
  clavier), trois vitesses, positions enregistrées dans la caméra (32 au plus). Sans nouvel ordre pendant 1,5 s, la
  passerelle arrête la caméra.
- **Réglages d'image** (luminosité, contraste, saturation, netteté, jour ou nuit) : par ONVIF, ou par l'interface Hikvision
  pour les caméras ajoutées par leur seul flux RTSP. Ces caméras ont aussi une image fixe désormais.
- Opérateur : orienter et aller à une position. Gestionnaire : enregistrer et effacer des positions, régler l'image.
  Ces commandes sont à l'espace client seulement.

### Reconnaissance (personnes, animaux, véhicules, plaques)

Un moteur à part tourne sur l'ordinateur de la passerelle, près des caméras. Installation, une fois (Internet, environ
100 Mo, Python 3.9 ou plus) :

```bash
bash backend/ia/installer.sh
```

puis relancer la passerelle et ouvrir *Sécurité → Vidéosurveillance → Reconnaissance* : activer, puis cocher pour chaque caméra ce
qu'elle doit repérer. Aucune image ne sort de l'ordinateur.

- *Détections* : chaque nouveauté avec son image (une personne ou un animal qui arrive, un véhicule de plus, une plaque
  lue), filtres par sorte, caméra et plaque. Gardées 15 jours par défaut (1 à 90), 3 000 au plus.
- *Véhicules* : liste des plaques autorisées.
- Alertes hors horaires (personne, animal, plaque non enregistrée), au plus une toutes les 10 min par caméra et par sorte,
  sans plaque ni nom dans le message.
- Personnes : détection de présence seulement, aucune identification par le visage.

Limites : les chèvres sortent en « mouton ou chèvre » ; une plaque n'est lue que de près et de face ou de dos ; la lecture
des plaques sénégalaises n'est pas mesurée ; la nuit, les résultats dépendent de l'éclairage infrarouge. Les images de
personnes et les plaques sont des données personnelles : déclaration à la CDP avant un usage réel.

Modèles : YOLOX-s (Apache 2.0), détecteur de plaques `open-image-models` et lecture `fast-plate-ocr` (dépôts sous licence
MIT). Le détecteur de plaques repose sur l'architecture YOLOv9, publiée sous GPL : à vérifier avant une vente.

| Route | Rôle | Effet |
|---|---|---|
| `POST /api/cameras/:id/ptz {pan,tilt,zoom}` | opérateur | orienter (-1 à 1), zéros = arrêt |
| `GET`, `POST {name}`, `POST :n/goto`, `DELETE :n` sous `/api/cameras/:id/presets` | opérateur ; gestionnaire pour enregistrer et effacer | positions |
| `POST /api/cameras/:id/controls` | administrateur | relire les capacités |
| `GET /api/detection`, `/events`, `/events/:id/image` | session | état, détections, images |
| `POST /api/detection`, `/vehicles`, `DELETE /vehicles/:id` | gestionnaire | réglages, véhicules |
| `DELETE /api/detection/events` | administrateur | tout effacer |

## Sécurité

- Les commandes et la gestion sont réservées aux comptes de l'espace client, selon leur rôle (§ 2). La **supervision reste
  ouverte à tout poste du réseau local** (consommation, vidéo en direct, état des alarmes et des portes) ; depuis l'extérieur,
  elle exige une connexion. L'option *Connexion exigée pour la supervision* la ferme aussi sur le réseau local.
- En HTTP, sur le réseau local, un mot de passe peut être intercepté par un poste mal intentionné du même réseau : préférez
  HTTPS (§ 17) et cochez *HTTPS obligatoire* une fois le certificat installé sur les postes.
- `data/tls/ca.key` permet de fabriquer des certificats reconnus par tous les appareils qui ont installé l'autorité :
  à protéger comme un mot de passe (fichier 0600). En cas de doute, supprimer `data/tls/` (nouvelle autorité à réinstaller).
- Le journal de l'espace client garde chaque connexion, chaque commande et chaque modification avec le compte et le poste.
- Comptes (§ 22) : double authentification conseillée pour tous, et à exiger des administrateurs dès que la passerelle est
  joignable depuis l'extérieur ; accès support ouvert seulement le temps d'une intervention. Le code de mise en service
  donne le premier compte à qui le connaît depuis le réseau local : le garder avec le boîtier jusqu'à la mise en service.
- Fichiers à protéger : `config.json` (mots de passe des appareils, jeton du bot Telegram, mot de passe SMTP),
  `data/comptes.json` (comptes et clés de la double authentification), `data/mise-en-service.json` (code de mise en service), `data/tls/` (autorité locale et clés HTTPS), `data/acces/` (base des personnes, biométrie
  chiffrée et sa clé `cle.bin`), `data/jumeaux/` (plans et photos des pièces, non chiffrés), et les copies `data/avant-restauration-*/`. La **sauvegarde
  chiffrée** (§ 18) les contient tous, sauf `data/jumeaux/` : sans la phrase, le fichier `.yaxsave` est illisible ; gardez la phrase sur papier, hors du PC, et un fichier hors
  du PC (clé USB, autre ordinateur, Telegram ou e-mail).
- **Dépôt git** (§ 8) : ni `config.json`, ni `data/`, ni sauvegarde dans le dépôt (`.gitignore`) ; dépôt privé ; la
  passerelle lit le dépôt avec une clé de déploiement **en lecture seule**. Le compte système `yaxaanaal` ne peut que
  relancer son service.
- **Plusieurs sites** (§ 19) : la liaison passe en HTTPS seulement, avec l'autorité de la console épinglée par le site ; le
  jeton d'un site (`config.central.token`) n'ouvre que sa liaison, la console n'en garde que l'empreinte (`data/sites.json`).
  Une clé de rattachement non utilisée permet à une passerelle de s'inscrire comme ce site pendant 24 h : la transmettre par
  un canal sûr. Les commandes de la console sont refusées tant que le site ne les permet pas.
- **Modules raccordés par Internet** (§ 23) : l'adresse de raccordement donne le contrôle des relais du module à la
  passerelle qui la reçoit ; la transmettre par un canal sûr, et en créer une nouvelle en cas de doute (le code de
  raccordement la contient). La passerelle n'en garde que l'empreinte et n'envoie au module qu'une liste fermée de
  commandes. L'outil de raccordement n'est joignable que depuis le PC qui le lance et ne règle que des modules du réseau
  local.

## Polices

Les polices Manrope et Inter sont chargées depuis Google Fonts. Sans accès Internet, le tableau de bord s'affiche avec la police du système, sans autre différence.

## Logo

Le logo est servi depuis `public/img/` et `public/favicon.ico`, en plusieurs tailles produites à partir d'une seule icône
carrée (fond bleu à coins arrondis, au moins 512 px) :

| Fichier | Taille | Usage |
|---|---|---|
| `img/mark-40.png`, `mark-80.png`, `mark-120.png` | 40 px (×1, ×2, ×3) | emblème (maison et bouclier) en tête du menu ; 34 px en barre du haut sur mobile |
| `img/logo-160.png`, `logo-320.png`, `logo-480.png` | 160 px (×1, ×2, ×3) | logo complet de la page de connexion ; 112 px sur un écran peu haut ou étroit |
| `img/favicon-32.png`, `favicon.ico` (16, 32, 48 px) | — | onglet du navigateur |
| `img/apple-touch-icon.png` | 180 px, plein cadre | icône d'écran d'accueil d'un téléphone |
| `img/icon-192.png`, `icon-512.png` | 192 et 512 px, coins arrondis | application installable (manifeste) |
| `img/maskable-512.png` | 512 px, emblème dans la zone sûre | application installable sur Android (icône découpée par le système) |

Pour changer de logo (sur un Mac : la lecture de l'image passe par `sips`), puis recharger les pages :

```bash
node tools/logo.js chemin/vers/nouveau-logo.webp
```

Le cadrage de l'emblème (`EMBLEM` en tête de `tools/logo.js`) est réglé sur le logo actuel ; à revoir si la disposition
du nouveau logo change.

## Version 2 en conteneurs, à côté de la version 1

`Dockerfile` et `docker/compose.yml` : la passerelle (interface compilée), PostgreSQL 17 et MinIO, sur les ports **8080** et
**8443**. Données dans les volumes Docker `yaxaanaal-v2_*`, mots de passe tirés au hasard dans `/opt/yaxaanaal-v2-secrets`.
La version 1 (ports 80 et 443, `/opt/yaxaanaal`, `/var/lib/yaxaanaal`) n'est pas touchée.

Première installation, depuis le dossier du projet sur le Mac :
```bash
bash docker/envoyer.sh <adresse du serveur>
```

Remplacer une version 2 déjà en service, en gardant ses données (seul le dernier enregistrement git part) :
```bash
bash docker/remplacer.sh <adresse du serveur>             # remplacer
bash docker/remplacer.sh <adresse du serveur> --retour    # revenir à la version d'avant
```
Le script vérifie que le code en service est celui attendu (celui d'avant la refonte, ou `YAX_REFERENCE=<commit>` lu dans
`YAX_REFERENCE_DEPOT=<dossier>` ; sinon il ne change rien), construit la nouvelle image pendant
que l'ancienne tourne, arrête, copie les trois volumes et les secrets dans `/root/yaxaanaal-sauvegardes/<date>/`, démarre
la nouvelle version et remet l'ancienne d'elle-même si elle ne répond pas. Les volumes restent les mêmes. Ces copies ne
s'effacent pas seules. La version en service est la première ligne du journal du dernier envoi : pour la mise à jour
suivante, `YAX_REFERENCE=<son commit> bash docker/remplacer.sh <adresse du serveur>`. Journal sur le Mac : `~/yaxaanaal-deploiement.log`. `envoyer.sh` ne garde rien : ne pas s'en servir
pour remplacer une version dont on veut pouvoir revenir.
Sur le serveur : `docker compose -f /opt/yaxaanaal-v2/docker/compose.yml ps` (état), `logs -f passerelle` (journal),
`down` (arrêter ; les données restent, `down -v` les efface). La version 2 ne se met pas à jour seule. Sur la même adresse,
un navigateur partage le cookie de session entre les deux versions : se connecter à l'une déconnecte l'autre.

### Caméras, alarme et lecteurs d'un site distant : le boîtier de site

La passerelle en ligne ne peut pas entrer dans le réseau d'un site. Un **boîtier de site** (Raspberry Pi ou petit PC qui
reste allumé, avec Node.js 20 ou plus et le dossier de Yaxaanaal) ouvre une liaison vers elle. Un seul boîtier sert pour
tout le site :

1. *Administration → Passerelles et intégrations → Boîtiers de site → Ajouter un boîtier* : la commande à lancer s'affiche une fois.
2. Sur le boîtier : `node backend/tools/boitier.js <code>` ; ensuite `node backend/tools/boitier.js` suffit.
3. *Ajouter un module*, *une caméra*, *une centrale* ou *un terminal* : choisir le boîtier. Il cherche les appareils sur
   son réseau (sans mot de passe) et la fenêtre les affiche : en choisir un remplit son adresse. Saisir ensuite le nom,
   ou l'identifiant et le mot de passe. L'adresse peut aussi être écrite à la main.

Les terminaux ZKTeco ne passent pas par le boîtier : ils appellent eux-mêmes la passerelle et exigent qu'elle soit sur
leur réseau.

**Sur un Raspberry Pi** (Raspberry Pi OS Lite, SSH activé), depuis le Mac, pour l'installer et le faire démarrer avec le
système :
```bash
bash deploiement/envoyer-boitier.sh <utilisateur>@<adresse du Raspberry>
```
Après « Nouveau code » : même commande avec `--nouveau` à la fin.

Aucun port à ouvrir sur la box Internet. Le boîtier ne joint que des adresses privées (10.x, 172.16 à 31, 192.168.x). La
passerelle peut joindre par lui **tout appareil** de ce réseau : ne le raccordez qu'à une passerelle de confiance. La
recherche parcourt le réseau du boîtier. Pour des appareils sur un **autre VLAN**, l'indiquer dans *Autres réseaux (VLAN)* de
la fenêtre d'ajout (réseaux privés, 1 024 adresses au plus ; retenus pour ce boîtier) : le routeur doit autoriser le boîtier
à joindre ce VLAN. Un boîtier installé avant cette fonction doit être mis à jour (relancer
`envoyer-boitier.sh`). Un module ajouté par un boîtier qui change d'adresse se retire puis s'ajoute de nouveau : réserver
les adresses dans le routeur du site évite ce cas.

### Compteur général : puissance souscrite et heures de pointe

Un compteur triphasé avec pinces, posé par un électricien sur l'arrivée générale d'un site, mesure la puissance appelée.
*Énergie → Compteur principal → Ajouter un compteur général* : sur le réseau de la passerelle, à travers un boîtier
de site ou raccordé par Internet (même outil que pour les modules). Un compteur par site. Il n'est pas compté parmi les
équipements, pour que sa consommation ne s'ajoute pas deux fois aux totaux.

*Abonnement* : puissance souscrite, heures de pointe, prix en pointe et hors pointe, prime fixe, recopiés d'une facture.
La supervision montre la puissance de la dernière minute face à la puissance souscrite et le maximum du mois. Une alerte
part à 90 % de la souscription (réglable), une autre au dépassement. Le bilan mensuel donne l'énergie et le montant en
pointe et hors pointe, la puissance maximale (moyenne sur 10 minutes) et le nombre de dépassements. Ce sont des
estimations : le compteur Senelec fait foi pour la facture. Pas encore de coupure automatique des équipements.

*Rapports → Données du compteur principal* : une ligne par 5 min, 10 min, 15 min, 1 heure, 1 jour ou un pas à définir (multiple de 5 minutes, heures ou jours), en
Excel ou en CSV. Énergie en somme, puissance, tension et courant en moyenne, maximum = plus forte valeur relevée, part de la tranche réellement
mesurée. Les minutes se comptent depuis minuit, les jours depuis le début de la période. Fichiers : `data/compteurs/<id>.jsonl` (10 min) et
`<id>.5min.jsonl` (5 min, environ 25 Mo par compteur triphasé pour 400 jours).

### Certificat Let's Encrypt (sous-domaine DuckDNS)

1. Créer un compte sur https://www.duckdns.org, ajouter un nom (`<nom>.duckdns.org`) et copier le jeton affiché.
2. Sur le serveur (le jeton est demandé, il ne s'affiche pas) :
```bash
bash /opt/yaxaanaal-v2/docker/https.sh <nom>.duckdns.org <adresse du serveur>
```
La validation passe par le DNS : la version 1 n'est pas touchée. `certbot.timer` renouvelle le certificat et la passerelle
le relit en 10 minutes au plus. La passerelle s'ouvre alors par `https://<nom>.duckdns.org:8443/`. Un module réglé avec
l'ancienne autorité doit être raccordé de nouveau, avec un code obtenu depuis cette adresse. La commande accepte les
conditions d'utilisation de Let's Encrypt.


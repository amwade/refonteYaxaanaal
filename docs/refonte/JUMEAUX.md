# Jumeaux numériques : fonctionnement, déploiement et retour arrière

Demande de l'utilisateur (25 déc. 2026) : intégrer les maquettes 3D de deux pièces (espace familial et cuisine). Depuis le 26 déc. 2026, à sa
demande, le jumeau s'ouvre depuis sa pièce (*Domotique*, onglet *Jumeau numérique*), sans entrée de menu, et aucune photo n'est montrée. Mode d'emploi : [../jumeaux-numeriques.md](../jumeaux-numeriques.md). Contrats des routes et des
formats : [CONTRATS.md](CONTRATS.md), § 12 et 13.

Rien du domicile de l'utilisateur n'est dans ce dépôt : ni scan, ni photo, ni plan, ni position de repère. Les sources, la conversion et les
paquets sont dans `Yaxaanaal_Jumeaux_Claude_Code/`, ignoré par git, comme tout fichier `*.glb`. Les essais utilisent une pièce de synthèse
(`backend/tests/outils/piece.mjs`).

## 1. Matrice de l'audit

| Besoin | Existant réutilisé | Ajouté |
|---|---|---|
| Menu, page, supervision | Menu et niveaux de `coque/navigation.js`, composants `ui/` | Section `twins` de Domotique, `pages/jumeau/` ; la même vue pour toutes les pièces |
| État, puissance, énergie | `S` et `etat/equipements.js` (relevé toutes les 5 s) | Rien : aucune mesure propre au jumeau |
| Commandes | `etat/relais.js`, route `switch`, code de commande, journal | Confirmation et compte autorisé pour un équipement protégé |
| Extinction groupée | Fenêtre `eteindre` | Liste limitée à la pièce ; équipements protégés écartés et nommés |
| Droits | Rôles, sites permis, accès depuis Internet | Autorisation par compte et par site (`interieurs`), refusée au support |
| Stockage | `depot` (fichiers ou PostgreSQL), S3 | Schéma `jumeaux`, objets lus à la demande, migration réversible |
| Sauvegarde | `collect()`, restauration en deux temps | Modèles et photos exclus, gardés en place, remis par un nouvel import |
| Réfrigérateur | Aucune protection | `energie/service/protection.js`, vérifiée par chaque moteur |
| 3D | Aucune bibliothèque | `three`, servie par la passerelle, chargée à l'ouverture d'une pièce |

## 2. Fichiers

```
backend/modules/jumeau/controller/jumeaux.js   routes /api/twins (liste en tête du fichier)
backend/modules/jumeau/service/jumeaux.js      pièces, versions, repères, photos, import, droits (interiorAccess)
backend/modules/jumeau/service/glb.js          lecture, contrôle et copie nettoyée d'un GLB, sans dépendance ; sol redécoupé
backend/modules/jumeau/service/geometrie.js    contours et triangulation
backend/modules/jumeau/service/images.js       JPEG et PNG : dimensions, retrait des métadonnées
backend/modules/jumeau/service/scene.js        scène et paquet relus champ par champ ; coordonnées
backend/modules/energie/service/protection.js  équipement protégé contre les arrêts
backend/tools/migration-jumeaux.js             fichiers ↔ base
frontend/src/pages/jumeau/Jumeau.vue           vue commune aux deux applications et à toutes les pièces
frontend/src/pages/jumeau/{moteur,nuanceurs}.js  rendu 3D ; scene.js : règles sans three ; plan.js et Plan2D.vue : repli 2D
frontend/src/pages/jumeau/{Fen*,Edition}.vue   import, association, gestion, comptes, repères
frontend/src/coque/{SousMenu.vue,navigation.js}  section de la pièce choisie
```

## 3. Coordonnées

Mètres, axe Y vertical, partout. Deux repères par pièce :

- **scan** : celui du GLB reçu. C'est le seul enregistré (positions des repères, exports JSON).
- **local** : celui de la scène, posé sur le sol et aligné sur les murs. `frame = { origin: [ox, oy, oz], yaw }` est dans la scène de chaque pièce.

```
a = x − ox, b = z − oz
scan → local   [ a·cos(yaw) + b·sin(yaw),  y − oy,  b·cos(yaw) − a·sin(yaw) ]
local → scan   [ x·cos(yaw) − z·sin(yaw) + ox,  y + oy,  x·sin(yaw) + z·cos(yaw) + oz ]   arrondi au millimètre
```

Les deux pièces ont chacune leur `frame`. Aucun raccord entre les deux scans n'est calculé ni supposé. Aller et retour essayés dans
`backend/tests/unite/jumeau.mjs` et `frontend/tests/jumeau.mjs`, à 1 mm près.

Fichier de repères : `{ scan, unit: 'm', axis: 'Y-up', devices: [{ id, label, xyz }] }`. Un `scan` différent est refusé (409). Un `id` est le
nom local d'un repère, jamais un équipement.

## 4. Droits

| Qui | Ce qu'il reçoit |
|---|---|
| Sans session, accès support, compte non autorisé | Rien (401 ou 403), à la lecture comme à l'écriture |
| Opérateur autorisé, supervision | Version publiée et non archivée : modèle, repères sans donnée de gestion |
| Gestionnaire autorisé | Brouillons, versions, import, repères, exports |
| Administrateur | Donne et retire les autorisations ; s'autorise lui-même pour voir. L'action est au journal |
| Console de l'éditeur (super administrateur SaaS) | Aucune route, aucune image, aucun compte de pièce |

Chaque ressource repasse par `interiorAccess(sess, ip, site)` : il n'y a pas d'adresse temporaire à partager. Une passerelle sert un client ;
l'isolement est essayé entre deux sites d'une même passerelle.

## 5. Contrôle des fichiers reçus

- GLB : 40 Mo, 1,5 million de triangles, 128 images ; toute clé `uri` refusée ; extensions limitées aux matières `KHR_materials_*`, à la
  transformation de texture et à la quantification ; index, tailles et bornes vérifiés avant lecture.
- Seule une copie reconstruite est servie : sans commentaire, sans champ libre, images nettoyées. Le fichier reçu reste intact (`source.glb`).
- Paquet : 64 Mo, scène relue champ par champ. Une scène ne contient ni programme, ni adresse, ni équipement.
- Photos : JPEG, 6 Mo et 4 096 px de côté au plus ; lieu, date, appareil et images cachées retirés, sens de lecture gardé.
- Aucun nom de fichier reçu ne sert de chemin sur le disque.

## 6. Protection contre les arrêts

`cfg.guard = { allow: [comptes] }`. Posée à l'association d'un repère de réfrigérateur, ou à la main par un administrateur. Vérifiée dans la route
`switch`, `switchDevice` (scénarios, scènes, plannings, arrêt quotidien), le délestage, la minuterie et la commande de la console centrale.
Un arrêt à la main demande un compte de la liste (403, `reason: guard`) et `confirm: true` (409, `reason: confirm`). Les arrêts copiés dans
le module sont retirés. L'équipement n'est jamais « hors horaires ».

**Alertes** (`guardAlert`, demande du 25 déc. 2026) : équipement éteint, injoignable, ou allumé sans consommer depuis `idleMin` minutes (2 h d'office). La durée se lit dans les
tranches de mesure de 5 min ; rien n'est gardé en plus. Un arrêt à la main par un compte autorisé laisse 30 min pour rallumer.

Limite : l'interrupteur du mur, le bouton du module, son application et un planning écrit par elle ne passent pas par la plateforme.

## 7. Stockage

| Donnée | Fichiers | Base |
|---|---|---|
| Fiches | `data/jumeaux.json` (0600) | `jumeaux.documents`, `jumeaux.plans` |
| Modèles, et photos des paquets (jamais affichées) | `data/jumeaux/<id>/` (0700, fichiers 0600) | S3, liste dans `jumeaux.fichiers` |

Les tables se créent au démarrage (`CREATE … IF NOT EXISTS`) et ne modifient aucune table existante. Une passerelle déjà en base écrit
directement dans S3. La migration ne sert que si des pièces ont été importées en mode fichiers avant le passage en base :

```bash
cd backend                                   # passerelle arrêtée
node tools/migration-jumeaux.js etat         # ce qui est sur le disque et en base
node tools/migration-jumeaux.js aller        # copie vers la base ; le disque reste intact
node tools/migration-jumeaux.js retour       # recopie sur le disque ; la base reste intacte
```

Chaque copie est relue et comparée. Une copie interrompue reprend où elle s'est arrêtée.

La sauvegarde `.yaxsave` contient les fiches, pas les modèles ni les photos. Après une restauration sur un autre poste, le même paquet importé
de nouveau remet les fichiers absents (`restored`), sans toucher aux repères. Autre moyen en mode fichiers : copier `data/jumeaux/`. En mode base,
la copie des volumes faite par `docker/remplacer.sh` contient S3 et PostgreSQL.

## 8. Démarrer

Sur ce Mac, depuis le dossier du projet :

```bash
export PATH="$HOME/.local/node/bin:$PATH"
(cd frontend && npm ci && npm run build)                             # écrans, avec la bibliothèque 3D
launchctl kickstart -k gui/$(id -u)/sn.yaxaanaal.passerelle          # relance la vraie passerelle ; ferme les sessions
```

Sans le service : `node backend/demarrer.js`, qui installe ce qui manque et construit les écrans si les sources ont changé.
Espace client : `http://localhost:3000/admin/`, *Domotique*, une pièce, *Jumeau numérique*.

Essai sans matériel, sur un banc avec des modules simulés :

```bash
BANC=.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs
node $BANC demarrer /chemin/banc             # http://127.0.0.1:3001, comptes affichés
node $BANC arreter /chemin/banc
```

## 9. Déployer sur le serveur en conteneurs

Seulement avec l'accord de l'utilisateur, qui lance lui-même les scripts. Le code en service est `0a0c21c` depuis le 26 déc. 2026.

1. Faire et télécharger une sauvegarde : *Administration*, *Système et sauvegardes*.
2. Enregistrer le travail (`git status` sans fichier modifié) ; `docker/remplacer.sh` envoie le dernier enregistrement.
3. Remplacer. Le script construit la nouvelle version pendant que l'ancienne tourne, copie les trois volumes, puis remet l'ancienne si la
   nouvelle ne répond pas :

```bash
YAX_REFERENCE=0a0c21c bash docker/remplacer.sh <adresse du serveur>
```

4. Contrôler : connexion, relevés des modules, *Jumeau numérique* d'une pièce.
5. Autoriser les comptes, puis importer les deux paquets depuis l'écran. Le serveur est joint par Internet : l'import passe en HTTPS, et
   *Accès depuis Internet* décide des gestionnaires et opérateurs qui voient les pièces hors du site.

Une passerelle Linux installée par `deploiement/` compile les écrans elle-même à la mise à jour (`npm ci`, donc `three`).

## 10. Revenir en arrière

**Une pièce** : publier la version d'avant (*Gérer la pièce*, *Versions*), ou *Annuler l'import*.

**Toute la fonction** :

1. Retirer la protection des équipements protégés, en notant la liste des comptes autorisés. L'ancien code ne connaît pas cette protection : il ne
   l'applique pas, et il rendrait ce champ, avec les identifiants des comptes autorisés, dans la fiche des équipements.
2. Remettre l'ancienne version :

```bash
bash docker/remplacer.sh <adresse du serveur> --retour                # serveur en conteneurs
git switch refonte/frontend-v8 && (cd frontend && npm ci && npm run build)   # ce Mac, puis relancer la passerelle
```

L'ancien code ignore `jumeaux.json`, le schéma `jumeaux`, les objets S3 et le champ `interieurs` des comptes : les pièces reviennent telles
quelles si la nouvelle version est remise. Pour effacer ces images, supprimer les pièces depuis l'écran **avant** le retour.

## 11. Préparer un paquet pour une autre pièce

Un scan GLB seul suffit : la page en tire deux points de vue, les murs abaissés et le plan 2D. Un paquet ajoute un modèle aménagé, des
points de vue, des photos et des repères. Il s'écrit d'après `CONTRATS.md` § 12, sans toucher au code de l'application :

- modèle aménagé en GLB, dans le repère local, un élément nommé par groupe de meubles ;
- scène `yaxaanaal-scene` : `frame`, groupes et règles de coupe, éclairage, vues, repères ;
- `{ format: 'yaxaanaal-jumeau', version: 1, twin: { name }, scan: { ref, glb }, furnished, scene, photos }`, fichiers en base64.

Les scripts qui ont produit les deux premiers paquets (`Yaxaanaal_Jumeaux_Claude_Code/conversion/`, hors du dépôt) servent d'exemple ; leur
géométrie est propre à ces deux pièces.

## 12. Essais

```bash
node backend/tests/unite/jumeau.mjs ; node backend/tests/unite/protection.mjs
node backend/tests/lancer.mjs                                   # toute la suite du serveur, dont api/jumeau et api/protection
(cd frontend && npm test)                                       # tous les écrans, dont jumeau.mjs
YAX_STOCKAGE_ESSAIS=<réglage d'essai> node backend/tests/base/jumeaux.mjs <dossier neuf>   # PostgreSQL et S3
```

Les essais d'écran tournent sans carte graphique : ils couvrent le plan 2D, les commandes, les droits et les textes. La vue 3D se contrôle à
l'image, avec `WEBGL=1` et `frontend/tests/outils/capture.mjs`.

## 13. Limites

- Modules, commandes et capteurs essayés sur simulateurs seulement. Aucun vrai module n'a été associé ni commandé.
- Pas essayé : vrai téléphone, Safari, Firefox, petit boîtier. En service sur le serveur en ligne depuis le 26 déc. 2026, sans essai d'une pièce importée.
- Pas de contact de porte pour le réfrigérateur : la plateforme n'a pas ce type de capteur.
- Pas de jumeau sur l'affichage mural sans compte (`/mural`).
- « Ne consomme plus » compare à 3 W : un réfrigérateur en panne dont l'électronique consomme encore plus de 3 W n'est pas vu. L'alerte ne mesure pas la température.
- Alertes d'un équipement protégé essayées sur simulateurs, sans vrai réfrigérateur ni vrai envoi Telegram ou e-mail.
- Les photos d'un paquet importé restent sur la passerelle, sans route pour les lire. Elles ne s'effacent qu'avec la pièce : la supprimer, puis importer un paquet préparé sans photos.

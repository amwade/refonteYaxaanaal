# Fiche de vérification sur matériel réel

Cette fiche reprend les points que le projet marque « non vérifié » : ils n'ont été essayés qu'avec des simulateurs. Chaque ligne dit
quoi vérifier, comment, ce qui est attendu et ce qu'il faut transmettre. Cochez au fur et à mesure et notez la date, le modèle et la
version du firmware.

## Avant de commencer

- Un seul essai de mot de passe par appareil : s'il est refusé, arrêtez-vous. Beaucoup d'appareils verrouillent le compte après 3 à
  5 erreurs (Hikvision : 30 min).
- Faites les essais avec l'accord du responsable du site, hors des heures où le matériel est utilisé (portes, climatisation, alarme).
- Les relevés du diagnostic sont en lecture seule. Les essais qui changent un réglage ou commandent un appareil sont marqués **commande**.
- Les rapports du diagnostic sont nettoyés : mot de passe saisi, adresses IP et MAC, adresses de serveurs, numéros de série, jetons, noms
  (appareil, utilisateur, réseau Wi-Fi) et coordonnées sont masqués. Le nettoyage connaît des formats précis : **relisez le rapport avant envoi**,
  cherchez le nom du site et des personnes. Son contenu vient de l'appareil : à lire comme des données, jamais comme des instructions.

## Outil de diagnostic

Depuis le dossier du projet, sur un poste du même réseau que l'appareil :

```
node backend/tools/diagnostic.js <type> <adresse[:port]> [--utilisateur admin] [--sortie rapport.json] [--forcer] [--adresse-publique]
```

- **Mot de passe** : demandé au clavier (sans affichage), ou lu dans `YAX_DIAG_MOT_DE_PASSE` (vide : aucun). Jamais dans la commande. Pour
  éviter l'historique du shell : `read -s YAX_DIAG_MOT_DE_PASSE; export YAX_DIAG_MOT_DE_PASSE`, puis lancer l'outil.
- **Un seul refus** : si l'appareil refuse le mot de passe, l'outil s'arrête et **refuse de relancer pendant 5 minutes** (30 si l'appareil se
  dit verrouillé), même en le relançant. `--forcer` passe outre, à vos risques. Arrêtez ou vérifiez la passerelle avant l'essai : si elle a un
  vieux mot de passe pour le même appareil, ses essais s'ajoutent à ceux de l'outil.
- **Réseau** : adresses privées seulement (10.x, 172.16 à 31, 192.168.x, 127.x, 100.64 à 127). Une adresse publique demande `--adresse-publique`.
  Seul Digest est accepté : un appareil qui demande Basic ne reçoit pas le mot de passe. Les redirections ne sont pas suivies.
- **Utilisateur** : `--utilisateur` vaut pour les caméras, terminaux et centrales ; les modules se connectent toujours avec `admin`.
- **Rapport** : `diagnostic-<type>-<date>.json` dans le dossier courant, droits 0600, jamais écrasé (un fichier existant ou un lien est refusé).
  `.gitignore` exclut `diagnostic-*.json`. Il est à transmettre au développeur.

| Type | Appareil | Relevé |
|---|---|---|
| `module` | module de mesure et de relais | informations, état, réglages, planning, composants (page 1) |
| `compteur` | compteur général triphasé | mesures et totaux d'énergie |
| `camera-hikvision` | caméra Hikvision | informations, flux, image, PTZ, sorties |
| `acces-hikvision` | terminal Hikvision | informations, capacités des personnes, visage, empreinte, porte |
| `acces-dahua` | terminal Dahua | informations, configuration des accès |
| `alarme-hikvision` | centrale AX PRO | informations, ouverture de session, états |

Un chemin absent du firmware apparaît avec le statut 404 ou « erreur » : c'est une information utile, pas un échec du relevé.

## Modules de mesure et de relais

| Point | Comment | Attendu | À transmettre |
|---|---|---|---|
| Capteurs Bluetooth : deuxième page de la liste des composants | `module` sur le module qui relaie les capteurs | tous les capteurs associés apparaissent | rapport |
| Capteurs : rythme d'envoi du détecteur de mouvement, de l'humidité et de la luminosité ; `last_updated_ts` change à chaque envoi ou seulement avec la valeur | relevés `module` à 30 s d'écart, sans bouger puis en bougeant | règle de réception de la passerelle confirmée | les deux rapports et l'heure de chaque geste |
| Courant : `initial_state` après une vraie coupure, durée de fonctionnement (uptime) au retour | **commande** : activer le redémarrage échelonné sur un équipement choisi, couper le disjoncteur du module, le remettre | équipement éteint au retour puis rallumé par la passerelle après le délai réglé ; ancien réglage rétabli à la désactivation | rapport `module` avant et après, journal de la page Courant |
| Arrêts copiés dans le module : heure après une coupure sans Internet, erreur réelle à 20 plannings, mise à jour d'un planning | **commande** : copie des arrêts d'un équipement, module sans Internet pendant une heure | arrêt fait à l'heure du site ; message d'erreur lisible à 20 plannings | rapport `module`, `Schedule.List` avant et après |
| Liaison par Internet de la Lampe de l'EPT (1PM Gen3) et coexistence avec le cloud du fabricant | **commande** : outil de raccordement sur ce module | module « joignable » depuis un autre réseau, cloud toujours connecté | journal de la plateforme, rapport `module` |
| Compteur général : mesures réelles, durée de moyenne de la Senelec, heures de pointe, jours de comptage | `compteur` sur le compteur triphasé ; comparer avec le relevé de la facture | énergie du mois comparée à celle de la facture, écart noté ; heures de pointe comparées à la grille officielle | rapport `compteur`, énergie et puissance relevées sur la facture |
| Compteur Wi-Fi à clé locale (KE6309W) : numéros des mesures, mesure de l'instant, énergie en cumul ou par envoi | ajouter le compteur ([guide](compteur-cle-locale.md)), puis comparer avec l'écran du compteur pendant 10 min et sur une journée | tension, intensité, puissance et énergie du jour égales à celles de l'écran | en cas de refus, la liste des points reçus ; sinon les deux relevés d'énergie et leur heure |
| Compteur lu par le service en ligne du fabricant : accès depuis le serveur, énergie comptée, retard | `essai-compteur-internet.js --serveur <adresse> --acces-seul`, puis ajouter le compteur ([guide](compteur-service-en-ligne.md)) et comparer une journée entière avec l'application mobile | accès accepté ; énergie du jour égale à celle de l'application ; aucune heure sans mesure | la sortie de l'outil (elle ne contient aucun accès), les deux totaux du jour |

## Caméras

| Point | Comment | Attendu | À transmettre |
|---|---|---|---|
| Réglages d'image : noms des champs, `ForcePersistence`, envoi partiel | `camera-hikvision` puis, **commande**, *Réglages d'image* sur une caméra | les valeurs lues correspondent à celles de la caméra ; une modification isolée est gardée après redémarrage | rapport, noms des champs refusés |
| PTZ (ONVIF et ISAPI) | `camera-hikvision` puis, **commande**, *Contrôler* sur une caméra mobile | mouvement obéissant aux commandes ; arrêt à la fin de l'appui (arrêt de sécurité à 1,5 s) | rapport, modèle de la caméra |
| Flux H.265, WebRTC | ouvrir la caméra dans la supervision | image dans les deux modes ; repli MSE sinon | modèle, codec indiqué par la caméra |
| Détection : personnes, plaques sénégalaises, nuit, charge avec 19 caméras | activer la reconnaissance sur 1 puis sur 5 caméras | détections cohérentes avec ce que montrent les caméras ; charge du Mac relevée | photos de plaques, charge processeur |
| Mur de caméras : 16 vidéos réelles, plein écran, téléphone | ouvrir `/mur-cameras` en disposition 16 | images fluides sur le poste choisi | modèle du poste et du navigateur |

## Centrale d'alarme Hikvision AX PRO

| Point | Comment | Attendu | À transmettre |
|---|---|---|---|
| Connexion par session, lecture des zones et des sorties | `alarme-hikvision` | informations de l'appareil et capacités de la session ; états lus | rapport |
| Sortie : `status/outputStatus` et `control/outputs/{id}` | **commande** : commander une sortie de test depuis le back-office, code de la centrale saisi | état de la sortie qui suit la commande | rapport, message d'erreur éventuel |
| Armement, désarmement, mise à l'écart d'une zone | **commande** : en présence du responsable | état identique sur la centrale et sur la plateforme | journal du back-office |

## Contrôle d'accès

| Point | Comment | Attendu | À transmettre |
|---|---|---|---|
| Hikvision : capture du visage après correction (`FACE_CONDS`) | **commande** : fiche d'une personne, *Capturer avec le lecteur* | photo reçue ; sinon le message donne le code de refus du terminal | rapport `acces-hikvision`, code de refus |
| Hikvision : enregistrement de l'empreinte (échec signalé le 14 déc. 2026) | **commande** : fiche d'une personne, enregistrer une empreinte | empreinte enregistrée ; sinon le code de refus du terminal (`refusal()`) | code de refus affiché, rapport |
| Hikvision : envoi d'une empreinte (`cardReaderRecvStatus`), comparaison des visages et empreintes (`checkStored`) | **commande** : synchroniser une personne avec empreinte | statut de réception « réussi » ; comparaison sans écart | journal de l'accès |
| Hikvision : porte maintenue ouverte (`alwaysOpen`, `resume`) | **commande** : *Maintenir la porte ouverte* puis la rendre | porte ouverte puis remise en service | état de la porte, rapport |
| Dahua : `AccessUser`, `AccessCard`, `AccessFace`, `openDoor` | `acces-dahua`, puis **commande** : ajouter une personne, ouvrir la porte | personne présente sur le terminal ; porte ouverte | rapport |
| ZKTeco : `FINGERTMP`, `BIOPHOTO`, `ENROLL_FP`, `CONTROL DEVICE` | **commande** : ajouter une personne avec photo et empreinte | personne présente sur le terminal | journal de l'accès |
| Pointage : arrivée et départ sur de vrais passages | un jour de travail normal | premier et dernier passages cohérents avec les horaires du service | export du pointage de la journée (sans photo) |

Biométrie : l'autorisation de la CDP (loi n° 2008-12) est nécessaire avant toute mise en service réelle.

## Boîtier de site (Raspberry Pi)

| Point | Comment | Attendu | À transmettre |
|---|---|---|---|
| Installation et service `yaxaanaal-boitier` | `deploiement/envoyer-boitier.sh` puis `installer-boitier.sh` | service actif, relancé après une coupure | `systemctl status`, journal |
| Caméra, centrale, terminal joints par le boîtier ; recherche sur le réseau du site | ajouter chaque appareil avec le boîtier choisi | tous visibles depuis la plateforme en ligne | débit mesuré pour 1 puis 3 caméras |
| Envoi de la base des personnes (photos, empreintes) à travers la liaison | **commande** : synchroniser un terminal par le boîtier | personnes présentes sur le terminal | durée de l'envoi |

## Services externes et postes

| Point | Comment | Attendu | À transmettre |
|---|---|---|---|
| Telegram et e-mail réels : alerte, bilan mensuel avec le PDF et le classeur | *Envoi des alertes*, destinataire d'essai, *Envoyer le bilan* | messages reçus, pièces ouvrables | capture du message, sans nom ni adresse |
| Rapports : classeur Excel (graphiques de la synthèse) et impression du PDF | ouvrir un classeur dans Excel ; imprimer un PDF en A4 | graphiques affichés, aucune coupure de texte | captures, version d'Excel |
| HTTPS et application installable sur Android et iPhone | installer l'autorité (`/certificat`), puis l'application | page sans avertissement, icône installée | modèle et version du système |
| Console en ligne : un vrai site derrière une box, une coupure d'Internet | rattacher un site par clé ; couper la box 15 min | site « injoignable » puis « joignable » seul au retour | journal du site et de la console |
| Mises à jour signées : premier passage de la CI, jeton à grain fin | suivre `README.md`, § 8 | release publiée, version vérifiée et appliquée | journal `journalctl -u yaxaanaal-maj` |

# Parcours de mise en service d'un client

Ce document suit l'ordre à respecter pour installer Yaxaanaal chez un client, de la préparation à la remise. Chaque étape dit où
la faire, ce qu'il faut voir à l'écran quand elle est réussie et ce qu'il faut noter. Il renvoie au README pour le détail des
commandes (§ 8, 18, 19, 22, 23, 24) et à `docs/verification-materiel.md` pour les appareils jamais essayés sur du matériel réel.

Aucun prix, délai ni engagement n'y figure : ils relèvent de l'offre et du contrat.

## 1. Choisir la formule

| Formule | Quand | Ce qui est installé | Modules disponibles |
|---|---|---|---|
| **A. Modules par Internet** | Le client n'a que des modules de mesure et de relais, et pas de PC allumé en permanence | Un serveur loué (§ 24) ; les modules s'y raccordent par Internet (§ 23) | Domotique et énergie |
| **B. Site complet** | Caméras, alarme ou contrôle d'accès sur place | Une passerelle sur le réseau du site : PC ou Raspberry Pi, adresse fixe (§ 8) | Les quatre |
| **C. Site complet avec serveur en ligne** | Le client veut tout voir depuis Internet sans ouvrir de port | Serveur loué et boîtier de site sur le réseau du client (README, *Boîtier de site*) | Les quatre, sauf les terminaux ZKTeco |
| **D. Plusieurs sites** | Plusieurs bâtiments ou plusieurs entités du même client | Une passerelle par site (formule B) et une console centrale (§ 19) | Selon chaque site |

Notez la formule retenue dans la fiche de l'annexe. Elle décide des étapes 3 et 6.

## 2. Avant la visite

À obtenir du client, par écrit :

- le nom du responsable du site et de la personne qui recevra les alertes ;
- l'adresse, le téléphone et le logo du site (JPEG ou PNG de 500 Ko au plus) pour l'en-tête des rapports ;
- les horaires d'ouverture de la semaine, les périodes particulières (vacances, ramadan) ;
- l'abonnement d'électricité et, pour le compteur général, la puissance souscrite et les heures de pointe, **lus sur la facture** ;
- la liste des équipements à suivre : type, bâtiment, pièce ;
- l'accord du responsable du site pour les essais de commande (coupure d'un climatiseur, ouverture d'une porte) ;
- pour le contrôle d'accès et les caméras : l'autorisation de la CDP (loi n° 2008-12) avant toute biométrie réelle. Pour un
  serveur hébergé hors du Sénégal : la déclaration à la CDP (§ 24).

À préparer :

- un compte de messagerie d'envoi (SMTP) ou un bot Telegram, si le client veut recevoir les alertes et le bilan (§ 12) ;
- formule A ou C : le serveur loué, avec son adresse IPv4 publique ;
- formule B ou C : la machine du site (Debian ou Raspberry Pi OS, câble réseau, **adresse fixe réservée dans le DHCP**) ;
- le PC portable de mise en service, avec le dossier du projet et Node.js 20 ou plus.

## 3. Installer la plateforme

**Formule A (serveur en ligne)** : `deploiement/installer-serveur.sh` sur un serveur neuf, puis les quatre étapes de la fin du résumé
(README § 24). Réussi quand le résumé affiche les services actifs, les ports 80 et 443 joignables et l'empreinte de l'autorité.
Notez l'adresse IP publique : si elle change, les modules devront être raccordés de nouveau.

**Formule B (passerelle locale)** : installation de `deploiement/` (README § 8, *Installation sur la passerelle*). Réussi quand
`systemctl status yaxaanaal` est actif, `journalctl -u yaxaanaal -n 20` ne montre aucune erreur et `http://<adresse>:3000/` répond.
Vidéo : `bin/go2rtc` à installer si le site a des caméras (§ 9).

**Formule C** : le serveur comme en A, puis le boîtier sur le réseau du client : `bash deploiement/envoyer-boitier.sh
<utilisateur>@<adresse du Raspberry>`. La commande du boîtier s'obtient dans *Paramètres du site → Boîtiers de site → Ajouter un boîtier*.

**Formule D** : chaque site comme en B, puis le rattachement à la console (étape 9).

## 4. Premier compte et sécurité des comptes

1. Récupérer le **code de mise en service** : dans le journal de démarrage, ou `node backend/tools/mise-en-service.js afficher`.
2. Créer le premier compte administrateur : depuis le PC de la passerelle, ou depuis un poste du réseau local avec le code. Sur un
   serveur en ligne, depuis le serveur seul, par le tunnel SSH du README § 24.
3. Se connecter, puis *Mon compte → Double authentification → Activer* ; noter les 10 codes de secours et les remettre au client.
4. *Comptes → Sécurité des comptes → Exiger la double authentification des administrateurs*.
5. Créer les comptes du client : un administrateur, un gestionnaire de site par responsable, des opérateurs pour la consultation et les
   commandes. Une adresse e-mail par compte permet le mot de passe oublié (il demande la messagerie de l'étape 8).

Réussi quand le code de mise en service n'existe plus (`afficher` ne rend rien) et que le premier compte se reconnecte avec son code.

## 5. HTTPS et postes

- Formules A et C : `http://<adresse>/certificat`. Formule B : `/certificat` sur la passerelle. Installer l'autorité sur chaque PC et
  téléphone qui ouvrira le back-office, en comparant l'empreinte affichée avec celle du résumé de l'installation.
- L'installation sur un vrai téléphone Android et iPhone n'est pas vérifiée : le noter dans la fiche si elle pose problème.
- Application installable : à proposer au client une fois le HTTPS en place (§ 17).

## 6. Paramètres du site

*Back-office → Paramètres du site* :

1. Nom du site, adresse, téléphone, logo.
2. Horaires de la semaine, puis *Ajouter les jours fériés du Sénégal* de l'année (les fêtes musulmanes sont estimées : à corriger à la main quand
   l'annonce officielle est connue), puis les périodes particulières.
3. Abonnement d'électricité, ou prix unique du kWh, d'après la facture. Les prix du catalogue sont repris de la presse et n'ont pas
   été comparés à une facture : comparer le premier mois.
4. Objectif de consommation du mois, si le client en veut un.
5. Plusieurs sites sur la passerelle : un site par entité, avec ses horaires et son tarif.

Réussi quand le bandeau du tableau de bord affiche les horaires du jour et que la fiche du site montre le bon tarif.

## 7. Appareils

Dans l'ordre : modules, compteur général, caméras, centrale d'alarme, terminaux d'accès. Un seul essai de mot de passe par appareil :
s'il est refusé, s'arrêter (`docs/verification-materiel.md`, *Avant de commencer*).

| Appareil | Où | À contrôler |
|---|---|---|
| Module sur le réseau local | *Domotique et énergie → Ajouter un module* (recherche sur le réseau) | Puissance et état affichés ; allumer et éteindre un équipement avec l'accord du client |
| Module par Internet | *Ajouter un module → Par Internet*, puis l'outil de raccordement (`node backend/tools/raccordement.js`, § 23) sur un PC du site | L'état « En attente de raccordement » disparaît quand le module se connecte ; commande reçue par la liaison ; arrêts copiés dans le module si le client le veut |
| Capteurs Bluetooth | *Capteurs → Rechercher* après l'association dans l'interface du module | Valeurs et pile affichées |
| Compteur principal | *Compteur principal* : type monophasé ou triphasé choisi d'après l'arrivée électrique ; puissance souscrite et heures de pointe saisies d'après la facture | Mesures cohérentes avec le compteur du fournisseur. Les heures de pointe 19 h à 23 h proposées ne sont pas vérifiées |
| Caméra | *Vidéosurveillance → Ajouter une caméra* | Image fixe, puis vidéo en direct |
| Centrale d'alarme | *Alarme → Ajouter une centrale* | État des partitions et des zones ; code de commande défini (4 à 8 chiffres) |
| Terminal d'accès | *Contrôle d'accès → Ajouter un terminal* | Passage relevé dans le journal |

Pour chaque appareil, renseigner le site, le bâtiment et la pièce. Un appareil qui n'est pas dans la liste de
`docs/verification-materiel.md` est à vérifier avec `backend/tools/diagnostic.js` avant la mise en service si une caméra, une centrale
ou un terminal échoue à l'ajout.

## 8. Alertes et rapports

*Back-office → Envoi des alertes* :

1. Régler Telegram ou la messagerie, puis envoyer un message d'essai à chaque destinataire.
2. Pour chaque destinataire : niveau, modules, case *Bilan mensuel* (bilan en PDF et Excel, le 1er du mois à 8 h), case *Sauvegardes*.
3. Vérifier qu'un message reçu ne contient ni nom de personne ni adresse IP.

Réussi quand les destinataires ont reçu l'essai. Le premier bilan se contrôle le 1er du mois suivant : relire les chiffres avec le client.

## 9. Plusieurs sites : rattachement à la console

Sur la console : *Sites → Ajouter un site*, noter la clé `YAX1-…` (valable 24 h, une seule fois). Sur le site : *Sites → Rattacher ce site à
une console*, coller la clé. Réussi quand la console affiche le site « Joignable » dans la minute. Autoriser les commandes de la console
dans le site (*Commandes de la console*) seulement si le client le demande. Régler les sites permis de chaque compte (§ 19).

## 10. Sauvegarde

*Back-office → Sauvegarde* :

1. Créer la phrase de sauvegarde. Elle n'est jamais gardée par la plateforme : la remettre au client par un canal sûr, en deux
   exemplaires. Perdue, aucune sauvegarde ne peut être relue.
2. Activer les sauvegardes automatiques (fréquence, heure, dossier, nombre gardé) et l'envoi aux destinataires cochés.
3. Faire une sauvegarde à la main, puis la contrôler (*Vérifier la sauvegarde*).

Réussi quand une sauvegarde automatique est arrivée au destinataire. Un essai de restauration sur une passerelle neuve est conseillé
une fois par type d'installation (§ 18).

## 11. Réception avec le client

À dérouler avec le responsable du site, qui coche chaque ligne :

- [ ] Le tableau de bord montre les équipements du site, par bâtiment, avec leur état.
- [ ] Un équipement est éteint et rallumé depuis le back-office.
- [ ] Un équipement marche hors horaires : l'alerte arrive chez le destinataire.
- [ ] Une coupure de courant simulée sur le site est signalée (formule A : « coupure de courant ou d'Internet sur le site »).
- [ ] La supervision (`/`) est consultable sans nom ni adresse ; sans session depuis l'extérieur, elle est fermée.
- [ ] Une alerte et un rapport arrivent sur chaque destinataire.
- [ ] Les comptes du client se connectent avec leur double authentification.
- [ ] La sauvegarde automatique a fonctionné.
- [ ] Le client sait qui appeler (nom et téléphone du support).

## 12. Remise

À remettre au client :

- les identifiants de chaque compte, chacun à son titulaire ;
- les 10 codes de secours de l'administrateur et la phrase de sauvegarde ;
- l'adresse du back-office et de la supervision, et celle de l'installation de l'autorité ;
- le guide de chaque profil (`docs/guides`, PDF : supervision, opérateur, gestionnaire de site, administrateur) ;
- la fiche de l'annexe, remplie, **sans** mot de passe.

À faire le jour même :

- fermer tout accès support resté ouvert (*Comptes → Sécurité des comptes*) ; en rouvrir un, de 1 à 7 jours, seulement à la demande du client ;
- ne garder aucun mot de passe du client dans vos notes ni dans un message ;
- noter la version installée : `git -C /opt/yaxaanaal log -1 --oneline` (ou la version de l'archive signée).

## 13. Après la mise en service

- Mises à jour : continues depuis `production`, ou signées (README § 8, `YAX_MAJ=signee`). Une version qui change le serveur attend la
  nuit (21 h à 6 h) et ferme les sessions.
- Le 1er du mois : le bilan part. Le relire avec le client le premier mois : tarif, heures hors horaires, équipements comptés.
- Après quelques jours : revoir les alertes reçues et ajuster les niveaux, les horaires propres des équipements et les plannings.
- Un appareil dont l'adresse change : *Mettre à jour l'adresse* dans sa fenêtre ; réserver les adresses dans le routeur évite le cas.
- Matériel jamais vérifié (caméra, centrale, terminal, compteur) : lancer `backend/tools/diagnostic.js` et transmettre le rapport.

## Annexe : fiche du client

À remplir pendant la visite, à garder sans mot de passe.

| Point | Valeur |
|---|---|
| Client et site | |
| Responsable du site, téléphone | |
| Formule (A, B, C, D) | |
| Adresse de la plateforme | |
| Version installée, date | |
| Premier administrateur, double authentification active (oui/non) | |
| Destinataires des alertes et du bilan | |
| Abonnement d'électricité, puissance souscrite | |
| Appareils ajoutés (nombre par type) | |
| Appareils qui ont posé problème | |
| Sauvegarde automatique (fréquence, destinataire) | |
| Phrase de sauvegarde remise le | |
| Autorisation CDP (biométrie, serveur hors du Sénégal) | |
| Date de la réception avec le client | |

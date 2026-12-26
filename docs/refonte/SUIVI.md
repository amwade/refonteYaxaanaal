# Refonte V8 : suivi

Dépôt : github.com/amwade/refonteYaxaanaal. Branches : `main` (version avant refonte, tag `v1.0.0-avant-refonte`), `develop`,
`refonte/frontend-v8` (travaux). La branche est fusionnée dans `develop` (accord du 24 décembre 2026). Rien n'est fusionné dans
`main` : cette étape attend l'accord de l'utilisateur.

Références : `Yaxaanaal_V8/reference/index.html` (espace client et supervision) et `console.html` (console de l'éditeur),
`PROMPT_CLAUDE_CODE-2.md`. Écrire un écran : [GUIDE.md](GUIDE.md). Fonctions serveur ajoutées : [CONTRATS.md](CONTRATS.md).
Console de l'éditeur : [CONSOLE_SAAS.md](CONSOLE_SAAS.md). Fonctions conservées, adaptées et en attente : [MATRICE.md](MATRICE.md).

## Mise en service du 24 décembre 2026

À la demande de l'utilisateur, la version 2 en conteneurs de son serveur (code du 20 décembre, `4fe1378` de l'ancien dépôt) est
remplacée par la refonte (`3d98b2e`) avec `docker/remplacer.sh`, lancé par lui : 29 731 enregistrements avant, aucune table
n'en a perdu ; certificat inchangé ; page de connexion servie et données refusées sans session. La version 1 du même serveur
n'est pas touchée. Sauvegarde sur le serveur : `/root/yaxaanaal-sauvegardes/20261224100331` (à effacer à la main plus tard).
Retour : `bash docker/remplacer.sh <adresse> --retour`.

**Ne plus lancer `docker/envoyer.sh` depuis l'ancien dossier** : il remplacerait la refonte par l'ancien code, sans sauvegarde.

Non vérifié sur le serveur : reconnexion des modules, boîtiers, caméras et terminal, commandes réelles, écrans après connexion.

## Changements demandés après la mise en service (24 décembre 2026)

- Bande noire des interfaces de la maquette (Connect Home, Nexus, Control Center) rétablie en haut de chaque écran ; le logo n'est
  plus que là.
- Bloc « Sécurité du site » retiré des tableaux de bord (le menu Sécurité et les tuiles « Sécurité » ou « Alarme » restent).
- Nouveau logo (icônes, page de connexion, console de l'éditeur).
- Bouton de compte : informations personnelles (nom, adresse e-mail, double authentification), mot de passe, déconnexion.
  Route ajoutée : `POST /api/auth/name` ([CONTRATS.md](CONTRATS.md), § 11).

Essais d'écran (13) et du serveur passés sur le Mac. Envoyés sur le serveur en conteneurs le même jour (`194c365`).

- Console de l'éditeur : installation en conteneur préparée (`docker/console.sh`, port 9443, [CONSOLE_SAAS.md](CONSOLE_SAAS.md)),
  répétée dans une machine Linux locale avec un certificat d'essai. **Pas encore installée sur le serveur.**

## État au 23 décembre 2026

La nouvelle interface est la seule servie : il n'y a plus d'activation par `?v8=1`. La passerelle répond 503 avec un message
quand les écrans ne sont pas construits, au lieu de servir les anciennes pages.

| Lot | Contenu | État |
|---|---|---|
| 0 | Dépôt, tag, branches, base de comparaison | Fait |
| 1 | Cadre : trois interfaces (Connect Home, Nexus, Control Center), menus et sous-menus, profil, téléphone | Fait |
| 2 | Tableau de bord | Fait |
| 3 | Sites, espaces, équipements, capteurs, horaires | Fait |
| 4 | Énergie et gestion de l'énergie | Fait |
| 5 | Sécurité (vidéo, mur de caméras, alarme, accès, pointage), scénarios, alertes, rapports | Fait |
| 6 | Administration, système, pages seules (connexion, certificat, mural, photo, hors ligne) | Fait |
| 7 | Console de l'éditeur (application à part, `backend/saas`) | Fait |
| 8 | Suppression de l'ancien code | Fait (`db24a1a`, 277 fichiers) |

## Où sont les fonctions
La place de chaque fonction, page par page, est au § 10 de [GUIDE.md](GUIDE.md). Le contrôle `node tests/routes.mjs` (front)
vérifie que les 240 appels au serveur de l'ancienne interface sont encore faits : 240 sur 240.

### Fonctions déplacées ou présentées autrement
| Avant | Maintenant |
|---|---|
| Paramètres du site | Fiche du site (Sites et espaces › Sites et bâtiments), Domotique › Horaires et plannings, Énergie › Senelec et Woyofal, Administration › Passerelles et intégrations (HTTPS, boîtiers) et Système et sauvegardes (état de la plateforme) |
| Envoi des alertes | Alertes › Destinataires |
| Comptes, Sauvegarde | Administration › Utilisateurs et rôles, Système et sauvegardes |
| Bâtiment choisi dans l'en-tête | Liste sous le nom du site, sur le tableau de bord et les équipements, si le site a plusieurs bâtiments |
| Regroupement par bâtiment ou pièce | Liste « Regroupement » des filtres d'équipements |
| Pointage sur la supervision | Dans la page Contrôle d'accès de la supervision |
| Carte Recharges Woyofal de la supervision | Page Énergie |
| Export du journal d'accès | Page Rapports |
| Thème clair ou sombre, menu replié | Remplacés par le choix d'interface de la maquette |

Un favori `#settings` ou `#notifications` de l'ancienne interface ouvre maintenant Passerelles et intégrations, ou Alertes et
événements.

Les messages du serveur et du journal disent « espace client » au lieu de « back-office » et nomment les nouveaux menus. Les
lignes de journal déjà écrites gardent l'ancien texte.

## Écarts à la maquette, justifiés
- Les fonctions absentes de la maquette sont sous ses blocs, avec ses composants ; des tableaux ont des colonnes en plus.
- Armement d'une alarme : la fenêtre demande le mode et le code (la maquette n'a qu'une confirmation).
- Supervision : lecture seule, sans aucune commande, même avec une session (24 déc. 2026). Ni nom de personne, ni
  adresse, ni marque de module ou de caméra (la maquette montre les marques ; règle du projet).
- « Solaire » et « Interventions » gardent le libellé « projet » de la maquette, avec un service limité (CONTRATS.md § 3 et 8).
- Control Center : les grandes icônes de la vue d'ensemble de la sécurité sont masquées (elles couvraient le menu du compte).
- Téléphone : la maquette met quatre pièces par ligne hors Connect Home et laisse la carte du compteur dépasser à 375 px. Ici, deux pièces
  par ligne (sa règle de Connect Home) et une carte qui tient dans l'écran ; la recherche des équipements prend sa propre ligne quand la
  liste « Regroupement » est là ; les rangées de menus défilent jusqu'à l'entrée affichée. Feuille `maquette.css` non modifiée.
- Textes de démonstration de la maquette remplacés par des textes vrais ; une valeur non mesurée s'affiche « – ».
- Console de l'éditeur : voir CONSOLE_SAAS.md.

### Contraste
Les couleurs sont celles de la maquette, sans retouche. `contraste.mjs --css frontend/src/styles/maquette.css` relève huit
combinaisons sous 4,5:1 : texte discret de Connect Home (4,04 à 4,48) et de Control Center (3,86 à 4,34), accent de Control Center
(4,29 et 4,49). Nexus est conforme. Les assombrir est un choix de l'utilisateur.

## Essais
Front : `npm test` (construit les écrans d'essai puis lance tout `frontend/tests/*.mjs`), `node tests/routes.mjs`,
`npm run build`, `npm run build:console`. Serveur : `node backend/tests/lancer.mjs`. Kit :
`node --test integration/compteur.test.mjs` dans `Yaxaanaal_V8/`.

Passés les 23 et 24 décembre 2026, après le retrait de l'ancien code : suite complète du serveur sur un banc neuf (syntaxe, unitaires,
55 fichiers d'essai d'API et le contrat), essais d'écran (13 fichiers, 240 routes sur 240), constructions de l'espace client, de la
supervision et de la console, kit du compteur 5 sur 5. Exports ouverts depuis le banc : cinq PDF relus à l'image, les classeurs Excel
(structure, feuilles et graphiques vérifiés, pas ouverts dans Excel) et les deux CSV.

Sur GitHub (Linux, Node 24 et 26), essais du serveur et essais d'écran passent le 24 décembre 2026 sur `a14a87f` (exécution
51523050654, lancée à la main : un envoi sur cette branche ne déclenche pas la CI).

Sur un Mac sur batterie, lancer la suite avec `caffeinate -i` : une mise en veille pendant les essais fait expirer les sessions et
remplit le résultat de faux écarts.

Captures : `captures/final/` (banc avec équipements simulés ; trois interfaces et supervision). Les 177 écrans capturés à 1440, 768 et
375 px ne montrent aucun débordement. `captures/lot3/` montre un état antérieur.

## Retour arrière
La branche `main` et le tag `v1.0.0-avant-refonte` contiennent la version précédente complète. Sur la branche de travail, chaque
lot est une fusion qui peut être annulée par `git revert -m 1`. Le serveur garde ses routes et ses réponses (hors les textes
cités plus haut) et les données gardent leur format : revenir en arrière ne demande aucune migration.

## Marques masquées (24 déc. 2026)
Demande de l'utilisateur. Retirées des cartes, tableaux et fiches d'équipements, des compteurs, des caméras, de la centrale, des terminaux, de la
recherche sur le réseau, de la page Paramètres & intégrations, des messages du serveur et du journal (les ajouts plus anciens sont filtrés à la
lecture, sans réécriture). Les noms donnés d'office deviennent « Caméra N », « Alarme », « Terminal ». La fenêtre d'ajout d'un terminal ne demande
plus la marque mais le raccordement (par son adresse, ou le terminal appelle la passerelle). Un nom déjà saisi ou donné auparavant n'est pas changé.

## Pages de connexion Horizon (24 déc. 2026)
Demande de l'utilisateur : exactement les pages du dossier `Login_Horizon/`, pour les clients (`/connexion` de la passerelle) et pour le super administrateur
(`/connexion` de la console de l'éditeur). Code commun dans `frontend/src/horizon/`. Aucune route ni réponse du serveur changée.
- Thème : clair par défaut pour les clients (sombre si le poste a choisi Nexus), sombre pour la console ; choix gardé par poste et par page
  (`yax.connexion.theme`, `yax.console.theme`), posé avant l'affichage par `theme-connexion.js`.
- Étapes gardées et reprises dans le même cadre : premier compte, restauration, mot de passe oublié, double authentification, activation imposée, codes de secours.
- Écarts : sous 800 px, illustration en bandeau et formulaire dessous (consigne écrite ; les fichiers HTML gardent deux colonnes) ; mentions « Maquettes » et
  indications de démonstration retirées ; pied de page réel ; lien « Retour à la supervision » ; second facteur en un seul champ, qui accepte aussi un code de secours.
- Captures : `captures/connexion-*.png`. Essai : `frontend/tests/horizon.mjs` (49).
- Retour arrière : revenir à `3c06295` pour `frontend/` ; aucune donnée à migrer.

## Guides d'utilisation par profil (24 déc. 2026)
Demande de l'utilisateur. `docs/guides/` : cinq guides (supervision, opérateur, gestionnaire de site, administrateur, super administrateur de la
console) en HTML et PDF, `index.html` pour choisir. Textes dans `contenu/*.md` (parties communes écrites une fois ; lignes `@admin` et `@autres`),
captures du banc dans `img/`, assemblage par `generer.mjs`. Chaque libellé cité a été retrouvé dans `frontend/src`. `docs/guide-utilisateur/` décrit
l'ancienne interface : à ne plus remettre à un client.

## Rapports, type de compteur, supervision et couleurs (24 déc. 2026)
Quatre demandes de l'utilisateur.
- **En-tête des rapports** (PDF et Excel) : logo du client à gauche, logo de Yaxaanaal à droite (`backend/core/logo-yaxaanaal.png`), au centre le nom du site,
  l'ID client (nouveau champ de *Paramètres du site*), l'adresse et le téléphone. Un nom de site trop long est coupé dans le pied de page.
- **Compteur principal** : type *Monophasé* ou *Triphasé* à choisir à l'ajout (obligatoire). Courbes de puissance, de puissance par phase, de tension et de courant sur
  24 heures et 7 jours, tableau par phase, section et feuille par phase du rapport, colonnes de l'export CSV. Le détail par phase s'enregistre à partir de cette version :
  les mesures plus anciennes n'en ont pas, et l'écran le dit.
- **Supervision** : tous les équipements avec leur interrupteur et leur état, sans clic possible, avec ou sans session. Les commandes que la supervision
  offrait à un poste connecté (interrupteurs, « Éteindre », intensité et volets, sorties de centrale et de caméra, porte maintenue) sont dans l'espace client seulement.
  Les routes du serveur n'ont pas changé.
- **Couleurs** : *Inactif* en gris, *Actif* et *En ligne* en vert, *Hors ligne* et *Actif hors horaires* en orange, dans les trois présentations.
- Vu sur le banc (compteurs triphasé et monophasé simulés, 1440, 375 et 320 px). PDF relus en image ; classeur vu dans l'aperçu de macOS.
- **Données du compteur au pas choisi** (même jour, cinquième demande) : bloc *Données du compteur principal* de *Rapports et exports*, 5 min, 10 min, 15 min, 1 heure, 1 jour
  ou à définir, en Excel et en CSV ; le classeur du rapport du mois a une feuille *Mesures* au même pas. Les 5 et 15 min demandent un détail que la passerelle ne gardait pas :
  il s'enregistre à partir de cette version, à côté des tranches de 10 min dont dépendent puissance maximale, dépassements et factures. CSV sans pas identique octet pour octet à
  l'ancien sur l'historique du banc. 400 jours à 5 min : CSV en 0,5 s, Excel en 1 s sur ce Mac. Essais `backend/tests/unite/compteur-export.mjs`. Non vérifié : Excel lui-même,
  un vrai compteur, la durée sur un petit boîtier.
- **Historique du compteur en mode base** (25 déc. 2026), défaut d'avant la refonte trouvé en préparant la mise à jour du serveur : après un redémarrage, la passerelle ne relisait
  que 31 jours de mesures ; les rapports et exports du compteur principal et de la production solaire étaient vides au-delà, et une sauvegarde ne les contenait pas. Les lignes restaient
  en base. Relus maintenant sur 400 jours (`dureeMs` de `backend/core/repository/schema.js`). Essais `backend/tests/unite/stockage.mjs` et `backend/tests/base/persistance.mjs`
  (2 échecs sans la correction).
- Retour arrière : revenir à `c032bec` ; l'ancien code ignore `ph`, `clientId` et les fichiers `.5min.jsonl`.

## Jumeaux numériques et protection contre les arrêts (25 déc. 2026)
Demande de l'utilisateur. Branche `feat/jumeaux-numeriques`, à partir de `932e118`. Déployée sur le serveur en ligne le 26 déc. 2026 (`c7b7c86` puis `0a0c21c`), pas fusionnée.
- Pièces en 3D (espace client et supervision), équipements associés par repère, import d'un scan GLB ou d'un paquet, brouillon et versions,
  repères modifiables, export et import. Repli en plan 2D sans 3D. Droits par compte et par site.
- *Protection contre les arrêts* d'un équipement, posée d'office au repère d'un réfrigérateur.
- Alerte d'un équipement protégé (deuxième demande du même jour) : éteint, injoignable ou ne consomme plus, délai réglable dans la fenêtre de protection. Essais `unite/protection.mjs` et `api/protection.mjs`.
- **26 déc. 2026**, demande de l'utilisateur : plus d'entrée de menu, un onglet *Jumeau numérique* dans *Domotique* pour la pièce choisie, entre *Capteurs* et *Horaires et plannings* ; plus aucune photo à l'écran ni
  par l'API (galerie, comparaison, ajout, miniatures et raccourcis *Voir en 3D* retirés). Les photos des paquets restent stockées et dans le paquet téléchargé. Retour arrière : l'ancien code relit les mêmes fiches.
- Guide [../jumeaux-numeriques.md](../jumeaux-numeriques.md), technique, déploiement et retour arrière [JUMEAUX.md](JUMEAUX.md), contrats § 12 et 13. Guides par profil mis à jour.
- Écart au cahier des charges : pas de mode de démonstration dans le produit, les essais passent par le banc.
- Dépendance ajoutée au front : `three` 0.188, chargée à l'ouverture d'une pièce.
- Trouvé en chemin : `backend/demarrer.js` ne réinstallait les paquets du front que si `vite` manquait ; il compare maintenant avec `package.json`.

## Compteur Wi-Fi à clé locale (25 déc. 2026)
Demande de l'utilisateur (compteur KETLER KE6309W non détecté). Compteurs monophasés Tuya lus sur le réseau local, compteur principal et production solaire, recherche
par écoute, à travers un boîtier aussi. Guide [../compteur-cle-locale.md](../compteur-cle-locale.md), contrats § 7. Essais `unite/cle-locale.mjs`, `api/compteur-cle-locale.mjs`.

## Compteur principal sans boîtier (26 déc. 2026)
Demande de l'utilisateur : ajouter le compteur principal à la plateforme en ligne sans boîtier ni passerelle sur le site. Lecture par le service en ligne du fabricant, essayée d'abord par un outil sur le vrai compteur
(un envoi toutes les 5 à 10 min, 38 min au plus long). Guide [../compteur-service-en-ligne.md](../compteur-service-en-ligne.md), contrats § 7. Essais `unite/compteur-service-en-ligne.mjs`, `api/compteur-en-ligne.mjs`,
fin de `api/serveur-en-ligne.mjs` (ajout sans boîtier, relance de la plateforme), `energie.mjs` côté écrans.

## Non vérifié
- Compteur par le service en ligne : vrai compteur lu depuis la plateforme (service simulé seulement ; accès depuis le serveur en Europe accepté le 26 déc. 2026, par l'outil d'essai), énergie comptée face à l'index du fournisseur (sur 5,8 h : 1,80 kWh comptés, 1,31 kWh d'après la puissance).
- Compteur à clé locale : total du mois d'un vrai KE6309W face à la facture (tension, courant et puissance lus le 26 déc. 2026 ; énergie calculée d'après la puissance, ce modèle n'envoyant pas de cumul), versions 3.4 et 3.5 sur simulateur, triphasé non pris en charge.
- Jumeaux numériques : vrais modules, vrai téléphone, Safari et Firefox, serveur en ligne, petit boîtier. Protection contre les arrêts : simulateurs seulement.
- Rapports : Excel lui-même, impression, vrai logo d'un client. Détail par phase : un vrai compteur, monophasé ou triphasé.
- Pages de connexion : vrai téléphone et clavier virtuel, Safari, Firefox, envoi réel du code par e-mail.
- Vrai matériel (modules, compteur, caméras, centrale, terminaux), vrai téléphone, Safari et Firefox, lecteur d'écran.
- Envois réels par Telegram et par e-mail, HTTPS derrière un vrai relais, serveur en ligne, installation sous Linux (seuls les essais y ont tourné).
- Capture d'un visage ou d'une empreinte menée à son terme sur un terminal.

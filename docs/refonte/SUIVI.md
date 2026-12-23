# Refonte V8 : suivi

Dépôt : github.com/amwade/refonteYaxaanaal. Branches : `main` (version avant refonte, tag `v1.0.0-avant-refonte`), `develop`,
`refonte/frontend-v8` (travaux). Rien n'est fusionné dans `main` ni dans `develop`, rien n'est déployé : ces étapes attendent
l'accord de l'utilisateur.

Références : `Yaxaanaal_V8/reference/index.html` (espace client et supervision) et `console.html` (console de l'éditeur),
`PROMPT_CLAUDE_CODE-2.md`. Écrire un écran : [GUIDE.md](GUIDE.md). Fonctions serveur ajoutées : [CONTRATS.md](CONTRATS.md).
Console de l'éditeur : [CONSOLE_SAAS.md](CONSOLE_SAAS.md).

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
| 8 | Suppression de l'ancien code | **En attente** : voir ci-dessous |

### Ancien code encore dans le dépôt
Plus rien ne le sert ni ne l'importe, sauf ses propres essais de comparaison. Sa suppression a été arrêtée par un contrôle de
sécurité de l'outil de travail et demande une action de l'utilisateur :

- `frontend/pages/` (anciennes pages) ;
- `frontend/src/admin/`, `frontend/src/supervision/`, et `frontend/src/commun/` sauf `outils.js` et `live.js` ;
- les essais qui comparaient l'ancien et le nouveau, dans `frontend/tests/` : `admin`, `admin-releve`, `admin-scenarios`,
  `arret-lieu`, `code-commande`, `comparaison`, `credit-ecran`, `filtres`, `historique`, `objectif`, `onglets-pages`,
  `pointage-sup`, `rapports-onglets`, `supervision`, `supervision-donnees`, `woyofal-ecran`, `refonte-v8` (`.mjs`), et
  `admin-donnees.json`.

Tant qu'ils sont là, `npm test` (front) échoue sur ces anciens essais, qui cherchent des écrans qui ne sont plus construits.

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
- Supervision : lecture seule, sauf relais, sorties de centrale et porte maintenue avec une session. Ni nom de personne, ni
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

Passés le 23 décembre 2026 : suite complète du serveur (56 fichiers d'essai d'API, unitaires et syntaxe), essais d'écran (13 fichiers,
240 routes sur 240), kit du compteur 5 sur 5. Une copie du dépôt **sans les anciens fichiers** se construit (espace client, supervision,
console) et passe les essais d'écran et les essais unitaires : les retirer ne casse rien de ce qui est essayé.

Captures : `captures/final/` (banc avec équipements simulés ; trois interfaces et supervision). Les 177 écrans capturés à 1440, 768 et
375 px ne montrent aucun débordement. `captures/lot3/` montre un état antérieur.

## Retour arrière
La branche `main` et le tag `v1.0.0-avant-refonte` contiennent la version précédente complète. Sur la branche de travail, chaque
lot est une fusion qui peut être annulée par `git revert -m 1`. Le serveur garde ses routes et ses réponses (hors les textes
cités plus haut) et les données gardent leur format : revenir en arrière ne demande aucune migration.

## Non vérifié
- Vrai matériel (modules, compteur, caméras, centrale, terminaux), vrai téléphone, Safari et Firefox, lecteur d'écran.
- Envois réels par Telegram et par e-mail, HTTPS derrière un vrai relais, serveur en ligne, Linux.
- Capture d'un visage ou d'une empreinte menée à son terme sur un terminal.

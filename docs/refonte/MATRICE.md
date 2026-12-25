# Refonte V8 : matrice des fonctions

« Conservée » : même fonction, mêmes routes, présentée avec la maquette. « Adaptée » : la fonction a changé de place, de forme ou de
portée. « En attente » : pas faite, ou faite en partie. Le détail page par page est au § 10 de [GUIDE.md](GUIDE.md).

## Fonctions conservées

| Domaine | Fonctions |
|---|---|
| Domotique | Équipements (commande, minuterie, arrêt quotidien, planning, copie des arrêts dans le module, code de commande, retrait), ajout par le réseau, par boîtier ou par Internet, nouvelle adresse, capteurs Bluetooth, horaires du site, jours fériés, périodes particulières |
| Énergie | Compteur général, consommations par période, coupures et tension, redémarrage échelonné, délestage (simulation par défaut, confirmation avant le mode actif), abonnement Senelec, grille tarifaire, Woyofal, objectif, économies, factures Senelec, anomalies, groupe électrogène |
| Sécurité | Vidéo en direct, mur de caméras, recherche et ajout groupé, réglages d'image, contrôle d'orientation, reconnaissance, alarme (partitions, zones, sorties, intrusions en images), contrôle d'accès (terminaux, personnes, photo, empreintes, passages), pointage |
| Automatisations et alertes | Scénarios, À traiter (prise en charge, sommeil), destinataires Telegram et e-mail, escalade, rapports PDF, Excel et CSV, rapports programmés |
| Administration | Sites de la passerelle, console centrale, comptes et rôles, sites permis, accès depuis Internet, double authentification, accès support, HTTPS, boîtiers, sauvegarde et restauration, état de la plateforme |
| Pages seules | Connexion et premier compte, certificat, mural, mur de caméras, photo par téléphone, page hors ligne, outil de raccordement |

## Fonctions adaptées

| Avant | Maintenant |
|---|---|
| Menu en colonne d'icônes et vocabulaire « back-office » | Dix menus de la maquette, trois interfaces (Connect Home, Nexus, Control Center), « espace client » |
| Thème clair ou sombre, menu replié | Choix de l'interface |
| Paramètres du site | Réparti entre Sites et bâtiments, Horaires et plannings, Senelec et Woyofal, Passerelles et intégrations, Système et sauvegardes |
| Envoi des alertes | Alertes › Destinataires |
| Pointage et recharges Woyofal sur la supervision | Pages Contrôle d'accès et Énergie de la supervision |
| Export du journal d'accès | Page Rapports |
| Marques des modules jamais affichées | Affichées pour une session de l'espace client, comme la maquette ; jamais sur la supervision sans session, ni dans les messages et les exports |

## Fonctions ajoutées pour la maquette
Scènes rapides, scénario à une heure, interventions, diagnostic à la demande, événements lus, graphique de consommation, compteur
monophasé, production solaire, intensité et volets, ville et type du site, interface par défaut, relevé d'usage, console de l'éditeur
(application à part). Contrats : [CONTRATS.md](CONTRATS.md) et [CONSOLE_SAAS.md](CONSOLE_SAAS.md).

Depuis, à la demande de l'utilisateur (25 déc. 2026) : jumeaux numériques et protection d'un équipement contre les arrêts ([JUMEAUX.md](JUMEAUX.md)).

## En attente ou partiel

| Sujet | État |
|---|---|
| Production solaire (« projet » dans la maquette) | Un compteur de production par site ; aucune batterie |
| Interventions (« projet » dans la maquette) | Liste avec titre, date, état, équipement et note ; pas d'affectation à un technicien ni de rappel |
| Console de l'éditeur | Pas de paiement en ligne, de facture en PDF, d'avoir, de renouvellement automatique, ni de mot de passe oublié par e-mail |
| Plusieurs clients sur une même passerelle | Non fait : une passerelle par client. La console de l'éditeur tient les clients, abonnements, factures et un journal d'audit à part, sans accès aux données des passerelles |
| Capture d'un visage ou d'une empreinte | Menée à son terme sur aucun terminal réel |
| Contraste | Huit combinaisons de la maquette sous 4,5:1 (Connect Home et Control Center), gardées telles quelles |
| Fusion dans `main`, déploiement | En attente de l'accord de l'utilisateur (la fusion dans `develop` est faite) |

## Contrats
La référence `backend/tests/contrat/reference.json` n'a pas été régénérée. L'essai `contrat.mjs` accepte les seuls champs ajoutés
exprès : `ui`, `sites[].city|kind|kindLabel`, `options.kinds.time`, et sur les équipements `control`, `level`, `cover`, `guarded` ;
`interieurs` sur les comptes et dans l'accès depuis Internet. Les textes de
certains messages ont changé (« espace client », noms des menus).

## Validations matérielles restantes
Aucune n'a été faite pendant la refonte : tout a été essayé sur des simulateurs. Fiche à dérouler :
[verification-materiel.md](../verification-materiel.md).

- Modules et relais, compteur triphasé et monophasé, délestage en mode actif, variateur et volet, capteurs.
- Caméras, centrale d'alarme, terminaux d'accès.
- Vrai téléphone, Safari, Firefox, lecteur d'écran.
- Envois réels Telegram et e-mail, HTTPS derrière un relais, serveur en ligne, boîtier de site.

# Yaxaanaal · Référence de refonte V8

## Prise en main

1. Décompresse le dossier à côté du dépôt Yaxaanaal sur ton Mac. Ouvre reference/index.html avec le navigateur. Conserve logo.png dans le même dossier.
2. Bascule entre Connect Home, Nexus et Control Center. Clique sur le profil en haut à droite pour essayer les quatre niveaux d’affichage. Ouvre « Voir les API » sur chaque page pour examiner les routes associées.
3. Dans Énergie, teste le compteur, la saisie des kWh de facture et la gestion des anomalies. Dans Rapports, vérifie les téléchargements. Les données sont locales et fictives. L’espace client simule une session et ne collecte aucun mot de passe.
4. Ouvre reference/console.html séparément pour étudier le futur espace SaaS. Le projet actuel associe une passerelle à un client. Un site est une subdivision de ce périmètre. La console commerciale ne fournit aucune isolation réelle.
5. Lance Claude Code dans le clone de https://github.com/amwade/refonteYaxaanaal ou dans son dossier parent si le clone reste à créer. Le projet historique sert uniquement de source en lecture. Donne-lui le chemin du dossier extrait et le contenu de PROMPT_CLAUDE_CODE.md. Conserve le dépôt d’origine comme source de vérité.

## Périmètre et écarts

Ecrans_API_Vue.csv rapproche 33 destinations du studio des points d’entrée Vue et des principales méthodes HTTP. Le profil minimal indique la visibilité de la page dans la démo. Les droits de chaque action restent à lire dans les contrôleurs. Par exemple, /api/sites est accessible en session, /api/local-sites en lecture demande manage et la création de site demande admin. Pour l’ouverture ponctuelle, le contrôleur acces.js autorise operate, malgré l’indication plus restrictive de l’inventaire. Le paramétrage du site dans le studio couvre le tarif manuel et l’objectif.

Contrats_HTTP.csv restitue les 168 lectures et 86 refus de backend/tests/contrat/reference.json. Cette référence historique sert au test de non-régression. Le test contrat.mjs accepte certains champs ajoutés. Il ne s’agit pas d’une définition complète de toutes les routes. Consulter les contrôleurs pour les corps, filtres et droits actuels.

Le compteur existant utilise trois phases a, b et c dans backend/modules/energie/service/compteurs.js. Le monophasé est une cible d’interface. Le simulateur illustre aussi des marques et commandes dont les adaptateurs ne sont pas tous disponibles. Le rapprochement visuel compare les kWh, tandis que la version opérationnelle doit conserver les calculs détaillés de CarteFacturesSenelec.vue. Solaire et suivi général des interventions restent à spécifier. Les rapports de démonstration illustrent les formats et ne reproduisent pas les fichiers réglementaires ou métier de la passerelle.

## Vérifications du 22 décembre 2026

- Node 24.24.0, archive fournie, sans changement du code serveur. L’environnement empêchait la lecture des interfaces réseau. Les premiers essais ont échoué. La reprise avec une interface locale 127.0.0.1 simulée uniquement pour le banc a permis l’exécution des 32 fichiers unitaires et des cinq suites API ciblées.
- Contrat conforme sur les 168 lectures et 86 refus. Compteurs 40 contrôles, factures 20, anomalies 23, délestage 26, tous réussis. Le délestage actif a été exécuté uniquement sur un relais simulé.
- Maquette vérifiée par génération HTML sous Node avec DOM simplifié sur 264 combinaisons de thème, profil et page. Cinq PDF reconnus par pdfinfo et six classeurs XLSX contrôlés par lecture des archives et des fichiers XML. Les vérifications ne couvrent pas le rendu graphique ou tous les clics.
- Adaptateur compteur testé sur cinq cas. Le composant Vue proposé reste à intégrer et à compiler dans le dépôt. Aucune connexion du prototype au serveur réel. Aucun essai sur appareil physique, ni déploiement sur une passerelle. La revue visuelle sur ordinateur et téléphone reste à effectuer.

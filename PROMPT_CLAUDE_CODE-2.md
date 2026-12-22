# Mission de refonte de Yaxaanaal

Tu travailles exclusivement dans le dépôt GitHub amwade/refonteYaxaanaal pour toutes les modifications de la refonte. Implémente la refonte Vue 3 sur une branche dédiée, en conservant les modifications locales et le monolithe modulaire actuel. Le dossier Yaxaanaal_V8 contient les spécifications. Lis le CLAUDE.md du dépôt, les contrôleurs et les tests avant de modifier le code. Exécute les travaux par lots jusqu'aux tests et au bilan. N'en reste pas à un plan. Ne touche jamais aux installations, aux données ou aux appareils de production.

## Dépôt GitHub de destination

Dépôt cible unique — https://github.com/amwade/refonteYaxaanaal

- Avant toute écriture, vérifie le répertoire de travail, la racine Git, l’état des fichiers et les URL de lecture et d’envoi du dépôt distant origin. Accepte HTTPS ou SSH uniquement pour amwade/refonteYaxaanaal. Applique cette consigne à tous les agents.
- Si tu es dans le projet historique, utilise-le uniquement en lecture. Ne change ni ses fichiers, ni ses branches, ni ses remotes. Clone le dépôt cible dans un dossier distinct avec la commande suivante si aucune copie locale correcte n’existe.

```bash
git clone https://github.com/amwade/refonteYaxaanaal.git
cd refonteYaxaanaal
```

- Si le dépôt cible contient déjà du code, pars de sa branche par défaut. Crée ou reprends la branche refonte/frontend-v8 et conserve les travaux présents. Compare avec le projet historique pour intégrer les éléments manquants sans écraser les évolutions.
- Si le dépôt est vide, initialise refonte/frontend-v8 dans le clone cible à partir des sources complètes du projet actuel. Conserve le monolithe, ses deux parties, les tests et les fichiers de configuration d’exemple. Exclus les métadonnées Git d’origine, secrets, certificats privés, données clients, sauvegardes, dépendances et fichiers générés. Le kit V8 sert de référence visuelle et technique.
- Si la cible est inaccessible ou si le code initial manque, signale précisément le blocage. Ne bascule jamais les écritures vers le dépôt historique.
- Avant toute publication autorisée, vérifie à nouveau l’URL d’envoi. Utilise uniquement origin et refonte/frontend-v8 sur amwade/refonteYaxaanaal. Aucun envoi forcé ni fusion directe sur la branche principale. Indique dans le bilan le dépôt, la branche, le dernier commit et le statut de publication.

## Équipe

Coordonne les profils disponibles dans .claude/agents. Confie à l’architecte les interfaces et la migration, au chef de produit la couverture métier, au designer la comparaison visuelle, au développeur frontend les composants, au développeur backend la vérification des contrats, au spécialiste matériel les capacités des modèles, à l’ingénieur sécurité les droits et la confidentialité, aux testeurs les essais de contrat et d’interface, au DevOps la compilation et le retour arrière, au relecteur la vérification finale. Attribue un seul responsable d’écriture à chaque fichier partagé. Si l’exécution en équipe est indisponible, réalise ces revues successivement et indique-le.

## Sources et arbitrages

1. Ouvre reference/index.html et reference/console.html localement. Utilise les trois thèmes comme références visuelles précises. Extrais les couleurs CSS, marges, rayons, typographies, états, icônes et grilles. Conserve le logo uniquement en haut, sans répétition en bas. Cache Administration dans Connect Home. Préserve l’accès du client autorisé aux paramètres de son site. Respecte Nexus et Control Center. Sur mobile, assure la navigation au clavier et au toucher.
2. Lis Ecrans_API_Vue.csv et Contrats_HTTP.csv. Ces fichiers orientent la recherche. Les contrôleurs, gardes d’accès et tests du dépôt courant font foi. Vérifie chaque méthode, champ, filtre et code de réponse. Compare les changements intervenus depuis le 22 décembre 2026. Consigne chaque écart. Ne régénère pas la référence des contrats pour faire passer les tests.
3. Conserve tous les parcours existants, y compris ceux absents de la maquette. La présentation vient du studio et la logique métier du projet. Retire du produit le sélecteur de rôles, la barre du studio, les indications d’API, les données factices et les calculs simulés. Ne reprends ni innerHTML ni le stockage des données de démo dans Vue. Aucun secret, code d’équipement ou jeton en stockage navigateur.

## Ordre de réalisation

- Établis une base de comparaison avec les tests actuels et des captures sur simulateurs. Cartographie les composants de frontend/src, en particulier admin/coquille/liens.js, admin/etat.js, commun/session.js et les entrées Vite. Garde les anciennes pages pour comparaison. Introduis une activation réversible de la nouvelle interface.
- Conserve Node, la même origine HTTP, les stockages fichiers ou PostgreSQL et MinIO, les modes local, hosted, console centrale et boîtier. Garde les routes /, /admin/, /connexion, /mural, /mur-cameras, /photo et /certificat. Préserve les mises à jour signées et les sauvegardes.
- Réutilise commun/api.js pour la supervision réduite en lecture seule et admin/api.js pour les actions authentifiées. Préserve première mise en service, TOTP, récupération et expiration. Fonde les droits sur auth/me, les capacités, l’affectation par site, le compte support, les règles Internet et le mode hébergé. Un profil et un thème sont indépendants. En cas de 401, reprends le flux de connexion existant. Affiche les refus 403, conflits 409 et verrouillages 423. Aucune relance automatique de commande physique.
- Livre la coque et le tableau de bord puis les sites, bâtiments, pièces, relais, découverte et raccordement, capteurs et horaires. Reprends les plannings copiés et les exceptions du calendrier sénégalais. Pour un relais, envoie un état booléen explicite, attends la confirmation, puis relis. Traite le code requis sans le mémoriser. Conditionne les commandes à la capacité réelle du matériel.
- Réutilise les composants d’énergie, Woyofal, tarifs, objectifs, coupures, redémarrages, groupe, anomalies, rapprochement Senelec et délestage. Garde sim par défaut et exige une confirmation avant tout passage en mode actif. Utilise integration/compteur.mjs et CompteurStudio.vue comme exemples. Branche la carte au compteur du site autorisé. Une mesure absente reste indisponible. N’additionne pas les relais au compteur général. Ne déduis pas le type de compteur d’une phase manquante. Prépare l’affichage monophasé derrière une capacité explicite. Documente l’extension matérielle et le contrat nécessaires avant son activation.
- Conserve le sondage actuel, sans requêtes simultanées identiques, avec annulation au démontage. Ignore les réponses retardées d’un ancien site ou compte. Maintiens les flux vidéo go2rtc et les replis existants. Garde l’interdiction de réessayer des identifiants caméra refusés. Reprends les alarmes, zones, intrusions, accès, personnes, pointage et scénarios. Préserve le chiffrement et la minimisation des données.
- Réutilise les rapports du serveur et leurs paramètres. Pour le pointage utilise POST /api/access/attendance/export.xlsx avec ym. Pour les accès utilise les POST avec days. Les rapports mensuels du compteur utilisent son identifiant et month. Pour le courant et les économies conserve month et site. Contrôle les erreurs avant de télécharger. Préserve les tâches programmées et les destinataires.
- Isole les projets solaire, interventions, facturation SaaS et multi-tenant de la livraison opérationnelle. Aucun administrateur client ne devient super-admin. Prépare une proposition séparée d’isolation des clients, journal d’audit, abonnements et facturation. Ne crée pas de données commerciales fictives en production.

## Validation et livraison

Exécute node tests/lancer.mjs unite api depuis backend sur banc isolé, npm test puis npm run build depuis frontend avec les dépendances verrouillées, et node --test integration/compteur.test.mjs depuis le kit. Ne change pas les ports de production. Compare chaque écran avec la référence aux largeurs 375, 768 et 1440 px. Vérifie les trois thèmes, clair et sombre, droits par site, session expirée, mode hors ligne, erreur, chargement, liste vide, longs libellés et changement rapide de site. Vérifie PDF, XLSX et CSV par ouverture. Teste sans matériel réel les confirmations sensibles et les restrictions d’accès. N’expose aucune donnée réelle dans les captures.

Pour chaque lot, livre le code, les tests, une capture de comparaison, les différences justifiées et les étapes de retour arrière. Termine par la matrice des fonctions conservées, adaptées ou en attente, les résultats réels des commandes et les validations matérielles restantes. Ne déploie pas sur un site client.

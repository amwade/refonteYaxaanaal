# Yaxaanaal — Remplacement des pages de connexion par Horizon

Travaille dans la copie locale de la refonte Yaxaanaal. Implémente effectivement la modification, exécute les tests et rends compte des résultats. Ce dossier donne la référence visuelle définitive pour les deux pages de connexion. Cette instruction est prioritaire sur les anciennes propositions de design concernant ces écrans.

## Périmètre

Vérifie la racine Git, la branche courante, les modifications locales et les URL de lecture et d’envoi d’origin. Le seul dépôt de travail autorisé est amwade/refonteYaxaanaal sur GitHub. Préserve les changements locaux et l’historique. Travaille sur la branche de refonte en cours ou sur une branche dédiée issue de celle-ci. Ne modifie jamais le dépôt historique. Aucun push forcé, fusion sur main ni déploiement en production.

Lis CLAUDE.md et examine la version courante du projet. Localise les véritables points d’entrée de connexion du client et du Super Admin SaaS, leur routage, leurs composants Vue 3, leurs styles et leurs tests. Vérifie notamment frontend/src/connexion, frontend/connexion.html, les entrées Vite et les contrôleurs de session. Les chemins réels du dépôt font foi. Identifie les éventuels composants partagés avant de les modifier.

Remplace la présentation des deux connexions existantes. Conserve le monolithe modulaire Vue 3 et Node.js, les URL existantes, les signets, les destinations après connexion et tous les écrans métier. Ne refais ni les tableaux de bord, ni les pages d’accueil, ni la supervision, ni la console de facturation. N'ajoute pas quatre routes de production. Il s’agit de deux écrans avec deux thèmes chacun.

## Références obligatoires

Ouvre les quatre fichiers dans un navigateur. Chaque fichier affiche directement le profil et le thème indiqués.

| Page à remplacer | Référence claire | Référence sombre | Illustration |
|---|---|---|---|
| Connexion client | maquettes/client-clair.html | maquettes/client-sombre.html | maquettes/villa.svg |
| Connexion Super Admin SaaS | maquettes/super-admin-clair.html | maquettes/super-admin-sombre.html | maquettes/reseau.svg |

Utilise maquettes/horizon.css pour reproduire précisément les couleurs, dégradés, tailles, marges, arrondis, champs, icônes, boutons et points de rupture. Le texte et les fiches d’information se trouvent dans maquettes/horizon.js. Reprends le logo maquettes/logo.png une seule fois en haut du panneau illustré. Réutilise les ressources locales sans dépendance externe. Conserve les proportions des illustrations, le contraste du texte et l’alignement du formulaire.

- Client — palette turquoise et bleu, villa, titre « Tous vos espaces, à portée de main. », fiches Domotique, Énergie et Sécurité. Le formulaire « Bienvenue » propose l’identifiant, le mot de passe, sa visibilité, le lien de récupération et « Se connecter ».
- Super Admin — palette indigo, serveurs interconnectés, titre « Votre plateforme, une seule console. », fiches Supervision, Facturation et Accès sécurisé. Le formulaire « Console de gestion » est réservé aux administrateurs SaaS. Conserve la vérification du second facteur et les voies de secours réelles.
- Sur ordinateur, place le panneau illustré à gauche et le formulaire à droite. Sur téléphone, réduis l’illustration en bandeau supérieur et place le formulaire dessous. Évite les débordements, y compris avec le clavier virtuel.
- Conserve les fiches d’information cliquables. Adapte les textes au produit réellement disponible. Affiche uniquement des explications générales avant connexion. Aucune information sur des clients, sites, revenus, équipements ou alertes réels.

## Intégration Vue et thèmes

Crée ou adapte un composant de mise en page Horizon partagé avec des contenus propres à chaque profil. Utilise des styles encapsulés pour éviter toute régression sur les autres écrans. Intègre les icônes et les textes dans des composants Vue. Ne copie pas les manipulations de DOM ou le HTML dynamique des maquettes.

Retire le bandeau de comparaison, la mention « Maquettes », les indications de démo et les contrôles de choix du modèle. Conserve un sélecteur Clair / Sombre avec soleil et lune, accessible en haut à droite sans recouvrir le formulaire. Aucun sélecteur de rôle ni lien client vers l’accès Super Admin.

Réutilise le gestionnaire de thème existant et respecte toute préférence explicite déjà enregistrée. À défaut, commence en clair pour le client et en sombre pour le Super Admin. Si aucun mécanisme n’existe, conserve uniquement la préférence visuelle, séparément pour chaque espace. Applique-la dès le premier affichage. Une bascule de thème ne doit ni recharger la page, ni vider les champs, ni annuler le second facteur ou la récupération. N’enregistre aucun secret pour réaliser cette bascule.

## Authentification réelle et sécurité

Le fichier maquettes/demo.js est réservé à la prévisualisation hors ligne. Ne l’importe jamais dans l’application. Retire les valeurs fictives, les attributs de lecture seule de démonstration, les codes prédéfinis et les transitions simulées. Les champs réels doivent être éditables et compatibles avec les gestionnaires de mots de passe. Préserve le format d’identifiant accepté par le serveur, y compris les noms d’utilisateur.

Conserve les services, cookies, contrôles d’origine, limites d’essais, autorisations et contrats API du projet. Vérifie les parcours existants autour de /api/auth/me, /api/auth/login, /api/auth/login2, /api/auth/forgot et /api/auth/reset avant de les réutiliser. Conserve première mise en service, TOTP, codes de secours, enrôlement obligatoire, expiration de session, retour à la supervision et récupération complète du mot de passe. Maintiens la cohérence Horizon à chaque étape. Préviens les doubles soumissions, gère les erreurs réseau et les refus avec des messages accessibles, sans révéler si un compte existe.

L’autorisation Super Admin doit être validée côté serveur. Un administrateur client n’est jamais un Super Admin SaaS. Ne déduis aucun droit d’une URL, d’un thème ou d’une variable locale. Si le dépôt utilise une page partagée, sélectionne la présentation par le contexte d’entrée prévu par l’application. Si l’authentification SaaS est absente, réalise la vue et ses tests isolés, laisse l’accès privilégié fermé et documente précisément le contrat manquant. Ne crée aucun contournement ni faux succès. Termine l’intégration client indépendamment.

## Recette et livraison

1. Compare les vues de référence et l’application dans les deux thèmes à 375, 768, 1024 et 1440 px. Vérifie le contraste, les espacements, la lisibilité, la navigation clavier, le focus, les boutons de visibilité et les fenêtres d’information. Vérifie aussi la fermeture avec Échap et le retour du focus.
2. Teste la bascule du thème, sa persistance au rechargement, la connexion valide et refusée, le mot de passe oublié, le second facteur, la déconnexion, les restrictions de rôle et les redirections internes. Utilise uniquement les comptes et simulateurs de test autorisés.
3. Exécute les tests et la compilation du dépôt selon ses scripts actuels. Vérifie que les ressources se chargent dans la version compilée et que les fichiers de démonstration ne sont pas livrés. Contrôle le diff final.
4. Fournis la liste des fichiers modifiés, les routes concernées, quatre captures de référence du résultat avec données fictives, les tests réellement exécutés, les écarts éventuels et la procédure de retour arrière. Signale clairement tout parcours impossible à vérifier. Ne t’arrête pas à une proposition de plan.

# Refonte de l'interface : suivi d'avancement

Dépôt : github.com/amwade/refonteYaxaanaal. Branches : `main` (version avant refonte, tag `v1.0.0-avant-refonte`), `develop`, `refonte/frontend-v8` (travaux). Pas de fusion dans `main` sans validation.
Références : `Yaxaanaal_V8/` (maquettes `reference/index.html` et `console.html`, `Ecrans_API_Vue.csv`, `Contrats_HTTP.csv`), `PROMPT_CLAUDE_CODE-2.md`, `BACKEND_INVENTORY.md`.

## Arbitrages à connaître
- **Conflit de charte.** `CLAUDE.md` fixe la charte « C+ sobre » (accent #2BC4E0, échelle de texte 12 à 32 px). Les maquettes V8 définissent trois habillages (Connect Home, Nexus, Control Center). Pour la refonte, les maquettes l'emportent ; la charte C+ reste l'habillage actuel tant que la refonte n'est pas activée. À mettre à jour dans `CLAUDE.md` à la validation.
- **Activation réversible.** `?v8=1` (garde le choix sur le poste), `?v8=0` revient à l'ancienne interface. Sans activation, aucun changement visible (les essais de comparaison restent à 0 différence).
- **Hors périmètre opérationnel** : solaire, interventions, facturation SaaS et multi-tenant (marqués « projet » dans le menu, sans service).

## Lots
| Lot | Contenu | État |
|---|---|---|
| 0 | Dépôt, tag, branches, base de comparaison (`npm test` du front : 0 différence) | Fait. `develop` et `refonte/frontend-v8` publiées sur `origin` le 22 déc. 2026 (accord de l'utilisateur) |
| 1 | Coque V8 : trois interfaces, menu latéral ou barre horizontale, barre du haut, sous-menus « Module / Section », profil, téléphone | Fait, vu en capture sur le banc |
| 2 | Tableau de bord au format de la maquette (bandeau Connect Home, cartes KPI, compteur, état des sites) | Fait, vu en capture sur le banc |
| 3 | Sites, pièces, équipements, capteurs, horaires | Codé, vu en capture sur le banc ; en attente de la relecture de l'utilisateur et de la suite d'API |
| 4 | Énergie (compteur, Woyofal, délestage, groupe, anomalies, factures) | À faire |
| 5 | Sécurité (vidéo, alarme, accès, pointage), scénarios, alertes | À faire |
| 6 | Rapports, administration, système | À faire |
| 7 | Proposition séparée : console Super Admin SaaS (`reference/console.html`) | À faire |

## Lot 1 : coque V8
Correction de l'utilisateur pendant le lot : « respecter exactement le design et l'organisation des menus ». La première version (couleurs et sous-menus en retrait dans le menu actuel) a été remplacée par une coque propre, construite d'après la feuille de style et le code de `reference/index.html`.

- `frontend/src/commun/habillage.js` : activation (`?v8=1`, `?v8=0`) et interface choisie (`localStorage` `yax.v8`, `yax.ui` ; aucun secret).
- `frontend/src/admin/v8/nav.js` : les 10 menus et leurs sous-menus, mêmes libellés et même ordre que la maquette, rattachés aux pages et onglets existants ; réservations des pages identiques à la coque actuelle ; Solaire et Interventions marqués « projet » (aucun service).
- `frontend/src/admin/v8/CoqueV8.vue` : menu latéral « Supervision » (Nexus 224 px, Control Center 248 px foncé), carte de la passerelle en bas ; Connect Home sans menu latéral, barre horizontale, Administration retirée du menu (paramètres du site dans le menu du profil pour un gestionnaire) ; barre du haut : site (liste si plusieurs sites), état, cloche avec le nombre d'alertes, profil ; bandeau « Module / Section » ; titre de la section.
- `frontend/src/admin/v8/ProfilV8.vue` : compte, choix de l'interface, paramètres du site (Connect Home), supervision, déconnexion. Remplace le sélecteur de profils du studio (retiré).
- `frontend/src/admin/v8/CoqueActuelle.vue` : coque actuelle inchangée, utilisée quand la refonte n'est pas activée.
- `frontend/src/admin/refonte-v8.css` : valeurs de la maquette (variables, 1100 px et 760 px). Logo seulement en haut.
- Essais : `frontend/tests/refonte-v8.mjs` (14), suite `npm test` du front.

### Écarts à la maquette, justifiés
- Contrastes AA : gris secondaires de Connect Home (#5a7279) et Control Center (#5f7289) assombris ; ceux de la maquette font 4,3 à 4,5:1.
- Petites capitales « SUPERVISION » et bouton principal #16a6a0 repris de la maquette alors que `CLAUDE.md` les proscrit (charte C+) : la maquette l'emporte pour la refonte, à confirmer.
- Le contenu des pages reste celui des écrans actuels (cartes, tableaux) ; seuls les rayons, bordures, titres et boutons suivent la maquette. Les pages Rapports, Paramètres, Envoi des alertes, Sauvegarde gardent leurs onglets internes (certains onglets n'ont pas de sous-menu dans la maquette, par exemple le journal du contrôle d'accès). Les onglets de Domotique et énergie sont masqués : repris par les sous-menus.
- Plusieurs sous-menus mènent au même écran tant que les lots 3 à 6 ne sont pas faits (Capteurs, Compteur principal, Délestage → Équipements ; Historique et Alertes et événements → Tableau de bord).
- La barre du haut ne montre pas de ville sous le nom du site : seule l'adresse saisie est affichée (aucune donnée inventée).
- La supervision (`/`), le mural, la connexion et le mur de caméras ne sont pas encore touchés.

### Retour arrière
`?v8=0` sur le poste ; dans le code, l'import de `refonte-v8.css` et le choix de coque dans `Admin.vue`.

### Non vérifié
Navigateur réel (captures Chromium sans interface seulement), thème « clair/sombre » de l'ancienne interface face aux trois interfaces (l'interface choisie l'emporte), clavier dans le menu du profil, compte opérateur et compte limité par site avec la nouvelle coque, console centrale.

## Lot 2 : tableau de bord
- `frontend/src/admin/v8/TableauBordV8.vue` : en tête de la vue d'ensemble quand la refonte est active (`#ov-stats` de l'ancienne vue masqué, le reste de `PageApercu` reste dessous : bande de crédit, cartes Woyofal, journal).
  - Connect Home : bandeau « Bienvenue chez vous », mesure = température du premier capteur de climat, sinon puissance ; cartes « Mes espaces » (pièces des équipements) ; trois équipements avec interrupteur.
  - Nexus et Control Center : titre et bouton d'ajout (administrateur, fenêtre d'ajout existante) ; quatre chiffres (puissance, équipements en ligne, éclairages actifs, sécurité d'après les centrales) ; compteur général ; consommation Jour, Semaine, Mois ; Scénarios (Nexus) ou État des sites (Control Center) ; six équipements (cartes ou tableau) ; trois derniers événements.
- `frontend/src/admin/v8/donnees.js` : calculs d'affichage seulement (site, puissance, état, tri, barres de l'historique). Aucune donnée fabriquée.
- Sources : `/api/devices`, `/api/meters`, `/api/energy/history?period=1d|7d|month`, `/api/scenarios` (gestionnaire), `/api/alarms`, journal déjà chargé. Aucune route ajoutée, aucun changement du serveur.
- Interrupteurs : `Interrupteur.vue` et `basculer()` existants (booléen explicite, code demandé par la fenêtre `#m-relay`, relecture après la commande).
- Captures du banc dans `docs/refonte/captures/lot2/` (1440, 768 et 375 px, trois interfaces) ; maquette : `Yaxaanaal_V8/reference/index.html`.

### Écarts à la maquette, justifiés
- Pas de bouton « Activer le mode éco » : la fonction n'existe pas.
- Pas d'écart « −12 % vs période précédente » sous la courbe quand une mesure manque : l'écart n'est donné que si chaque équipement a ses mesures des deux côtés (règle de l'historique existant). Axe en kWh au lieu de pourcentages.
- Courbe tirée des équipements suivis (« Équipements suivis »), pas du compteur général : l'historique par heure du compteur n'est pas dans cette route.
- Type du compteur : « Triphasé » ou « Monophasé » seulement si le nombre de phases mesurées le dit, sinon « Type non mesuré » ; une mesure absente s'affiche « Indisponible ». Ni marque ni protocole (pas de « Shelly · MQTT »).
- Les tuiles de scénarios ouvrent Automatisations au lieu de lancer le scénario (lancer reste dans la page, avec son retour).
- Sécurité : « Aucune centrale » quand le site n'en a pas, au lieu d'un état inventé.
- Sous 480 px : la mesure du bandeau passe sous le texte et l'icône des chiffres de Connect Home au-dessus (sinon « 30 000 W » se coupe) ; sous 680 px la barre du haut passe sur deux lignes (règle de la maquette).

### Retour arrière
`?v8=0` sur le poste ; dans le code, retirer `<TableauBordV8>` de `Admin.vue` et la section « Tableau de bord (lot 2) » de `refonte-v8.css`.

### Essais
`npm test` du front : 0 différence (refonte inactive) ; `npm run build` ; `node --test integration/compteur.test.mjs` du kit : 5/5. `node tests/lancer.mjs unite api` : tout passe sauf `tests/api/intrusions.mjs`, arrêté par le délai de 5 min du lanceur alors que ses 25 contrôles étaient bons (ses simulateurs gardaient le processus en vie et restaient orphelins). Corrigé dans l'essai (simulateurs arrêtés avant `fin()`), relancé seul : 25 OK en 18 s. Défaut antérieur à la refonte, sans lien avec l'interface.

### Non vérifié
Navigateur réel, plusieurs sites (une seule ligne dans « État des sites » sur le banc), une centrale d'alarme sur le tableau de bord, un compte opérateur (pas de scénarios ni de bouton d'ajout, attendu d'après le code), données longues (noms de pièces et d'équipements très longs).

## Lot 3 : sites, pièces, équipements, capteurs, horaires
Cinq sections ont maintenant leur écran au format de la maquette quand la refonte est active (`ECRANS_V8` de `nav.js`). L'ancienne page de la même adresse reste montée et se masque pour ces sections (CSS « Lot 3 » de `refonte-v8.css`). Elle reste visible pour les autres sections qui partagent sa page.

- `frontend/src/admin/v8/EcranEspaces.vue` (Sites et espaces › Espaces et pièces) : une carte par pièce, avec le nombre d'équipements et d'équipements en marche ; le bâtiment n'est rappelé que si le site en a plusieurs. État des sites dessous. Une pièce choisie ouvre Équipements filtré sur elle.
- `EcranSites.vue` (Sites et espaces › Sites et bâtiments) : état des sites de cette passerelle, tableau des bâtiments du site affiché (espaces, équipements, en marche, capteurs), puis le titre « Console centrale » suivi de la page Sites actuelle (console, autres passerelles, rattachement). « Paramétrer le site » pour un gestionnaire. Un compte limité à d'autres passerelles ne voit que la console.
- `EcranEquipements.vue` (Domotique › Équipements) : recherche (nom, bâtiment, pièce, type, modèle ; jamais l'adresse du module), espace, état (Tous, En ligne, Hors ligne, Actifs, Hors horaires) ; cartes en Connect Home et Nexus, tableau en Control Center ; « Compteur principal », « Ajouter un appareil » (administrateur, fenêtre d'ajout existante). Interrupteurs : `Interrupteur.vue` et `basculer()` existants (booléen explicite, code demandé par `#m-relay`, relecture).
- `EcranCapteurs.vue` (Domotique › Capteurs) : cartes ou tableau, état du capteur (En ligne, Aucune nouvelle, Pile faible, Module relais injoignable, première lecture en attente), mesures et heure de la dernière mesure ; « Ajouter un capteur » (administrateur).
- `EcranHoraires.vue` (Domotique › Horaires et plannings, gestionnaire) : plannings des équipements du site (règle suivie, prochaine action, copie des arrêts dans le module, « Modifier ») ; résumé des horaires du site (semaine type, aujourd'hui, trois prochains jours fériés et périodes) ; « Modifier les horaires du site » ouvre l'onglet Horaires des Paramètres du site.
- Fenêtres : `FenFicheV8.vue` (`#m-v8dev`, `#m-v8sen` : « Détails » ouvre la carte complète du back-office actuel, avec Programmer l'arrêt, Planning, Modifier et Retirer ; la fenêtre se ferme si l'appareil est retiré), `FenNouveauPlanning.vue` (`#m-v8plan` : choix de l'équipement à relais, ceux sans planning d'abord, puis la fenêtre Planning existante).
- Briques communes : `EnteteV8`, `PiecesV8`, `PanneauSitesV8`, `CarteEquipementV8`, `TableEquipementsV8`, `fiches.js`, reprises par le tableau de bord du lot 2. `energie/CarteCapteur.vue` est extraite de `SectionCapteurs.vue` (même rendu, ancienne interface comprise) ; `planMode` et `planNext` sont séparés de `planText` (`energie/commun.js`, même texte).
- Navigation (`nav.js`) : section gardée pour l'onglet du navigateur (`sessionStorage` `yax.v8.sous`), car plusieurs sections partagent une page et le rechargement doit rouvrir la bonne ; filtres de l'écran Équipements ; `voirPiece`, `ouvrirOnglet`.
- **Connect Home sans Administration.** La maquette masque tout le module dans cette interface (`visible()` : page masquée, puis tableau de bord). Les paramètres du site restent ouverts à un gestionnaire ou un administrateur : menu du profil, « Paramétrer le site », « Modifier les horaires du site ». Ils s'affichent sous le titre « Paramètres du site », sans chemin ni sous-menus d'Administration. Comptes et Sauvegarde, demandés par l'adresse ou en passant à Connect Home, ramènent au tableau de bord avec le message « Connect Home n'a pas d'Administration : choisissez Nexus ou Control Center dans le menu du profil ». Le serveur garde ses contrôles : c'est un choix d'affichage, pas un droit.
- Corrections de la coque des lots 1 et 2, faites pendant ce lot d'après la feuille de style de la maquette :
  - Connect Home : barre du haut et barre de navigation alignées sur un contenu de 1230 px ; la barre de navigation tient sur une ligne qui défile.
  - Téléphone : menus et sous-menus sur une ligne qui défile (second bloc 760 px de la maquette).
  - Titres : 30 px, 26 px en Control Center, 24 px au téléphone. Boutons de l'en-tête : 48 % de la largeur sous 950 px, à la ligne sous 760 px quand il y en a deux.
  - Tableaux en retrait dans leur cadre ; cela corrige aussi le tableau de bord Control Center du lot 2.
  - Fenêtres blanches dans les trois interfaces (rayon 19 px, fond voilé et flou), centrées et non plein écran au téléphone.
  - Téléphone, défauts vus à la relecture du 22 déc. 2026 : « Aucune centrale » sortait de la carte Sécurité (lot 2) ; l'icône touchait « Puissance actuelle » en Control Center ; les listes de filtres étaient coupées (« Toute ») ; la section et le menu choisis restaient coupés ou hors de vue dans les barres qui défilent (`montrerChoix()` de `CoqueV8.vue` les ramène au milieu).
- Aucune route ajoutée, aucun changement du serveur : données déjà chargées par le back-office (équipements, capteurs, sites de la passerelle, calendrier du site).
- Captures du banc dans `docs/refonte/captures/lot3/` (21 images : 1440, 768 et 375 px, trois interfaces, fiches, fenêtre Nouveau planning, recherche sans résultat, Paramètres du site en Connect Home).

### Écarts à la maquette, justifiés
- Espaces : pas de colonne « Étage / niveau », donnée absente du projet. L'icône d'une pièce vient de son nom (porte par défaut) ; une pièce non renseignée est rangée sous « Sans bâtiment » ou « Sans pièce ».
- Équipements : filtre « Hors horaires » ajouté (règle centrale du projet). Ni marque ni protocole : ligne « type · lieu », colonne « Modèle » au lieu de « Marque / protocole », pied de carte « état · puissance · Détails ».
- Fiches : « Détails » montre la carte du back-office actuel plutôt que la fiche de la maquette, pour garder tous les outils (arrêt programmé, planning, code de commande, copie des arrêts, retrait). Tant qu'une fiche est ouverte, l'ancienne page reste montée dessous : des identifiants existent deux fois dans le DOM, sans effet constaté. « Modifier » ou « Planning » remplace la fiche (une fenêtre à la fois).
- Capteurs : textes d'état propres au projet (« Aucune nouvelle », « Module relais injoignable ») ; pas de protocole.
- Horaires et plannings : « Nouveau planning » ouvre un choix d'équipement puis la fenêtre Planning existante, et non un formulaire propre. Les colonnes suivent les plannings du projet. Le résumé « Horaires du site » est ajouté sous le tableau ; les horaires se modifient dans Paramètres du site, onglet Horaires.
- Sites et bâtiments : la page Sites actuelle suit l'écran sous le titre « Console centrale ».
- Sous 480 px : la recherche des équipements prend sa propre ligne et l'icône des chiffres de Control Center passe de 36 à 30 px ; la maquette coupe les listes et fait toucher l'icône et le libellé à cette largeur.
- Fenêtres existantes : largeurs et libellés des champs gardés ; seuls le fond, les couleurs, les rayons et les boutons suivent la maquette.
- Connect Home : Comptes et Sauvegarde ne s'ouvrent pas dans cette interface (maquette) ; un administrateur passe à Nexus ou Control Center depuis le menu du profil.

### Retour arrière
`?v8=0` sur le poste. Dans le code : retirer les écrans et les fenêtres V8 de `Admin.vue` et la section « Lot 3 » de `refonte-v8.css`, puis remettre `ECRANS_V8` à `['dashboard']` dans `nav.js`. `CarteCapteur.vue` et `planMode`/`planNext` peuvent rester : l'ancienne interface les utilise à l'identique.

### Essais
- Frontend (`npm test`) : 17 essais sur 17, 0 différence avec l'ancienne interface (refonte inactive) ; `refonte-v8.mjs` : 39 contrôles, dont 4 sur Connect Home sans Administration (l'un d'eux échoue si la correction est retirée). `npm run build` : passe.
- Kit : `node --test integration/compteur.test.mjs`, 5 sur 5.
- Backend, unitaires : 32 essais sur 32.
- Mise en page : 54 écrans du banc (tableau de bord et cinq sections, trois interfaces, 1440, 768 et 375 px) contrôlés par script : texte hors de sa carte ou de l'écran, icône sur un libellé, liste tronquée, choix coupé dans une barre. 0 défaut ; le script retrouve les défauts du téléphone quand les anciennes règles sont remises.
- **Backend, API : suite non terminée.** 15 essais sur 44 passés sans échec, puis arrêt avec la session pendant le 16e (`tests/api/delestage.mjs`). Aucun fichier du backend n'a changé depuis le lot 2. À relancer en entier avant le commit du lot.

### Non vérifié
Navigateur réel (captures Chromium sans interface seulement) et vrai téléphone ; plusieurs sites et plus de deux bâtiments ; compte opérateur, compte gestionnaire et compte limité par site avec ces écrans ; données longues (noms très longs, plus de quatre équipements) ; clavier dans les nouvelles fenêtres ; une vraie console centrale sous « Sites et bâtiments ».
L'adresse `/admin/?v8=1` ouverte sans session passe par la connexion et perd `?v8=1` : se connecter d'abord, puis ouvrir l'adresse. Le choix est ensuite gardé sur le poste.

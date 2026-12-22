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
| 3 | Sites, pièces, équipements, capteurs, horaires | À faire |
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

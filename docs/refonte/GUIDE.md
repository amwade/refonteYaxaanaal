# Refonte V8 : guide pour écrire un écran

La demande : **exactement le design de `Yaxaanaal_V8/reference/index.html`**, sans rien de l'ancienne interface, et sans perdre une seule
fonction. La maquette dit à quoi ressemble l'écran. La réécriture est faite et l'ancienne interface est retirée du dépôt
(`frontend/pages/`, `src/admin`, `src/supervision` et les composants de `src/commun`, dont seuls `outils.js` et `live.js` restent) ;
pour la consulter : branche `main` ou tag `v1.0.0-avant-refonte`.

## 1. La référence

- Ouvrir le fichier et lire la fonction de la page à écrire (`advancedPage(p)`, `dashboard`, `automations`, `security`…). Reprendre **les mêmes
  blocs, dans le même ordre, avec les mêmes titres, sous-titres, colonnes et boutons**.
- Ce que la maquette n'a pas et que l'ancienne interface faisait : garder la fonction et la présenter **avec les composants de la maquette**, sous
  les blocs de la maquette ou dans une fenêtre. Jamais au-dessus, jamais à la place.
- Textes de démonstration (« simulation », « fictif », « maquette », « données de démonstration ») : remplacés par un texte vrai et court.
  Un chiffre de démonstration devient la vraie mesure, ou « – » si elle n'existe pas.
- La maquette l'emporte sur la charte « C+ » de `CLAUDE.md` et sur l'agent `developpeur-frontend` (deux thèmes, ancienne page de référence).

## 2. Où sont les choses

```
frontend/src/
  entrees/client.js, supervision.js   les deux applications (/admin/ et /) : elles inscrivent les pages et les fenêtres
  styles/maquette.css                 feuille de la maquette, mot pour mot : ne jamais la modifier
  styles/complements.css              ce que la maquette n'a pas (formulaires, courbes, listes, vidéo)
  coque/                              cadre, menus, niveaux, interface choisie, profil
  ui/                                 composants de la maquette
  blocs/                              blocs partagés entre pages
  etat/                               API, session, site, données relevées, commandes
  pages/<groupe>/                     un dossier par groupe : index.js (espace client), supervision.js (supervision)
  commun/outils.js                    nombres, dates, horaires, textes des capteurs et des alarmes
  commun/live.js                      lecteur vidéo
  console/                            console de l'éditeur, application à part (`npm run build:console`)
  connexion/, certificat/, mural/, murcameras/, photo/, seules/   pages hors de la coque
  horizon/                            cadre, champs, illustrations et thème des deux pages de connexion (espace client et console)
```

Un groupe exporte `pages = { 'energy-meter': Composant }` (clés de `coque/navigation.js`) et `fenetres = { compteur: Composant }`. `index.js` sert
l'espace client ; `supervision.js` ne livre que ce que la supervision montre (niveaux 0 et 1), pour ne pas y embarquer les réglages.
**Chaque agent n'écrit que dans le dossier de son groupe** ; ses styles vont dans `pages/<groupe>/styles.css`, importé par `index.js` et `supervision.js`.
Un défaut ou un manque dans `ui/`, `blocs/`, `etat/`, `coque/` se signale dans le compte rendu (une correction évidente et petite peut être faite, en
le disant).

## 3. Composants

`ui/` : `Entete` (titre, sous, boutons à droite), `Kpi` dans `<div class="kpis">`, `Panneau` (titre, sous, slot `tete`), `LigneReglage` (titre, texte, commande),
`Tableau` (cols, lignes ou `<tr>`), `SectionTitre`, `Pastille` (ton `good|warn|bad|''`, point), `Bouton` (ico, primaire, danger, occupe, href),
`BoutonConfirme` (retrait : demande sur place), `Interrupteur`, `Segments` (v-model, options), `Champ` (libellé, aide, erreur, `v-slot="{ id }"`), `Etat`
(chargement, erreur avec Réessayer, vide), `Barres`, `Courbe`, `Jauge`, `Ico` (`ui/icones.js`), `Fenetre`, `FormFenetre`.

`blocs/` : `Graphique` (consommation Jour, Semaine, Mois), `BlocCompteur`, `PanneauCompteur`, `ScenesRapides`, `Espaces`, `CarteEquipement`,
`TableEquipements`, `ListeEquipements`, `EtatSites`, `Evenements`, `LigneEvenement`, `BandesEtat`, `BilanSite`, `Vignette`, `Cameras`, `ApercuSecurite`,
`RechercheReseau`, `ChoixBoitier`, `ChampSite`, `ChampsLieu`, `Semaine` avec `semaine.js`.

Pas de nouvelle classe si la maquette en a une : `panel`, `setting-row`, `site-row`, `event-row`, `rule-row`, `filterbar`, `dash-grid`, `security-grid`,
`meter-totals`, `phase-gauge`, `quick-links`, `reports-grid`, `offline-banner`, `notice`, `small`, `muted`, `value`, `empty`. De `complements.css` : `espace-haut`,
`pile`, `rang`, `champs`, `coche`, `defile`, `droite`, `code-clair`, `aide`, `warn`, `bad`, `sr`. Couleurs par variables (`--text`, `--muted`, `--accent`, `--border`,
`--panel`, `--panel2`, `--active`) ; `#16a6a0`, `#f59e0b` et `#94a3b8` sont ceux de la maquette pour les jauges. Aucun style en dur ailleurs.
**Liste longue** : `Tableau` et `table-wrap` s'arrêtent déjà à 400 px et défilent ; une autre liste prend la classe `defile` (demande de l'utilisateur).

## 4. Données

- `etat/donnees.js` : `S` (relevé toutes les 5 s) et les listes **du site affiché** : `equipements`, `capteurs`, `cameras`, `centrales`, `compteur`,
  `evenements`, `alertes`, `rafraichir()`, `rafraichirCentrales()`. `etat/equipements.js` : états en clair, lieux, puissance, icônes.
- `useLecture(() => avecSite('/power'), 10000)` pour tout le reste : `{ v, erreur, charge, recharger(), poser(v) }`. Relue tant que l'écran est affiché,
  jamais deux fois en même temps, arrêtée quand il est quitté, réponse d'un ancien site ou d'un ancien compte ignorée. Une adresse vide ne lit rien.
  Pas de `setInterval` dans un composant ; `useSondage(faire, ms)` pour une tâche répétée.
- `api`, `post`, `del`, `telecharger`, `enc` de `etat/api.js`. Une erreur porte `status`, `reason`, `restricted` et un message en français du serveur : l'afficher.
- Site affiché : `site`, `siteId`, `avecSite(chemin)`, `surSite(x)`, `tarif`, `monnaie`, `calendrier` de `etat/site.js`. Une page est remontée quand le site change.
- Après une écriture : utiliser la réponse (`poser`) ou relire (`recharger()`, `rafraichir()`, `relire('/debut')`). Ne jamais supposer le nouvel état.
- Aucun secret, code, jeton ni donnée du site dans le stockage du navigateur (réglages d'affichage seulement).

## 5. Droits

- `niveau` : 0 supervision sans session, 1 opérateur, 2 gestionnaire, 3 administrateur ; `droits.operer`, `droits.gerer`, `droits.administrer`. `droits.commander` : commandes d'appareils, jamais vrai sur la supervision. Une commande
  que le rôle ne permet pas n'est pas affichée (comme `limiter()` de la maquette) ; un réglage visible mais interdit est désactivé.
- `SUPERVISION` (vrai sur `/`) : vue réduite. Jamais de nom de personne, d'auteur, d'adresse, d'identifiant ni de marque de matériel (aucun écran n'en montre, avec ou sans session). Avec une session, la
  supervision est au niveau 1 au plus (alertes et journal) et ne commande rien : `ui/Interrupteur.vue` y devient un témoin sans clic (`.switch.temoin`).
- `compteLimite` : compte limité à certains sites ; le serveur lui ferme certaines routes (403) : montrer le message, sans boucle.
  `restricted: true` sur une caméra, une centrale ou un terminal : contenu non autorisé depuis Internet, seulement l'état.
- `EN_LIGNE` : passerelle sur un serveur loué ; pas de recherche sur son réseau, ajout par un boîtier ou par Internet.

## 6. Fenêtres et commandes

- `ouvrir('nom', { … })`, `fermer()`, `demander({ titre, texte, ok, danger, code }, faire)` de `ui/fenetres.js`. Une fenêtre reçoit `ctx`, n'existe que tant qu'elle est
  ouverte (aucun champ à remettre à zéro) et s'écrit avec `FormFenetre` (`envoyer` asynchrone, erreur affichée, fermeture si réussi).
- Commande physique : booléen explicite, une seule demande, attente de la réponse, puis relecture. Aucun nouvel essai automatique. Un code demandé n'est ni gardé
  ni affiché. Un refus de mot de passe d'un appareil n'est jamais réessayé seul.
- Relais, sorties, portes maintenues, intensité, volets : `etat/relais.js` (`basculer`, `reglerNiveau`, `eteindrePlusieurs`, `portesTenues`).

Fenêtres appelées d'un groupe à l'autre (noms fixés) :

| Nom | Contexte | Groupe |
|---|---|---|
| `equipement` | `{ id }` fiche | domotique |
| `protection` | `{ id }` arrêts refusés et comptes autorisés | domotique |
| `ajouter-equipement` | | domotique |
| `raccordement` | `{ nom, linkUrl, linkCode, linkCa, linkLocal }` code à coller dans l'outil | domotique |
| `capteur` | `{ id }` | domotique |
| `eteindre` | `{ hors: true }` ou `{ titre, ids }` | domotique |
| `planning` | `{ id? }` | domotique |
| `compteur` | `{ id? }` ajout ou réglage | energie |
| `camera-vue` | `{ id }` | video |
| `scene` | `{ id }` réglage d'une scène | alertes |
| `site-distant` | `{ id }` site d'une autre passerelle | administration |
| `mon-compte` | | administration |

## 7. Textes

Français, phrases courtes, verbes précis, chiffres `fr-FR` avec leur unité, « Aujourd'hui », « hier 18:30 ». Un mot par notion : *module* (le boîtier), *équipement* (ce
qui est suivi), *capteur*, *centrale*, *terminal*, *boîtier de site*, *site*, *espace* (la pièce, mot de la maquette), *bâtiment*. Pas de tiret cadratin, d'émoji, de
point d'exclamation ni de formule publicitaire. « Compteur principal » dans les menus et titres (maquette) ; le nom donné par l'utilisateur ailleurs.

## 8. États à écrire

Chargement, vide (dire quoi faire), erreur avec Réessayer, passerelle injoignable (le cadre s'en charge), hors ligne, valeur absente (« – »), droits insuffisants,
données longues (nom de 60 caractères), beaucoup de lignes. Clavier : tout se fait sans souris, focus visible, libellé sur chaque commande.

## 9. Vérifier

```bash
export PATH="$HOME/.local/node/bin:$PATH"; cd frontend
node tests/outils/compiler.mjs src/pages/<groupe>          # syntaxe des composants, immédiat
node tests/outils/construire.mjs client supervision        # moins d'une seconde
node tests/<groupe>.mjs                                    # essais du groupe, à écrire (modèle : tests/coque.mjs)
node tests/routes.mjs <groupe>                             # aucune fonction perdue
npx vite build && npx vite build --config vite.admin.config.js   # puis le banc sert dist/
BANC_URL=http://127.0.0.1:<port> node tests/outils/capture.mjs <dossier> '[
  {"nom":"ref-x","ref":true,"ui":"nexus","page":"energy>energy-meter"},{"nom":"x","ui":"nexus","page":"energy-meter"},{"nom":"cmp-x","cote":["ref-x","x"]}]'
```

- Comparer **chaque page** à la maquette à 1440 px (trois interfaces), 768 px et 375 px, regarder l'image, corriger. `capture.mjs` signale aussi les
  débordements, les erreurs de la console et les réponses 4xx.
- `tests/outils/ecran.mjs` ouvre l'application devant une fausse passerelle (réponses relevées sur un banc) : essayer chaque action (requête partie, corps
  exact, erreur affichée) et chaque droit (opérateur, gestionnaire, supervision sans session).
- Jamais la vraie passerelle (3000, 3443) ni `backend/data`.

## 10. Place de chaque fonction

**domotique** (`devices`, `sensors`, `schedules`). Équipements : barre de filtres de la maquette (recherche, espace, état Tous, En ligne, Hors ligne, Actifs, plus Hors
horaires) ; `parametre` (`#devices/<pièce>`) ouvre sur une pièce ; bâtiment choisi sous le nom du site (tableau de bord et équipements) ; regroupement par bâtiment ou pièce ; total du lieu et « Éteindre la pièce » ; bouton Compteur principal ; fiche (toutes les mesures,
courbe 24 h, 7 et 30 jours, planning, copie des arrêts, module) avec minuterie et arrêt quotidien, planning, modifier (type, lieu, site, seuil, code de commande,
mot de passe, priorité de délestage, autres relais, nouvelle adresse de raccordement, page du module, retrait) ; ajout (recherche, boîtier, Internet). Capteurs : liste, fiche
(courbes, pile, signal, seuils), ajout, retrait. Horaires : tableau des plannings et prochaine action, Nouveau planning ; puis horaires du site (semaine), jours
fériés (dont ceux du Sénégal), périodes particulières.

**jumeau** (`twins`, section *Jumeau numérique* de *Domotique*, entre *Capteurs* et *Horaires et plannings* ; demandes de l'utilisateur des 25 et 26 déc. 2026). Jamais dans le menu : la section n'existe
que si une pièce est choisie dans *Équipements* (`espaceChoisi`, `pieceChoisie` de `etat/equipements.js`, oubliée en quittant Domotique) et montre le jumeau de cette pièce (`useOnglet`, `couvre` de `jumeau.js`). Une seule vue (`Jumeau.vue`) pour toutes les pièces et les deux applications ; une pièce de plus est une
scène de plus, jamais un composant de plus. Points de vue, rendu, murs, plein écran, repères et fiches, aucune photo ; import, versions, association, positions, comptes
autorisés. `#twins/<pièce>` rouvre la même pièce, `#twins/<id>` un jumeau précis. `three` ne se charge qu'à l'ouverture d'une pièce. Détail : [JUMEAUX.md](JUMEAUX.md).

**energie** (`energy`, `energy-meter`, `energy-consumption`, `energy-quality`, `energy-load`). Vue d'ensemble de la maquette, plus le compteur prépayé si le site en a un. Compteur :
puissance souscrite et jauge, maximums, pointe et hors pointe, courbes (24 h, 7 jours, profil par heure), qualité, abonnement, ajout, réglage, retrait. Consommations :
périodes (jour, 7 jours, 30 jours, mois, 12 mois), par équipement ou bâtiment, coût, hors horaires, courbe du cumul face à la période précédente, répartition. Qualité :
état du courant, tension, coupures et événements, seuils, redémarrage échelonné. Délestage : mode avec confirmation avant « Actif », seuils, priorités, équipements coupés, décisions.

**energie-gestion** (`energy-tariffs`, `energy-savings`, `factures`, `anomalies`, `energy-generator`, `energy-solar`). Abonnement Senelec du site, prix unique, grille tarifaire (administrateur),
recharges Woyofal (achat, lecture, simulation, conseils, retrait) ; bilan du mois, objectif, coupures, envoi du bilan ; factures Senelec et comparaison ; anomalies, courbe, ignorer,
rouvrir, réglages ; groupe électrogène complet ; production solaire.

**video** (`cameras`, et la page `/mur-cameras`). Vignettes de la maquette, recherche au-delà de quatre caméras, vue agrandie en direct, ajout (recherche, plusieurs à la fois, boîtier), fiche, réglages d'image, contrôle
(orientation, positions, commandes), sorties, reconnaissance (réglages, détections, véhicules), lien vers le mur. `#cameras/<id>` ouvre les réglages d'image.

**securite** (`security`, `intrusion`, `access`, `attendance`, et la page `/photo`). Vue d'ensemble ; centrales, partitions, zones (inhiber), sorties, liens zone et caméras, intrusions en images,
ajout, retrait ; terminaux, ouverture, porte maintenue, synchronisation, import, personnes (photo, empreintes, badge, code, portes, validité), passages, exports ; pointage du jour et du
mois, corrections, horaires par service, export. Supervision sans session : aucun nom.

**alertes** (`automations`, `automation-history`, `notifications`, `channels`, `reports`, `scheduled-reports`). Scènes et leur réglage, scénarios ; À traiter (prendre en charge, libérer, sommeil, lien vers
le réglage), événements avec « Nouveau », Tout marquer comme lu ; destinataires, Telegram, e-mail, escalade, interrupteur général, essai d'envoi ; tous les rapports et exports (six cartes de la
maquette, puis les choix de période et d'équipements) ; rapports programmés.

**administration** (`sites`, `maintenance`, `interventions`, `settings`, `users`, `system`). Sites de la passerelle (réglages, ville, type, ID client, adresse, téléphone, logo, objectif, ajout, rattachement, retrait) et autres
passerelles (console centrale, clés, commandes) ; inventaire et diagnostic ; interventions ; HTTPS, boîtiers de site, connecteurs, rattachement à une console, interface par
défaut ; comptes, rôles, sites permis, accès depuis Internet, double authentification exigée, accès support ; état de la plateforme, sauvegardes, restauration ; mon compte.

**pages seules** : `/connexion`, `/certificat`, `/mural`, page hors ligne, page de l'outil de raccordement : mêmes variables de couleur, logo en haut, sans menu.
Exception : `/connexion` et la connexion de la console de l'éditeur suivent `Login_Horizon/` (`src/horizon/`), avec leur propre choix Clair ou Sombre.

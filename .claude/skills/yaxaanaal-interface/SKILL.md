---
name: yaxaanaal-interface
description: "Règles et recettes pour toute modification visible de l'interface Yaxaanaal — supervision (public/index.html, app.js), back-office (public/admin/), pages de connexion, certificat et hors ligne — design « C+ sobre », thèmes sombre et clair par variables CSS, textes en français, accessibilité, fenêtres et menus, cartes d'équipements par bâtiment et pièce, courbes Chart.js, largeur téléphone. À utiliser dès que la demande touche l'écran : « sur le front », « dans le back-office », « affiche », « ajoute un bouton », « couleur », « thème », « sur mobile », « fenêtre », « notification », même pour un simple libellé."
---

# Interface de Yaxaanaal

HTML, CSS et JS sans framework ; Chart.js 4.4.1 embarqué dans `public/vendor/`. Deux interfaces sur la même base :

| | Supervision `/` | Back-office `/admin/` |
|---|---|---|
| Fichiers | `index.html`, `app.js` | `admin/index.html`, `admin/admin.js`, `admin/<sujet>.js` (chargés avant `admin.js`) |
| Rôle | **lecture seule**, ni nom de personne ni information technique | toutes les commandes et réglages, selon le rôle |
| Repères | `CAN_CONTROL` (session ouverte) : interrupteurs, cloche, *À traiter*, *Activité* | `data-need="manage|admin"`, `html[data-role]`, `can()` ; `html[data-scope="remote"]` |

Communs : `public/common.js` (chargé en premier : `api`, `post`, `del`, `esc`, `nf`, `toast`, `ICON`, relais),
`public/theme.js` (dans `<head>` de **toutes** les pages), `public/style.css`.

## Couleurs et thèmes

- Design validé « C+ » (détail dans `CLAUDE.md`) : un seul accent (cyan) pour les données et l'état actif ; orange
  **réservé** aux alertes et au hors horaires ; rouge aux erreurs ; vert à « en ligne ». Pas d'emoji, pas de dégradé
  décoratif, pas de néon. Icônes SVG au trait (stroke 2) ajoutées à `ICON` dans `common.js`.
- **Aucune couleur en dur** dans une règle CSS ni dans un script : une variable (`--text`, `--muted`, `--accent`,
  `--hover`, `--sel`, `--chip`, `--track`, `--chart-grid`…) définie **dans les deux blocs** — `:root` (sombre) et
  `html[data-theme="light"]` (clair). Une nouvelle variable oubliée dans le bloc clair donne une tache sombre en thème clair.
- Contraste ≥ 4,5:1 pour tout texte, dans les deux thèmes. Vérifier après chaque changement de couleur (depuis le dossier
  du projet ; `node` = `~/.local/node/bin/node`, absent du PATH) :
  ```bash
  node .claude/skills/yaxaanaal-interface/scripts/contraste.mjs --css public/style.css
  node .claude/skills/yaxaanaal-interface/scripts/contraste.mjs '#09788F' '#F3F6FA'
  ```
- Courbes : couleurs lues dans les variables par `cv('--…')` (et `alpha()`) ; elles se redessinent sur l'événement
  `yax-theme`. La vidéo reste sur fond sombre (`--video`) dans les deux thèmes.
- Nouvelle page HTML : `<meta name="theme-color">` puis `<script src="/theme.js"></script>` dans `<head>`, bouton
  `<button type="button" class="icon-btn" data-theme-toggle>` si la page a un en-tête ; si la page hors ligne en dépend,
  ajouter le fichier à `FILES` de `public/sw.js` et changer le nom du cache.

## Échelles (piste 4, 9 déc. 2026)

- Tailles de texte : **12, 14, 16, 20, 24, 32 px**, rien d'autre (h1 32, h2 20, h3 16 ; 20 px pour h1 sur téléphone).
- Espacements (`padding`, `margin`, `gap`) par **pas de 4 px** ; 1 et 2 px seulement pour un ajustement optique.
- Pas de `text-transform: uppercase` ni de `letter-spacing` sur les intitulés ; pas de halo (`box-shadow` décoratif).
- Ombres et teintes transparentes par variables : `--shadow`, `--shadow-pop`, `--accent-soft` (fond de sélection),
  `--accent-line` (contour de focus) ; libellés posés sur la vidéo : `--video-text`, `--video-veil`, `--video-ink`.
- `@media (prefers-reduced-motion: reduce)` est déjà en fin de `style.css` : ne pas ajouter d'animation qui l'ignore.
- Contrôle rapide :
  ```bash
  grep -o "font-size: *[0-9.]*px" public/style.css | sort | uniq -c
  ```

## Textes

- Français avec accents ; nombres par `nf()` (format `fr-FR`, virgule décimale) ; unité toujours affichée (W, kWh, FCFA, V).
- Jamais de marque de module (« Shelly ») à l'écran, dans les messages, le journal ou les exports : « module » pour le
  boîtier, « équipement » pour l'appareil suivi (un par relais).
- Supervision : ni nom, matricule, badge, auteur, ni IP, identifiant ou adresse de flux. Les vues réduites viennent du
  serveur (`?vue=supervision`), l'interface ne doit pas réintroduire ces champs.
- Libellés courts et concrets (« Éteindre maintenant », « Traiter dans le back-office »), messages d'erreur qui disent
  quoi faire.
- États en minuscules avec majuscule initiale (`cap1()` de `common.js`), jamais en capitales ; accord au masculin pour un
  équipement (« Allumé », « Éteint », « Arrêté »). Pas de tiret cadratin dans un texte visible : virgule, deux-points ou
  « · ». Nom du modèle : `d.modelLabel` (« 1PM Gen3 »), jamais `d.app`.
- Une donnée absente se dit (« Tension non mesurée », « Pas encore de consommation mesurée aujourd'hui. ») : ne jamais
  afficher un état rassurant qui n'est pas mesuré.

## Composants et motifs déjà en place

- **Supervision en piste 4** : CSS toujours sous `html[data-app="front"]` (le back-office partage `style.css` et `.side`) ;
  menu replié (`html[data-menu="rail"]`, `yaxMenu`, clé `yax.menu`) dans `@media (min-width: 861px)` seulement, info-bulle
  par `data-tip` (`::after`), libellé `.nav-l` masqué visuellement mais lu (jamais `display: none`). Tableau de bord :
  bandeau `.sum` (`.sum-k`, `.ebar` avec segments `.alt` / `.off`, `.ebar-l`), colonnes `.dash-main` / `.dash-aside`, cartes
  `.bld` et lignes `.dev-row[data-st]` (`devRow()`, `devState()`), squelette `.sk` (sans animation), bandeau `#gw-down` et
  `html.is-stale` pour la passerelle injoignable, listes `.sec-list`, `.pass-list`, `.feed`. Pastille du site
  `renderSitePill()` (choix du bâtiment ; avec plusieurs sites sur la passerelle, `sitePillMulti()` : site puis bâtiment, et tout le tableau de bord suit le site par `onSite()`, `siteCal()`, `siteTariff()`, `siteQ()`). Téléphone : `.side` devient la barre du bas, `.side-foot` descend dans `#m-foot`
  (`placeSideFoot()`) ; l'en-tête ne garde que logo, titre et cloche (ou lien de connexion), car les titres font jusqu'à
  214 px.
- **Fenêtre modale** `.modal` : hauteur maximale de l'écran et défilement pour toutes (une liste de recherche peut être
  longue) ; les boutons `.modal-a`, s'ils sont le dernier bloc, restent collés en bas, trait au-dessus tant que `.has-more`
  (`watchModal()` de `common.js`). Ne pas redonner de `max-height` fenêtre par fenêtre.
- **Listes d'équipements par lieu dans le back-office** : `devPlaces()` et `buildDevs()` d'`admin/admin.js` (bâtiment ›
  pièce, pièces côte à côte selon `--n`) ; s'en servir pour toute autre liste par lieu du back-office.
- **Fenêtre modale** `.modal` (`#m-…`, boutons `[data-close]`) pour les formulaires du back-office ; champs `name=`
  identiques aux champs de l'API ; suggestions par `<datalist>` (exemple : `dl-buildings`, `dl-rooms`).
- **Fenêtre au premier plan** `.pop` (exemple : *À traiter*, `#alerts-pop`) : ouverte par un bouton
  (`aria-haspopup`, `aria-expanded`, `aria-controls`), placée sous lui **sans sortir de l'écran** (calcul sur
  `clientWidth`, marge 12 px), fermée par Échap, la croix `[data-pop-close]`, un clic à côté ou un changement de page ;
  focus donné à l'ouverture et rendu au bouton à la fermeture.
- **Message bref** `toast()` pour annoncer un événement nouveau (nouvelle alerte), jamais en boucle.
- **Contrôle segmenté** `.seg` pour un choix exclusif (« Sans regroupement / Par bâtiment / Par pièce »).
- **Barre de lieux** `[data-place-bar]` (*Domotique et énergie* : pièce, regroupement) et groupes `.place-group` (bâtiment ›
  pièce, totaux par groupe) : réutiliser `matches()`, `placeGroups()`, `placeSections()` de `app.js` pour toute nouvelle
  liste d'équipements ; le bâtiment se choisit dans la pastille du site.
- Préférences d'un poste dans `localStorage`, clés préfixées `yax.` (`yax.theme`, `yax.menu`, `yax.place`).
- Interrupteurs en `role="switch"` ; zones cliquables ≥ 40–44 px.

## Largeur téléphone

Sur téléphone l'en-tête se replie et les boutons changent de place : toute position calculée doit être bornée à l'écran.
La règle globale `label { display: flex; flex-direction: column }` s'applique aussi aux nouveaux `label` : la
surcharger (`flex-direction: row`, `margin: 0`) pour un sélecteur avec icône.

## Vérifier

Sur le banc (skill `yaxaanaal-banc-essai`), dans le navigateur intégré : les deux thèmes (`yaxTheme.set`), 1440 px puis
375 × 812 (`resize_window` preset `mobile`, puis retour au preset `desktop`), clavier (Tab, Échap) et `aria-expanded`.
États à voir à l'écran : vide (second banc avec `BANC_SIMS=aucun` et ses équipements retirés), chargement (remettre le
squelette de `index.html` dans `#dev-grid`), passerelle injoignable (`window.fetch = () => Promise.reject(new
TypeError())` dans la page, puis rétablir), hors horaires (semaine fermée par `POST /api/settings {week}` sur le banc).
Recharger la page après chaque modification ; confirmer par le DOM ou le style calculé plutôt que par une seule capture.
Ce qu'on ne peut pas vérifier ici (vrais téléphones, autres navigateurs) se dit dans le compte rendu.

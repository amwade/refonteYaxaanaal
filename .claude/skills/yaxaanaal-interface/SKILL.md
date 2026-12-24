---
name: yaxaanaal-interface
description: "Règles et recettes pour toute modification visible de l'interface Yaxaanaal (refonte V8) : espace client (/admin/) en trois présentations Connect Home, Nexus et Control Center, supervision (/), console de l'éditeur, pages de connexion, certificat, mural, mur de caméras et photo. Design de la maquette Yaxaanaal_V8, composants Vue 3, textes en français, accessibilité, fenêtres, largeur téléphone. À utiliser dès que la demande touche l'écran : « sur le front », « dans l'espace client », « affiche », « ajoute un bouton », « couleur », « menu », « sur mobile », « fenêtre », « notification », même pour un simple libellé."
---

# Interface de Yaxaanaal (refonte V8)

La référence est `Yaxaanaal_V8/reference/index.html` (espace client et supervision) et `console.html` (console de l'éditeur) :
**mêmes menus, mêmes positions, mêmes couleurs, mêmes classes CSS, même balisage**. Demande de l'utilisateur ; aucun retour à
l'ancienne charte « C+ ». Lire d'abord `docs/refonte/GUIDE.md` (structure, composants, données, droits, place de chaque
fonction) et, pour une route ajoutée, `docs/refonte/CONTRATS.md`.

## Avant d'écrire
- Ouvrir la maquette à la fonction de la page et reprendre les blocs dans le même ordre, avec les mêmes titres et colonnes.
- Fonction absente de la maquette : ses composants, **sous** les blocs de la maquette ou dans une fenêtre.
- `styles/maquette.css` ne se modifie jamais ; les ajouts vont dans `styles/complements.css` ou `pages/<groupe>/styles.css`.
- Aucune couleur en dur : variables de la maquette (`--text`, `--muted`, `--accent`, `--border`, `--panel`, `--panel2`,
  `--active`). Toute règle doit marcher dans les trois présentations.
- Vérifier qu'aucun composant de `ui/` ou `blocs/` ne fait déjà le travail.

## Données et droits
- `S` (`etat/donnees.js`) ou `useLecture()` ; jamais de `setInterval` dans un composant.
- Après une écriture, relire : ne jamais supposer le nouvel état. Jamais de relance automatique d'une commande physique.
- Aucun secret, code ni jeton dans le stockage du navigateur.
- Supervision : lecture seule ; ni nom de personne, ni auteur, ni adresse, ni identifiant.
- Aucune marque de matériel, sur aucun écran (supervision et espace client), même si la maquette en montre une.
- Commande que le rôle ne permet pas : non affichée. 403, 409 et 423 : afficher le message du serveur.

## Textes
Français factuel, phrases courtes, nombres `fr-FR` avec unités, apostrophes comme la maquette, pas de point d'exclamation ni
d'émoji. Une mesure absente s'affiche « – » ou se dit, jamais remplacée par une valeur de démonstration. « module »,
« équipement », « appareil », « capteur », « centrale », « terminal », « site » : voir `CLAUDE.md`.

## Vérifier
- `npm test` et `node tests/routes.mjs` dans `frontend/` ; essai d'écran avec la passerelle simulée de
  `tests/outils/ecran.mjs`.
- Captures sur le banc avec `tests/outils/capture.mjs` à 375, 768 et 1440 px dans les trois présentations, avec états vide,
  chargement, erreur, hors ligne et libellés longs.
- Contrastes : `node .claude/skills/yaxaanaal-interface/scripts/contraste.mjs --css frontend/src/styles/maquette.css`. Les
  écarts connus de la maquette sont dans `SUIVI.md` ; ne pas en ajouter.
- `npm run build` change tout de suite ce que sert la passerelle du dossier : ne pas construire sans le vouloir.

---
name: yaxaanaal-fonctionnalite
description: "Démarche complète pour ajouter, modifier ou corriger une fonctionnalité de la plateforme Yaxaanaal (passerelle yaxaanaal-shelly — domotique et énergie, vidéosurveillance, alarme, contrôle d'accès, alertes Telegram et e-mail, scénarios, économies, courant, horaires et plannings, rôles et HTTPS, sauvegarde, plusieurs sites, supervision et back-office). À utiliser dès que l'utilisateur demande une nouvelle fonction ou une évolution du code (server.js, lib/, public/, tools/), même formulée brièvement — « ajoute la fonctionnalité … », « Oui, la 3 », « d'accord on y va », « commence par 4 », « sur le front donne la possibilité de … » — ou demande la liste des tâches restantes. Elle fixe l'ordre de travail, les essais, la documentation et le compte rendu attendus."
---

# Ajouter une fonctionnalité à Yaxaanaal

Le `CLAUDE.md` du projet décrit l'architecture, l'API et les règles ; ce skill décrit **la façon de travailler** qui a été
validée avec l'utilisateur sur toutes les fonctions livrées (alertes, scénarios, économies, courant, plannings, rôles et
HTTPS, sauvegarde, plusieurs sites, bâtiments et thème clair). Skills voisins à ouvrir au bon moment :
`yaxaanaal-securite` (avant de finir), `yaxaanaal-interface` (tout ce qui s'affiche), `yaxaanaal-banc-essai` (essais),
`yaxaanaal-materiel` (protocole d'un appareil), `yaxaanaal-passerelle` (mise en service).

L'utilisateur écrit en français, souvent en peu de mots, et enchaîne les fonctions d'une liste numérotée (« Oui, la 5 »).
Réponses, textes de l'interface, commentaires et documentation : en français, avec les accents.

## 1. Cadrer avant d'écrire

1. Relire dans `CLAUDE.md` les parties touchées (État actuel, Architecture, Règles) et le code voisin (`grep`) : la
   plupart des besoins ont déjà une brique (`api`/`post`/`esc`/`nf`/`toast`/icônes de `public/common.js`, `logEvent`,
   `can()`/`refuse()`, `pendingBy`, `Notifier`, `lib/xlsx.js`, l'éditeur de semaine `.wk`…). Réutiliser plutôt que dupliquer.
2. Décider, et l'écrire dans le plan :
   - la **capacité** de chaque nouvelle route : `operate`, `manage` ou `admin` (liste dans les Règles de `CLAUDE.md`) ;
   - ce que montre la **supervision** (lecture seule, ni nom, ni information technique) et ce que montre le back-office ;
   - ce qui **sort** de la passerelle (Telegram, e-mail, console centrale, exports) : jamais de nom de personne ni d'IP ;
   - les **fichiers d'état** nouveaux dans `data/` (la sauvegarde les emporte ; un état propre au PC va dans les
     exclusions de `collect()` de `lib/sauvegarde.js`) ;
   - le **module** concerné (énergie, vidéo, alarme, accès) pour le filtrage des alertes (`moduleOf()`).
3. Une vraie question de produit (canal d'envoi, qui fait quoi, choix visible par l'utilisateur) se pose avec
   `AskUserQuestion`, option recommandée en premier. Le reste se décide avec une valeur par défaut raisonnable, dite dans
   le compte rendu. L'utilisateur garde pour lui certaines actions (voir `yaxaanaal-passerelle`) : les lui laisser.

## 2. Construire, dans cet ordre

1. **`lib/<sujet>.js`** : une classe sans dépendance npm (Node ≥ 18 : `http`, `https`, `crypto`, `net`, `dgram`, `zlib`),
   état dans `data/<sujet>.json` (écriture groupée, nettoyage des vieilles entrées, 400 jours en général), commentaires
   en français. Une commande de relais faite par la passerelle pose `dev.pendingBy = { who, label, origin, at }` avant
   l'appel au module (journal et économies en dépendent).
2. **`server.js`** : instancier, brancher (`tick()` par `setInterval`, rappels comme `onCut`, `onChange`), routes
   `/api/<sujet>` avec `if (!can('manage')) return refuse('manage')`, journal `logEvent(deviceId, kind, text, detail, by)`
   avec `by = actor` pour toute action du back-office, vues publiques sans secret (`publicX()`).
3. **Interface** : Vue 3 dans `frontend/src/pages/<groupe>/` (espace client : `index.js` ; supervision, lecture seule :
   `supervision.js`), selon `docs/refonte/GUIDE.md` et le skill `yaxaanaal-interface`. Une seule interface : les consignes sur
   `public/` et `frontend/pages/` ne valent plus.
4. **Simulateurs** (`tools/mock-*.js`) : les étendre dès que la fonction dépend d'un comportement d'appareil (exemple :
   `/sim/power?off=N` pour les coupures). Jamais d'essai sur les vrais modules.
5. Raccorder ce qui doit l'être : alertes (`alerts()` de `server.js`, délais du `Notifier`), bilan mensuel
   (`lib/economies.js`), état envoyé à la console (`siteReport()` + `cleanReport()`), sauvegarde, scénarios.

Après chaque fichier JS modifié : `~/.local/node/bin/node --check <fichier>`.

## 3. Pièges déjà rencontrés

- `s.replace(a, b)` avec une chaîne `b` transforme `$$` en `$` : passer une fonction (`() => b`) ou `split/join`.
- Les modifications par script (Python ou Node) vérifient d'abord que le texte cherché apparaît **une seule fois**
  (`assert s.count(a) == 1`) : un remplacement silencieusement raté coûte plus cher qu'une erreur immédiate. Garder une
  copie des fichiers avant une grosse retouche (`<scratchpad>/avant-<sujet>/`).
- Une passerelle peut suivre plusieurs sites (`lib/sites-locaux.js`) : horaires, tarif, chiffres du tableau de bord et
  alertes se prennent au site de l'appareil (`localSites.of(cfg)`, `deviceOffHours`, `?site=`), jamais au premier site
  par défaut. Essai : `tests/api/sites-locaux.mjs`.
- Retirer quelque chose (site, équipement, compte) nettoie aussi ce qui en dépend : alertes connues du `Notifier`
  (sinon de faux « Rétabli » partent), listes de sites des comptes, files d'attente, plannings.
- Un clic traité dans la chaîne asynchrone d'`onClick` arrive après le redessin : pour un éditeur qui se redessine,
  utiliser un écouteur synchrone.
- Dans un gestionnaire de clics délégué, un « fermer si clic à côté » se place **en tête**, avant les `return` anticipés.
- La règle globale `label { flex-direction: column }` de `style.css` s'applique aussi aux nouveaux `label`.
- La règle globale `svg { stroke: currentColor; stroke-width: 2 }` (icônes) s'applique à tout SVG inséré : un dessin plein
  (QR code, graphique) doit poser `stroke: none` dans le CSS (un attribut du SVG ne suffit pas). Une image vérifiée hors de
  la page ne l'est pas à l'écran : relire la capture elle-même (QR code : `swift` et CoreImage, voir `lib/qr.js`).
- Une règle `label.check .muted` (élément + classes) l'emporte sur `.ma-classe .muted` : reprendre le même sélecteur.
- Tout fichier d'état s'écrit par `writeAtomic()` de `lib/fichiers.js`, jamais `fs.writeFileSync` (coupures de courant).
- Le navigateur garde l'ancien JS : `location.reload()` après une modification ; une capture d'écran prise juste après un
  changement peut être périmée, vérifier par le style calculé ou le DOM.

## 4. Essayer (skill `yaxaanaal-banc-essai`)

- Banc : `~/.local/node/bin/node .claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs demarrer <scratchpad>/banc` (depuis
  le dossier du projet).
- Un script de test d'API par fonction (modèle `test-api-modele.mjs`) : chaque comportement, chaque refus (401 sans
  session, 403 pour un rôle trop faible ou une autre origine), absence de secrets et d'IP, entrée du journal. Pour un
  défaut corrigé, un contrôle qui **échoue sans la correction** (vérifier en l'annulant une fois).
- Interface dans le navigateur intégré sur le banc : les deux thèmes, largeur téléphone (375 px), clavier (Échap, Tab).
- Les essais vont dans le projet : `tests/api/<sujet>.mjs` (copie de `tests/api/base.mjs`), `tests/unite/<sujet>.mjs`
  pour ce qui se teste sans réseau. Jamais seulement dans le brouillon, effacé au redémarrage de l'application.
- Non-régression : `BANC_DOSSIER=<scratchpad>/banc-essais node tests/lancer.mjs` avant de dire que c'est terminé (syntaxe,
  unitaires, tous les essais d'API) ; GitHub les relance à chaque envoi.
- Arrêter le banc à la fin (`banc.mjs arreter`) : aucun processus d'essai ne doit rester.

## 5. Documenter

- **README.md** : § 5 *Fonctions de la plateforme* (paragraphe pour l'utilisateur), § 6 *API* (lignes du tableau),
  section dédiée pour une grosse fonction (modèle des § 10 à 19), § *Sécurité* si besoin.
- **CLAUDE.md** : puce dans *État actuel* (ce qui marche, et « Testé uniquement avec les simulateurs » ou ce qui n'est
  pas vérifié sur matériel), *Architecture* (fichier, classes, fonctions, fichiers d'état), ligne de l'*API*, nouvelles
  *Règles à respecter*, mise à jour des *Pistes suivantes*.
- Les deux fichiers sont longs : modifier par remplacements ciblés et uniques, jamais en réécrivant tout.

## 6. Mettre en service

Relancer la vraie passerelle pour charger le code serveur (skill `yaxaanaal-passerelle`) : prévenir que la relance
**déconnecte** l'utilisateur du back-office. Un changement limité à `public/` n'exige pas de relance (fichiers relus).

## 7. Rendre compte

Message final en français, court, dans cet ordre :

```
<Une phrase : ce qui est fait ; « La passerelle a redémarré : vous êtes déconnecté, reconnectez-vous » si c'est le cas.>

## <Fonction 1> … ## <Fonction 2>   (ce que l'utilisateur voit et où, en puces)
## Essais        (chiffres : « API : 8 sur 8 », « Rôles et HTTPS : 115 sur 115 » ; défauts trouvés à l'essai et corrigés)
## Ce qu'il vous reste à faire   (actions réservées à l'utilisateur, avec le chemin dans l'interface)
Non vérifié : <matériel réel, vrais téléphones…>
[README.md](README.md) et [CLAUDE.md](CLAUDE.md) sont à jour.
```

Puis proposer la suite : la prochaine piste de la liste (*Pistes suivantes* de `CLAUDE.md`), sous forme de question
courte avec un bouton (« Oui, la 4 »). Quand l'utilisateur demande « les tâches restantes », répondre par une liste à
puces tirée des *Pistes suivantes* et des points « non vérifié » de l'*État actuel*, numérotée pour qu'il puisse choisir.

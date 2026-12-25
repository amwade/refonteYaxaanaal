# Ouvrir la supervision

La supervision montre l'état du site en direct. Elle s'ouvre avec l'adresse de la plateforme, sans compte, depuis le réseau du site.

- Depuis l'extérieur du site, une connexion est toujours demandée.
- L'administrateur peut aussi exiger une connexion sur le réseau du site.

![Le tableau de bord de la supervision](sup-tableau)

En haut, le bandeau noir donne le choix de la présentation (*Connect Home*, *Nexus*, *Control Center*) et l'heure du dernier relevé. Le nom du site, à gauche, permet de changer de site s'il y en a plusieurs. Les données sont les mêmes dans les trois présentations.

# Ce que vous voyez

| Menu | Contenu |
| *Tableau de bord* | Puissance du moment, énergie du jour, état de l'alarme, liste des équipements, bilan du jour et du mois |
| *Sites et espaces* | Les pièces du site et leurs équipements |
| *Domotique* | L'état de chaque équipement et de son interrupteur, la température, l'humidité et les mouvements des capteurs |
| *Jumeaux numériques* | Les pièces publiées, en 3D, sans commande. Seulement après connexion d'un compte autorisé |
| *Énergie* | Compteur principal, consommations, qualité électrique, groupe électrogène |
| *Sécurité* | Images des caméras, état des zones d'alarme, état des portes |

![Le compteur principal, phase par phase](sup-energie)

## Lire l'état d'un équipement

L'interrupteur montre la position du relais. Il ne se manœuvre pas depuis cet écran.

| Ce que vous voyez | Ce que cela veut dire |
| *Actif*, en vert | L'équipement est en marche pendant les horaires du site |
| *Actif hors horaires*, en orange | L'équipement est en marche alors que le site est fermé |
| *Inactif*, en gris | L'équipement est éteint, son module répond |
| *Hors ligne*, en orange | Le module ne répond plus ; l'interrupteur pâli montre qu'on ne connaît pas son état |

## Contrôle d'accès, sans nom

Les passages affichent le moyen d'identification, la porte, l'heure et le résultat. Aucun nom, matricule ni numéro de badge n'apparaît. Le pointage se limite aux nombres de présences, de retards et d'absences.

![Les passages, sans nom de personne](sup-acces)

## Sur un téléphone

Le menu passe en bas de l'écran. Faites-le glisser vers la gauche pour voir les autres rubriques.

![La supervision sur un téléphone](sup-tel|tel)

# Les écrans à laisser affichés

- **Mur de caméras** : *Sécurité*, *Vidéosurveillance*, puis *Mur de caméras*. Plusieurs caméras sur un écran, avec défilement automatique et plein écran.
- **Affichage mural** : ajoutez `/mural` à l'adresse de la plateforme. Grands chiffres, lisibles à quelques mètres. L'adresse se saisit à la main.

# Ce que la supervision ne fait pas

- Aucune commande, même avec un compte : ni équipement, ni alarme, ni porte.
- Sans connexion, aucune alerte et aucun journal.
- Aucun réglage, aucun rapport à télécharger.

Si vous avez un compte, *Se connecter* ajoute les alertes, le journal et, si votre compte y est autorisé, les pièces en 3D. Pour commander un équipement, choisissez *Ouvrir l'espace client* : toutes les fonctions de votre rôle y sont. Pensez à vous déconnecter d'un écran placé dans un lieu de passage.

# En cas de problème

| Ce que vous voyez | Ce qu'il faut faire |
| « La passerelle ne répond pas » | Les valeurs sont anciennes. La page réessaie toutes les 5 secondes ; prévenez l'administrateur si cela dure. |
| Un équipement *Hors ligne* | Son module ne répond plus : coupure de courant ou de Wi-Fi à cet endroit. |
| Un tiret à la place d'un chiffre | La mesure n'existe pas. Ce n'est pas une panne de l'écran. |
| Une page de connexion s'affiche | Vous êtes hors du réseau du site, ou l'administrateur exige une connexion. |

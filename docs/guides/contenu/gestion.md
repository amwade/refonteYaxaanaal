# Régler les horaires et les plannings

Menu *Domotique*, section *Horaires et plannings*. À faire en premier : les horaires servent aux arrêts automatiques, aux alertes et au calcul des économies.

![Horaires d'ouverture et plannings du site](ge-horaires)

1. Vérifiez le site affiché en haut à gauche.
2. Dans *Horaires d'ouverture*, cochez les jours ouverts et saisissez les heures, jusqu'à trois plages par jour. *Recopier le lundi du mardi au vendredi* évite de tout ressaisir.
3. *Enregistrer les horaires*.
4. Dans *Jours fériés*, ajoutez ceux de l'année. Les fêtes musulmanes ont une date estimée : corrigez-la à l'annonce officielle avec *Corriger la date*.
5. Dans *Périodes particulières*, ajoutez le ramadan ou les vacances. Leurs horaires remplacent la semaine type.

## Programmer l'arrêt d'un équipement

![Un arrêt quotidien et ses prochaines dates](ge-planning|fen)

*Nouveau planning* propose quatre formes :

| Forme | Effet |
| *Arrêt quotidien* | Éteint chaque jour à la même heure, sans jamais rallumer |
| *Suivre les horaires du site* | Éteint après chaque fermeture ; peut allumer avant l'ouverture |
| *Horaires du site et arrêts propres* | Ajoute des arrêts pendant l'ouverture, par exemple à midi |
| *Horaires propres à cet équipement* | Une semaine différente de celle du site |

Vérifiez toujours la liste *Prochaines actions (7 jours)* avant d'enregistrer. Une action part une seule fois : un équipement rallumé à la main reste allumé jusqu'à l'action suivante.

> *Copier aussi les arrêts dans le module* permet au module d'éteindre seul, même si la passerelle ou Internet est coupé.

# Tenir à jour les équipements et le site

## Un équipement

Fiche de l'équipement, puis *Modifier*.

![Modifier un équipement](ge-modifier|fen)

- *Seuil de marche* : en dessous de cette puissance, l'équipement est considéré à l'arrêt.
- *Redémarrage échelonné* : après une coupure de courant, les équipements repartent l'un après l'autre. Conseillé pour les climatiseurs.
- *Délestage* : rend l'équipement coupable quand le site approche de la puissance souscrite.

## Le site

*Sites et espaces*, *Sites et bâtiments*, puis *Paramétrer le site*.

![Les paramètres du site](ge-site|fen)

L'objectif mensuel, en kWh, déclenche une alerte à 80 % et une autre au dépassement.

En tête des rapports PDF et Excel figurent le logo du client à gauche, le logo de Yaxaanaal à droite, et au centre le nom du site, l'*ID client*, l'adresse et le téléphone. Un champ laissé vide n'est pas affiché. L'*ID client* est votre référence pour ce client : numéro de contrat ou de dossier, 30 signes au plus.

# Mettre une pièce en 3D

Menu *Domotique*, *Équipements* : choisissez la pièce dans la liste des espaces, puis l'onglet *Jumeau numérique*. Un administrateur doit d'abord autoriser votre compte.

1. *Importer cette pièce*, puis choisissez le paquet de l'installateur (`.yaxjumeau.json`) ou un scan en un seul fichier GLB. Le fichier est contrôlé et montré avant l'import.
2. Vérifiez le nom, le bâtiment et la pièce : seuls les équipements rangés dans cette pièce pourront être associés.
3. *Importer en brouillon*. *Annuler l'import* reste possible avant la publication.
4. Choisissez un repère, puis *Associer un équipement* : le module, son canal, et des capteurs s'il y en a.
5. Contrôlez la vue, puis *Publier*. Les opérateurs autorisés et la supervision voient alors la pièce.

![Choisir le module d'un repère](ge-jumeau|fen)

- *Modifier les repères* ajoute ou déplace un repère : touchez la surface voulue, puis *Enregistrer la position*.
- *Gérer la pièce* garde jusqu'à cinq versions. Publier une version plus ancienne revient en arrière.
- Aucune photo de la pièce n'est affichée. Celles d'un paquet restent sur la passerelle et dans le fichier téléchargé depuis *Gérer la pièce*.
- Le repère d'un réfrigérateur protège son module contre les arrêts, dès l'association.

!> Les modèles 3D ne sont pas dans la sauvegarde de la passerelle. Gardez le fichier d'origine : importé de nouveau, il remet ce qui manque.

# Suivre les coûts et les économies

## Abonnement Senelec

*Énergie*, *Senelec et Woyofal*, puis *Modifier* en face de *Abonnement Senelec*. Recopiez la catégorie qui figure sur la facture du site.

![Choisir l'abonnement du site](ge-abonnement|fen)

## Compteur prépayé Woyofal

Pour un site en prépaiement, la même page suit le crédit et les achats.

![Crédit, recharges et conseil d'achat](ge-woyofal)

1. À chaque achat, *Enregistrer une recharge* : montant, date, et énergie du ticket si vous l'avez.
2. De temps en temps, tapez 801 sur le clavier du compteur, puis *Noter le crédit lu*.

![À gauche une recharge, à droite une lecture du compteur](ge-recharge+ge-lecture)

Un bandeau orange apparaît quand le crédit estimé devient bas.

!> La plateforme ne vend pas de crédit et ne lit pas le compteur Woyofal. Le crédit affiché est une estimation à partir de votre dernière lecture. Si seuls certains équipements sont suivis, elle sous-estime la consommation.

## Économies

*Énergie*, *Économies d'énergie*. Seuls comptent les arrêts faits par la plateforme hors des horaires d'ouverture. Ces montants sont des estimations.

![Objectif et énergie évitée](ge-economies)

## Factures Senelec

*Énergie*, *Factures Senelec*, puis *Saisir une facture*. La plateforme compare la facture au compteur principal sur les mêmes dates. Un écart de quelques pour cent est normal, car le relevé n'a pas lieu à la même date. Si trop de mesures manquent, elle dit que la comparaison est impossible.

![Saisir une facture](ge-facture|large)

## Délestage

*Énergie*, *Délestage*. Trois modes : *Désactivé*, *Simulation*, *Actif*.

![Mode et seuils du délestage](ge-delestage)

@autres 1. Demandez à un administrateur de renseigner le compteur principal, puis vérifiez la puissance souscrite.
@admin 1. Renseignez le compteur principal, puis vérifiez la puissance souscrite.
2. Donnez une priorité aux équipements qui peuvent être coupés : la priorité 1 est coupée en premier.
3. Laissez le mode *Simulation* au moins deux semaines et lisez *Dernières décisions*.
4. Ne passez en *Actif* que si toutes les coupures notées étaient acceptables.

!> En mode *Actif*, la plateforme coupe réellement des équipements. N'y mettez ni matériel médical, ni serveur, ni réfrigérateur, ni équipement de sécurité.

## Groupe électrogène et anomalies

- *Groupe électrogène*, *Configurer le suivi* : choisissez le module qui reçoit le contact de l'inverseur, puis saisissez l'entretien et le carburant d'après la notice du groupe. La plateforme lit l'état du groupe ; elle ne le démarre pas.
- *Anomalies* : faites vérifier l'équipement sur place. Si l'écart est normal, *Ignorer 7 jours* ou *Autre durée* avec un motif.

# Automatiser

Menu *Automatisations*, section *Scénarios et règles*.

![Scènes rapides et règles du site](ge-regles)

## Une scène

Une scène commande plusieurs équipements d'un seul appui. Une scène marquée *À régler* ne fait rien. Dans *Réglage des scènes*, choisissez *Régler*, cochez ce qu'elle allume et ce qu'elle éteint, puis enregistrez.

![Régler une scène](ge-scene|fen)

## Une règle

![Créer une règle](ge-regle|fen)

1. *Nouvelle règle*, ou un modèle de *Partir d'un modèle*.
2. Donnez un nom qui dit ce que fait la règle.
3. Choisissez le déclencheur : une heure, l'alarme, une porte, un capteur, un équipement en marche hors horaires.
4. Choisissez l'équipement et l'action, ou seulement l'envoi d'images de caméras.
5. *Créer la règle*, puis vérifiez sa phrase dans *Mes automatisations*.

L'interrupteur d'une règle la suspend sans la supprimer. La section *Historique* donne la cause et le résultat de chaque exécution.

!> *Tester* exécute la règle pour de vrai : les équipements sont commandés et les images envoyées.

# Gérer les personnes et le pointage

## Ajouter une personne

*Sécurité*, *Contrôle d'accès*, puis *Ajouter une personne*.

![Fiche d'une nouvelle personne](ge-personne|large)

1. Saisissez le nom, le service et, s'il y en a un, le numéro de badge. Un matricule est attribué si vous laissez le champ vide.
2. Ajoutez la photo : webcam, fichier, téléphone par QR code, ou lecteur d'accès.
3. Choisissez les portes autorisées et, pour un accès temporaire, les dates.
4. *Ajouter la personne*. L'empreinte s'enregistre ensuite depuis sa fiche.
5. Vérifiez la colonne *Terminaux* : *À jour* signifie que la porte connaît la personne.

Pour un départ, passez l'état à *Accès suspendu* ou choisissez *Supprimer la personne*, qui efface aussi sa photo et ses empreintes.

!> Le visage et les empreintes sont des données personnelles sensibles. Au Sénégal, leur usage demande une autorisation préalable de la Commission de protection des données personnelles. N'enregistrez personne sans l'accord du responsable du site.

## Pointage

*Sécurité*, *Pointage*. L'arrivée est le premier passage accepté du jour, le départ le dernier.

![Le pointage du jour](ge-pointage)

- *Corriger* : ajoute une heure oubliée ou justifie une absence, avec un motif. La correction est notée au journal avec votre nom.
- *Régler les horaires* : tolérance de retard et horaires propres à un service.
- *Exporter en Excel* : le récapitulatif du mois.

![Corriger un pointage](ge-corriger|fen)

# Produire les rapports

Menu *Rapports*, section *Rapports et exports*.

![Rapports et périodes](ge-rapports)

1. Réglez d'abord les périodes et le contenu, sous les rapports.
2. Choisissez le format sur la carte du rapport : *PDF* pour lire ou imprimer, *Excel* pour travailler les chiffres, *CSV* pour un autre logiciel.

> Le PDF du contrôle d'accès ne contient aucun nom. Le classeur Excel contient le journal complet, avec les personnes : ne le transmettez qu'aux personnes autorisées.

## Données du compteur principal

![Choix du pas et de la période](ge-donnees)

1. Choisissez la période, 400 jours au plus, puis le pas : 5 min, 10 min, 15 min, 1 heure ou 1 jour. *À définir…* permet un autre pas, en minutes (multiple de 5), en heures ou en jours.
2. Choisissez *Données en Excel* ou *Données en CSV*.

Chaque ligne donne l'énergie, la part en heures de pointe, la puissance, la tension et le courant de chaque phase. Le classeur Excel du rapport du mois contient aussi une feuille *Mesures* au pas choisi.

> Les pas de 5 et 15 minutes n'existent que depuis la mise à jour qui les a ajoutés ; l'écran indique la date. Pour des mesures plus anciennes, choisissez 10 min, 1 heure ou 1 jour.

## Envoi automatique

Section *Rapports programmés*, *Programmer un rapport* : rapport, fréquence, jour, heure, format et destinataires. Les destinataires se créent d'abord dans *Alertes*, *Destinataires* (administrateur). Les rapports de mois portent sur le mois écoulé ; le journal du contrôle d'accès peut aussi partir chaque semaine.

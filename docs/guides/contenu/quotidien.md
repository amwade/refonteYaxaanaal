# Commander les équipements

Menu *Domotique*, section *Équipements*.

![Les équipements du site](op-equipements)

- L'interrupteur d'une carte allume ou éteint l'équipement. L'état affiché est celui que le module renvoie, pas celui que vous avez demandé.
- *Actif* s'affiche en vert, *Inactif* en gris. L'orange signale un équipement en marche hors horaires ou hors ligne.
- La recherche et les listes filtrent par nom, par espace et par état : *En ligne*, *Hors ligne*, *Actifs*, *Hors horaires*.
- Un module qui mesure sans commander n'a pas d'interrupteur.
@autres - Si une fenêtre demande un code, l'équipement est protégé. Le code vous est donné par l'administrateur ; cinq codes faux bloquent les commandes de cet équipement pendant 5 minutes.
@admin - Si une fenêtre demande un code, l'équipement est protégé par le *Code de commande* posé dans *Modifier* ; cinq codes faux bloquent les commandes de cet équipement pendant 5 minutes.

## Programmer un arrêt

![Choix du délai avant l'arrêt](op-arret|fen)

1. Choisissez le nom de l'équipement : sa fiche s'ouvre.
2. En bas de la fiche, choisissez *Programmer l'arrêt*.
3. Choisissez 30 minutes, 1 heure ou 2 heures, puis *Programmer*.

La fiche montre aussi les mesures du moment, l'historique sur 6 heures, 24 heures, 7 jours ou 30 jours, et la prochaine action prévue.

![La fiche d'un équipement](op-fiche|haute)

## Éteindre une pièce ou un bâtiment

![Vérifier la liste avant d'éteindre](op-eteindre|fen)

1. En bas de la page *Équipements*, dans *Totaux par espace*, choisissez *Éteindre* sur la ligne voulue.
2. Vérifiez la liste. Seuls les éclairages et les climatiseurs en marche sont cochés d'office.
3. Confirmez avec le bouton rouge, qui rappelle le nombre d'équipements.

# Voir une pièce en 3D

Menu *Domotique*, *Équipements* : choisissez la pièce dans la liste des espaces. Si elle a un jumeau numérique et que l'administrateur a autorisé votre compte, l'onglet *Jumeau numérique* apparaît après *Capteurs*. Il montre cette pièce seulement.

![Une pièce en 3D et ses équipements](op-jumeau)

- Un repère numéroté marque la place de chaque équipement. Touchez-le pour ouvrir sa fiche.
- Choisissez un équipement dans la liste : la vue se recadre sur lui.
- Faites glisser pour tourner autour de la pièce ; deux doigts ou la molette pour agrandir.
- *Tout éteindre…* ne concerne que les équipements de cette pièce. Vérifiez la liste avant de confirmer.

Un équipement protégé, comme un réfrigérateur, reste en marche. Pour l'éteindre, il faut un compte autorisé pour cet équipement et une confirmation. S'il est éteint, ne répond plus ou ne consomme plus, une alerte critique le signale : ouvrez *Alertes*, puis *Rallumer* ou allez vérifier sur place.

# Suivre l'énergie

Menu *Énergie*.

- *Vue d'ensemble* : puissance du moment, énergie et coût estimé du jour.
- *Compteur principal* : mesures de l'arrivée électrique du site, par phase, et puissance souscrite.
- *Consommations* : par jour, par espace et par équipement, avec la part hors horaires en orange.
- *Qualité électrique* : tension, coupures de courant et leur durée.
- *Groupe électrogène* : état et heures de marche, si le suivi est configuré.
- *Anomalies* : équipements dont la consommation s'écarte de l'habitude.

![Le compteur principal](op-compteur)

Plus bas, les courbes couvrent 24 heures ou 7 jours : *Puissance*, *Tension* et *Courant*. Sur un compteur triphasé, *Puissance par phase* trace L1, L2 et L3 séparément ; un tableau donne la moyenne, le minimum et le maximum de chaque phase.

![La puissance de chaque phase sur 24 heures](op-phases)

> Le compteur principal mesure tout le site. Les équipements suivis en font partie : leurs chiffres ne s'y ajoutent pas. Les montants sont des estimations ; seul le compteur de la Senelec fait foi.

# Surveiller les caméras

Menu *Sécurité*, section *Vidéosurveillance*.

![Les caméras du site](op-cameras)

- *Vidéo en direct* ou *Images fixes* : le second choix demande moins de débit.
- *Mur de caméras* : plusieurs caméras sur un écran, sans commande.
- *Détails* : la caméra en grand, ses sorties relais et *Contrôler* pour l'orienter, si elle le permet.

# Armer et désarmer l'alarme

Menu *Sécurité*, section *Alarme intrusion*. Il faut le **code de commande** de la centrale, de 4 à 8 chiffres.

![L'état de la centrale et de ses zones](op-alarme)

![Armer la centrale](op-armer|fen)

1. Vérifiez qu'aucune porte ou fenêtre n'est ouverte dans le tableau des zones.
2. Choisissez *Armer*, en face du système entier ou d'une partition.
3. Choisissez *Total* (toutes les zones) ou *Partiel* (les zones marquées « ignorée en partiel » ne sont pas surveillées).
4. Saisissez le code, puis *Confirmer*. Sortez pendant la temporisation.
5. Attendez que l'écran affiche le nouvel état avant de vous éloigner.

Pour désarmer, suivez le même chemin avec *Désarmer*.

- *Contourner* retire une zone de la surveillance, par exemple une fenêtre qui ferme mal. *Rétablir* la remet. Prévenez le responsable du site.
- Les sorties de la centrale (gâche, éclairage) demandent aussi le code.
- Cinq codes faux bloquent les commandes de l'alarme pendant 5 minutes.

!> La plateforme commande la centrale ; elle ne la remplace pas. En cas d'intrusion ou d'incendie, appliquez d'abord les consignes du site et appelez les secours.

# Ouvrir une porte et suivre les passages

Menu *Sécurité*, section *Contrôle d'accès*.

![Les portes et les passages du site](op-acces)

1. En face de *Serrure*, choisissez *Ouvrir la porte*.
2. Vérifiez le nom de la porte, puis *Confirmer*. La serrure se referme après le délai réglé dans le terminal.

- *Porte maintenue ouverte* laisse la serrure déverrouillée jusqu'à ce que vous l'arrêtiez. Une alerte le rappelle tant que cela dure.
- *Passages récents* donne la personne, la porte, l'heure et le résultat. La liste se filtre sur *Refus et alarmes de porte*.
- Chaque ouverture à distance est inscrite au journal avec votre nom.

# Traiter les alertes

Menu *Alertes*, ou la cloche.

![Les alertes à traiter et le journal du site](op-alertes)

- *Prendre en charge* : vous dites aux autres que vous vous en occupez. L'alerte reste ouverte jusqu'à ce que sa cause disparaisse.
- *Libérer* : vous rendez l'alerte à quelqu'un d'autre.
- *Reporter 1 h* : l'alerte revient si la cause est toujours là. Une alerte critique d'alarme ou de contrôle d'accès ne se reporte pas.
- Choisir le titre de l'alerte ouvre sa fiche, avec des reports de 4 et 24 heures quand ils sont permis.

@autres Une alerte critique d'alarme ou de contrôle d'accès restée sans réponse peut être envoyée à une seconde personne, selon les réglages de l'administrateur.
@admin Une alerte critique d'alarme ou de contrôle d'accès restée sans réponse peut être envoyée à un destinataire de *Second niveau*.

Sous les alertes, le journal liste les commandes et les événements du site. *Tout marquer comme lu* ne supprime rien.

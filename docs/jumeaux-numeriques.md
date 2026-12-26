# Jumeaux numériques : guide d'installation et d'utilisation

Pour la personne qui met une pièce en 3D en service (administrateur ou gestionnaire de site) et pour celle qui l'utilise.
Le fonctionnement technique, le déploiement et le retour arrière sont dans [refonte/JUMEAUX.md](refonte/JUMEAUX.md).

## Ce que montre la page

Le jumeau numérique s'ouvre depuis la pièce : *Domotique*, *Équipements*, choisissez la pièce dans la liste des espaces, puis l'onglet *Jumeau numérique*, entre *Capteurs* et *Horaires et plannings*. Sans pièce choisie, l'onglet n'apparaît pas.

La pièce s'affiche en 3D, avec un repère numéroté à la place de chaque équipement.

- Un repère ouvre la fiche de l'équipement : état, puissance, heure du dernier relevé, interrupteur si le compte peut commander.
- Un équipement choisi dans la liste recadre la vue sur lui.
- La liste *Rendu* propose l'intérieur 3D ou le scan d'origine ; la liste *Murs* règle la coupe des murs.
- Sur un poste sans 3D, un plan 2D et la même liste d'équipements remplacent la vue.

Les états et les puissances sont ceux des modules. Rien n'est affiché pour ce qui n'est pas mesuré. Aucune photo de la pièce n'est montrée, à personne.

La supervision montre la même page sans aucune commande, et seulement à un compte autorisé qui s'est connecté.

## 1. Autoriser les comptes

Ces images montrent l'intérieur des lieux. **Personne ne les voit d'office, même un administrateur.**

1. Choisissez une pièce dans *Domotique*, puis *Jumeau numérique* et *Comptes autorisés* (administrateur).
2. Cochez les comptes concernés, le vôtre compris. L'effet est immédiat.

L'autorisation vaut pour toutes les pièces d'un seul site. L'accès support ne peut pas la recevoir. Un opérateur autorisé ne voit que les pièces publiées.

Pour couper ces images hors du site : *Administration*, *Utilisateurs et rôles*, partie *Accès depuis Internet*, ligne *Pièces en 3D*. Ce réglage limite les gestionnaires et les opérateurs, pas les administrateurs autorisés.

## 2. Importer les deux pièces

Les paquets de l'espace familial et de la cuisine sont sur l'ordinateur du projet, hors du dépôt :

```
Yaxaanaal_Jumeaux_Claude_Code/conversion/paquets/famille.yaxjumeau.json
Yaxaanaal_Jumeaux_Claude_Code/conversion/paquets/cuisine.yaxjumeau.json
```

Pour chacun des deux :

1. Dans *Domotique*, choisissez le site, puis la pièce, puis *Jumeau numérique* et *Importer cette pièce*. Le site, le bâtiment et la pièce sont repris : vérifiez-les.
2. Choisissez le fichier. La passerelle le contrôle, puis l'aperçu et le bilan s'affichent. Rien n'est encore enregistré.
3. Vérifiez le nom, le bâtiment et les pièces. **Le bâtiment et la pièce doivent être ceux où les équipements sont rangés dans *Domotique*** : seuls les équipements de cette pièce pourront être associés.
4. *Importer en brouillon*. Seuls les gestionnaires autorisés voient un brouillon.

*Annuler l'import* reste possible tant que la pièce n'est pas publiée. Un même fichier ne s'importe qu'une fois par site.

## 3. Associer les cinq modules

Chaque module doit d'abord être ajouté dans *Domotique*, avec son bâtiment et sa pièce.

| Pièce | Repère | Ce qu'il faut choisir | Ce qui s'affiche |
|---|---|---|---|
| Espace familial | Fontaine à eau noire | Le module de sa prise | État du relais, puissance |
| Espace familial | Téléviseur | Le module de sa prise | Alimentation et puissance. L'état propre du téléviseur n'est pas connu |
| Espace familial | Lampe du salon | Le module de la lampe | Marche, arrêt ; intensité si le module est un variateur |
| Cuisine | Réfrigérateur | Le module de sa prise ; un capteur de température s'il y en a un | État, puissance, énergie ; température si un capteur est associé |
| Cuisine | Lampe de cuisine | Le module de la lampe ; un capteur de luminosité s'il y en a un | Marche, arrêt ; intensité et lux s'ils sont disponibles |

Pour chaque repère :

1. Dans la liste *Équipements*, choisissez le repère, puis *Associer un équipement*.
2. Choisissez le *Module*. Le modèle, l'adresse et l'état affichés dessous permettent de vérifier que c'est le bon.
3. Si le module a plusieurs relais, choisissez aussi le *Canal du module*.
4. Cochez les *Capteurs séparés* s'il y en a, puis *Enregistrer*.
5. Vérifiez sur place : allumez l'équipement à son interrupteur ou à sa prise, et regardez quel repère change d'état.

Pour changer de module plus tard : *Modifier les repères*, puis *Association* sous le repère.

Un repère sans module affiche *À associer*. Un module ne peut servir qu'à un seul repère : sa puissance serait comptée deux fois.

> Si un module manque dans la liste, il est rangé dans une autre pièce. Corrigez sa pièce dans *Domotique*, ou les pièces du jumeau dans *Gérer la pièce*.

### Le réfrigérateur

À l'association, son module est **protégé contre les arrêts**. Ni « Tout éteindre », ni planning, minuterie, scénario, scène, délestage ou console centrale ne peut l'éteindre.

- Pour permettre un arrêt à la main : fiche de l'équipement, *Protection contre les arrêts*, *Régler*, puis cochez les comptes autorisés. Une confirmation est demandée à chaque arrêt.
- La protection reste en place si le repère est dissocié. Seul un administrateur la retire.
- Si le module attend un redémarrage échelonné ou si une minuterie est en cours, l'association est refusée avec la raison : retirez ce réglage, puis recommencez.
- L'interrupteur du mur, le bouton du module et l'application du fabricant ne sont pas bloqués.

### Être prévenu

Une alerte critique part dans trois cas :

- l'équipement protégé est **éteint**. Après un arrêt à la main par un compte autorisé, vous avez 30 minutes pour le rallumer ;
- son module est **injoignable** depuis 2 minutes ;
- il est allumé mais **ne consomme plus** depuis 2 heures. Ce délai se règle dans *Protection contre les arrêts*, de 30 minutes à 8 heures, ou *Pas d'alerte*.

L'alerte est dans *Alertes*, avec *Rallumer* s'il est éteint. Pour la recevoir par Telegram ou e-mail, ajoutez un destinataire du module énergie dans *Alertes*, *Destinataires*.

L'alerte se fonde sur la puissance, pas sur la température. Un réfrigérateur en panne qui consomme encore plus de 3 W n'est pas signalé.

La même protection peut être posée sur un autre équipement, par exemple un serveur ou un congélateur.

## 4. Contrôler, puis publier

1. Parcourez les points de vue et comparez avec la pièce.
2. Pour corriger la place d'un repère : *Modifier les repères*, *Déplacer*, touchez la surface voulue, puis *Enregistrer la position*. *Annuler la dernière modification* et *Position initiale* reviennent en arrière.
3. *Publier*. Les opérateurs autorisés et la supervision voient alors la pièce.

Si un autre poste a modifié le même repère entre-temps, l'enregistrement est refusé et la position à jour s'affiche.

## 5. Éteindre une pièce

*Tout éteindre…* ne concerne que les équipements associés à la pièce affichée. La liste exacte s'affiche avant la confirmation. Un équipement protégé y figure comme laissé en marche.

Une commande part une seule fois. L'écran attend la réponse du module et affiche la raison d'un échec. Rien n'est renvoyé automatiquement.

## 6. Ajouter une troisième pièce

Il suffit d'un scan exporté depuis le téléphone, **en un seul fichier GLB** : 40 Mo et 1,5 million de triangles au plus.

1. Rangez d'abord les équipements dans la bonne pièce, dans *Domotique*.
2. Choisissez cette pièce dans *Domotique*, puis *Jumeau numérique* et *Importer cette pièce*. Choisissez le fichier GLB et donnez un nom (par exemple « Chambre »).
3. Si le bandeau *Sol du scan à corriger* s'affiche, choisissez *Voir la correction*, puis *Corriger dans une copie*. Le scan reçu ne change pas.
4. *Modifier les repères* : écrivez le nom de l'équipement, *Ajouter*, touchez sa place dans la vue, puis *Enregistrer la position*.
5. *Associer* chaque repère, *Terminer*, contrôlez, puis publiez.

Une pièce importée d'un scan seul a deux points de vue, *Ensemble* et *Vue de dessus*. *Enregistrer cette vue* en ajoute jusqu'à huit. Le mobilier refait et les états de lampe allumée des deux premières pièces demandent un paquet préparé : voir [refonte/JUMEAUX.md](refonte/JUMEAUX.md).

Un réfrigérateur ajouté à la main n'est pas reconnu comme tel : posez sa protection depuis sa fiche.

## 7. Remplacer un scan ou revenir en arrière

*Gérer la pièce*, *Importer une nouvelle version*.

- La version publiée reste affichée aux autres comptes tant que la nouvelle n'est pas publiée.
- Les associations sont gardées. Les positions sont à contrôler une par une : *Position correcte* ou *Déplacer*.
- Pour revenir en arrière, publiez la version d'avant dans la liste *Versions*. Rien n'est effacé.
- Cinq versions au plus par pièce.

*Archiver* retire la pièce de l'affichage et garde tout. *Supprimer la pièce* efface les versions, les repères et les photos venues avec le paquet ; les équipements restent dans *Domotique*.

Un jumeau dont le nom de pièce n'existe plus dans *Domotique* n'a plus d'onglet. Les gestionnaires autorisés le retrouvent sous le jumeau d'une autre pièce, dans *Jumeaux sans pièce* : *Gérer la pièce* permet de le ranger.

## 8. Échanger les positions des repères

*Modifier les repères*, *Exporter les repères* : fichier JSON, en mètres, axe vertical Y. *Importer des repères* demande le repère de la pièce qui reçoit chaque position. Un fichier venu d'un autre scan est refusé. Aucune association ne vient d'un fichier.

## 9. Sauvegarder et restaurer

La sauvegarde de la passerelle contient les fiches : noms, versions, positions, associations. **Elle ne contient ni les modèles 3D ni les photos des paquets**, pour que ces images ne partent pas par Telegram ou par e-mail avec une sauvegarde automatique.

- **Gardez les fichiers d'origine**, ou téléchargez le paquet de chaque pièce : *Gérer la pièce*, *Fichier de la pièce*, *Télécharger*. Rangez-les sur un disque que vous seul pouvez lire.
- Sur la même passerelle, une restauration laisse les modèles et les photos en place.
- Les photos d'un paquet restent sur la passerelle et dans le paquet téléchargé, sans être affichées. Pour ne pas en avoir du tout, importez un paquet préparé sans photos.
- Sur un autre ordinateur, restaurez la sauvegarde, puis *Gérer la pièce*, *Importer une nouvelle version* avec le même fichier. La fenêtre annonce combien de fichiers manquent : choisissez *Remettre les fichiers*. Repères, associations et versions ne changent pas.

## 10. En cas de problème

| Ce que vous voyez | Ce qu'il faut faire |
|---|---|
| « Accès non ouvert à ce compte » | Un administrateur coche le compte dans *Comptes autorisés*. |
| « Pièces en 3D non autorisées depuis Internet » | Le contenu est réservé au réseau du site, voir la partie 1. |
| L'onglet *Jumeau numérique* n'apparaît pas | Choisissez d'abord la pièce dans *Équipements*. Pour un opérateur, il faut aussi un compte autorisé et une pièce publiée. |
| Un opérateur ne voit pas la pièce | Elle est en brouillon : publiez-la. Archivée : *Gérer la pièce*, *Sortir des archives*. |
| « Fichier absent de cette passerelle » | Importez de nouveau le fichier d'origine, voir la partie 9. |
| La vue 3D est remplacée par un plan | Le poste n'a pas la 3D, ou elle a échoué : *Réessayer la 3D*. Les commandes restent possibles depuis la liste. |
| « À associer » | Aucun module n'est choisi pour ce repère. |
| « Positions à contrôler » | Le scan a changé : *Contrôler*, puis *Position correcte* ou *Déplacer* pour chaque repère. |
| « Est protégé contre les arrêts » | Votre compte n'est pas autorisé à éteindre cet équipement. |
| Fichier refusé à l'import | Le message donne la raison : taille, format, fichier abîmé, image liée hors du fichier. Exportez le scan en GLB, tout en un. |

## Ce que la page ne fait pas

- Elle ne montre pas l'ouverture de la porte du réfrigérateur : aucun capteur de contact n'est pris en charge par la plateforme.
- La clarté de la vue 3D est un effet de rendu, pas une mesure. Les lux ne s'affichent qu'avec un capteur.
- L'affichage mural `/mural`, ouvert sans compte, ne montre pas les pièces en 3D. L'onglet *Jumeau numérique* de la supervision s'affiche sur un grand écran après connexion d'un compte autorisé.
- Les deux scans ne sont pas raccordés entre eux : chaque pièce a son propre repère.

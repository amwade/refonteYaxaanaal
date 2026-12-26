# Trouver les réglages d'administration

L'administrateur voit deux rubriques de plus : *Maintenance* et *Administration*.

![Le tableau de bord d'un administrateur](ad-tableau)

!> La présentation *Connect Home* ne montre pas la rubrique *Administration*. Si elle manque, choisissez *Nexus* ou *Control Center* dans le bandeau noir.

## Créer le premier compte

Sur une passerelle neuve, la page de connexion propose *Créer le compte administrateur*.

1. Ouvrez-la sur l'ordinateur de la passerelle, ou sur un poste du même réseau avec le *Code de mise en service* remis par l'installateur. Depuis Internet, c'est refusé.
2. Saisissez le nom, l'identifiant, le mot de passe et une adresse e-mail.
3. *Créer le compte et se connecter*.

Si vous remplacez une passerelle existante, choisissez plutôt *Restaurer une sauvegarde* sur cette page.

## Mettre un site en service

1. Changez votre mot de passe et activez la double authentification.
2. Choisissez la phrase de sauvegarde et activez les sauvegardes automatiques.
3. Vérifiez le nom du site, ses horaires et son abonnement Senelec.
4. Ajoutez le compteur principal, puis les équipements, les caméras, la centrale et les terminaux.
5. Réglez les destinataires des alertes et envoyez un message d'essai.
6. Créez un compte par personne, avec le rôle le plus limité qui suffit.
7. Lancez un diagnostic et téléchargez une première sauvegarde.

# Gérer les comptes

*Administration*, *Utilisateurs et rôles*.

![Les rôles et les comptes](ad-comptes)

## Créer un compte

![Un nouveau compte](ad-compte|fen)

1. *Ajouter un compte* : nom, identifiant, mot de passe d'au moins 8 caractères.
2. Ajoutez l'adresse e-mail : elle permet à la personne de récupérer seule son mot de passe.
3. Choisissez le rôle, puis *Créer le compte*.
4. Donnez le mot de passe de vive voix. La personne le change à sa première connexion.

## Modifier un compte

![Les actions sur un compte](ad-modifier-compte|fen)

- *Changer le rôle* : ferme les sessions ouvertes de la personne. Personne ne change son propre rôle.
- *Sites permis* : limite le compte à certains sites. Le compte n'a alors plus accès aux anomalies, au groupe électrogène, aux automatisations, aux personnes du contrôle d'accès, au pointage ni aux rapports programmés.
- *Réinitialiser le mot de passe* : si la personne l'a oublié.
- *Accès depuis Internet* : une exception à la règle générale décrite plus bas.
- *Supprimer le compte* : dès qu'une personne quitte le site.

## Sécurité des comptes

- *Double authentification exigée des administrateurs* : activez-la d'abord sur votre compte.
- *Accès depuis Internet* : pour chaque site et chaque rôle, choisissez si le contenu de la vidéo, de l'alarme et du contrôle d'accès est visible hors du site. Sans autorisation, le compte ne voit que l'état et ne commande rien. Les administrateurs ne sont jamais limités.

![Contenu visible depuis Internet, par site et par rôle](ad-internet)

- *Accès support* : ouvre un compte temporaire, de 1 à 7 jours, pour le fournisseur. Son mot de passe n'est affiché qu'une fois. Fermez l'accès dès la fin de l'intervention.

![Ouvrir un accès au support](ad-support|fen)

## Pièces en 3D

Ces images montrent l'intérieur des lieux. Aucun compte ne les voit d'office, pas même le vôtre.

![Les comptes autorisés pour un site](ad-jumeau|fen)

*Domotique*, *Équipements* : choisissez une pièce, puis *Jumeau numérique*, *Comptes autorisés*, et cochez les personnes concernées. L'autorisation vaut pour toutes les pièces du site. L'accès support ne peut pas être autorisé. Dans *Accès depuis Internet*, la ligne *Pièces en 3D* réserve ces images au réseau du site.

# Ajouter le matériel

## Un équipement

*Domotique*, *Équipements*, puis *Ajouter un appareil*.

![Ajouter un équipement. La liste des modules trouvés est vidée sur cette image](ad-ajout|fen)

1. La recherche liste les modules présents sur le réseau. Choisissez celui que vous venez de poser.
2. Donnez un nom qui dit ce qui est branché, par exemple « Climatiseur salle 3 », et non le nom du module.
3. Indiquez la catégorie, le bâtiment, l'espace et le site.
4. *Ajouter*. La connexion est essayée avant l'ajout. Un module à deux relais donne deux équipements.

Pour un module sans passerelle sur place, choisissez le protocole *WebSocket · par Internet*. Un code de raccordement s'affiche une seule fois ; il se colle dans l'outil de raccordement, sur un ordinateur branché au réseau du site.

Pour protéger un équipement sensible, posez un *Code de commande* dans *Modifier*. Il est demandé à tous, administrateurs compris. Les arrêts automatiques ne le demandent pas.

## Protéger un équipement contre les arrêts

Pour un réfrigérateur ou un serveur : fiche de l'équipement, *Protection contre les arrêts*, *Protéger*. Aucun arrêt groupé, planning, minuterie, scénario ni délestage ne peut plus l'éteindre. Cochez les comptes qui gardent le droit de l'éteindre à la main, avec confirmation.

Une alerte critique part s'il est éteint, s'il ne répond plus, ou s'il est allumé sans consommer depuis 2 heures. Ce délai se règle dans la même fenêtre : un réfrigérateur fait des pauses, ne descendez pas sous 1 heure sans l'avoir observé.

> L'interrupteur du mur et le module lui-même ne sont pas bloqués : c'est l'alerte qui vous prévient.

## Le compteur principal

*Énergie*, *Compteur principal*, puis *Ajouter le compteur*. Un seul par site. Pour changer un réglage ensuite : *Configurer*.

Choisissez le *Type de compteur* d'après l'arrivée électrique du site :

- *Monophasé (L + N)* : une phase et un neutre.
- *Triphasé (L1, L2, L3)* : trois phases.

La plateforme ne le devine pas, et refuse un type que le module ne mesure pas. Les courbes, le détail et les rapports suivent ce choix. Recopiez ensuite les valeurs de la facture avec *Abonnement*.

Compteur Wi-Fi réglé avec une application mobile : *Type de connexion*, *Compteur Wi-Fi à clé locale*, puis *Rechercher*. Il faut son identifiant et sa clé locale, un code de 16 signes que l'installateur lit sur le site de développement de l'application. Ce type de compteur est monophasé seulement.

Même compteur, sans passerelle ni boîtier sur le site : *Le compteur est*, *lu par le service en ligne de son fabricant, sans boîtier*. L'installateur donne le centre de données, l'Access ID, l'Access Secret et le Device ID. Les mesures arrivent avec 5 à 40 minutes de retard ; leur heure est toujours affichée, et le délestage n'est pas possible. L'abonnement d'essai de ce service est réservé à un usage non commercial et se prolonge chez le fabricant : à sa fin, une alerte « Lecture de … refusée » le dit.

![Configurer le compteur principal](ad-compteur|fen)

!> La pose d'un compteur dans un tableau électrique revient à un électricien. Retirer le compteur de la plateforme efface ses mesures et ses factures.

## Caméra, centrale et terminal

| Matériel | Où | À préparer |
| Caméra | *Sécurité*, *Vidéosurveillance*, *Ajouter une caméra* | Identifiant et mot de passe de la caméra |
| Centrale d'alarme | *Sécurité*, *Alarme intrusion*, *Ajouter une centrale* | Compte administrateur ou installateur de la centrale, et un code de commande à choisir |
| Terminal d'accès | *Sécurité*, *Contrôle d'accès*, *Ajouter un terminal* | Compte administrateur du terminal |

!> Vérifiez le mot de passe avant de valider. Beaucoup d'appareils se bloquent après quelques essais erronés : la plateforme n'en fait qu'un, puis attend 5 minutes.

*Lier des caméras*, dans *Alarme intrusion*, joint l'image des caméras choisies à l'alerte d'une zone.

## Un autre site

*Sites et espaces*, *Sites et bâtiments*, puis *Ajouter un site*. Chaque site a ses horaires, son tarif et sa partie du bilan. *Rattacher des appareils* y déplace ceux qui existent déjà. Un site ne se retire que vide.

![Ajouter un site](ad-site|fen)

# Envoyer les alertes

*Alertes*, *Destinataires*. Sans destinataire, les alertes restent à l'écran.

![Canaux et destinataires](ad-destinataires)

## Préparer un canal

![À gauche Telegram, à droite la messagerie](ad-telegram+ad-messagerie)

- **Telegram** : *Connecter un bot*, puis suivez les trois étapes de la fenêtre. Le jeton du bot est un secret.
- **E-mail** : *Régler*, puis saisissez le serveur d'envoi de votre messagerie. Ce réglage sert aussi aux codes de mot de passe oublié.

## Ajouter un destinataire

![Choisir ce que reçoit un destinataire](ad-destinataire|haute)

1. *Ajouter un destinataire*, puis choisissez le canal et la personne ou le groupe.
2. Choisissez les alertes : urgentes seulement, avec les avertissements, ou toutes.
3. Choisissez les modules et les sites.
4. Cochez, si besoin, le bilan mensuel et les sauvegardes chiffrées.
5. *Ajouter*, puis *Envoyer un essai* sur sa ligne, et vérifiez que le message arrive.

Un destinataire de *Second niveau* reçoit seulement les alertes que personne n'a prises en charge dans le délai choisi. Les messages ne contiennent ni nom de personne ni adresse IP.

# Sauvegarder et restaurer

*Administration*, *Système et sauvegardes*.

![Infrastructure et sauvegarde chiffrée](ad-systeme)

![À gauche la phrase de sauvegarde, à droite la restauration](ad-phrase+ad-restaurer)

1. *Choisir la phrase*, 12 caractères au moins. Écrivez-la sur papier et rangez-la hors du site de la passerelle.
2. Activez *Sauvegardes automatiques*, choisissez la fréquence et un dossier sur un autre disque.
3. *Sauvegarder maintenant*, puis téléchargez le fichier et gardez-en une copie ailleurs.

!> Personne ne peut retrouver une phrase perdue, pas même le support. Les sauvegardes deviennent alors illisibles.

Les modèles 3D des pièces ne sont pas dans la sauvegarde : gardez leurs fichiers d'origine.

Pour restaurer : *Restaurer*, le fichier, la phrase, puis *Vérifier la sauvegarde*. Un résumé s'affiche avant de confirmer. La restauration remplace tout le contenu de la passerelle et la redémarre.

# Entretenir la plateforme

## Diagnostic

*Maintenance*, *Inventaire et diagnostics*, puis *Lancer un diagnostic*. Il interroge les appareils sans rien modifier.

![Résultat d'un diagnostic](ad-diagnostic|haute)

À faire chaque mois, et après toute coupure de courant longue. Notez les travaux prévus dans *Interventions*.

## Accès à distance

*Administration*, *Passerelles et intégrations*, partie *Accès à distance et HTTPS*.

- *Installer le certificat* : à faire une fois sur chaque téléphone et chaque ordinateur quand la passerelle utilise son propre certificat.
- *Connexion exigée pour la supervision* : à cocher si le réseau du site est partagé avec des visiteurs.

!> N'ouvrez jamais sur Internet le port HTTP de la passerelle. Seul le port HTTPS peut l'être.

## Relevé d'usage de l'abonnement

Même page, partie *Console de l'éditeur*. Saisissez l'adresse et la clé `YAXS1-` remises par votre fournisseur, puis *Activer le relevé*. Seuls partent la version et trois nombres : sites, équipements, équipements en ligne. Le fournisseur ne peut rien commander.

![Le relevé d'usage activé](ad-releve)

## Console centrale

Ne confondez pas avec la partie précédente. La *Console centrale* regroupe plusieurs passerelles du même client. *Rattacher à une console* demande une clé `YAX1-`, valable 24 heures. Les commandes à distance restent refusées tant que vous ne les permettez pas.

## Grille tarifaire

*Énergie*, *Senelec et Woyofal*, *Ouvrir la grille*. À mettre à jour à chaque nouvelle grille officielle : elle vaut pour tous les sites dont les prix ne sont pas saisis à la main.

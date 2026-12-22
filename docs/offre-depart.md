# Offre de départ Yaxaanaal (fiche à compléter)

Fiche à remettre à un client qui découvre la plateforme. Les prix, la durée d'engagement et les horaires du support sont entre crochets
`[…]` : ils viennent de vous, rien n'a été inventé. Le contrat (`docs/gabarit-contrat.md`), le parcours d'installation
(`docs/mise-en-service-client.md`) et la liste du matériel compatible (`docs/catalogue-equipements.md`) accompagnent cette fiche.
Supprimer ce paragraphe et la dernière section (« Pour vous, avant l'envoi ») avant de l'envoyer.

---

## Yaxaanaal : suivre et réduire la consommation électrique de vos bâtiments, et surveiller vos sites

**Pour qui.** Entreprises, hôtels, administrations et établissements publics du Sénégal qui veulent savoir ce que consomment leurs
bâtiments, couper ce qui reste allumé hors horaires, et regrouper vidéosurveillance, alarme et contrôle d'accès dans une seule interface.

### Ce que vous obtenez

| Module | Ce que vous voyez et faites |
|---|---|
| Domotique et énergie | Consommation de chaque équipement (climatiseur, éclairage, prise) par bâtiment et par pièce ; arrêt programmé hors horaires ; alerte quand un équipement marche hors horaires ; coupures de courant et tensions anormales ; bilan mensuel de l'énergie évitée en FCFA |
| Compteur général | Puissance maximale, heures de pointe, dépassement de la puissance souscrite, rapport mensuel en PDF et Excel |
| Vidéosurveillance | Caméras en direct, mur de caméras, orientation des caméras orientables, détection de personnes et de véhicules (option) |
| Alarme | État, armement et désarmement d'une centrale Hikvision AX PRO |
| Contrôle d'accès | Portes, personnes autorisées, passages, ouverture à distance, pointage des arrivées et départs |

Tout est consultable depuis un ordinateur ou un téléphone. Les alertes et le bilan arrivent par Telegram ou par e-mail. Les rapports sont
fournis en PDF et en Excel, avec des courbes et une interprétation des chiffres. La supervision (affichage mural, tableau de bord) est en
lecture seule et ne montre ni nom de personne ni adresse technique. Les commandes passent par un compte du back-office, avec des rôles
(administrateur, gestionnaire de site, opérateur) et la double authentification.

### Quatre formules

| Formule | Pour quel site | Ce qui est installé | Modules |
|---|---|---|---|
| **A. Modules par Internet** | Un site qui n'a que des modules de mesure et de relais et aucun PC allumé en permanence | Rien sur place que les modules, raccordés par Internet à un serveur que nous gérons | Domotique et énergie |
| **B. Site complet** | Caméras, alarme ou contrôle d'accès sur place | Une passerelle (PC ou Raspberry Pi) sur le réseau du site | Les quatre |
| **C. Site complet avec serveur en ligne** | Un site qui veut tout consulter depuis Internet sans ouvrir de port | Un boîtier sur le réseau du site et un serveur que nous gérons | Les quatre (les terminaux ZKTeco sont exclus) |
| **D. Plusieurs sites** | Plusieurs bâtiments ou entités | Une passerelle par site et une console centrale | Selon chaque site |

### Ce qui est inclus

- Installation et mise en service sur site, avec réception en votre présence (liste de contrôle signée).
- Création des comptes, double authentification des administrateurs, réglage des horaires du site, des jours fériés du Sénégal et du tarif d'électricité.
- Ajout et réglage des appareils de la liste de matériel compatible.
- Alertes et bilan mensuel par Telegram ou e-mail, rapports en PDF et Excel.
- Sauvegardes chiffrées automatiques.
- Mises à jour de la plateforme.
- Support : [jours, heures, canal, délai de réponse].
- [Formation du personnel : durée et contenu, ou « non incluse »].

### Ce qui n'est pas inclus

- Les modules, caméras, centrales, terminaux, câbles, onduleurs et le matériel électrique, sauf [matériel fourni dans le devis].
- Les travaux d'électricité : l'installation d'un module dans un tableau est faite par un électricien qualifié [ou : par notre équipe, au tarif du devis].
- La connexion Internet et le réseau du site.
- Les autorisations et déclarations légales (voir plus bas).
- Les appareils absents de la liste compatible : ils se vérifient avant tout engagement.

### Ce dont nous avons besoin de votre côté

- Un responsable du site et les personnes qui reçoivent les alertes.
- Les horaires d'ouverture, la facture d'électricité (abonnement, puissance souscrite, heures de pointe) et la liste des équipements à suivre.
- L'accès au site, au tableau électrique et au réseau, et la réservation des adresses du matériel dans votre routeur.
- Formules B à D : une machine allumée en permanence, reliée par câble au réseau des appareils.
- Un accord écrit pour les essais de commande (coupure d'un climatiseur, ouverture d'une porte).

### Ce qu'il faut savoir avant de s'engager

- **Autorisations.** La biométrie (visage, empreinte), la vidéosurveillance et la détection de personnes ou de plaques demandent une autorisation
  de la CDP (loi n° 2008-12) avant usage. Avec un serveur hébergé hors du Sénégal, le transfert des données doit être déclaré. Nous les aidons à préparer
  le dossier ; la démarche et la responsabilité sont les vôtres.
- **Économies.** Les économies affichées sont des estimations prudentes (uniquement le temps hors horaires, coupures faites par la plateforme).
  Elles ne remplacent ni la facture de l'électricité ni un audit énergétique. Les prix des abonnements du catalogue sont à comparer à votre facture.
- **Sécurité des biens.** La plateforme ne remplace ni une alarme certifiée, ni un système incendie, ni une télésurveillance.
- **Matériel.** Les caméras, centrales, terminaux et compteurs sont vérifiés sur votre matériel pendant la mise en service ; un appareil qui ne passe pas la
  vérification peut être exclu du périmètre. Le fonctionnement sans Internet dépend de la formule : en formule A, sans Internet ou sans courant, la commande
  à distance est impossible.
- **Données.** Vos données restent sur votre passerelle (formules B et D) ou sur le serveur que nous gérons (formules A et C), selon le contrat.
  À la fin du contrat, une sauvegarde complète vous est remise puis les données hébergées sont supprimées.

### Prix

| Poste | Prix |
|---|---|
| Installation et mise en service, par site | [ ] FCFA |
| Abonnement mensuel, formule A | [ ] FCFA par mois et par site |
| Abonnement mensuel, formule B | [ ] FCFA par mois et par site |
| Abonnement mensuel, formule C | [ ] FCFA par mois et par site |
| Abonnement mensuel, formule D (console centrale) | [ ] FCFA par mois, en plus des sites |
| Détection de personnes et de véhicules (option) | [ ] FCFA par mois et par caméra |
| Matériel fourni (modules, boîtier, passerelle) | selon devis |
| Déplacement hors de [zone] | [ ] FCFA |

Durée d'engagement : [ ] mois. Paiement : [échéances]. Validité de l'offre : [ ] jours. Prix hors taxes ou toutes taxes comprises : [ ].

### Étapes

1. Visite du site et liste du matériel existant.
2. Devis précis avec la formule choisie.
3. Signature du contrat.
4. Installation et mise en service.
5. Réception avec le responsable du site.
6. Premier bilan mensuel relu avec vous.

---

## Pour vous, avant l'envoi (à retirer)

- **Prix et durée** : tous les crochets sont à remplir. Aucun prix n'est proposé.
- **Éléments de coût connus**, pour calculer vos prix, jamais à donner au client : serveur loué environ 5 € par mois (README § 24) ; environ 15 Mo par
  jour et par module sur l'Internet du site en formule A (mesuré sur un module, README § 23) ; une copie du serveur par client.
- **Détection de personnes et de véhicules** : essayée sur une caméra du bureau seulement, la charge à 19 caméras n'est pas mesurée ; ne la vendre qu'après mesure. Le
  détecteur de plaques repose sur une architecture sous licence GPL : à vérifier avant une vente (README § 26).
- **Non vérifié sur du matériel réel** : caméras, centrale AX PRO, terminaux, compteur triphasé, boîtier Raspberry Pi, serveur sous Debian (`docs/verification-materiel.md`).
  Ne promettre un appareil que s'il est dans le catalogue au niveau « codé » et vérifié pendant la mise en service.
- **Heures de pointe** : 19 h à 23 h proposées, non vérifiées sur la grille officielle ; à saisir d'après la facture.
- **Contrat** : le brouillon doit être relu par un juriste du Sénégal avant toute signature.
- **Formation et déplacements** : à décider (incluse ou en option).

# Comprendre la console

La console SaaS sert à suivre les clients de Yaxaanaal : formules, abonnements, factures, paiements, demandes de support et état de leurs passerelles. Elle est réservée à l'éditeur.

- Elle a sa propre adresse et ses propres comptes. Un compte d'espace client ne l'ouvre pas.
- Elle ne commande aucun équipement et n'affiche ni vidéo, ni mesure, ni nom de personne d'un client.
- Un seul profil existe, *Super admin*, avec tous les droits.

# Se connecter

![Page de connexion de la console](co-connexion)

1. Ouvrez l'adresse de la console. En ligne, elle se termine par `:9443`.
2. Saisissez l'identifiant administrateur et le mot de passe, puis *Continuer*.
3. Si la double authentification est activée, saisissez le code de l'application ou un code de secours.

La session se ferme après 30 minutes sans activité et au plus tard après 12 heures. Cinq essais faux bloquent la connexion pendant 5 minutes.

## Votre compte et ceux de l'équipe

Le bouton *Super admin*, en haut à droite, ouvre *Mon compte*.

![Compte et équipe de l'éditeur](co-compte|fen)

- *Double authentification*, *Activer* : à faire sur chaque compte. Rangez les codes de secours hors du poste.
- *Ajouter un compte* : un par personne. Gardez au moins deux comptes.
- *Mot de passe*, en face d'une autre personne : le réinitialise. La console n'envoie pas de code par e-mail.

!> S'il n'existe qu'un seul compte et que son mot de passe est perdu, seule la personne qui exploite le serveur peut rétablir l'accès.

# Lire la vue globale

![La vue globale de la console](co-vue)

- *Revenu mensuel* : somme des mensualités des abonnements actifs, hors essais.
- *À encaisser* : factures créées et non réglées.
- *Passerelles* : celles qui ont envoyé un relevé il y a moins de 15 minutes, sur celles qui en ont déjà envoyé un.
- *À traiter* : factures en retard, passerelles hors ligne, tickets non résolus.

# Mettre un client en service

## 1. Fixer les formules

*Offres et quotas*, puis *Configurer*. Home, Business et Entreprise sont livrées sans prix. Une formule sans prix ne peut pas être attribuée.

![Prix et quotas d'une formule](co-formule|fen)

Un nouveau prix ne change pas les factures déjà créées. Une baisse de quota est refusée si un client la dépasse.

## 2. Ajouter le client

*Clients*, puis *Ajouter un client*. L'abonnement commence à l'essai, avec une échéance à 14 jours.

![Un nouveau client](co-client|fen)

## 3. Raccorder sa passerelle

![À gauche la fiche du client, à droite la création de la clé](co-fiche+co-raccorder)

1. Ouvrez la fiche en choisissant le nom du client, puis *Raccorder une passerelle*.
2. Donnez un nom à la passerelle, puis *Créer la clé*. La clé `YAXS1-` s'affiche une seule fois.
3. Transmettez au client l'adresse de la console et la clé, par un canal sûr.
4. Son administrateur ouvre *Administration*, *Passerelles et intégrations*, *Console de l'éditeur*, saisit les deux, puis *Activer le relevé*. Cette rubrique n'apparaît pas dans la présentation *Connect Home*.
5. Vérifiez dans *Infrastructure* que la passerelle passe *En ligne*.

![Le même réglage, vu chez le client après activation](ad-releve)

Clé perdue ou divulguée : *Retirer* la passerelle sur la fiche du client, puis en raccorder une nouvelle.

# Suivre les abonnements et les factures

![Les factures et leur état](co-facturation)

1. *Facturation*, *Créer une facture* : une facture correspond à une mensualité d'un abonnement actif, une par jour et par client au plus.
2. Envoyez la facture au client par vos propres moyens : la console ne l'envoie pas et ne produit pas de PDF.
3. Quand l'argent est reçu, *Enregistrer un paiement* : virement, Mobile Money, carte ou espèces, pour le montant intégral.
4. *Abonnements*, *Gérer* : reportez la prochaine échéance. Elle ne se renouvelle pas seule.

![Enregistrer un paiement reçu](co-paiement|fen)

!> Une facture et un paiement ne s'annulent pas. Vérifiez le client et le montant avant d'enregistrer.

## Suspendre un client

*Clients*, *Modifier*, puis *Abonnement* à *Suspendu*. La suspension est une information de gestion : elle n'arrête aucun équipement et ne ferme pas l'espace client.

# Suivre le parc et le support

![L'état des passerelles et l'occupation des quotas](co-infrastructure)

| État | Sens |
| *En ligne* | Dernier relevé reçu il y a moins de 15 minutes |
| *Hors ligne* | Plus de relevé : passerelle éteinte, coupure d'Internet ou relevé désactivé par le client |
| *Non provisionné* | Aucune passerelle du client n'a encore envoyé de relevé |

*Support* : ouvrez un ticket au nom du client, puis *Prendre en charge* et *Résoudre*. Les clients ne créent pas de ticket eux-mêmes et ne reçoivent pas de message.

Pour intervenir sur la plateforme d'un client, demandez à son administrateur d'ouvrir un *Accès support* dans *Utilisateurs et rôles*. La console ne donne pas cet accès.

![Les demandes de support](co-support)

*Journal d'audit* garde les connexions et les actions, avec leur auteur. Il ne se modifie pas depuis la console.

![Le journal d'audit](co-journal)

# En cas de problème

| Ce que vous voyez | Ce qu'il faut faire |
| Une facture est refusée | L'abonnement du client n'est pas *Actif*, ou une facture existe déjà ce jour. Vérifiez dans *Abonnements* et *Facturation*. |
| *Non provisionné* après le raccordement | Le client n'a pas activé le relevé, ou l'adresse ou la clé est fausse. Il lit l'erreur sur sa page. |
| *Hors ligne* | Demandez au client si la passerelle est allumée et si le relevé est toujours activé. |
| Quota dépassé | Proposez une formule supérieure. Rien ne se bloque chez le client. |
| Le premier compte ne se crée pas à distance | C'est voulu : il se crée sur le serveur de la console, ou à travers un tunnel SSH. |

# Ce que la console ne fait pas

- Paiement en ligne, prélèvement, relance.
- Envoi des factures, facture en PDF, avoir, paiement partiel.
- Renouvellement automatique des abonnements.
- Suppression d'un client.
- Blocage de la plateforme d'un client suspendu.

# Gabarit de contrat de service Yaxaanaal (brouillon)

**Ce document est un brouillon de travail, pas un avis juridique.** Il met en forme ce que la plateforme fait et ne fait pas, d'après le
projet. Il doit être relu et complété par un juriste du Sénégal avant toute signature. Les passages entre crochets `[…]` sont à
compléter : prix, durées, engagements chiffrés, droit applicable, juridiction. Aucun chiffre n'y est inventé.

Mode d'emploi : retirer les articles qui ne concernent pas la formule du client (annexe 1), supprimer ce cadre et les notes en
italique avant l'envoi.

---

## Contrat de service Yaxaanaal

Entre :

- **[Nom du fournisseur]**, [forme juridique], [numéro d'immatriculation], dont le siège est à [adresse], représenté par [nom et fonction],
  ci-après « le Fournisseur » ;
- **[Nom du client]**, [forme juridique], [numéro d'immatriculation], dont le siège est à [adresse], représenté par [nom et fonction],
  ci-après « le Client ».

### Article 1. Objet

Le Fournisseur met à la disposition du Client la plateforme Yaxaanaal pour le ou les sites listés en annexe 1 : suivi de la
consommation électrique et commande d'équipements, et, selon la formule choisie, vidéosurveillance, alarme et contrôle d'accès. Le
Fournisseur installe, met en service et maintient la plateforme dans les conditions des articles suivants.

*Note : l'annexe 1 reprend les formules A à D de `docs/mise-en-service-client.md`.*

### Article 2. Documents du contrat

Le contrat comprend, par ordre de priorité : le présent texte ; l'annexe 1 (service et sites) ; l'annexe 2 (données personnelles) ;
l'annexe 3 (prix) ; le guide utilisateur remis à la mise en service. En cas de contradiction, le document de rang supérieur l'emporte.

### Article 3. Durée

Le contrat prend effet à la date de réception prévue à l'article 6 et dure [durée]. Il se renouvelle [tacitement / par accord écrit] par
périodes de [durée], sauf dénonciation par lettre [ou courriel] au moins [préavis] avant l'échéance.

### Article 4. Prix et paiement

Les prix, leur révision et les échéances de paiement figurent en annexe 3 : [installation, abonnement par site, matériel, déplacements].
Retard de paiement : [pénalités, suspension du service après mise en demeure restée sans effet pendant [délai]].

### Article 5. Matériel

Le matériel fourni par le Fournisseur reste [sa propriété jusqu'au paiement complet / propriété du Client dès la livraison]. Le
Client assure la bonne installation électrique des modules et du matériel fournis par un professionnel qualifié [ou : le Fournisseur
la réalise, à la charge de [partie]]. Le Client ne modifie pas le matériel sans l'accord du Fournisseur.

### Article 6. Mise en service et réception

La mise en service suit le parcours de `docs/mise-en-service-client.md`. La réception a lieu en présence du responsable du site, qui
signe la fiche de réception. Le service est réputé reçu à la date de signature, ou [délai] après la fin de la mise en service sans
réserve écrite du Client.

### Article 7. Obligations du Fournisseur

Le Fournisseur :

1. installe et configure la plateforme comme prévu en annexe 1 ;
2. met à jour la plateforme selon l'article 11 ;
3. assure la sauvegarde prévue à l'article 12 ;
4. répond aux demandes de support dans les délais de l'article 13 ;
5. n'accède aux données et à l'installation du Client que selon l'article 10.

### Article 8. Obligations du Client

Le Client :

1. fournit l'accès au site, le réseau local, le courant et la connexion Internet nécessaires, et réserve les adresses du matériel
   dans son routeur ;
2. désigne un responsable du site et les personnes qui reçoivent les alertes ;
3. garde secrets les identifiants de ses comptes, active la double authentification des administrateurs et retire sans délai le compte
   d'une personne qui quitte l'organisation ;
4. conserve la phrase de sauvegarde et les codes de secours (article 12) ;
5. n'utilise pas la plateforme pour surveiller des personnes en dehors de ce que la loi et son information aux personnes
   concernées permettent ;
6. informe le Fournisseur de tout changement de réseau, d'adresse ou de matériel.

### Article 9. Données personnelles

*Note : à faire valider par un juriste, avec l'autorisation de la CDP si nécessaire.*

Le Client est responsable du traitement des données de ses personnes (employés, visiteurs, élèves) saisies dans la plateforme. Le
Fournisseur agit comme sous-traitant pour l'hébergement et la maintenance, selon l'annexe 2.

1. **Autorisation préalable.** Le Client obtient les autorisations et fait les déclarations exigées par la loi n° 2008-12 avant
   d'utiliser le contrôle d'accès avec biométrie (visage, empreinte) ou la vidéosurveillance. Il informe les personnes concernées.
   Le Fournisseur n'active aucune fonction biométrique en usage réel avant que le Client confirme par écrit disposer de
   l'autorisation.
2. **Lieu d'hébergement.** [Formules A et C : le serveur est loué chez [hébergeur], en [pays]. Les données quittent le Sénégal : le
   Client déclare ce transfert à la CDP / le Fournisseur le déclare pour le compte du Client.] [Formules B et D : les données restent
   sur la passerelle du site, sauf l'état envoyé à la console (annexe 2).]
3. **Mesures.** Mots de passe des comptes hachés ; biométrie et codes personnels chiffrés ; HTTPS ; double authentification ;
   sauvegardes chiffrées ; messages d'alerte sans nom de personne ni adresse IP.
4. **Droits des personnes.** Le Client traite les demandes d'accès, de rectification et de suppression. Le Fournisseur l'aide à les
   exécuter dans la plateforme dans un délai de [délai].
5. **Fin du contrat.** Article 15.

### Article 10. Accès du Fournisseur

Le Fournisseur n'a aucun accès permanent. Pour intervenir, l'administrateur du Client ouvre un **accès support** de 1 à 7 jours, avec un
rôle qu'il choisit ; le compte se ferme à l'échéance ou à la demande du Client. Cet accès ne crée ni ne modifie aucun compte et ne
change pas les réglages de sécurité. Chaque connexion est inscrite au journal. Le Fournisseur ne copie aucune donnée personnelle hors
de la plateforme sans l'accord écrit du Client, sauf rapport de diagnostic sans mot de passe, adresse IP, adresse MAC ni numéro de
série (`backend/tools/diagnostic.js`), que le Client peut relire avant envoi.

### Article 11. Mises à jour

Le Fournisseur publie des mises à jour de la plateforme. Une mise à jour qui change le serveur est appliquée la nuit (21 h à 6 h, heure
de Dakar) et ferme les sessions ouvertes ; en cas d'échec, la version précédente est rétablie. [Mises à jour signées : le code installé
est vérifié par une signature du Fournisseur.] Le Client peut demander [délai] avant une mise à jour majeure : [à définir].

### Article 12. Sauvegardes

La plateforme produit des sauvegardes chiffrées selon la fréquence réglée à la mise en service. La phrase de sauvegarde n'est jamais
gardée par la plateforme ni par le Fournisseur : **perdue, aucune sauvegarde ne peut être relue.** Le Client la conserve en deux
exemplaires. Le Fournisseur contrôle [fréquence] qu'une sauvegarde récente est arrivée aux destinataires. Un essai de restauration est
fait à la mise en service pour [chaque type d'installation].

### Article 13. Support

Le support est joignable [jours et heures] au [téléphone / adresse]. Délais de réponse : [par niveau de gravité]. Le Fournisseur ne
s'engage pas sur un délai de rétablissement pour une panne qui dépend du réseau, du courant, de l'hébergeur ou de matériel qu'il n'a pas
fourni.

### Article 14. Disponibilité et limites du service

*Note : écrire ici seulement des engagements que le Fournisseur peut tenir et mesurer. Aucun taux de disponibilité n'est proposé par ce
brouillon.*

1. **Engagement de disponibilité** : [à définir, ou « le Fournisseur met en œuvre les moyens raisonnables » sans taux].
2. **Services tiers.** Les alertes et rapports passent par Telegram et par la messagerie du Client ; la plateforme n'en garantit pas la
   remise. Le Fournisseur n'est pas responsable d'une indisponibilité de ces services, de l'hébergeur, de GitHub, de l'accès Internet
   ou du réseau électrique du Client.
3. **Formule A.** Le module ne se commande que si le site a Internet. Sans Internet ou sans courant, la commande à distance est
   impossible ; seuls les arrêts copiés dans le module, s'ils ont été activés, continuent.
4. **Économies et rapports.** Les économies affichées sont une estimation prudente (temps hors horaires, 12 h au plus par coupure) ; les
   rapports donnent des interprétations calculées sur les mesures disponibles. Ils ne remplacent ni la facture du fournisseur
   d'électricité ni un audit énergétique. Les prix des abonnements du catalogue sont à vérifier sur la facture du Client.
5. **Sécurité des personnes et des biens.** La plateforme ne remplace pas une alarme certifiée, un système incendie ni une
   télésurveillance. Une commande à distance n'est pas garantie d'exécution immédiate. [Compléter après avis juridique.]
6. **Matériel de tiers.** Les caméras, centrales, terminaux et compteurs ont été essayés avec des appareils simulés ; leur
   fonctionnement sur votre matériel est vérifié à la mise en service. Un appareil dont la vérification échoue peut être exclu du
   service, sans que le Fournisseur soit tenu de le faire fonctionner.
7. **Cloud du fabricant des modules.** Il reste actif ; la plateforme n'en dépend pas et n'en répond pas.

### Article 15. Fin du contrat et restitution des données

À la fin du contrat, quelle qu'en soit la cause :

1. le Fournisseur ferme ses accès et le compte support ;
2. le Client peut demander, dans les [délai] jours, une sauvegarde complète chiffrée, avec la phrase qu'il a gardée, et les exports
   (Excel, PDF) de ses données ;
3. passé ce délai, le Fournisseur supprime les données hébergées (serveur et copies) dans les [délai] jours et le confirme par écrit ;
4. le matériel appartenant au Fournisseur est restitué [conditions].

### Article 16. Propriété intellectuelle

La plateforme, son code, ses documents et ses marques restent la propriété du Fournisseur. Le Client reçoit un droit d'usage non
exclusif, non cessible, pour la durée du contrat et ses sites. Les données du Client, ses rapports et ses exports lui appartiennent.

### Article 17. Confidentialité

Chaque partie garde confidentielles les informations de l'autre reçues pour le contrat, pendant sa durée et [durée] après.

### Article 18. Responsabilité

*Note : article le plus sensible, à faire rédiger par un juriste.*

[Limitation de responsabilité du Fournisseur : plafond, exclusions des dommages indirects, cas de force majeure (panne de courant,
d'Internet, catastrophe). Responsabilité du Client pour l'usage des fonctions de commande et de surveillance.]

### Article 19. Résiliation anticipée

Chaque partie peut résilier si l'autre manque à une obligation essentielle et ne la remplit pas dans les [délai] jours suivant une mise
en demeure écrite. Le Fournisseur peut suspendre le service en cas d'impayé persistant ou d'usage contraire à l'article 8.

### Article 20. Droit applicable et juridiction

Le contrat est soumis au droit [sénégalais / à préciser]. Tout litige relève de [tribunal / médiation / arbitrage à préciser], après une
tentative de règlement amiable de [durée].

Fait à [lieu], le [date], en [nombre] exemplaires.

| Pour le Fournisseur | Pour le Client |
|---|---|
| [Nom, fonction, signature] | [Nom, fonction, signature] |

---

## Annexe 1. Service et sites

| Point | Valeur |
|---|---|
| Formule (A modules par Internet, B site complet, C site complet avec serveur en ligne, D plusieurs sites) | [ ] |
| Sites couverts (nom, adresse) | [ ] |
| Modules de la plateforme (domotique et énergie, vidéosurveillance, alarme, contrôle d'accès) | [ ] |
| Nombre d'équipements, de caméras, de centrales, de terminaux | [ ] |
| Compteur général | [oui / non] |
| Rapports et bilan mensuel (destinataires) | [ ] |
| Hébergement | [serveur du Fournisseur / passerelle sur le site] |
| Mises à jour | [continues / signées] |
| Sauvegardes automatiques (fréquence, destinataires) | [ ] |

## Annexe 2. Données personnelles

| Donnée | Où elle est | Qui la voit | Durée de conservation |
|---|---|---|---|
| Comptes (identifiant, adresse e-mail, mot de passe haché, double authentification) | Passerelle ou serveur | Administrateurs du Client | Jusqu'au retrait du compte |
| Personnes du contrôle d'accès (nom, matricule, service, badge, visage, empreinte) | Passerelle ; biométrie chiffrée | Gestionnaires et administrateurs ; jamais la supervision | [Durée fixée par le Client] |
| Journal des passages | Passerelle (90 jours par défaut) | Gestionnaires et administrateurs ; sans nom sur la supervision | [90 jours, réglable] |
| Pointage (arrivée, départ) | Passerelle (400 jours) | Gestionnaires | [400 jours] |
| Vidéo | Caméras et passerelle ; jamais relayée par la console | Selon les rôles et l'accès depuis Internet | [Selon l'enregistrement du Client] |
| Plaques et personnes détectées | Passerelle (hors sauvegarde) | Session du back-office | [ ] |
| Mesures d'énergie et de courant | Passerelle ou serveur | Selon les rôles | 30 jours pour les mesures détaillées, 400 jours pour les résumés journaliers, le courant et le compteur général |
| État envoyé à la console (formule D) | Console | Comptes autorisés pour ce site | Tant que le site est rattaché |
| Messages d'alerte et de bilan | Telegram, messagerie du Client | Destinataires | Selon ces services |

Sous-traitants : [hébergeur du serveur, pays] ; [Telegram, messagerie] ; [GitHub pour la distribution du code, sans donnée du Client].

## Annexe 3. Prix

[Installation par site ; abonnement par site et par formule ; matériel ; déplacement ; options (support étendu, formation) ; durée de
validité de l'offre ; révision des prix.]

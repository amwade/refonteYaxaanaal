# Compteur Wi-Fi à clé locale (Tuya, Smart Life)

Pour les compteurs monophasés réglés avec l'application Smart Life ou Tuya Smart, dont le KETLER KE6309W. La passerelle lit le compteur
directement sur le réseau du site. Elle ne lui envoie aucune commande et n'utilise pas le service en ligne du fabricant.

Sans passerelle ni boîtier sur le site : [lecture par le service en ligne du fabricant](compteur-service-en-ligne.md).

L'outil de raccordement (`tools/raccordement.js`) et la recherche de modules ne trouvent pas ces compteurs : ils parlent un autre protocole.
La recherche se fait dans la fenêtre d'ajout du compteur.

## 1. Préparer le compteur

1. Faire poser le compteur par un électricien.
2. L'associer dans l'application Smart Life, sur le Wi-Fi 2,4 GHz du site. Se servir d'un vrai compte, pas du mode invité.
3. Réserver son adresse IP dans la box ou le routeur, pour qu'elle ne change pas.

## 2. Obtenir la clé locale

La clé locale est un code de 16 signes propre à chaque appareil. L'application ne l'affiche pas : elle se lit sur le site de développement de
Tuya. Étapes reprises de la documentation de [tinytuya](https://github.com/jasonacox/tinytuya#setup-wizard---getting-local-keys), non
vérifiées par nous ; le site peut avoir changé.

1. Créer un compte sur [iot.tuya.com](https://iot.tuya.com), puis *Cloud*, *Create Cloud Project*. Centres de données : cocher « Central Europe » et
   « Western Europe ». Le [tableau de Tuya](https://developer.tuya.com/en/docs/iot/oem-app-data-center-distributed?id=Kafi0ku9l07qb) range le Sénégal
   dans l'un ou l'autre selon la date de création de l'application mobile.
2. Dans le projet : *Devices*, *Link Tuya App Account*, *Add App Account*. Scanner le code QR depuis l'onglet *Moi* de Smart Life. Le
   centre de données se choisit en haut à droite de la page. Message « Data centers inconsistency », ou compteur absent : choisir l'autre centre et
   scanner de nouveau. Un centre absent de la liste s'ajoute par *Overview*, *Edit*. Le pays du compte se lit dans Smart Life : *Moi*, réglages,
   *Compte et sécurité*, *Région*.
3. *Service API* : vérifier que `IoT Core` et `Authorization` sont dans la liste, sinon s'y abonner. L'abonnement d'essai dure un mois ; une
   clé déjà lue reste valable ensuite.
4. Copier l'identifiant du compteur : dans le projet, onglet *Devices*, colonne *Device ID* (une suite d'environ 20 lettres et chiffres).
5. Demander la clé avec cet identifiant :
   - menu de gauche, *Cloud*, puis *API Explorer* ;
   - en haut, choisir le même centre de données que dans le projet ;
   - dans la liste, *Device Management* (ou *Devices Management*), puis *Query Device Details in Bulk* ; selon la version du site, *Query Device Details* ;
   - coller l'identifiant dans la case `device_ids` (ou `device_id`), puis *Submit Request* ;
   - dans la réponse, chercher la ligne `"local_key"` : la clé est le texte de 16 signes entre les guillemets qui suivent, sans les guillemets.

La clé est un secret, comme un mot de passe : ne pas l'envoyer par message. Elle change à chaque nouvelle association du compteur dans
l'application ; il faut alors la relire et la saisir dans *Configurer*.

## 3. Ajouter le compteur

1. Fermer Smart Life sur les téléphones : ces appareils n'acceptent en général qu'une connexion locale à la fois.
2. *Énergie*, *Compteur principal*, *Ajouter le compteur* (administrateur).
3. *Type de compteur* : *Monophasé (L + N)*. *Type de connexion* : *Compteur Wi-Fi à clé locale*.
4. *Rechercher* : la passerelle écoute 15 secondes. Choisir l'appareil dont l'identifiant est celui noté à l'étape 2. L'annonce ne dit pas
   s'il s'agit d'un compteur ou d'un autre appareil de la même application.
5. Saisir la clé locale, puis *Tester et ajouter*.

La même connexion existe pour la production solaire. À travers un boîtier de site, il n'y a pas de recherche : l'adresse et l'identifiant se
saisissent à la main. Un serveur en ligne ne joint pas ce compteur sans boîtier, sauf par le
[service en ligne du fabricant](compteur-service-en-ligne.md).

## En cas d'échec

| Message | À faire |
|---|---|
| Aucun appareil entendu | Le compteur et la passerelle ne sont pas sur le même réseau, ou le routeur isole les appareils Wi-Fi. Saisir l'adresse à la main. |
| Clé locale refusée par le compteur | Recopier l'identifiant et la clé. Si le compteur a été associé de nouveau, relire la clé. Une fois le compteur ajouté, la passerelle attend 5 minutes après un refus avant de réessayer. |
| Ses mesures ne sont pas reconnues. Points reçus : … | Le modèle range ses mesures autrement. Transmettre la liste des points reçus : elle ne contient ni clé ni adresse. |

## Limites

- Monophasé seulement.
- Le compteur donne la tension, l'intensité et la puissance. La puissance apparente et le facteur de puissance en sont
  calculés par la passerelle et marqués « calculé ». La fréquence reste vide si le compteur ne l'envoie pas.
- **Énergie** : certains modèles, dont le KE6309W, n'envoient pas de total, seulement l'énergie ajoutée depuis l'envoi précédent, destinée au service
  du fabricant. La passerelle calcule alors l'énergie d'après la puissance lue toutes les 10 s et la marque « calculée ».
  Ce qui est consommé pendant un arrêt de plus de 2 minutes (passerelle éteinte, ordinateur en veille, Wi-Fi coupé) n'est pas
  compté, ni les 10 dernières minutes au plus avant une relance ; la part mesurée de la période l'indique. Pour un suivi
  continu, la passerelle ou le boîtier doit rester allumé.
- Versions 3.3, 3.4 et 3.5 du protocole essayées sur simulateur, et croisées avec tinytuya.
- KE6309W : un vrai compteur lu le 26 décembre 2026 (version 3.3) ; tension, intensité et puissance cohérentes, énergie calculée. **Total du mois jamais comparé à la facture ni à l'application du fabricant.**
- Technique : [refonte/CONTRATS.md](refonte/CONTRATS.md) § 7.

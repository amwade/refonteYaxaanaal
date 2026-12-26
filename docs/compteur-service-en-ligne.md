# Compteur Wi-Fi lu par Internet, sans boîtier (Tuya, Smart Life)

Pour un compteur monophasé réglé avec l'application Smart Life ou Tuya Smart, dont le KETLER KE6309W, quand il n'y a ni passerelle ni
boîtier Yaxaanaal sur le site. Le compteur envoie ses mesures au service en ligne de son fabricant ; la plateforme les y relit toutes les
5 minutes. Elle ne lui envoie aucune commande.

Avec une passerelle ou un boîtier sur le site, préférer la [clé locale](compteur-cle-locale.md) : les mesures sont lues toutes les 10 secondes,
sans service extérieur ni abonnement.

| | Service en ligne | Clé locale |
|---|---|---|
| Matériel sur le site | aucun, en dehors du compteur et du Wi-Fi | passerelle ou boîtier allumé en permanence |
| Retard des mesures | 5 à 40 minutes | 10 secondes |
| Énergie | comptée par le compteur | calculée d'après la puissance |
| Arrêt de la plateforme | rattrapé, 7 jours au plus | non compté |
| Délestage | impossible | possible |
| Abonnement | essai gratuit à prolonger, usage non commercial | aucun |

## 1. Préparer le projet

Sur [iot.tuya.com](https://iot.tuya.com), avec le compte de développement déjà créé pour la clé locale. Sinon, suivre les points 1 à 4 de
[Obtenir la clé locale](compteur-cle-locale.md#2-obtenir-la-clé-locale).

1. *Cloud*, *Development*, ouvrir le projet. Le centre de données se lit en haut à droite de la page.
2. Onglet *Overview* : *Access ID* et *Access Secret*.
3. Onglet *Devices* : *Device ID* du compteur, une suite d'environ 20 lettres et chiffres.
4. *Service API* : `IoT Core` doit être dans la liste.

L'Access Secret est un mot de passe : ne pas l'envoyer par message.

## 2. Vérifier l'accès depuis le serveur

Le service peut refuser une demande venue d'une autre région que celle du projet. L'outil d'essai le vérifie sans rien installer sur le
serveur. Dans un terminal, depuis le dossier du projet :

```bash
node backend/tools/essai-compteur-internet.js --serveur <adresse du serveur> --acces-seul
```

Il demande le mot de passe du serveur, puis les accès du projet, et n'en garde aucun. Attendu : « Accès depuis le serveur : accepté ».

## 3. Ajouter le compteur

1. *Énergie*, *Compteur principal*, *Ajouter le compteur* (administrateur).
2. *Type de compteur* : *Monophasé (L + N)*.
3. *Le compteur est* : *lu par le service en ligne de son fabricant, sans boîtier*.
4. Choisir le centre de données, saisir *Access ID*, *Access Secret* et *Device ID*, puis *Tester et ajouter*.

La plateforme essaie l'accès avant d'enregistrer, puis relit les 24 dernières heures. L'Access ID et l'Access Secret ne s'affichent plus
ensuite. Pour les changer : *Configurer* ; un champ laissé vide garde l'ancienne valeur.

Ce choix n'existe pas pour la production solaire.

## 4. Lire les mesures

- L'heure de la dernière mesure accompagne la puissance sur le tableau de bord, la vue d'ensemble et la page du compteur.
- L'énergie arrive par envois séparés, plus rares que la puissance. *Dernier relevé d'énergie* dit jusqu'où elle est comptée ; les dernières
  barres du graphique se complètent à l'envoi suivant.
- Une alerte de dépassement de la puissance souscrite part avec le même retard que les mesures.
- Le compteur est dit hors ligne quand il n'a rien envoyé depuis une heure.

## 5. Abonnement et quota

- L'abonnement d'essai de `IoT Core` a une date de fin : la noter, et la prolonger avant sur le site du fabricant (*Cloud*, *My Services*,
  *Extend Trial Period*). Sa [foire aux questions](https://github.com/tuya/tuya-home-assistant/blob/main/docs/faq.md) annonce 6 mois au plus par
  demande, avec une réponse sous un jour ouvré ; non vérifié par nous.
- La plateforme fait environ 9 000 appels par mois pour un compteur. L'offre d'essai en donne 26 000 d'après la
  [page des offres](https://developer.tuya.com/en/docs/iot/membership-service?id=K9m8k45jwvg9j), lue le 26 décembre 2026.
- La même page interdit l'usage commercial de l'offre d'essai. Pour un client, il faut un abonnement payant du fabricant ou un boîtier sur le site.
- Essai terminé, quota épuisé ou accès retiré : le compteur passe hors ligne avec la raison, et une alerte « Lecture de … refusée » s'affiche. Une
  fois l'abonnement rétabli, la lecture reprend seule dans l'heure et rattrape les mesures gardées par le service.

## En cas d'échec

| Message | À faire |
|---|---|
| Access ID inconnu dans ce centre de données | Vérifier le centre de données, puis recopier l'Access ID. |
| Access Secret refusé | Le recopier depuis le même projet que l'Access ID. |
| Ce projet n'a pas accès à cet appareil | Recopier le Device ID ; vérifier que l'application mobile est reliée au projet (*Devices*, *Link Tuya App Account*). |
| Appel refusé : la plateforme est dans une autre région | Le service n'accepte pas l'adresse du serveur. Passer par un boîtier sur le site. |
| L'abonnement d'essai est terminé | Le prolonger : *Cloud*, *My Services*, `IoT Core`. |
| Le nombre d'appels gratuits du mois est épuisé | Attendre le mois suivant, ou prendre un abonnement. |
| Le service répond, mais ne donne pas les mesures d'un compteur monophasé | Mauvais Device ID, ou modèle non pris en charge. Transmettre la liste des mesures reçues : elle ne contient aucun accès. |
| Le compteur n'est plus relié à Internet | Vérifier l'alimentation du compteur et le Wi-Fi du site. |

## Limites

- Monophasé seulement, compteur principal seulement, un compteur par site.
- Rythme vu sur un vrai KE6309W le 26 décembre 2026 : une mesure toutes les 5 à 10 minutes, 38 minutes au plus long. Une pointe plus courte que cet
  écart peut manquer dans la puissance maximale ; elle reste comptée dans l'énergie.
- Une mesure vaut jusqu'à la suivante, une heure au plus. Au-delà, la courbe garde un trou.
- Puissance apparente et facteur de puissance calculés par la plateforme, et marqués comme tels. Pas de fréquence.
- Accès depuis un serveur en Europe à un projet d'un centre d'Amérique : accepté le 26 décembre 2026.
- Énergie à contrôler : sur 5,8 h de ce même jour, le compteur a compté 1,80 kWh, et ses puissances n'en donnent que 1,31. La plateforme affiche
  l'énergie du compteur. Pour savoir si elle est juste, relever l'index du compteur du fournisseur à 24 h d'intervalle et comparer.
- **Non vérifié** : lecture d'un vrai compteur depuis la plateforme (essayée sur un service simulé), énergie face à cet index, total du mois
  face à la facture.
- Technique : [refonte/CONTRATS.md](refonte/CONTRATS.md) § 7.

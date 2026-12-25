# Console de l'éditeur (Super Admin SaaS)

Application à part, réservée à l'éditeur de Yaxaanaal : clients, formules, abonnements, factures, paiements reçus, tickets et état des passerelles raccordées. Écrans repris de `Yaxaanaal_V8/reference/console.html`.

Elle n'a rien en commun avec la passerelle d'un client à l'exécution : autre programme, autre port, autres comptes, autres données. La passerelle ne la charge pas et ne sert pas ses pages. Un administrateur chez un client n'a aucun droit sur elle.

## Sur le serveur, en conteneur
Installation à côté de la plateforme en conteneurs, sans la toucher : projet Docker `yaxaanaal-console`, code dans `/opt/yaxaanaal-console`, données dans le volume `yaxaanaal-console_donnees`. Elle reprend le certificat de la plateforme (`docker/https.sh` doit avoir été lancé) et s'ouvre sur `https://<nom>:9443/`.

Depuis le Mac, dépôt enregistré :

```bash
bash docker/console.sh <adresse du serveur> <nom>.duckdns.org   # installer ou mettre à jour
bash docker/console.sh <adresse du serveur> --retour            # revenir à la version d'avant, données gardées
```

Puis le **premier compte**, tout de suite : `ssh -L 4000:127.0.0.1:4000 root@<adresse>`, et ouvrir `http://127.0.0.1:4000` sur le Mac. Il ne peut pas se créer par l'adresse publique. Activer la double authentification dans *Mon compte*.

- La console fait elle-même le HTTPS (port 9443, ouvert dans le pare-feu du serveur s'il est actif). Le port 4000 n'écoute que sur le serveur. Un pare-feu de l'hébergeur, s'il y en a un, se règle à la main.
- Certificat renouvelé par certbot : repris et console relancée par `/etc/letsencrypt/renewal-hooks/deploy/yaxaanaal-console.sh`. Les sessions ouvertes se ferment à ce moment.
- Sauvegarde chaque jour (`/etc/cron.daily/yaxaanaal-console`) et avant chaque mise à jour, 30 copies dans `/root/yaxaanaal-console-sauvegardes`. **Elles restent sur le même serveur** : en copier une ailleurs régulièrement, par exemple `scp "root@<adresse>:/root/yaxaanaal-console-sauvegardes/*.tar.gz" <dossier>`.
- Restaurer : arrêter la console (`docker compose -f /opt/yaxaanaal-console/docker/console.yml stop`), extraire l'archive dans le dossier du volume (`docker volume inspect -f '{{.Mountpoint}}' yaxaanaal-console_donnees`), relancer (`… start`).
- Pas d'en-tête HSTS : sur le même nom, il fermerait le port HTTP 8080 de la plateforme. Les cookies ne distinguent pas les ports : console et plateforme partagent le même nom tant qu'elles n'ont pas chacune leur domaine.

## Installation à la main
Node 22 ou plus, aucune dépendance npm pour le serveur. Les écrans se construisent une fois, puis à chaque mise à jour :

```bash
cd frontend && npm ci && npm run build:console   # écrit frontend/dist-console/
cd .. && node backend/saas/serveur.js            # http://127.0.0.1:4000
```

| Variable | Rôle | Par défaut |
|---|---|---|
| `YAX_SAAS_PORT` | port d'écoute | 4000 |
| `YAX_SAAS_ADRESSE` | adresse d'écoute | 127.0.0.1 |
| `YAX_SAAS_DONNEES` | dossier des données | `backend/saas/data` |
| `YAX_SAAS_RELAIS` | adresses du relais HTTPS, séparées par des virgules | `127.0.0.1,::1` |
| `YAX_SAAS_HTTPS_PORT` | second port, en HTTPS fait par la console (sans relais) | aucun |
| `YAX_SAAS_CERT`, `YAX_SAAS_CLE` | chaîne complète et clé, lues au démarrage | aucun |
| `YAX_SAAS_HTTPS_ADRESSE` | adresse d'écoute en HTTPS | `0.0.0.0` |

### Relais HTTPS
À distance, la console refuse tout ce qui n'arrive pas en HTTPS (403) : soit le sien (variables ci-dessus), soit celui d'un relais connu. Avec nginx :

```nginx
location / {
  proxy_pass http://127.0.0.1:4000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

- Les trois en-têtes sont obligatoires. Sans eux, les demandes venues d'Internet passeraient pour des demandes locales.
- Le certificat doit être reconnu par les autorités publiques : les passerelles des clients le vérifient.
- L'en-tête HSTS est à régler sur le relais.

### Premier compte
Il se crée seulement sur le serveur, en ouvrant `http://127.0.0.1:4000`, **avant** de mettre le relais en service. D'un autre poste, passer par un tunnel : `ssh -L 4000:127.0.0.1:4000 utilisateur@serveur`, puis ouvrir la même adresse. Les comptes suivants se créent dans *Mon compte* (nom et pastille en haut à droite). Un seul profil existe : « Super admin », avec tous les droits.

Mots de passe hachés par scrypt, blocage de 5 min après 5 essais faux, session fermée après 30 min sans activité et 12 h au plus, double authentification facultative avec codes de secours. À activer sur chaque compte dès que la console est ouverte à Internet.

Mot de passe oublié : un autre compte de la console le réinitialise. S'il n'y a qu'un compte, arrêter la console, mettre `comptes.json` de côté et recréer le premier compte : clients et factures ne sont pas touchés.

### Données et sauvegarde
Tout est dans le dossier des données, en 0600, hors du dépôt git :

| Fichier | Contenu |
|---|---|
| `registre.json` | formules, clients, factures, tickets, passerelles (empreinte SHA-256 des clés seulement) |
| `comptes.json` | comptes de la console |
| `audit.jsonl` | journal d'audit, jamais modifié ni effacé par la console |
| `usage.json` | dernier relevé de chaque passerelle, refait en 5 min s'il est perdu |

Lancée à la main, la console ne sauvegarde rien : copier ce dossier chaque jour (en conteneur, c'est fait, voir plus haut). Un fichier abîmé empêche le démarrage au lieu de repartir à vide. Un seul programme à la fois par dossier.

## Utilisation
1. **Offres et quotas** : fixer le prix et les quotas d'une formule. Home, Business et Entreprise sont livrées « À définir » ; une formule non configurée ne peut pas être attribuée.
2. **Clients** : ajouter le client. Un nouveau client est à l'essai, avec une échéance à 14 jours.
3. **Facturation** : une facture vaut une mensualité, pour un abonnement actif, une par jour et par client. Son montant et sa formule ne changent plus ensuite.
4. **Paiements** : enregistrer un paiement déjà reçu (Virement, Mobile Money, Carte, Espèces), pour le montant intégral. L'enregistrement est définitif.

Une baisse de quota est refusée si un client la dépasse. Un client déjà au-dessus de son quota reste modifiable et peut être suspendu. Suspendre un abonnement n'arrête aucun équipement.

## Relevé d'usage d'une passerelle
Les nombres de sites et d'équipements viennent des passerelles, jamais d'une saisie.

1. Console : fiche du client, *Raccorder une passerelle*. La clé `YAXS1-…` s'affiche une seule fois.
2. Passerelle : son administrateur saisit l'adresse de la console et la clé (`POST /api/subscription`). Désactivé par défaut.
3. Un premier relevé part tout de suite, puis un toutes les 5 min : `{ v, version, sites, devices, devicesOnline }`. Ni nom, ni adresse, ni mesure. La console ne peut rien commander en retour.

« En ligne » : dernier relevé de moins de 15 min. « En attente » : aucun relevé reçu, la passerelle ne compte pas encore. Sans passerelle entendue, le client est « Non provisionné ».

Clé perdue ou divulguée : retirer la passerelle sur la console et en raccorder une nouvelle. La passerelle dont la clé est refusée (401) cesse d'envoyer et l'inscrit à son journal, jusqu'à une nouvelle saisie. Limites : 6 relevés par minute et par passerelle ; 10 clés fausses en 15 min bloquent l'adresse 15 min, sans jamais bloquer une clé valide venue de la même adresse.

### Côté passerelle : `/api/subscription`
Administrateur seulement (401 sans session, 403 pour les autres rôles).

| Demande | Réponse |
|---|---|
| `GET` | désactivé : `{ enabled: false, everyMin, sent }` ; activé : `{ enabled: true, url, linkedAt, linkedBy, stopped, stoppedAt, lastSentAt, lastError, everyMin, sent }` |
| `POST { url, key }` | même forme que `GET` ; 400 adresse ou clé invalide ou refusée, 502 console injoignable. Un échec garde l'ancien réglage |
| `DELETE` | `{ enabled: false, everyMin, sent }` ; 404 si rien n'est réglé |

`sent` est exactement ce qui part ou partirait. La clé n'est jamais renvoyée ni journalisée. `lastSentAt` et `lastError` sont en mémoire : `null` après une relance, jusqu'au premier passage (1 min).

## Routes de la console
Session exigée, sauf la connexion et `POST /api/usage` (clé en `Authorization: Bearer`). Toute écriture vérifie l'origine.

- `/api/auth` : `GET me` · `POST setup|login|login2|logout|touch|password` · `POST 2fa/start|enable|disable|codes`
- `/api/comptes` : `GET` · `POST` · `DELETE :u` · `POST :u/mot-de-passe` · `DELETE :u/2fa`
- `GET /api/etat` : tout ce que montrent les écrans, sauf le journal
- `/api/clients` : `GET` · `POST` · `GET|POST :id` · `POST :id/passerelles` · `DELETE :id/passerelles/:pid`
- `/api/formules` : `GET` · `POST :id` ; `/api/abonnements` : `GET` · `POST :id`
- `/api/factures` : `GET` · `POST` · `GET :ref` ; `/api/paiements` : `GET` · `POST`
- `/api/tickets` : `GET` · `POST` · `POST :num` ; `GET /api/infrastructure` ; `GET /api/audit?avant=&limite=`

## Écarts à la maquette
- Textes de démonstration remplacés ; « Vue client » devient « Se déconnecter » ; formules vides « À définir ».
- Page de connexion : celle de `Login_Horizon/` (super-admin clair et sombre). « Mot de passe oublié ? » y explique la marche à suivre, la console n'a pas d'envoi de code par e-mail.
- Ajouts : *Mon compte* (sur « Super admin » en haut à droite), ligne *Passerelles* de la fiche client, états vides, chargement et panne, auteur dans la colonne *Profil* du journal.
- Gris secondaire `#687b92` assombri en `#5f7289` (4,34:1 sur blanc, sous le minimum AA de 4,5:1). La pastille verte de la maquette (`#087f80` sur `#dbf0ee`, 4,06:1) est gardée telle quelle.
- Logo réduit à 246 px (98 Ko au lieu de 1,6 Mo pour un affichage à 41 px).

## Ce qui n'est pas fait
- Paiement en ligne, prélèvement, relance, envoi des factures, facture en PDF.
- Annulation d'une facture ou d'un paiement, avoir, paiement partiel, suppression d'un client.
- Renouvellement automatique : l'échéance d'un abonnement se change à la main, aucune facture n'est créée seule.
- Effet d'une suspension sur la passerelle du client, message à la console quand un client retire le réglage (elle passe « Hors ligne » après 15 min).
- Mot de passe oublié par e-mail, plusieurs profils, service systemd, sauvegarde automatique hors du serveur.

## Essais
```bash
node backend/tests/unite/saas-gestion.mjs ; node backend/tests/unite/saas-http.mjs ; node backend/tests/unite/saas-usage.mjs ; node backend/tests/unite/saas-tls.mjs
BANC_URL=http://127.0.0.1:<port du banc> node backend/tests/api/console-saas.mjs
cd frontend && node tests/outils/construire.mjs saas saas-connexion && node tests/console-saas.mjs
```
`frontend/tests/console-saas.mjs` compare la feuille de style, les 9 pages et 9 fenêtres à la maquette, puis déroule le parcours complet. Il n'est pas encore dans `npm test`.

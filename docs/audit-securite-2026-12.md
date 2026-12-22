# Audit de sécurité de la version en ligne, 16 décembre 2026

Audit en lecture seule de la version 2 (conteneurs) du serveur en ligne, demandé par l'utilisateur. Réalisé par Claude Code depuis le Mac, sans accès au serveur lui-même.

## Périmètre et limites

- Cible : la version 2 sur le port 8443 (certificat du nom DuckDNS, vérifié). L'ancienne installation (ports 80 et 443) n'a été vue que de l'extérieur.
- Phase 1 : sans compte. Phase 2 : deux comptes de test créés par l'utilisateur, un gestionnaire et un opérateur, sans double authentification, mots de passe jetables. Le compte administrateur est exclu.
- Interdits respectés : aucun essai de force brute, aucun test de blocage (mots de passe faux répétés), aucune écriture sur l'état du serveur (seule la déconnexion), arrêt dès que le serveur coupe les connexions.
- Le serveur coupe parfois les connexions quand les requêtes se suivent, même espacées de 7 s. La cause n'est pas connue (limite de débit, pare-feu ou conteneur). Certaines routes n'ont donc pas de réponse exploitable.
- Les comptes de test voient les vraies données du serveur (caméras, journal). Aucune donnée n'a été copiée dans ce document.

## Ce qui tient

| Contrôle | Résultat |
|---|---|
| Routes sensibles sans session | 401 |
| `config`, `.git`, `.env`, `server.js`, chemins avec `..` | 404 |
| TLS 1.0 et 1.1 | refusés |
| Cookie de session | `__Host-yax_session`, HttpOnly |
| Gestionnaire sur les routes de l'administrateur (comptes, sauvegarde, HTTPS, envoi des alertes, accès depuis Internet) | 403 |
| Opérateur sur les routes de gestion et d'administration (14 routes essayées) | 403 |
| Écriture venue d'une autre origine, avec session valide | 403 |
| Mot de passe, hachage, jeton dans les réponses (27 routes du gestionnaire, 9 de l'opérateur) | aucun |
| Vue de supervision (`vue=supervision`) avec session | aucune adresse IP, flux RTSP, numéro de série ni identifiant |
| Ancien cookie après déconnexion | 401 |
| En-têtes | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `Referrer-Policy: same-origin` |

## Constats

| N° | Gravité | Constat | État |
|---|---|---|---|
| 1 | Moyenne sur une passerelle locale, faible en ligne | `Access-Control-Allow-Origin: *` sur presque toutes les réponses : une page d'un autre site pouvait lire l'état réduit des équipements, la consommation et les horaires (aucun mot de passe, nom de personne ni adresse). Banc : réseau local concerné, poste extérieur non. | **Corrigé dans le code** (commit `069e708`, essai `tests/api/cors.mjs`). **Pas encore déployé en ligne** : le serveur répond toujours `*`. |
| 2 | Faible | La vue complète du gestionnaire et de l'opérateur montre les adresses privées des appareils, les numéros de série et, dans le journal, le nom de l'auteur avec l'adresse de son poste (champ `by`). Conforme à la règle écrite (seule la supervision est réduite). | À décider : retirer l'adresse du poste du champ `by` pour les rôles autres que l'administrateur. |
| 3 | Faible | La supervision donne pour chaque caméra le protocole (`method`), `httpPort` et `rtspPort`, et le firmware. Aucun flux ni identifiant. `frontCamera` fonctionne par liste d'exclusions : un nouveau champ de la fiche sortirait par défaut. | À décider : passer à une liste de champs permis. |
| 4 | Faible | L'opérateur lit la configuration de la reconnaissance (`/api/detection` : caméras suivies, alertes, envoi). Les images et les plaques n'ont pas été essayées. | À décider : réserver cette route au gestionnaire ou le confirmer. |
| 5 | Faible | Pas de `Strict-Transport-Security` ni de `script-src` dans la politique CSP. | Non traité. HSTS à peser contre l'autorité locale des installations sans certificat public. |
| 6 | À vérifier | Port 22 ouvert sur Internet, configuration de `sshd` inconnue. Coupures de connexion sur 8443. | Attend les sorties de `ufw status verbose`, `docker logs` de la passerelle et `sshd -T` (mots de passe interdits, `root` interdit). |

## Non vérifié

- Le WebSocket vidéo, les images fixes et les images de la reconnaissance avec un compte limité.
- Les écritures réelles (ajout, retrait, commande de relais, porte), l'alarme et le contrôle d'accès avec un opérateur.
- Les routes sans réponse en phase 1 (`/api/savings/summary`, `/api/power`, `/api/meters` sans session, `/data/comptes.json`, `/docker/compose.yml`).
- Le blocage après erreurs, la double authentification, le mot de passe oublié, la limite de débit : non essayés sur le serveur réel (essais sur le banc seulement).
- L'ancienne installation (ports 80 et 443), la sauvegarde, la mise à jour, le renouvellement du certificat.
- Le comportement réel des navigateurs face au CORS (protections du réseau privé).

## Suites proposées

1. Déployer la version courante en ligne (`docker/envoyer.sh`, lancé par l'utilisateur) pour fermer le constat 1.
2. Décider des constats 2, 3 et 4, puis les corriger avec un essai d'API chacun.
3. Relever le pare-feu et `sshd` (constat 6).
4. Supprimer les comptes de test `test1` et `teste2` et refaire un passage avec un compte administrateur de test (double authentification comprise) si l'utilisateur le décide.

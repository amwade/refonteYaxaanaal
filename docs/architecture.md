# Architecture cible de Yaxaanaal

Décidée le 12 déc. 2026. La version actuelle (`server.js`, `lib/`, `public/`) reste en service tant que la nouvelle ne fait pas
la même chose, vérifiée partie par partie.

## Technologies

| Partie | Choix |
|---|---|
| Interface | Vue 3, construite avec Vite (`frontend/`) |
| Serveur | Node.js, monolithe modulaire (`backend/`) |
| Données | PostgreSQL, un schéma par module |
| Fichiers | stockage compatible S3 |

## Couches

```
frontend/  ──  API HTTP (mêmes adresses qu'aujourd'hui)  ──  backend/
                                                             ├─ noyau/     HTTP, routes, sessions, droits
                                                             ├─ modules/   comptes, energie, video, alarme, acces,
                                                             │             alertes, sites, sauvegarde
                                                             └─ donnees/   seul accès à PostgreSQL, S3 et au disque
```

Règles :
- un module n'utilise un autre module que par ce que celui-ci déclare dans son `index.js` ;
- seul `donnees/` parle à PostgreSQL, à S3 et au disque ;
- l'interface ne connaît que l'API.

Un essai vérifiera ces règles.

## PostgreSQL

| Schéma | Contenu | Remarque |
|---|---|---|
| `comptes` | comptes, rôles, double authentification | contraintes d'unicité, transactions |
| `energie` | équipements, capteurs, plannings, scénarios, horaires, économies, courant | réglages libres en `jsonb` |
| `mesures` | relevés par tranches de 5 min | découpé par mois, purge par découpe |
| `acces` | terminaux, personnes, portes, passages | biométrie jamais dans la base |
| `video` | fiches des caméras | aucune vidéo enregistrée aujourd'hui |
| `alarme` | centrales, événements | |
| `journal` | événements | indexé par date |
| `sites` | sites de la passerelle, console centrale | |

## Stockage S3

Photos et empreintes (chiffrées **avant** l'envoi), sauvegardes, exports, et la vidéo si elle est un jour enregistrée.

Restent hors de S3 et de la base : la clé de chiffrement de la biométrie, la clé de l'autorité HTTPS et l'adresse et le mot de
passe de PostgreSQL et de S3 (fichier en 0600).

À trancher avant de coder cette partie :
- une passerelle sur site doit fonctionner sans Internet : elle a besoin d'un serveur S3 installé sur place, en plus de
  PostgreSQL ; le serveur en ligne peut utiliser un service S3 loué ;
- des données biométriques stockées hors du Sénégal relèvent de la loi n° 2008-12 (autorisation de la CDP).

## Sans régression

- `tests/api/contrat.mjs` compare la nouvelle version à la référence prise avant la refonte (`tests/contrat/reference.json`) :
  codes de réponse, champs renvoyés et refus, pour chaque rôle.
- Les essais existants doivent passer à chaque étape.
- Chaque écran Vue est comparé à l'ancien avec les mêmes réponses de l'API (`frontend/tests/`).
- Les données sont importées sans effacer les anciens fichiers, pour pouvoir revenir en arrière.
- Le matériel réel n'est pas couvert par les essais : un essai sur site reste nécessaire avant la bascule.

## Étapes

1. Référence du contrat de l'API. 
2. Serveur en modules, mêmes fichiers de données.
3. Couche `donnees/`, puis PostgreSQL et import des données actuelles.
4. S3 pour les fichiers.
5. Écrans Vue : mural, connexion, certificat, supervision, back-office (faits).
6. Installation, mise à jour et sauvegarde adaptées ; bascule.

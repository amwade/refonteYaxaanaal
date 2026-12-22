---
name: yaxaanaal-securite
description: "Liste de contrôle sécurité et vie privée de Yaxaanaal, à passer avant de terminer toute modification qui touche une route d'API, un compte ou un rôle, des identifiants d'appareil, la supervision, les messages Telegram ou e-mail, les exports, la sauvegarde, le HTTPS ou la liaison entre sites — et à suivre pour toute question « est-ce sûr ? », « qui peut voir ça ? », données personnelles, biométrie ou CDP. Fixe aussi ce que Claude lui-même ne fait jamais avec les mots de passe, jetons, phrase de sauvegarde et fichiers sensibles. À utiliser même si l'utilisateur ne parle pas de sécurité."
---

# Sécurité et vie privée de Yaxaanaal

Yaxaanaal tourne dans des bâtiments publics et privés au Sénégal : caméras, alarmes, portes et données de personnes
(visages, empreintes, badges). Une fuite ou une commande mal protégée a des conséquences physiques. Les règles complètes
sont dans `CLAUDE.md` (*Règles à respecter*) ; voici comment les appliquer.

## Ce que Claude ne fait jamais

- Taper, deviner ou réutiliser un vrai mot de passe (module, caméra, centrale, terminal, back-office, SMTP) ou un jeton
  de bot ; ne pas répéter un secret écrit dans la conversation. L'utilisateur saisit ses secrets dans l'interface.
- Boucler sur des identifiants : un refus, puis arrêt ou pause de 5 min (les appareils verrouillent le compte, Hikvision
  pendant 30 min).
- Écrire, garder ou afficher la phrase de sauvegarde ; afficher `config.json` ou un fichier de `data/` sans masquer les secrets.
- Afficher ou recopier une clé de double authentification, des codes de secours, le mot de passe d'un accès support ou le
  code de mise en service d'une vraie passerelle (sur le banc ou une passerelle d'essai du brouillon seulement).
- Publier ou envoyer à un service extérieur `config.json`, `data/` ou un extrait qui contient un secret ou une donnée personnelle.
- Arrêter un processus par motif ; modifier le réglage d'un vrai module sans l'accord explicite de l'utilisateur sur
  cet équipement.

## Liste de contrôle d'une modification

**Routes et rôles**
- [ ] Chaque route d'écriture, d'export ou de gestion : session (401) puis capacité `operate`/`manage`/`admin` (403) par
      `if (!can('…')) return refuse('…')`. L'interface masque (`data-need`), le serveur refuse.
- [ ] Requêtes non-GET : même origine exigée (403 sinon). GET de sondage sans prolongation de session.
- [ ] Rien de libre depuis l'extérieur sans session (pages, API, vidéo) ; un poste derrière un relais n'est jamais « local ».
- [ ] Création du premier compte et restauration au premier démarrage : `localhost`, ou poste du réseau local avec le code
      de mise en service (`firstRunAccess()`), jamais depuis l'extérieur ni derrière un relais.
- [ ] Comptes : mot de passe oublié par code (jamais de lien construit avec l'en-tête Host), même réponse que le compte
      existe ou non, limites par poste et par compte ; un changement de mot de passe ou de double authentification ferme
      les sessions ; une session `mustEnroll` n'ouvre que les routes d'authentification ; l'accès support ne gère aucun compte.

**Réponses de l'API**
- [ ] Jamais de `password`, hachage, sel, code, PIN, biométrie, jeton du bot, mot de passe SMTP, jeton de site, empreinte
      de jeton, code d'invitation, autorité épinglée, clé scellée ou clé publique de sauvegarde (`keyId` seulement), clé TOTP
      (sauf la réponse de `2fa/start`), empreintes des codes de secours ou de réinitialisation, code de mise en service.
      Passer par les vues publiques (`publicDevice`, `publicCamera`, `publicAlarm`, `publicTerminal`, `publicUser`,
      `publicAccount`, `publicSite`, `publicView`), et masquer les identifiants dans les adresses de flux (`hideSecrets()`).
- [ ] Supervision : ni nom, matricule, service, badge ni auteur (`names: false`), ni IP, identifiant ou adresse de flux ;
      pas d'événement privé (`login`, `account`, `site`, `user`, `admin`) ni de champ `by`. *À traiter* et *Activité*
      exigent une session.

**Ce qui sort de la passerelle**
- [ ] Messages Telegram et e-mail, bilan mensuel, classeurs, état envoyé à la console : ni nom de personne ni adresse IP
      (`scrub()`), jamais d'emoji ; une alerte part une fois, file arrêtée après 1 h.
- [ ] Données reçues d'un site : toujours par `cleanReport()`. Liaison `/api/lien/*` en HTTPS, jeton de site seulement.
- [ ] Commandes à distance : relais seulement, si le site les permet, jamais rejouées après 20 s ; ni alarme ni porte.

**Identifiants des appareils**
- [ ] Un seul refus par protocole pendant une détection ; pause de 5 min de l'image **et** de la vidéo après un refus
      (423 sans contacter go2rtc) ; un refus de commande de relais suit la même règle.
- [ ] L'API de go2rtc reste sur 127.0.0.1 avec mot de passe aléatoire, jamais relayée ; journaux passés par `hideCreds()`.

**Données des personnes**
- [ ] Biométrie et codes personnels chiffrés (AES-256-GCM, `data/acces/cle.bin`) ; empreintes seulement vers des
      terminaux de la même marque ; photo servie à une session du back-office seulement.
- [ ] Rappeler l'autorisation préalable de la CDP (loi sénégalaise n° 2008-12) avant toute mise en service réelle de la biométrie.

**Sauvegarde**
- [ ] Phrase jamais écrite (config, journal, réponse) ; résumé avant restauration en chiffres seulement ; restauration
      par dépôt puis `applyPending()` au démarrage, rien d'effacé (`avant-restauration-*`).
- [ ] Nouveau fichier d'état propre au PC ajouté aux exclusions de `collect()` (comme `mise-en-service.json`).
- [ ] Tout fichier de configuration ou d'état écrit par `writeAtomic()` (`lib/fichiers.js`), en 0600 s'il contient un secret.

## Le vérifier par des tests

Sur le banc (skill `yaxaanaal-banc-essai`), dans le script de test de la fonction :
- refus 401 sans session, 403 opérateur, 403 autre origine, refus pour un poste extérieur (`X-Forwarded-For: 8.8.8.8`) ;
- `sansSecret(r)` et `sansIp(r)` sur chaque réponse nouvelle, sur les exports et sur les messages captés par le faux
  service d'envoi ;
- un appareil simulé avec un mauvais mot de passe : un seul essai visible dans son compteur, puis la pause.

Un point qui ne peut pas être vérifié sans matériel ou sans l'utilisateur se signale dans le compte rendu plutôt que d'être supposé.

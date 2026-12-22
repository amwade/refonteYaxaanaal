---
name: yaxaanaal-passerelle
description: "Exploiter la vraie passerelle Yaxaanaal sur le PC de l'utilisateur (http://localhost:3000, https 3443) — voir son état, la relancer proprement après une modification du code serveur, lire ses journaux, manipuler config.json et data/ sans exposer de secret, et savoir quelles actions reviennent à l'utilisateur. À utiliser pour « relance la passerelle », « redémarre », « la page ne répond plus », « est-ce que ça tourne ? », à la fin de chaque fonctionnalité (mise en service), et avant toute lecture ou modification de config.json ou du dossier data/."
---

# Exploiter la vraie passerelle

La vraie passerelle tourne sur ce PC depuis le dossier du projet (`yaxaanaal-shelly`) avec Node installé dans
`~/.local/node/bin/node` (Node ≥ 18, zéro dépendance ; absent du PATH, toujours écrire ce chemin). Les commandes
ci-dessous se lancent depuis le dossier du projet. Ports : 3000 (HTTP), 3443 (HTTPS), go2rtc en local (1984, 8554,
WebRTC 8555). Elle pilote de vrais équipements (une lampe et un climatiseur sur des modules réels, voir `CLAUDE.md`).
Tout essai se fait sur le banc (skill `yaxaanaal-banc-essai`), jamais ici.

## Voir l'état

```bash
bash .claude/skills/yaxaanaal-passerelle/scripts/passerelle.sh etat
```

Donne le PID sur chaque port et vérifie que c'est bien `node server.js` lancé depuis le dossier du projet sans
`YAX_CONFIG` (sinon c'est un banc), la réponse HTTP de la supervision, l'existence des comptes et go2rtc.

## Relancer (après une modification de `server.js` ou de `lib/`)

Un changement limité à `public/` ne demande pas de relance : les fichiers sont relus à chaque requête (recharger la page).

1. **Prévenir** l'utilisateur dans le message : la relance ferme les sessions, il devra se reconnecter au back-office.
2. **Arrêter** :
   - si la passerelle a été lancée en tâche de fond dans cette session, `TaskStop` avec son identifiant de tâche ;
   - sinon `bash .claude/skills/yaxaanaal-passerelle/scripts/passerelle.sh arreter` (refuse tout processus qui n'est
     pas la vraie passerelle, attend la libération des ports, arrête un go2rtc resté seul).
   Jamais `pkill`/`killall` par motif : des bancs d'essai `node server.js` peuvent tourner à côté.
3. **Vérifier** que 3000 et 3443 sont libres (`lsof -nP -iTCP:3000 -sTCP:LISTEN`).
4. **Démarrer** en tâche de fond suivie (Bash `run_in_background`), et noter l'identifiant de tâche pour la prochaine fois :
   ```bash
   cd "<dossier du projet>" && ~/.local/node/bin/node server.js
   ```
5. **Contrôler** : `passerelle.sh etat`, `curl` d'un fichier ou d'une route nouvelle, journal de la tâche sans
   « erreur/error/exception ». Si besoin, ouvrir `http://localhost:3000/` dans le navigateur intégré.

Une passerelle lancée par Claude en tâche de fond peut s'arrêter avec la session. Pour un fonctionnement permanent,
l'utilisateur la lance lui-même (terminal, service systemd ou pm2 : README § 8).

## Fichiers sensibles

| Fichier | Contient |
|---|---|
| `config.json` | mots de passe des modules, caméras, centrales, terminaux ; jeton du bot Telegram ; mot de passe SMTP ; `central.token` |
| `data/comptes.json` | comptes du back-office (hachages scrypt, adresses e-mail, clés de la double authentification) |
| `data/mise-en-service.json` | code de mise en service (tant qu'aucun compte n'existe) |
| `data/acces/` (`cle.bin`) | base des personnes, biométrie et codes chiffrés, et leur clé |
| `data/tls/ca.key` | clé de l'autorité HTTPS locale |
| `data/sites.json` | sites rattachés (empreintes des jetons) |
| `data/go2rtc.json` | adresses des caméras avec mot de passe |
| `data/avant-restauration-*` | ancienne copie complète des données |

Ne jamais afficher ces fichiers tels quels ni les publier. Pour lire `config.json`, masquer d'abord les secrets :

```bash
node -e 'const c=require(process.argv[1]);console.log(JSON.stringify(c,(k,v)=>/pass|token|secret|hash|salt|key|code|sealed/i.test(k)&&typeof v==="string"?"<masqué>":v,1))' config.json
```

Préférer l'API ou le back-office à une écriture directe dans `config.json` : la passerelle réécrit ce fichier et
écraserait une modification faite pendant qu'elle tourne. Restaurer une sauvegarde : `node tools/sauvegarde.js lire|restaurer
<fichier>.yaxsave`, passerelle **arrêtée**, phrase tapée par l'utilisateur lui-même.

## Ce qui revient à l'utilisateur

Ces actions ne se font pas à sa place, même s'il fournit l'information dans la conversation :

- taper un mot de passe réel (module, caméra, centrale, terminal, back-office, SMTP) ou le jeton d'un bot : il le saisit
  dans l'interface. Un mot de passe déjà écrit dans la conversation ne se répète pas ;
- choisir et garder la **phrase de sauvegarde** (jamais écrite nulle part par Claude) ;
- activer sa double authentification avec son téléphone, noter ses codes de secours, ouvrir ou fermer un accès support
  et transmettre son mot de passe ; régler la messagerie de *Envoi des alertes* (mot de passe SMTP) ;
- installer l'autorité HTTPS (`/certificat`) et l'application sur les téléphones et les PC ;
- changer le Wi-Fi ou les réglages réseau du PC ;
- autoriser une modification du réglage d'un vrai module (case par équipement dans l'interface, par exemple le
  redémarrage échelonné) ;
- saisir ou confirmer les jours fériés et les dates des fêtes musulmanes ;
- demander l'autorisation de la CDP (loi n° 2008-12) avant de mettre en service la biométrie ;
- faire les essais sur le matériel réel (vraie centrale, vrais terminaux, vraie caméra), en suivant le protocole du skill
  `yaxaanaal-materiel`.

Les dire clairement dans le compte rendu, rubrique « Ce qu'il vous reste à faire », avec le chemin dans l'interface.

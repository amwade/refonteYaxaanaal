---
name: yaxaanaal-banc-essai
description: "Monter, utiliser et arrêter le banc d'essai de Yaxaanaal — passerelle de test sur 127.0.0.1:3001 (HTTPS 3444) avec modules, caméras, centrales d'alarme et terminaux d'accès simulés et comptes de test — puis écrire des tests d'API et vérifier l'interface dans le navigateur intégré. À utiliser pour tout essai, vérification, reproduction de défaut ou non-régression sur la passerelle yaxaanaal-shelly (« teste », « essaie sur le banc », « vérifie que ça marche », « ça ne marche pas quand… », avant de relancer la vraie passerelle), même si le mot « banc » n'est pas prononcé : on n'essaie jamais sur la vraie passerelle ni sur les vrais appareils."
---

# Banc d'essai Yaxaanaal

Pourquoi un banc : la vraie passerelle (ports 3000 et 3443) pilote de vrais équipements et sa configuration contient de
vrais mots de passe ; les caméras, centrales et terminaux verrouillent le compte après 5 à 7 mots de passe refusés. Tous
les essais se font donc sur une passerelle de test, alimentée par les simulateurs de `tools/`, limités à ce PC
(`MOCK_HOST=127.0.0.1`), avec des comptes de test.

## Démarrer et arrêter

Le script `scripts/banc.mjs` fait tout, sans dépendance. Dossier du banc : toujours dans le scratchpad de la session.
Commandes lancées depuis le dossier du projet ; `node` désigne `~/.local/node/bin/node` (Node n'est pas dans le PATH de ce PC).

```bash
node .claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs demarrer <scratchpad>/banc   # config neuve, simulateurs, passerelle, comptes
node .claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs etat <scratchpad>/banc
node .claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs arreter <scratchpad>/banc    # seulement les PID de ce banc, vérifiés
```

- `demarrer` écrit une configuration **neuve** (jamais copiée du vrai `config.json`) : « Lampe hall » (`127.0.0.1:8081`,
  profil `lampe`) et « Climatiseur salle 1 » (`127.0.0.1:8084`, `clim`), bâtiment A ; un simulateur à deux relais (`2pm`,
  8082) attend d'être ajouté par l'API. Il refuse de démarrer si un port est déjà pris (autre banc, autre session).
- Comptes de test (valeurs d'essai) : `testcam` administrateur, `gest` gestionnaire, `oper` opérateur ; mots de passe
  dans `COMPTES` de `banc.mjs`. Ne jamais utiliser un vrai mot de passe de l'utilisateur sur le banc.
- Second banc (console et site, § plusieurs sites) : autre dossier, `BANC_PORT=3002 BANC_HTTPS=3445 BANC_SIMS=aucun`.
- Fin de travail : `arreter`, puis vérifier qu'aucun port du banc n'écoute et qu'aucun `go2rtc` du banc ne reste.
  Ne jamais arrêter un processus par motif (`pkill node`…) : la vraie passerelle tourne à côté.

Autres simulateurs (à lancer à la main avec `MOCK_HOST=127.0.0.1`, en tâche de fond suivie, et à arrêter par leur
identifiant de tâche) — détail dans le README § 7 :

| Appareil | Commande | Page de commande |
|---|---|---|
| Module mesure seule | `node tools/mock-shelly.js 8083 "" pm` | `/sim/power?off=N[&net=1]`, `/sim/voltage?v=X` (tous les modules) |
| Caméra | `node tools/mock-camera.js 8090 9554 admin demo1234 onvif` (`digest`, `rtsp`) | — (éviter 8554/8555 et 1984) |
| Centrale AX PRO | `node tools/mock-alarm.js 8095 admin demo1234 10` | `http://127.0.0.1:8095/simulateur` |
| Terminal d'accès | `node tools/mock-access.js hikvision 8096 admin demo1234` (`dahua 8097`) | `/simulateur` |
| ZKTeco (appelle la passerelle) | `node tools/mock-access.js zkteco 8098 http://127.0.0.1:3001 ZK0001` | `/simulateur` |

Recherches du back-office : chaque simulateur répond aux sondes venant du PC (Shelly : mDNS et `/shelly` ; centrale et
terminal Hikvision : SADP ; Dahua : DHDiscover ; caméra : WS-Discovery) et apparaît dans la fenêtre d'ajout avec
`127.0.0.1:<port>`. Les sondes multicast et l'analyse des adresses atteignent aussi le vrai réseau (modules, terminal réels) :
lecture seule, sans identifiants, mais ne jamais choisir ni ajouter un appareil réel sur le banc. Pour l'analyse adresse par
adresse sans toucher au réseau : appeler directement `discoverModules({ local: false, sweep, sweepOptions: { webPort } })`
ou `discoverSecurity(kind, { sweep, sweepOptions: { webPort, zkPort } })` avec la seule adresse 127.0.0.1.

`demarrer` garde la configuration d'un dossier déjà utilisé (appareils ajoutés par un essai précédent) : pour un banc
vraiment neuf, prendre un **nouveau dossier**. Un appareil « dont l'adresse a changé » se simule en l'ajoutant sous
`localhost:<port>` : la recherche le retrouve à `127.0.0.1:<port>` (même MAC ou numéro de série).

Vidéo sur le banc : `bin/go2rtc` doit exister ; la configuration du banc décale déjà ses ports (1985, 8556).

## Tests d'API

Les essais vivent **dans le projet**, pas dans le brouillon (effacé au redémarrage de l'application : les anciennes suites y
ont été perdues le 9 déc. 2026). Copier `tests/api/base.mjs` en `tests/api/<sujet>.mjs` et remplacer les contrôles ;
`tests/api/outils.mjs` fournit `login('admin'|'manager'|'operator')`, `call(cookie, méthode, chemin, corps, { exterieur,
origine })`, `check(nom, condition, détail)`, `attendre(ms)`, `sansSecret(r)`, `sansIp(r)`, `fin()` (code 1 en cas d'échec).
Chaque essai remet le banc en l'état (les essais se suivent sur le même banc). Tout lancer :
`BANC_DOSSIER=<scratchpad>/banc-essais node tests/lancer.mjs` (banc neuf, arrêté à la fin ; ports du banc libres) ; un seul
fichier sur un banc déjà démarré : `node tests/api/<sujet>.mjs`. Les mêmes essais tournent sur GitHub à chaque envoi.
`scripts/test-api-modele.mjs` reste pour un contrôle jetable. À couvrir pour chaque fonction :

- le comportement attendu, et l'état relu ensuite (GET) ;
- chaque refus : 401 sans session, 403 rôle trop faible, 403 autre origine, 409/423 selon la route ;
- ce que voit la supervision sans session (`?vue=supervision`) et un poste extérieur (`X-Forwarded-For: 8.8.8.8`, ou une
  adresse tirée au hasard dans 198.18/15 pour qu'un second passage n'hérite d'aucun blocage) ; un poste du réseau local
  s'obtient en appelant la passerelle par l'adresse IP du PC sur le réseau (pas 127.0.0.1) ;
- un premier démarrage : passerelle neuve lancée par l'essai sur un autre port, sans compte (modèle :
  `tests/api/comptes-securite.mjs`) ; un envoi d'e-mail : faux serveur SMTP lancé par l'essai sur 127.0.0.1 ;
- les limites gardées en mémoire par la passerelle (codes envoyés par compte, blocages) : utiliser un compte d'essai au
  nom tiré au hasard, sinon le second passage sur le même banc échoue ;
- aucun secret ni IP dans les réponses, les exports, les messages envoyés ;
- l'entrée du journal (`/api/events`) avec son auteur.

Pour un défaut corrigé, ajouter un contrôle qui échoue sans la correction et le vérifier une fois en annulant le correctif :
c'est ce qui a fait trouver les faux « Rétabli » après le retrait d'un site.

HTTPS : `BANC_URL=https://127.0.0.1:3444 NODE_EXTRA_CA_CERTS=<banc>/data/tls/ca.crt node test-<sujet>.mjs`.
Services d'envoi : jamais un vrai bot ni une vraie messagerie ; écrire un faux service dans le scratchpad (Telegram par
`YAX_TELEGRAM_API`, SMTP local avec certificat du banc par `NODE_EXTRA_CA_CERTS`).
Après un arrêt de simulateur, une alerte « injoignable » apparaît en quelques relevés (2 s sur le banc) : utile pour
essayer la cloche et les envois.

## Vérifier l'interface (navigateur intégré)

- Ouvrir le banc dans un onglet **créé pour l'essai** (`preview_start` avec l'URL) et ne fermer que cet onglet. Nombre
  d'onglets atteint : réutiliser (`navigate`) un onglet ouvert par Claude dans cette session, jamais un onglet de l'utilisateur.
- Un changement de `#hash` ne recharge pas la page : `location.reload()` pour prendre une nouvelle version du JS.
- Deux passerelles sur le même PC : les cookies ignorent le port. Ouvrir l'une par `127.0.0.1`, l'autre par `localhost`.
- Après une modification du JS ou du CSS : `location.reload()`. Une capture prise juste après un changement peut être
  périmée : confirmer par `getComputedStyle`, `getBoundingClientRect` ou le DOM.
- Thème : `window.yaxTheme.set('light' | 'dark')`. Téléphone : `resize_window` preset `mobile` (375 × 812), puis
  **revenir au preset `desktop`** en fin d'essai. Vérifier qu'aucun élément ne sort de l'écran
  (`document.documentElement.scrollWidth` égal à la largeur).
- Fausse alerte sans attendre : `S.alerts = [{ level: 'warning', title: '…', text: '…' }]; renderHeader();` sur la supervision.
- L'enregistrement du service hors ligne (`sw.js`) échoue dans le navigateur intégré (« An unknown error occurred when
  fetching the script ») même pour un script valide : limite de ce navigateur, pas un défaut de la passerelle.

## Ce qu'il ne faut pas faire

- Lancer un essai contre `localhost:3000` ou les adresses réelles des modules (`10.10.128.x`, voir `CLAUDE.md`).
- Copier le vrai `config.json` ou `data/` vers le banc (mots de passe, jeton du bot, comptes réels).
- Exposer un simulateur au réseau local (toujours `MOCK_HOST=127.0.0.1`).
- Laisser tourner un processus d'essai à la fin du travail.

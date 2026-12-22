---
name: yaxaanaal-materiel
description: "Intégrer, faire évoluer ou dépanner un appareil réel ou simulé dans Yaxaanaal — modules Shelly Gen2/Gen3/Gen4 (RPC, Digest SHA-256), caméras IP toutes marques (ONVIF, RTSP Digest, go2rtc, recherche SADP/DHDiscover/XMeye/WS-Discovery, VLAN), centrales d'alarme Hikvision AX PRO (ISAPI), terminaux d'accès Hikvision, Dahua et ZKTeco (ISAPI, CGI, PUSH/ADMS) — et leurs simulateurs tools/mock-*.js. À utiliser pour « ajoute une caméra », « mot de passe refusé », « la caméra n'apparaît pas », « essai sur une vraie centrale », « vrais terminaux d'accès », « nouvelle marque », « enregistreur NVR », « enregistrement sur détection de mouvement », « Shelly Pro 3EM », ou tout point marqué « non vérifié sur matériel »."
---

# Appareils de Yaxaanaal

Chaque famille d'appareils a un client sans dépendance dans `lib/` et un simulateur dans `tools/`. Le détail des
fichiers, fonctions et points « non vérifié sur matériel » est dans `CLAUDE.md` (*État actuel*, *Architecture*) ; les
commandes des simulateurs dans le README § 7.

## La règle d'or : un seul refus

Les appareils verrouillent le compte après 5 à 7 mots de passe refusés (Hikvision : 30 min), et un verrouillage pendant
une intervention coupe la vidéo ou l'alarme d'un bâtiment. Donc :
- au plus **un** refus par protocole pendant une détection, puis arrêt ; une fois les identifiants partis (`authSent`),
  ni autre chemin ni nouvel essai ;
- après un refus en service : pause de 5 min (image, vidéo, commandes, sondage), message clair dans *À traiter* ;
- ajout groupé : une caméra à la fois tant que les identifiants ne sont pas confirmés, arrêt au premier refus ;
- jamais d'essai d'autres combinaisons d'identifiants, jamais de boucle de reconnexion rapide.

## Démarche pour un nouvel appareil ou un nouveau protocole

1. **Se documenter** : documentation publique du fabricant, code existant de la même famille (`lib/camera.js`,
   `lib/alarm.js`, `lib/access/*.js`). Noter ce qui est confirmé et ce qui ne l'est pas.
2. **Client dans `lib/`** : `http`/`net`/`dgram`/`crypto` de Node seulement ; Digest MD5 et SHA-256 déjà écrits
   (`lib/shelly.js`, `lib/access/http.js`, `lib/camera.js`) ; délais courts ; erreurs traduites en français ; adresses
   renvoyées par l'appareil réécrites avec l'IP saisie ; aucun secret dans les messages ni le journal.
3. **Simulateur dans `tools/`** qui reproduit aussi les mauvais cas : mot de passe refusé et verrouillage après 5
   refus, horloge décalée, session expirée, appareil injoignable, réponses partielles. `MOCK_HOST=127.0.0.1` respecté.
4. **Essais sur le banc** (skill `yaxaanaal-banc-essai`) : ajout, refus unique puis pause, commande, retrait, aucun secret
   dans l'API (`publicX()`).
5. **Documenter** : chaque appel non confirmé sur un vrai appareil s'inscrit dans `CLAUDE.md` comme « Non vérifié sur
   matériel : … », pour qu'on sache quoi regarder lors de l'essai réel.

## Notes par famille

**Modules Shelly (énergie)** — RPC Gen2+ uniquement (`/rpc/<Méthode>`), jamais l'API Gen1. `Shelly.GetStatus` toutes
les 10 s ; un équipement par canal `switch:N` (`switchId`) ; module sans relais (PM Mini) = `meterOnly`, 409 sur
`switch`/`timer`/plannings. Énergie = delta de `aenergy.total` ; coupure de courant repérée par l'`uptime`. Minuterie
`Switch.Set toggle_after`. `Switch.SetConfig initial_state` seulement par une case cochée par l'utilisateur pour cet
équipement, ancien réglage gardé et rétabli. Pistes : réception en push (WebSocket sortant ou MQTT), triphasé (Pro 3EM).
Diagnostic « une page web répond à la place du module » (vu sur le terrain le 9 déc. 2026) : soit le PC de la passerelle
a changé de réseau (Wi-Fi) et un routeur ou un portail répond pour l'adresse, soit le DHCP a donné l'adresse du module à
un autre appareil. Regarder dans le journal les adresses et l'heure, et l'IP actuelle du PC (`ifconfig`, `route -n get
<ip>`) ; conseiller une adresse réservée pour chaque module et un PC fixe sur le réseau des modules. Retirer un module
injoignable ne peut pas rétablir son réglage de démarrage : le dire à l'utilisateur.
Recherche (`lib/decouverte-appareils.js`) : mDNS `_shelly._tcp.local`, puis `GET /shelly`, servi **sans mot de passe**
(`gen`, `app`, `mac`, `ver`, `auth_en`) ; un Gen1 répond `type` sans `gen` : signalé, jamais ajouté. Libellé d'après `app`
(table `MODELS`), jamais le nom mDNS ni l'`id` (ils contiennent la marque).

**Caméras** — `probeCamera()` : ONVIF Profile S (SOAP 1.2 + WS-Security, horloge calée sur `GetSystemDateAndTime`),
puis repli RTSP `DESCRIBE` sur les chemins connus par marque. **RTSP Digest : répondre au défi sur la même connexion**
(les Hikvision donnent un nonce par connexion ; sinon faux « mot de passe refusé », vu sur le terrain). Recherche sans
identifiants (`lib/decouverte.js`) : WS-Discovery, SADP, DHDiscover, XMeye, puis balayage des réseaux privés saisis
(1 024 adresses au plus). Une IP hors des réseaux du PC est signalée (`outsideLanHint()`) : le changement de réseau
reste à l'utilisateur. Vidéo par go2rtc (local, jamais relayé), image fixe en repli. Pistes : NVR multi-canaux, H.265,
enregistrement sur détection de mouvement, modification des identifiants sans retirer la caméra.

**Centrale d'alarme Hikvision AX PRO** — ISAPI local, connexion par session (`sessionLogin`), sondage toutes les 3 s.
Toute commande exige le code de 4 à 8 chiffres (haché) ; 5 codes faux bloquent 5 min. Sorties relais par
`control/outputs/{id}` (non vérifié). Pistes : `alertStream` en push, autres marques.
Centrales et terminaux se trouvent par SADP et DHDiscover, sans identifiants, et se classent d'après le modèle annoncé
(`classify()` : `DS-PWA`/`DS-PHA` centrale, `DS-K1T`… et Dahua `ASI`… terminal, le reste écarté). Un appareil déjà ajouté
qui répond à une autre adresse (même MAC ou même numéro de série) est signalé `known.moved` : son adresse a changé par le
DHCP (vu le 9 déc. 2026 sur le terminal réel, enregistré à 10.10.129.70, trouvé à 10.10.128.52) ; *Mettre à jour
l'adresse* (fenêtre d'ajout) la corrige, mais seulement vers une adresse où la dernière recherche a retrouvé le même
appareil : jamais d'adresse saisie à la main, et le clic reste à l'utilisateur pour un appareil réel.

**Terminaux d'accès** — Hikvision (ISAPI, Digest), Dahua (CGI), ZKTeco (PUSH/ADMS sur `/iclock/*` du port de la
passerelle, accepté seulement s'il est ajouté **et** appelle depuis son IP enregistrée). Base des personnes centralisée,
réconciliée vers les terminaux autorisés ; biométrie chiffrée, empreintes vers la même marque seulement ; autorisation de
la CDP avant la biométrie réelle.

## Essai sur un vrai appareil (avec l'utilisateur)

1. Lui demander le modèle, la version du firmware et l'adresse IP (pas le mot de passe).
2. Lui faire ajouter l'appareil **lui-même** dans le back-office (il tape le mot de passe), un seul essai.
3. Suivre le résultat dans le journal (*Activité*) et les journaux de la passerelle, sans relancer d'essai en cas de
   refus : lui demander de vérifier le mot de passe dans l'interface de l'appareil.
4. Essayer une à une les fonctions « non vérifiées » de `CLAUDE.md`, en commençant par les lectures, puis les commandes
   les moins sensibles (une sortie d'éclairage avant une porte ou l'alarme).
5. Mettre à jour `CLAUDE.md` : ce qui est confirmé quitte la liste « non vérifié » ; un écart avec la documentation est
   corrigé dans le client **et** dans le simulateur.

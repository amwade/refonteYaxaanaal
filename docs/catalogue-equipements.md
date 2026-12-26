# Catalogue des équipements

Balayage du 12 déc. 2026 : code de la plateforme et recherches sur Internet (sources en bas, surtout non officielles).

États : **codé** = pris en charge et testé sur simulateur seulement, sauf mention ; **à coder** = protocole documenté ;
**à vérifier** = pas de source fiable ou essai sur matériel nécessaire.

« Sur site » : la plateforme est sur le même réseau que l'appareil. « Par Internet » : l'appareil appelle la plateforme.

## Modules de mesure et de relais

| Famille | Sur site | Par Internet |
|---|---|---|
| Shelly Plus, Pro, Mini, Gen3, Gen4 (dont 1PM Gen3 et Mini 1PM Gen3, essayés sur matériel) | codé | WebSocket codé, essayé sur un Mini 1PM Gen3 ; MQTT à coder |
| Shelly Pro 3EM, Pro EM (triphasé) | à coder | à coder (WebSocket, MQTT) |
| Tasmota | à coder (MQTT) | à coder (MQTT avec TLS) |
| ESPHome | à coder (MQTT) | à vérifier |
| Compteurs Modbus avec sortie MQTT (ex. Compere KPM37) | à vérifier | à vérifier |
| Zigbee par passerelle Zigbee2MQTT | à coder (MQTT), passerelle Zigbee sur place | à vérifier |
| Tuya, compteur monophasé (dont KETLER KE6309W) | codé, lecture seule, clé locale nécessaire, tension, courant et puissance lus sur un KE6309W | par boîtier de site, ou sans boîtier par le [service en ligne du fabricant](compteur-service-en-ligne.md), essayé sur simulateur |
| Tuya (relais), Sonoff (micrologiciel d'origine) | à vérifier | à vérifier |

## Caméras

La détection actuelle essaie ONVIF puis les chemins RTSP connus : l'utilisateur ne donne que l'adresse, l'identifiant et le
mot de passe.

| Marque | Sur site | Remarque |
|---|---|---|
| Hikvision, Ezviz, HiLook | codé | |
| Dahua, Imou, Amcrest | codé | |
| Uniview, Reolink, TP-Link Tapo et VIGI, Axis, Hanwha, Foscam | codé | Reolink : RTSP parfois désactivé d'usine. Tapo : créer un compte caméra ; la plupart des modèles sur batterie n'ont pas de RTSP |
| Toute autre caméra ONVIF Profile S | codé | |
| Tiandy et autres | à vérifier | repli sur les chemins génériques |

Aucune caméra réelle n'a encore été essayée.

**Par Internet** : seules les caméras qui envoient elles-mêmes leur vidéo (RTMP) sont possibles. Le réglage existe sur
certains modèles ; il se vérifie modèle par modèle. Aucune prise en charge codée.

## Alarme

| Famille | Sur site | Par Internet |
|---|---|---|
| Hikvision AX PRO, AX Hybrid PRO | codé (ISAPI) | à vérifier |
| Centrales SIA DC-09 (Ajax, DSC PowerSeries et autres) | à coder : réception des événements | à coder : la centrale appelle un récepteur |
| Paradox, Texecom, Dahua | à vérifier | à vérifier |

SIA DC-09 transmet les alarmes ; il ne permet pas d'armer ni de désarmer.

## Contrôle d'accès

| Famille | Sur site | Par Internet |
|---|---|---|
| Hikvision (dont DS-K1T342MFWX-E1) | codé (ISAPI) | ISUP 5.0 prévu par le manuel ; protocole fermé, kit du fabricant nécessaire |
| Dahua ASI | codé (CGI) | à vérifier ; l'enregistrement automatique Dahua a des failles signalées |
| ZKTeco avec mode ADMS | codé | à adapter (HTTPS, identification du terminal) |
| Suprema, Anviz | à vérifier | à vérifier |

## Ajouter un équipement facilement

Aujourd'hui, l'utilisateur choisit d'abord la sorte d'appareil et la page correspondante. La cible est un seul bouton
**Ajouter un équipement** :

1. **Chercher** sur le réseau (sur site) ou **afficher le code à saisir dans l'appareil** (par Internet).
2. La plateforme reconnaît la famille et ne demande que les champs utiles à ce modèle.
3. **Essai de connexion** avec une cause claire en cas d'échec, puis choix du site, du bâtiment et de la pièce.

Côté serveur, chaque famille est un pilote dans `adapter/`, avec la même description :

```js
{ id, famille, marques, modes: ['site', 'internet'], champs: [...], reconnaitre(), tester(), etat(), commander() }
```

Ajouter une marque revient à ajouter un pilote, sans toucher aux règles métier ni aux écrans.

La règle actuelle « aucune marque de module affichée » est gardée : l'écran montre le nom du modèle.

## Sources

- Chemins RTSP : https://www.smartrtsp.com/guides/rtsp-url-list
- Envoi RTMP ou RTSP : https://trembit.com/blog/rtmp-vs-rtsp-vs-webrtc-camera-ingest/
- SIA DC-09 : https://github.com/eavanvalkenburg/pysiaalarm
- ZKTeco ADMS : https://github.com/Ockersz/zkteco-adms-server
- DS-K1T342, ISUP : https://www.hikvision.com/content/dam/hikvision/products/S000000001/S000000080/S000000103/S000000107/OFR000141/M000054133/User_Manual/UD25849B-C_Baseline_DS-K1T342-Series-Face-Recognition-Terminal_User-Manual_V3.0_20240219.pdf
- Enregistrement automatique Dahua, sécurité : https://hunt.io/blog/operation-cameraswarm-dahua-cameras-compromised
- Shelly Pro 3EM : https://www.shelly.com/products/shelly-pro-3em-v2

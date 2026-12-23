<!-- Passerelles et intégrations (fonction settings de la maquette). La ligne de démonstration « Simuler une coupure Internet » laisse sa
     place à un vrai réglage du même rang ; les connecteurs disent l'état relevé, jamais « simulé ». Les réglages suivent dessous. -->
<script setup>
import { computed, reactive } from 'vue';
import Entete from '../../ui/Entete.vue';
import Ico from '../../ui/Ico.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { nf, plural } from '../../commun/outils.js';
import { EN_LIGNE, post } from '../../etat/api.js';
import { S } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';
import AccesHttps from './AccesHttps.vue';
import Affichage from './Affichage.vue';
import BoitiersSite from './BoitiersSite.vue';
import LiaisonConsole from './LiaisonConsole.vue';
import { cloud } from './passerelles.js';

const https = useLecture('/https', 60000), console_ = useLecture('/sites', 15000), acces = useLecture('/access', 30000);
const envoi = reactive({ force: false, frontLogin: false, erreur: '' });
async function regler(cle, actif) {
  envoi[cle] = true; envoi.erreur = '';
  try {
    https.poser(await post('/https', { [cle]: actif }));
    toast(cle === 'force' ? (actif ? 'HTTPS obligatoire sur le réseau local' : 'HTTP de nouveau permis sur le réseau local')
      : actif ? 'Connexion exigée pour la supervision' : "Supervision libre sur le réseau local (connexion toujours exigée depuis l'extérieur)");
  } catch (e) { envoi.erreur = e.message; } finally { envoi[cle] = false; }
}
const joints = computed(() => S.tous.devices.filter((d) => d.online).length);
const adresse = computed(() => (https.v?.listening ? `HTTPS · ${(https.v.addresses[0] || '').replace(/^https:\/\//, '')}` : https.v ? 'HTTP seulement' : ''));
const liaison = computed(() => (console_.erreur && !console_.v ? { ton: 'warn', etat: 'Inconnu', texte: console_.erreur } : cloud(console_.v)));

// Un module porte un équipement par relais : il compte une fois, et répond dès qu'un de ses relais répond
const modules = computed(() => {
  const m = new Map();
  for (const x of [...S.tous.devices, ...S.tous.meters]) { const cle = `${x.via || ''}|${x.host || x.id}`; m.set(cle, m.get(cle) || Boolean(x.online)); }
  return { n: m.size, ok: [...m.values()].filter(Boolean).length };
});
const parmi = (l) => ({ n: l.length, ok: l.filter((x) => x.online).length });
const terminaux = (marque) => (acces.v ? parmi((acces.v.terminals || []).filter((t) => t.brand === marque)) : null);
// [marque, protocole et usage, { n, ok }] ; null : pas encore lu ; absent : non pris en charge
const connecteurs = computed(() => [
  ['Shelly', 'HTTP, WebSocket par Internet · modules et compteurs', modules.value],
  ['Capteurs Bluetooth', 'BTHome, relayés par les modules', parmi(S.tous.sensors)],
  ['ONVIF et RTSP', 'Vidéosurveillance · caméras de toute marque', parmi(S.tous.cameras)],
  ['Hikvision AX PRO', 'ISAPI · centrales d\'alarme', parmi(S.tous.alarms)],
  ['Hikvision', "ISAPI · contrôle d'accès", terminaux('hikvision')],
  ['Dahua', "CGI · contrôle d'accès", terminaux('dahua')],
  ['ZKTeco', "PUSH · contrôle d'accès", terminaux('zkteco')],
  ['Zigbee', 'Aqara, Philips Hue'], ['MQTT', 'Sonoff'], ['Daikin', 'API locale'], ['Modbus', 'Compteurs'], ['Matter', 'Équipements multi-marques'], ['BACnet', 'Gestion technique du bâtiment']
].map(([nom, detail, c]) => ({ nom, detail, etat: c === undefined ? ['', 'Non pris en charge'] : c === null ? ['', acces.erreur ? 'État non lu' : '…'] : !c.n ? ['', 'Pris en charge, aucun ajouté']
  : [c.ok === c.n ? 'good' : 'warn', c.ok === c.n ? `${nf(c.n)} en ligne` : `${nf(c.ok)} en ligne sur ${nf(c.n)}`] })));
</script>

<template>
  <Entete titre="Paramètres & intégrations" sous="Infrastructure hybride Edge–Cloud et catalogue multi-marques." />
  <div class="panel">
    <LigneReglage :titre="EN_LIGNE ? 'Passerelle en ligne' : 'Passerelle locale'" :texte="[adresse, `${nf(joints)} ${plural(joints, 'équipement connecté', 'équipements connectés')}`].filter(Boolean).join(' · ')"><Pastille :ton="S.gw === 'down' ? 'warn' : 'good'">{{ S.gw === 'down' ? 'Injoignable' : 'En ligne' }}</Pastille></LigneReglage>
    <LigneReglage titre="HTTPS obligatoire sur le réseau local" texte="Les postes qui ouvrent une adresse en http:// sont renvoyés vers https://. Le PC de la passerelle et les terminaux ZKTeco gardent HTTP. À activer une fois le certificat installé sur les postes."><Interrupteur :actif="Boolean(https.v?.force)" libelle="HTTPS obligatoire sur le réseau local" :disabled="!https.v?.listening" :occupe="envoi.force" @basculer="regler('force', $event)" /></LigneReglage>
    <LigneReglage titre="Synchronisation Cloud" :texte="liaison.texte"><Pastille :ton="liaison.ton">{{ liaison.etat }}</Pastille></LigneReglage>
    <p v-if="envoi.erreur" class="error" role="alert">{{ envoi.erreur }}</p>
  </div>
  <SectionTitre titre="Connecteurs multi-marques" />
  <div id="connecteurs" class="panel"><div v-for="c in connecteurs" :key="c.nom" class="site-row"><div class="cell-flex"><span class="device-logo"><Ico n="devices" :s="17" /></span><div><b>{{ c.nom }}</b><span class="small">{{ c.detail }}</span></div></div><Pastille :ton="c.etat[0]">{{ c.etat[1] }}</Pastille></div></div>
  <!-- Emplacement de la carte « Abonnement Yaxaanaal » (/api/subscription), écrite par un autre groupe -->
  <LiaisonConsole />
  <AccesHttps :occupe="envoi.frontLogin" @connexion="regler('frontLogin', $event)" />
  <BoitiersSite />
  <Affichage />
</template>

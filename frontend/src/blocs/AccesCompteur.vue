<!-- Accès à un compteur joint par une adresse (compteur principal, production solaire) : module et son mot de passe, ou compteur
     Wi-Fi à clé locale. f : champs de la fenêtre (host, password, cle, deviceId, version) ; m : compteur en service, null à l'ajout -->
<script setup>
import { ref } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Champ from '../ui/Champ.vue';
import Ico from '../ui/Ico.vue';
import { nf } from '../commun/outils.js';
import { EN_LIGNE, post } from '../etat/api.js';

const p = defineProps({ f: { type: Object, required: true }, m: { type: Object, default: null } });
const res = ref(null), occupe = ref(false);
async function chercher() {
  occupe.value = true; res.value = null;
  try { res.value = await post('/meters/discover', {}); } catch (e) { res.value = { erreur: e.message }; } finally { occupe.value = false; }
}
const choisi = (c) => p.f.deviceId === c.deviceId && p.f.host === c.address;
const choisir = (c) => Object.assign(p.f, { host: c.address, deviceId: c.deviceId, version: c.version });
const etat = () => {
  if (occupe.value) return 'Écoute du réseau de la passerelle pendant 15 secondes…';
  if (!res.value) return "Ces compteurs s'annoncent d'eux-mêmes sur le réseau. La passerelle écoute sans rien leur envoyer.";
  if (res.value.erreur) return res.value.erreur;
  const n = res.value.items.length;
  return n ? `${nf(n)} appareil${n > 1 ? 's' : ''} à clé locale entendu${n > 1 ? 's' : ''}. L'annonce ne dit pas s'il s'agit d'un compteur : comparez l'identifiant.` : 'Aucun appareil entendu. Vérifiez que le compteur est relié au même réseau Wi-Fi que la passerelle, ou saisissez son adresse.';
};
const note = (c) => (c.known ? `Déjà ajouté : ${c.known.name}${c.known.moved ? `, à l'adresse ${c.known.moved}. Changez son adresse dans « Configurer »` : ''}` : !c.supported ? `Version ${c.version} non prise en charge` : '');
</script>

<template>
  <Champ v-if="!m" v-slot="{ id }" libelle="Type de connexion" :aide="f.cle ? 'Compteur Wi-Fi que sa notice fait régler avec une application mobile. Sa clé locale se lit sur le site de développement de cette application.' : ''"><select :id="id" v-model="f.cle" name="cle"><option :value="false">Module lu par son adresse IP</option><option :value="true">Compteur Wi-Fi à clé locale</option></select></Champ>
  <section v-if="f.cle && !m && !f.ou && !EN_LIGNE" class="recherche">
    <div class="panel-head"><h3 class="no-margin">Compteurs entendus sur le réseau</h3><Bouton ico="search" :occupe="occupe" @click="chercher">{{ occupe ? 'Écoute…' : 'Rechercher' }}</Bouton></div>
    <p class="small" role="status">{{ etat() }}</p>
    <div v-if="res?.items?.length" class="defile"><div v-for="c in res.items" :key="c.deviceId" class="site-row" :class="{ choisie: choisi(c) }"><div class="cell-flex"><span class="device-logo"><Ico n="zap" /></span><div><b>{{ c.address }}</b><span class="small">Identifiant {{ c.deviceId }} · version {{ c.version }}</span><span v-if="note(c)" class="small warn">{{ note(c) }}</span></div></div>
      <Bouton v-if="!c.known && c.supported" :primaire="choisi(c)" :aria-pressed="choisi(c)" @click="choisir(c)">{{ choisi(c) ? 'Choisi' : 'Choisir' }}</Bouton></div></div>
  </section>
  <Champ v-slot="{ id }" libelle="Adresse IP"><input :id="id" v-model="f.host" name="host" placeholder="ex. 192.168.1.40" autocomplete="off" spellcheck="false" @input="f.version = ''"></Champ>
  <template v-if="f.cle">
    <Champ v-slot="{ id }" libelle="Identifiant de l'appareil"><input :id="id" v-model="f.deviceId" name="deviceId" maxlength="40" autocomplete="off" spellcheck="false" @input="f.version = ''"></Champ>
    <Champ v-slot="{ id }" libelle="Clé locale" :aide="`${m ? 'Laissez vide pour la garder. ' : ''}16 signes. Elle change quand le compteur est associé de nouveau dans son application.`"><input :id="id" v-model="f.password" name="password" type="password" maxlength="16" autocomplete="new-password"></Champ>
  </template>
  <Champ v-else v-slot="{ id }" libelle="Mot de passe du module" :aide="m ? 'Laissez vide pour le garder.' : 'Seulement si le module en a un.'"><input :id="id" v-model="f.password" name="password" type="password" autocomplete="new-password"></Champ>
</template>

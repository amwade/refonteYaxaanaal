<!-- Code et adresse de raccordement d'un module par Internet : montrés une seule fois, jamais gardés sur le poste.
     ctx : réponse de la passerelle { nom, linkUrl, linkCode, linkCa, linkLocal } -->
<script setup>
import { ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Fenetre from '../../ui/Fenetre.vue';
import { fermer, useGarde } from '../../ui/fenetres.js';
import { copier } from '../../etat/api.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const copie = ref(false);
// Ni Échap ni un clic à côté : le code serait perdu
useGarde(() => { toast('Copiez le code, puis fermez avec « Terminé »'); return false; });
async function prendre(texte, fait) { toast(await copier(texte, fait)); copie.value = true; }
</script>

<template>
  <Fenetre large titre="Code de raccordement" :texte="p.ctx.nom || ''">
    <p v-if="ctx.linkLocal" class="offline-banner"><span><b>Adresse du réseau local.</b> Le module ne joindra la passerelle que sur ce réseau : il perdra la liaison dès que l'un des deux en changera. Pour un module raccordé par Internet, ouvrez Yaxaanaal par l'adresse publique de la plateforme, puis créez une nouvelle adresse de raccordement (Modifier).</span></p>
    <Champ v-slot="{ id }" libelle="Code à coller dans l'outil"><textarea :id="id" class="dom-code" readonly rows="4" :value="ctx.linkCode || ''" @focus="$event.target.select()"></textarea></Champ>
    <ol class="dom-etapes"><li>Sur un ordinateur portable branché au réseau du site, lancez l'outil de raccordement (<code>node backend/tools/raccordement.js</code>), puis collez ce code dans la fenêtre Raccorder du module.</li><li>L'outil vérifie la passerelle, écrit l'adresse dans le module et le redémarre : l'équipement passe en ligne dans la minute.</li></ol>
    <details><summary>Réglage à la main dans le module</summary>
      <p>{{ ctx.linkCa ? "Dans l'interface web du module : déposez l'autorité de la passerelle (fichier ci-dessous), puis, au réglage du WebSocket sortant, activez-le, écrivez cette adresse et choisissez la vérification par l'autorité déposée (user_ca.pem)." : "Dans l'interface web du module, au réglage du WebSocket sortant : activez-le, écrivez cette adresse et choisissez la vérification par les autorités intégrées au module (ca.pem)." }}</p>
      <Champ v-slot="{ id }" libelle="Adresse de raccordement"><textarea :id="id" class="dom-code" readonly rows="3" :value="ctx.linkUrl || ''" @focus="$event.target.select()"></textarea></Champ>
      <div class="rang"><Bouton ico="copy" @click="prendre(ctx.linkUrl || '', 'Adresse copiée')">Copier l'adresse</Bouton><Bouton v-if="ctx.linkCa" ico="download" href="/certificat/yaxaanaal-autorite.crt" download>Télécharger l'autorité</Bouton></div>
    </details>
    <p>Affiché une seule fois. Il permet à un module de prendre la place de cet équipement : transmettez-le par un canal sûr. En cas de perte, créez-en un nouveau avec « Modifier ».</p>
    <template #actions><Bouton ico="copy" :primaire="!copie" @click="prendre(ctx.linkCode || '', 'Code copié')">Copier le code</Bouton><Bouton :primaire="copie" @click="fermer">Terminé</Bouton></template>
  </Fenetre>
</template>

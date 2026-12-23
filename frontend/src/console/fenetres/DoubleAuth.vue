<!-- Activation de la double authentification : QR code, clé à recopier, premier code -->
<script setup>
import { ref } from 'vue';
import { api } from '../api.js';
import { annoncer, charger } from '../etat.js';
import Cadre from '../briques/Cadre.vue';
import Champ from '../briques/Champ.vue';

const p = defineProps({ secret: { type: String, required: true }, qr: { type: String, required: true }, uri: { type: String, default: '' }, montrerCodes: { type: Function, required: true } });
const code = ref(''), image = `data:image/svg+xml,${encodeURIComponent(p.qr.replace('currentColor', '#101d32'))}`;
async function envoyer() {
  const r = await api('POST', '/auth/2fa/enable', { code: code.value });
  charger();
  annoncer(r.message);
  p.montrerCodes(r.codes);
}
</script>

<template>
  <Cadre titre="Double authentification" bouton="Activer" :envoyer="envoyer">
    <p>Scannez ce QR code avec une application d’authentification, ou recopiez la clé, puis saisissez le code affiché par l’application.</p>
    <img class="qr" :src="image" alt="QR code à scanner avec l’application d’authentification">
    <code class="secret">{{ secret }}</code>
    <Champ v-model="code" libelle="Code à 6 chiffres" nom="code" :max="10" />
  </Cadre>
</template>

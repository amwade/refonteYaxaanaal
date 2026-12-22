<script setup>
import { ref } from 'vue';
import { appel, etat, montrer } from './etat.js';
import { useEnvoi } from './useEnvoi.js';

const emit = defineEmits(['codes']);
const form = ref(null);
const cle = ref({ qr: '', secret: '', uri: '#' });
const { erreur, occupe, envoyer } = useEnvoi();
const valider = () => envoyer(form.value, async (d) => {
  const r = await appel('2fa/enable', { code: d.code.replace(/\s/g, '') });
  emit('codes', r.codes);
  return true;
});
async function quitter() {
  try { await appel('logout', {}); } catch { /* déjà fermée */ }
  location.replace('/connexion?sortie=1');
}
defineExpose({
  async preparer() {
    const r = await appel('2fa/start', {});
    form.value.reset();
    cle.value = r;
    montrer('enroll');
  }
});
</script>

<template>
  <!-- Activation de la double authentification, exigée des administrateurs (session d'activation seulement) -->
  <form id="f-enroll" ref="form" :hidden="etat.vue !== 'enroll'" @submit.prevent="valider">
    <div><h1>Activer la double authentification</h1><p class="muted small">Elle est exigée des administrateurs de cette passerelle. Installez sur votre téléphone une application d'authentification (Google Authenticator, Microsoft Authenticator, FreeOTP…), puis scannez ce QR code avec elle.</p></div>
    <div class="tfa-qr" id="enroll-qr" v-html="cle.qr"></div> <!-- SVG produit par la passerelle -->
    <p class="small muted">Sans appareil photo, saisissez cette clé dans l'application : <code class="tfa-key" id="enroll-key">{{ cle.secret }}</code></p>
    <a class="login-alt tfa-open" id="enroll-open" :href="cle.uri">Ouvrir dans l'application de ce téléphone</a>
    <label>Code affiché par l'application<input name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="7"></label>
    <p class="form-err" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn-primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Activer' }}</button>
    <button type="button" class="login-alt" id="enroll-out" @click="quitter">Se déconnecter</button>
  </form>
</template>

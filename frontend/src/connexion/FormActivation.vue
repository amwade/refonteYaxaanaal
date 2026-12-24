<script setup>
import { ref } from 'vue';
import CodeQr from '../ui/CodeQr.vue';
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
  <form id="f-enroll" ref="form" class="seule-form" :hidden="etat.vue !== 'enroll'" @submit.prevent="valider">
    <div class="seule-titre"><h1>Activer la double authentification</h1><p>Elle est exigée des administrateurs de cette passerelle. Installez sur votre téléphone une application d'authentification (Google Authenticator, Microsoft Authenticator, FreeOTP…), puis scannez ce QR code avec elle.</p></div>
    <div class="seule-qr" id="enroll-qr"><CodeQr :svg="cle.qr" /></div>
    <p class="aide">Sans appareil photo, saisissez cette clé dans l'application : <code id="enroll-key">{{ cle.secret }}</code></p>
    <a class="text-btn" id="enroll-open" :href="cle.uri">Ouvrir dans l'application de ce téléphone</a>
    <div class="field"><label for="enroll-code">Code affiché par l'application</label><input id="enroll-code" name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="7"></div>
    <p class="form-erreur" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Activer' }}</button>
    <button type="button" class="text-btn" id="enroll-out" @click="quitter">Se déconnecter</button>
  </form>
</template>

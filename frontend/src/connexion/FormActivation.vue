<script setup>
import { ref } from 'vue';
import CodeQr from '../ui/CodeQr.vue';
import { appel, etat, montrer } from './etat.js';
import { useEnvoi } from './useEnvoi.js';
import Saisie from '../horizon/Saisie.vue';
import Trait from '../horizon/Trait.vue';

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
    <h2>Activer la double authentification</h2><p>Elle est exigée des administrateurs de cette passerelle. Installez sur votre téléphone une application d'authentification (Google Authenticator, Microsoft Authenticator, FreeOTP…), puis scannez ce QR code avec elle.</p>
    <div id="enroll-qr" class="qr"><CodeQr :svg="cle.qr" /></div>
    <p>Sans appareil photo, saisissez cette clé dans l'application : <code id="enroll-key">{{ cle.secret }}</code></p>
    <div class="liens"><a id="enroll-open" class="link" :href="cle.uri">Ouvrir dans l'application de ce téléphone</a></div>
    <div class="champs"><Saisie id="enroll-code" class="code" libelle="Code affiché par l'application" icone="phone" name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="7" /></div>
    <p class="refus" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Activer' }}<Trait v-if="!occupe" n="arrow" /></button>
    <button id="enroll-out" type="button" class="secondary" @click="quitter">Se déconnecter</button>
  </form>
</template>

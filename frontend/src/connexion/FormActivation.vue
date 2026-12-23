<script setup>
import { computed, ref } from 'vue';
import { appel, etat, montrer } from './etat.js';
import { useEnvoi } from './useEnvoi.js';

const emit = defineEmits(['codes']);
const form = ref(null);
const cle = ref({ qr: '', secret: '', uri: '#' });
// Le QR code vient de la passerelle en SVG : seuls son cadre et son tracé sont repris, rien n'est inséré comme HTML
const qr = computed(() => {
  const s = cle.value.qr || '', vb = s.match(/viewBox="0 0 (\d{1,3}) (\d{1,3})"/), d = s.match(/<path fill="currentColor" d="([Mhvz0-9 -]+)"\/>/);
  return vb && d ? { vb: `0 0 ${vb[1]} ${vb[2]}`, d: d[1] } : null;
});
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
    <div class="seule-qr" id="enroll-qr"><svg v-if="qr" :viewBox="qr.vb" shape-rendering="crispEdges" role="img" aria-label="QR code à scanner avec l'application d'authentification"><path fill="currentColor" :d="qr.d" /></svg></div>
    <p class="aide">Sans appareil photo, saisissez cette clé dans l'application : <code id="enroll-key">{{ cle.secret }}</code></p>
    <a class="text-btn" id="enroll-open" :href="cle.uri">Ouvrir dans l'application de ce téléphone</a>
    <div class="field"><label for="enroll-code">Code affiché par l'application</label><input id="enroll-code" name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="7"></div>
    <p class="form-erreur" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Activer' }}</button>
    <button type="button" class="text-btn" id="enroll-out" @click="quitter">Se déconnecter</button>
  </form>
</template>

<!-- Logo du site : en-tête des rapports PDF et Excel. Envoyé tel quel (JPEG ou PNG, 500 Ko au plus), indépendamment du reste du formulaire. -->
<script setup>
import { computed, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { API, api, del, enc, sessionLost } from '../api.js';
import { majCfg } from '../etat.js';
import { LS, lsSite } from './sites-locaux.js';

const MAX = 500 * 1024;
const erreur = ref(''), occupe = ref(false), version = ref(0), champ = ref(null);
const st = computed(() => lsSite(LS.site));
const query = () => (st.value.main ? '' : `?site=${enc(st.value.id)}`);
const src = computed(() => `${API}/site-logo${query()}${query() ? '&' : '?'}v=${version.value}`);

async function relire() { majCfg(await api('/config')); version.value++; }
async function choisir(ev) {
  const f = ev.target.files?.[0];
  ev.target.value = '';
  if (!f) return;
  erreur.value = '';
  if (!/^image\/(png|jpeg)$/.test(f.type)) { erreur.value = 'Choisissez une image PNG ou JPEG.'; return; }
  if (f.size > MAX) { erreur.value = 'Logo trop lourd : 500 Ko au plus.'; return; }
  occupe.value = true;
  try {
    const res = await fetch(`${API}/site-logo${query()}`, { method: 'POST', body: f, headers: { 'Content-Type': f.type }, credentials: 'same-origin' });
    if (res.status === 401) { sessionLost(); return; }
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
    await relire();
    toast('Logo enregistré');
  } catch (e) { erreur.value = e.message; } finally { occupe.value = false; }
}
async function retirer() {
  occupe.value = true; erreur.value = '';
  try { await del(`/site-logo${query()}`); await relire(); toast('Logo retiré'); } catch (e) { erreur.value = e.message; } finally { occupe.value = false; }
}
</script>

<template>
  <div class="site-logo">
    <span class="site-logo-l">Logo</span>
    <div class="site-logo-body">
      <img v-if="st.hasLogo" :src="src" alt="Logo du site" class="site-logo-img">
      <p v-else class="muted small">Aucun logo : l'en-tête des rapports n'en montre pas.</p>
      <div class="site-logo-act">
        <button type="button" class="btn-ghost" :disabled="occupe" @click="champ.click()">{{ st.hasLogo ? 'Remplacer le logo' : 'Ajouter un logo' }}</button>
        <button v-if="st.hasLogo" type="button" class="btn-ghost" :disabled="occupe" @click="retirer">Retirer le logo</button>
      </div>
      <input ref="champ" type="file" accept="image/png,image/jpeg" hidden @change="choisir">
      <p class="hint">PNG ou JPEG, 500 Ko au plus, de préférence sur fond transparent ou blanc. Enregistré tout de suite, sans attendre le bouton Enregistrer.</p>
      <p class="form-err" :hidden="!erreur">{{ erreur }}</p>
    </div>
  </div>
</template>

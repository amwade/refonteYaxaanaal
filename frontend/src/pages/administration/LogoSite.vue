<!-- Logo du site, en tête des rapports PDF et Excel : envoyé tel quel dès qu'il est choisi, sans attendre le bouton Enregistrer -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import { api, del } from '../../etat/api.js';
import { lireConfig } from '../../etat/donnees.js';
import { avecSite } from '../../etat/site.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ site: { type: Object, required: true } });
const MAX = 500 * 1024;
const erreur = ref(''), occupe = ref(false), version = ref(0), champ = ref(null);
const image = computed(() => `/api${avecSite('/site-logo', p.site.id)}&v=${version.value}`);
async function faire(action, dit) {
  occupe.value = true; erreur.value = '';
  try { await action(); await lireConfig(); version.value++; toast(dit); } catch (e) { erreur.value = e.message; } finally { occupe.value = false; }
}
function choisir(ev) {
  const f = ev.target.files?.[0];
  ev.target.value = '';
  if (!f) return;
  if (!/^image\/(png|jpeg)$/.test(f.type)) { erreur.value = 'Choisissez une image PNG ou JPEG.'; return; }
  if (f.size > MAX) { erreur.value = 'Logo trop lourd : 500 Ko au plus.'; return; }
  faire(() => api(avecSite('/site-logo', p.site.id), { method: 'POST', body: f, headers: { 'Content-Type': f.type } }), 'Logo enregistré');
}
</script>

<template>
  <div class="field"><b class="adm-libelle">Logo du client</b>
    <img v-if="site.hasLogo" :src="image" alt="Logo du site" class="adm-logo"><span v-else class="small">Aucun logo : la gauche de l'en-tête des rapports reste vide.</span>
    <div class="rang"><Bouton ico="upload" :occupe="occupe" @click="champ.click()">{{ site.hasLogo ? 'Remplacer le logo' : 'Ajouter un logo' }}</Bouton><Bouton v-if="site.hasLogo" ico="trash" :occupe="occupe" @click="faire(() => del(avecSite('/site-logo', site.id)), 'Logo retiré')">Retirer le logo</Bouton></div>
    <input ref="champ" type="file" accept="image/png,image/jpeg" hidden aria-label="Image du logo" @change="choisir">
    <small class="aide">PNG ou JPEG, 500 Ko au plus, de préférence sur fond transparent ou blanc. Enregistré tout de suite.</small>
    <small v-if="erreur" class="error" role="alert">{{ erreur }}</small></div>
</template>

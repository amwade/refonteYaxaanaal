<!-- Page ouverte sur le téléphone par le QR code d'une fiche : prendre la photo du visage et l'envoyer, sans compte -->
<script setup>
import { ref } from 'vue';
import { photoDepuisFichier } from '../admin/acces/photo.js';

const jeton = location.hash.slice(1);
const etat = ref('attente'), photo = ref(null), erreur = ref(''), camera = ref(null), galerie = ref(null);

async function appel(method, body) {
  let r;
  try { r = await fetch('/api/photo', { method, headers: { 'X-Yax-Lien': jeton, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); }
  catch { throw new Error('Pas de connexion. Vérifiez le réseau du téléphone puis réessayez.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || `Erreur ${r.status}`), { status: r.status });
  return d;
}
appel('GET').then(() => { etat.value = 'pret'; }).catch((e) => { etat.value = e.status === 404 ? 'perime' : 'pret'; erreur.value = e.message; });

async function choisir(ev) {
  const file = ev.target.files[0]; ev.target.value = '';
  erreur.value = '';
  try { photo.value = await photoDepuisFichier(file); }
  catch (e) { erreur.value = e.message; }
}
async function envoyer() {
  erreur.value = ''; etat.value = 'envoi';
  try { await appel('POST', { photo: photo.value }); etat.value = 'envoyee'; }
  catch (e) { erreur.value = e.message; etat.value = e.status === 404 ? 'perime' : 'pret'; }
}
</script>

<template>
  <div class="card login-card photo-mobile">
    <h1>Photo du visage</h1>
    <p class="muted small" v-if="etat === 'attente'">Vérification du lien…</p>
    <p v-else-if="etat === 'envoyee'" role="status">Photo envoyée. Elle apparaît sur la fiche ouverte à l'ordinateur ; vous pouvez fermer cette page.</p>
    <template v-else-if="etat !== 'perime'">
      <p class="hint">Visage de face, bien éclairé, sans lunettes de soleil ni masque.</p>
      <img v-if="photo" class="photo-apercu" :src="photo" alt="Photo à envoyer">
      <input type="file" ref="camera" accept="image/*" capture="user" hidden @change="choisir">
      <input type="file" ref="galerie" accept="image/*" hidden @change="choisir">
      <button v-if="photo" type="button" class="btn-primary" :disabled="etat === 'envoi'" @click="envoyer">{{ etat === 'envoi' ? 'Envoi en cours…' : 'Envoyer la photo' }}</button>
      <button type="button" :class="photo ? 'btn-ghost' : 'btn-primary'" @click="camera.click()">{{ photo ? 'Reprendre la photo' : 'Prendre la photo' }}</button>
      <button type="button" class="btn-ghost" @click="galerie.click()">Choisir une photo du téléphone</button>
    </template>
    <p class="form-err" role="alert" :hidden="!erreur">{{ erreur }}</p>
  </div>
</template>

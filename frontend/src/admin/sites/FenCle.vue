<!-- Ajouter un site, ou donner une nouvelle clé à un site existant -->
<script setup>
import { nextTick, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { ST, loadSites, stAll, stWhen } from './sites.js';

const form = ref(null), texte = ref(null), site = ref(null), cle = ref(null);
const envoi = useEnvoi('siteinv');
let siteId = null;
useFenetre('siteinv', (ctx) => {
  siteId = ctx?.siteId || null;
  site.value = (siteId && stAll().find((x) => x.id === siteId)) || null;
  cle.value = null;
  form.value.reset();
  form.value.url.value = ST.v?.defaultUrl || '';
});
const creer = () => envoi.envoyer('Création…', async () => {
  const f = form.value;
  const r = siteId ? await post(`/sites/${enc(siteId)}/key`, { url: f.url.value.trim() }) : await post('/sites/invite', { name: f.name.value.trim(), url: f.url.value.trim() });
  cle.value = r;
  await nextTick();
  texte.value.focus(); texte.value.select();
  loadSites();
});
async function copier() {
  try { await navigator.clipboard.writeText(texte.value.value); } catch { texte.value.select(); document.execCommand('copy'); }
  toast('Clé copiée');
}
</script>

<template>
  <form class="modal" id="m-siteinv" ref="form" :hidden="fenetre.nom !== 'siteinv'" @submit.prevent="creer">
    <h3 id="m-siteinv-t">{{ site ? `Nouvelle clé · ${site.name}` : 'Ajouter un site' }}</h3>
    <div class="stack" id="si-form" :hidden="Boolean(cle)">
      <p class="muted small" id="si-intro">{{ site ? "Pour remplacer le PC du site sans sauvegarde, ou si la clé a été perdue. La liaison actuelle reste valable jusqu'à l'utilisation de la nouvelle clé." : "Cette passerelle devient la console centrale. Chaque site s'y rattache avec une clé à usage unique, valable 24 heures." }}</p>
      <label :hidden="Boolean(site)">Nom du site<input name="name" maxlength="60" :required="!site" autocomplete="off" placeholder="ex. Lycée de Thiès"></label>
      <label>Adresse de cette console, vue depuis le site<input name="url" required spellcheck="false" autocomplete="off" placeholder="https://192.168.1.10:3443"></label>
      <p class="hint">Le site doit pouvoir joindre cette adresse en HTTPS : même réseau, VPN (par exemple Tailscale) ou port HTTPS de la box redirigé vers ce PC. Rien n'est à ouvrir sur le site lui-même.</p>
    </div>
    <div class="stack" id="si-key" :hidden="!cle">
      <p class="small">Clé de rattachement de <b id="si-name">{{ cle?.site.name }}</b>, à utiliser une seule fois, avant le <b id="si-exp">{{ cle ? stWhen(cle.expires) : '' }}</b> :</p>
      <textarea id="si-text" ref="texte" readonly rows="5" class="mono" aria-label="Clé de rattachement" :value="cle?.key || ''"></textarea>
      <ol class="ntf-steps small muted"><li>Sur le PC du site, ouvrez son back-office, page <b>Sites</b>, puis « Rattacher ce site à une console ».</li>
        <li>Collez cette clé et validez.</li><li>Le site apparaît ici comme « Joignable » dans la minute.</li></ol>
      <p class="hint">Transmettez-la par un canal sûr : jusqu'à son utilisation, elle permet à une passerelle de s'inscrire comme ce site.</p>
    </div>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Fermer</button><button type="button" class="btn-ghost" id="si-copy" :hidden="!cle" @click="copier">Copier la clé</button><button class="btn-primary" id="si-go" :hidden="Boolean(cle)" :disabled="Boolean(envoi.attente) || Boolean(cle)">{{ envoi.attente || 'Créer la clé' }}</button></div>
  </form>
</template>

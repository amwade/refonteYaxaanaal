<!-- Sites visibles avec un compte -->
<script setup>
import { computed, ref, watch } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { S } from '../etat.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { CPT, loadAccounts } from '../comptes/comptes.js';
import { lsMulti, lsSites } from '../parametres/sites-locaux.js';

const envoi = useEnvoi('acsites');
const compte = ref(null), tous = ref(false), choix = ref([]);
// Plusieurs sites sur cette passerelle : « local » les donne tous, « local:<site> » en choisit certains
const locaux = computed(() => (lsMulti() ? lsSites().map((s) => ({ id: `local:${s.id}`, name: s.name })) : []));
const sites = computed(() => [{ id: 'local', name: lsMulti() ? 'Tous les sites de cette passerelle' : `${S.cfg.siteName} (ce site)` }, ...locaux.value, ...CPT.siteNames]);
useFenetre('acsites', (ctx) => {
  const a = CPT.accounts.find((x) => x.username === ctx.username);
  if (!a) { closeModal(); return; }
  compte.value = a;
  tous.value = !a.sites;
  choix.value = a.sites ? [...a.sites] : sites.value.map((s) => s.id);
  if (choix.value.includes('local')) choix.value = [...new Set([...choix.value, ...locaux.value.map((s) => s.id)])];
});
watch(tous, (t) => { if (t) choix.value = sites.value.map((s) => s.id); });
// « Tous les sites de cette passerelle » coche ou décoche chacun des siens
watch(() => choix.value.includes('local'), (on, avant) => {
  if (!locaux.value.length || on === avant) return;
  const ids = locaux.value.map((s) => s.id);
  choix.value = on ? [...new Set([...choix.value, ...ids])] : choix.value.filter((x) => !ids.includes(x));
});
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  let liste = tous.value ? null : sites.value.map((s) => s.id).filter((id) => choix.value.includes(id));
  if (liste?.includes('local')) liste = liste.filter((id) => !id.startsWith('local:'));
  await post(`/auth/accounts/${enc(compte.value.username)}/sites`, { sites: liste });
  closeModal(); toast('Sites permis enregistrés : ses sessions ouvertes sont fermées'); await loadAccounts();
});
</script>

<template>
  <form class="modal" id="m-acsites" :hidden="fenetre.nom !== 'acsites'" @submit.prevent="enregistrer">
    <h3>Sites permis</h3>
    <p class="muted small" id="m-acsites-sub">{{ compte ? `${compte.name} (${compte.username}) · ${compte.roleLabel}` : '' }}</p>
    <fieldset class="ntf-mods st-acc" id="m-acsites-list">
      <legend>Sites visibles avec ce compte</legend>
      <label><input type="checkbox" name="all" v-model="tous"> <span><b>Tous les sites</b>, y compris ceux ajoutés plus tard</span></label>
      <label v-for="s in sites" :key="s.id" :class="{ 'st-local': s.id.startsWith('local:') }"><input type="checkbox" name="site" :value="s.id" v-model="choix" :disabled="tous || (s.id.startsWith('local:') && choix.includes('local'))"> {{ s.name }}</label>
    </fieldset>
    <p class="hint">« Ce site » donne accès au back-office de cette passerelle, selon le rôle du compte. Avec plusieurs sites sur la passerelle, vous pouvez en cocher seulement certains : le compte ne voit alors que leurs équipements, chiffres, alertes et journal. Sans aucun site de la passerelle, le compte ne voit que la page Sites, pour les sites cochés. Ses sessions ouvertes sont fermées.</p>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>

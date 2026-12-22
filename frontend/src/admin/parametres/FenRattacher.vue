<script setup>
import { computed, ref } from 'vue';
import { plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { refresh } from '../etat.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { LS, lsApply, lsName, lsSites } from './sites-locaux.js';

const form = ref(null), vers = ref('principal');
const envoi = useEnvoi('lsattach');
const items = computed(() => LS.items || []);
const ici = computed(() => items.value.filter((x) => x.site === vers.value).length);
const groupes = computed(() => lsSites().filter((x) => x.id !== vers.value)
  .map((st) => ({ st, list: items.value.filter((x) => x.site === st.id) })).filter((g) => g.list.length));
const lieu = (x) => [x.building, x.room].filter(Boolean).join(' › ');
// form.reset() vide aussi les champs liés par v-model sans que Vue le sache : ce compteur, en :key, les redessine
const vue = ref(0);
useFenetre('lsattach', () => { form.value.reset(); vue.value += 1; vers.value = LS.site; });
const rattacher = () => envoi.envoyer('Enregistrement…', async () => {
  const to = vers.value, ids = [...form.value.querySelectorAll('input[name=id]:checked')].map((x) => x.value);
  if (!ids.length) throw new Error('Cochez au moins un appareil');
  const r = await post(`/local-sites/${enc(to)}/attach`, { ids });
  lsApply(r);
  closeModal(); toast(`${r.moved} ${plural(r.moved, 'appareil rattaché', 'appareils rattachés')} à ${lsName(to)}`);
  refresh(true);
});
</script>

<template>
  <form class="modal" id="m-lsattach" ref="form" :hidden="fenetre.nom !== 'lsattach'" @submit.prevent="rattacher">
    <h3>Rattacher des appareils</h3>
    <p class="muted small">Les appareils cochés suivent les horaires du site choisi. Leur consommation du mois passe dans sa partie du bilan ; les jours déjà écoulés gardent les horaires d'alors pour le hors horaires.</p>
    <label :key="vue">Site<select name="site" v-model="vers"><option v-for="x in lsSites()" :key="x.id" :value="x.id">{{ x.name }}</option></select></label>
    <div class="stack" id="m-lsattach-list">
      <fieldset v-for="g in groupes" :key="`${vers}:${g.st.id}`" class="ntf-mods ls-group"><legend>{{ g.st.name }}</legend>
        <label v-for="x in g.list" :key="x.id" class="check"><input type="checkbox" name="id" :value="x.id"><span><b>{{ x.name }}</b><small>{{ [x.kindLabel, lieu(x)].filter(Boolean).join(' · ') }}</small></span></label>
      </fieldset>
      <p v-if="!groupes.length" class="muted small">Tous les appareils sont déjà sur ce site.</p>
      <p class="hint">{{ ici }} {{ plural(ici, 'appareil') }} déjà sur {{ lsName(vers) }}.</p>
    </div>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Rattacher' }}</button></div>
  </form>
</template>

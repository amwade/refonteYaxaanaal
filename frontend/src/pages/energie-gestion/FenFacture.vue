<!-- Saisie d'une facture Senelec. Rien n'est lu dans un PDF : ce qui n'est pas saisi n'est pas comparé. -->
<script setup>
import { reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';
import { CHAMPS } from './factures.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const f = reactive({ from: '', to: '', ...Object.fromEntries(CHAMPS.map(([k]) => [k, ''])) });
async function envoyer() {
  if (!f.from || !f.to) throw new Error('Saisissez le début et la fin de la période');
  const url = `/meters/${enc(p.ctx.id)}/invoices`;
  await post(url, { ...f }); await relire(url);
  toast('Facture enregistrée');
}
</script>

<template>
  <FormFenetre large titre="Saisir une facture Senelec" texte="La plateforme la compare au compteur principal sur les mêmes dates." ok="Enregistrer la facture" :envoyer="envoyer">
    <div class="champs">
      <Champ v-slot="{ id }" libelle="Début de la période"><input :id="id" v-model="f.from" name="from" type="date" :max="f.to || undefined" autofocus></Champ>
      <Champ v-slot="{ id }" libelle="Fin de la période"><input :id="id" v-model="f.to" name="to" type="date" :min="f.from || undefined"></Champ>
      <Champ v-for="[k, t] in CHAMPS" :key="k" v-slot="{ id }" :libelle="t"><input :id="id" v-model="f[k]" :name="k" type="number" step="any" min="0" inputmode="decimal"></Champ>
    </div>
    <p class="aide">Il faut au moins l'énergie, la puissance maximale ou le montant. Ce que vous ne saisissez pas n'est pas comparé.</p>
  </FormFenetre>
</template>

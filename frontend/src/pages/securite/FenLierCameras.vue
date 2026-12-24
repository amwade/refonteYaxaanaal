<!-- Caméras liées aux zones d'une centrale, quatre au plus par zone. ctx : { id } -->
<script setup>
import { computed, reactive, watch } from 'vue';
import Etat from '../../ui/Etat.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const l = useLecture('/intrusions', 0), choix = reactive({});
const a = computed(() => l.v?.alarms.find((x) => x.id === p.ctx.id));
watch(a, (x) => { for (const z of x?.zones || []) choix[z.id] ||= [...z.cameras]; }, { immediate: true });
async function envoyer() {
  l.poser(await post(`/intrusions/links/${enc(p.ctx.id)}`, { zones: Object.fromEntries(Object.entries(choix).map(([z, c]) => [z, [...c]])) }));
  toast('Caméras liées enregistrées');
}
</script>

<template>
  <FormFenetre large titre="Caméras liées aux zones" :texte="`${a?.name || ''} · quatre caméras au plus par zone.`" :disabled="!a" :envoyer="envoyer">
    <Etat v-if="!a" nu :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()">Centrale introuvable.</Etat>
    <div v-else class="defile"><fieldset v-for="z in a.zones" :key="z.id"><legend>{{ z.name }}</legend><div class="champs"><label v-for="c in l.v.cameras" :key="c.id" class="coche"><input v-model="choix[z.id]" type="checkbox" :value="c.id" :disabled="choix[z.id]?.length >= 4 && !choix[z.id].includes(c.id)"><span>{{ c.name }}<small v-if="c.room">{{ c.room }}</small></span></label></div></fieldset></div>
  </FormFenetre>
</template>

<!-- Horaires de pointage : tolérance de retard, puis horaires propres à un service (sinon ceux du site) -->
<script setup>
import { computed, reactive, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import Semaine from '../../blocs/Semaine.vue';
import { pourEditer, pourEnvoyer } from '../../blocs/semaine.js';
import { post } from '../../etat/api.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { calendrier } from '../../etat/site.js';
import { toast } from '../../ui/message.js';

const l = useLecture('/access/attendance/settings', 0), base = useLecture('/access/users', 0);
const f = reactive({ tolerance: 10, service: '', propres: false, semaine: pourEditer(null) });
const services = computed(() => [...new Set([...(base.v || []).map((u) => u.department), ...(l.v?.services || []).map((s) => s.name)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')));
const bas = (t) => t.toLocaleLowerCase('fr'), reglage = (nom) => l.v?.services.find((s) => bas(s.name) === bas(nom));
function montrer() { const s = reglage(f.service); f.propres = Boolean(s); f.semaine = pourEditer(s?.week || calendrier.value?.week); }
let pret = false;
watch(() => [l.v, base.charge, services.value], () => { if (pret || !l.v || base.charge) return; pret = true; f.tolerance = l.v.tolerance; f.service = services.value[0] || ''; montrer(); }, { immediate: true });
async function envoyer() {
  const t = Number(f.tolerance);
  if (f.tolerance === '' || !Number.isInteger(t) || t < 0 || t > 120) throw new Error('Tolérance : de 0 à 120 minutes');
  l.poser(await post('/access/attendance/settings', { tolerance: t, ...(f.service && { service: f.service, week: f.propres ? pourEnvoyer(f.semaine) : null }) }));
  toast('Horaires de pointage enregistrés'); relire('/access/attendance');
}
</script>

<template>
  <FormFenetre large titre="Horaires de pointage" texte="Par défaut, chacun suit les horaires du site, avec ses jours fériés. Un service peut avoir ses propres horaires." :disabled="!l.v" :envoyer="envoyer">
    <Etat v-if="!l.v" nu :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()" />
    <template v-else>
      <div class="champs"><Champ v-slot="{ id }" libelle="Tolérance de retard (minutes)"><input :id="id" v-model="f.tolerance" name="tolerance" type="number" min="0" max="120" step="1"></Champ>
        <Champ v-if="services.length" v-slot="{ id }" libelle="Service"><select :id="id" v-model="f.service" name="service" @change="montrer"><option v-for="s in services" :key="s" :value="s">{{ s }}{{ reglage(s) ? ' (horaires propres)' : '' }}</option></select></Champ></div>
      <p v-if="!services.length" class="aide">Aucun service : indiquez le service sur la fiche des personnes pour lui donner des horaires.</p>
      <template v-else><label class="coche"><input v-model="f.propres" type="checkbox" name="propres"><span>Ce service a ses propres horaires</span></label><Semaine v-if="f.propres" v-model="f.semaine" /></template>
    </template>
  </FormFenetre>
</template>

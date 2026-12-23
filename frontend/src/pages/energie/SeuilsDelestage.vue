<!-- Seuils du délestage, avec leur valeur en kW quand la puissance souscrite est renseignée -->
<script setup>
import { computed, reactive, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Panneau from '../../ui/Panneau.vue';
import { nf } from '../../commun/outils.js';
import { useEnvoi } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ d: { type: Object, required: true }, regler: { type: Function, required: true } });
const envoi = useEnvoi(), f = reactive({ startPct: '', backPct: '', holdMin: '', pauseSec: '' }), CLES = Object.keys(f);
// Remplis de nouveau seulement si les réglages changent : un relevé n'efface jamais une saisie en cours
watch(() => CLES.map((k) => p.d[k]).join('|'), () => { for (const k of CLES) f[k] = String(p.d[k]); }, { immediate: true });
const soit = (pct) => { const v = Number(String(pct).replace(',', '.')); return p.d.subscribedKw && v > 0 ? `soit ${nf((p.d.subscribedKw * v) / 100, 1)} kW` : ''; };
const aides = computed(() => ({ startPct: soit(f.startPct), backPct: soit(f.backPct) }));
const enregistrer = () => envoi.envoyer(async () => {
  if (CLES.some((k) => !f[k].trim())) throw new Error('Remplissez les quatre champs');
  await p.regler({ ...f });
  toast('Seuils du délestage enregistrés');
});
</script>

<template>
  <Panneau titre="Seuils" :sous="d.subscribedKw ? `Puissance souscrite : ${nf(d.subscribedKw, d.subscribedKw % 1 ? 1 : 0)} kW` : 'Puissance souscrite non renseignée'">
    <form novalidate @submit.prevent="enregistrer">
      <div class="champs">
        <Champ v-slot="{ id }" libelle="Seuil de coupure (%)" :aide="aides.startPct"><input :id="id" v-model="f.startPct" inputmode="decimal" autocomplete="off"></Champ>
        <Champ v-slot="{ id }" libelle="Seuil de retour (%)" :aide="aides.backPct"><input :id="id" v-model="f.backPct" inputmode="decimal" autocomplete="off"></Champ>
        <Champ v-slot="{ id }" libelle="Maintien avant coupure (min)"><input :id="id" v-model="f.holdMin" inputmode="numeric" autocomplete="off"></Champ>
        <Champ v-slot="{ id }" libelle="Pause entre deux coupures (s)"><input :id="id" v-model="f.pauseSec" inputmode="numeric" autocomplete="off"></Champ>
      </div>
      <p class="aide">Limites fixes : {{ d.limits.cutsPerHour }} coupures par heure au plus, {{ d.limits.maxShedMin }} min au plus par équipement, un rallumage à la main respecté {{ d.limits.manualMin }} min, jamais de décision sur une mesure absente ou ancienne.</p>
      <p v-if="envoi.erreur" class="error form-erreur" role="alert">{{ envoi.erreur }}</p>
      <Bouton type="submit" primaire :occupe="envoi.occupe">{{ envoi.occupe ? 'Enregistrement…' : 'Enregistrer les seuils' }}</Bouton>
    </form>
  </Panneau>
</template>

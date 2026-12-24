<!-- Recharge Woyofal (rechargeModal) : achat déjà payé, noté avec l'énergie attendue calculée par la passerelle. Aucun paiement ici. -->
<script setup>
import { computed, onScopeDispose, reactive, ref, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { nf } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { useLecture, relire } from '../../etat/lecture.js';
import { avecSite, monnaie } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import { signe } from './textes.js';

const ici = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const vue = useLecture(() => avecSite('/recharges'), 60000);
const f = reactive({ amount: '', at: ici(), kwh: '' });
const apercu = ref(null);
// Énergie attendue pour le montant saisi, sur le cumul du mois en cours ; une réponse dépassée est ignorée
let delai = null, tour = 0;
watch(() => f.amount, (a) => {
  clearTimeout(delai); apercu.value = null; const n = ++tour;
  if (!(Number(a) > 0)) return;
  delai = setTimeout(async () => { try { const r = await post(avecSite('/recharges/simulate'), { amount: Number(a) }); if (n === tour) apercu.value = r; } catch { /* le montant est vérifié à l'enregistrement */ } }, 350);
});
onScopeDispose(() => { clearTimeout(delai); tour++; });
const texte = computed(() => {
  const r = apercu.value;
  if (!r) return '';
  return `Environ ${nf(r.kwh, 2)} kWh${r.fee ? ` après ${nf(r.fee)} ${monnaie.value} de redevance` : ''}${r.parts?.length > 1 ? ` (${r.parts.map((x) => `${nf(x.kwh, 2)} kWh en tranche ${x.tranche}`).join(', ')})` : ''}.`
    + `${r.belowMin ? ` Recharge minimale : ${nf(vue.v?.params.minRecharge)} ${monnaie.value}.` : ''}${r.stamp ? ' Droit de timbre applicable, non compté ici.' : ''}`;
});
async function envoyer() {
  if (!(Number(f.amount) > 0)) throw new Error('Saisissez le montant payé');
  const at = new Date(f.at).getTime();
  if (!Number.isFinite(at)) throw new Error('Saisissez la date et l\'heure de la recharge');
  const v = await post(avecSite('/recharges'), { amount: Number(f.amount), at, ...(f.kwh === '' ? {} : { kwh: Number(f.kwh) }) });
  vue.poser(v); relire('/recharges/summary');
  const g = v.added?.gap;
  toast(g == null ? 'Recharge enregistrée' : `Recharge enregistrée, écart avec le calcul : ${signe(g, 2)} kWh`);
}
</script>

<template>
  <FormFenetre titre="Recharge Woyofal" texte="Notez un achat déjà payé : la plateforme ne vend pas de crédit." ok="Enregistrer la recharge" :envoyer="envoyer">
    <Champ v-slot="{ id }" :libelle="`Montant (${monnaie})`" :aide="texte"><input :id="id" v-model="f.amount" name="amount" type="number" min="1" step="1" inputmode="numeric" autofocus></Champ>
    <Champ v-slot="{ id }" libelle="Date et heure"><input :id="id" v-model="f.at" name="at" type="datetime-local"></Champ>
    <Champ v-slot="{ id }" libelle="Énergie du ticket (kWh)" aide="Facultatif : vide, elle est calculée."><input :id="id" v-model="f.kwh" name="kwh" type="number" min="0.01" step="0.01" inputmode="decimal"></Champ>
  </FormFenetre>
</template>

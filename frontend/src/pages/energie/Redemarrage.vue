<!-- Redémarrage échelonné après une coupure : équipements retenus, file d'attente, activation pour les climatiseurs du site -->
<script setup>
import { computed, ref } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Ico from '../../ui/Ico.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import { hhmm } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { rafraichir } from '../../etat/donnees.js';
import { relire } from '../../etat/lecture.js';
import { avecSite } from '../../etat/site.js';
import { compteLimite, droits } from '../../etat/session.js';
import { toast } from '../../ui/message.js';
import { attente } from './courant.js';

const p = defineProps({ p: { type: Object, required: true } });
const r = computed(() => p.p.restart), l = computed(() => p.p.limits), n = computed(() => r.value.candidates.length);
const enAttente = (nom) => r.value.queue.find((q) => q.name === nom);
const occupe = ref(false), echec = ref('');
async function activer() {
  occupe.value = true; echec.value = '';
  try {
    const x = await post(avecSite('/power/restart'), { ids: r.value.candidates.map((d) => d.id), on: true });
    if (x.done.length) toast(`Redémarrage échelonné activé : ${x.done.join(', ')}`);
    if (x.failed.length) echec.value = `Non réglé${x.failed.length > 1 ? 's' : ''} : ${x.failed.map((q) => `${q.name} (${q.error})`).join(', ')}`;
    await Promise.all([relire('/power'), rafraichir()]);
  } catch (e) { echec.value = e.message; } finally { occupe.value = false; }
}
</script>

<template>
  <Panneau titre="Redémarrage échelonné" :sous="`Au retour du courant, ces équipements restent éteints ; la passerelle rallume ceux qui marchaient avant la coupure, ${attente(l.restartDelaySec)} après le retour puis un toutes les ${attente(l.restartStepSec)}, pendant les horaires d'occupation seulement. Cela évite le pic de démarrage simultané et protège les compresseurs.`">
    <div v-if="r.enabled.length" class="defile"><div v-for="d in r.enabled" :key="d.id" class="site-row"><div class="cell-flex"><span class="device-logo normal"><Ico :n="d.type === 'ac' ? 'snow' : 'plug'" :s="18" /></span><b>{{ d.name }}</b></div><Pastille v-if="enAttente(d.name)" ton="warn">Rallumé à {{ hhmm(enAttente(d.name).due) }}</Pastille><span v-else class="small">Retenu</span></div></div>
    <div v-else class="empty">Aucun équipement retenu pour l'instant.</div>
    <p v-if="echec" class="error form-erreur" role="alert">{{ echec }}</p>
    <template v-if="droits.gerer"><BoutonConfirme v-if="n && !compteLimite" ico="power" :danger="false" :occupe="occupe" :question="`Confirmer : régler ${n > 1 ? `les ${n} modules` : 'le module'}`" @confirme="activer">{{ n > 1 ? `Activer pour les ${n} climatiseurs` : `Activer pour ${r.candidates[0].name}` }}</BoutonConfirme>
      <p class="small">Se règle aussi équipement par équipement, dans Domotique, Équipements, Modifier. Le réglage de démarrage de chaque module est modifié ; il est rétabli si vous désactivez ou retirez l'équipement.</p></template>
  </Panneau>
</template>

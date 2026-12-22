<!-- Redémarrage échelonné après une coupure : équipements réglés, file d'attente, activation groupée -->
<script setup>
import { computed } from 'vue';
import Icone from '../../commun/Icone.vue';
import { hhmm, nf } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { refresh } from '../etat.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { PW } from './releves.js';

const r = computed(() => PW.v?.restart);
const comment = computed(() => {
  if (!r.value) return '';
  const lim = PW.v.limits;
  const delai = lim.restartDelaySec >= 60 ? `${nf(lim.restartDelaySec / 60, lim.restartDelaySec % 60 ? 1 : 0)} min` : `${nf(lim.restartDelaySec)} s`;
  return `Au retour du courant, ces équipements restent éteints ; la passerelle rallume ceux qui marchaient avant la coupure, ${delai} après le retour puis un toutes les ${nf(lim.restartStepSec)} s, pendant les horaires d'occupation seulement. Cela évite le pic de démarrage simultané et protège les compresseurs.`;
});
const n = computed(() => r.value?.candidates.length || 0);
const texte = computed(() => (n.value > 1 ? `Activer pour les ${n.value} climatiseurs` : `Activer pour ${r.value?.candidates[0]?.name || 'le climatiseur'}`));
async function activer() {
  try {
    const x = await post('/power/restart', { ids: r.value.candidates.map((d) => d.id), on: true });
    PW.v = x.power;
    if (x.done.length) toast(`Redémarrage échelonné activé : ${x.done.join(', ')}`);
    if (x.failed.length) toast(`Non réglé${x.failed.length > 1 ? 's' : ''} : ${x.failed.map((f) => `${f.name} (${f.error})`).join(', ')}`);
    await refresh(true);
  } catch (err) { toast(err.message); }
}
</script>

<template>
  <div class="pw-restart" id="pw-restart">
    <h3 class="pw-h">Redémarrage échelonné des climatiseurs</h3>
    <p class="muted small" id="pw-rs-how">{{ comment }}</p>
    <div class="pw-rs-list" id="pw-rs-list">
      <template v-if="r"><span v-for="d in r.enabled" :key="d.id" class="chip"><Icone :n="d.type" />{{ d.name }}</span><span v-if="!r.enabled.length" class="muted small">Aucun équipement pour l’instant.</span></template>
    </div>
    <p class="dev-note" id="pw-rs-queue" :hidden="!r?.queue.length"><template v-if="r?.queue.length"><Icone n="clock" />En attente : {{ r.queue.map((q) => `${q.name} à ${hhmm(q.due)}`).join(', ') }}</template></p>
    <div class="tools"><BoutonConfirme class="btn-ghost" id="pw-rs-all" :hidden="!n" :confirm="`Confirmer : régler ${n > 1 ? `les ${n} modules` : 'le module'}`" @ok="activer">{{ texte }}</BoutonConfirme>
      <span class="muted small">Se règle aussi équipement par équipement (Modifier). Le réglage de démarrage de chaque module est modifié ; il est rétabli si vous désactivez ou retirez l'équipement.</span></div>
  </div>
</template>

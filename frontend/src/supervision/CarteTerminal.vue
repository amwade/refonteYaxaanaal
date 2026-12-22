<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import Relais from '../commun/Relais.vue';
import { accResult, accTermState, accWhen } from '../commun/outils.js';
import { rangeesPortes } from '../commun/portes.js';
import { S } from './etat.js';

const p = defineProps({ t: Object });
const visible = computed(() => !S.search || [p.t.name, p.t.location, p.t.brandLabel, p.t.model].join(' ').toLowerCase().includes(S.search));
const etat = computed(() => accTermState(p.t));
const dernier = computed(() => (p.t.lastEvent ? accResult(p.t.lastEvent) : ['', '']));
const portes = computed(() => rangeesPortes(p.t));
</script>

<template>
  <article class="card acc-term" :data-term="t.id" :hidden="!visible">
    <div class="dev-h">
      <span class="dev-ic"><Icone n="reader" /></span>
      <div class="grow"><div class="dev-n">{{ t.name }}</div><div class="dev-m num">{{ [t.location, [t.brandLabel, t.model].filter(Boolean).join(' '), t.doors > 1 ? `${t.doors} portes` : null].filter(Boolean).join(' · ') }}</div></div>
      <span class="state" :class="etat[0]">{{ etat[1] }}</span>
    </div>
    <p class="muted small"><template v-if="t.lastEvent">Dernier passage : {{ accWhen(t.lastEvent.ts) }} · <span class="acc-res" :class="dernier[0]">{{ dernier[1] }}</span></template><template v-else>Aucun passage enregistré.</template></p>
    <Relais title="Relais de porte" :rows="portes" />
  </article>
</template>

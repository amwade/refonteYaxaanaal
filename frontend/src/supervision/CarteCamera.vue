<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import Relais from '../commun/Relais.vue';
import VignetteCamera from './VignetteCamera.vue';
import { hhmm, nf } from '../commun/outils.js';
import { S, camLabel, camMatches, canLive } from './etat.js';

const p = defineProps({ c: Object });
const direct = computed(() => (canLive(p.c) && S.camMode === 'live' ? (p.c.hasSubStream ? 'sub' : 'main') : null));
const etat = computed(() => (p.c.online === false ? ['bad', 'Hors ligne'] : p.c.online ? ['ok', 'En ligne'] : ['off', 'Vérification en cours']));
const info = computed(() => {
  if (p.c.restricted) return [];
  const c = p.c, how = c.method === 'onvif' ? `ONVIF, port ${c.onvifPort}` : `RTSP, port ${c.rtspPort}`;
  const fmt = (s) => [s.width && s.height ? `${s.width}×${s.height}` : null, s.encoding].filter(Boolean).join(' ') || s.name;
  return [how, c.streams.length ? `${c.streams.length} flux : ${c.streams.map(fmt).join(', ')}` : 'aucun flux', c.firmware && `firmware ${c.firmware}`].filter(Boolean);
});
// Sorties relais (ONVIF) : l'état n'est connu que par la dernière commande
const sorties = computed(() => {
  const c = p.c, off = c.online === false || c.snapshotPausedUntil > Date.now();
  return (c.relays || []).map((r) => ({ kind: 'cam', id: c.id, sub: r.token, name: r.name, on: r.active, disabled: off, label: `${c.name} · ${r.name}`,
    state: r.mode === 'Monostable' ? `impulsion de ${nf(r.delay || 1, 0)} s${r.active ? ' en cours' : ''}`
      : r.active === null ? 'état inconnu : pas encore commandée depuis la plateforme' : r.active ? 'activée' : 'désactivée' }));
});
</script>

<template>
  <article class="card cam-card" :id="`camc-${c.id}`" :hidden="!camMatches(c)">
    <VignetteCamera :c="c" :live="direct" />
    <div class="dev-h">
      <span class="dev-ic"><Icone n="cam" /></span>
      <div class="grow"><div class="dev-n">{{ c.name }}</div><div class="dev-m num">{{ [c.room, camLabel(c)].filter(Boolean).join(' · ') }}</div></div>
      <span class="state" :class="etat[0]" data-f="st">{{ etat[1] }}</span>
    </div>
    <div class="cam-info num"><span v-for="x in info" :key="x">{{ x }}</span></div>
    <div class="stack-sm" data-f="note">
      <div v-if="c.restricted" class="dev-note"><Icone n="info" />Contenu non autorisé depuis Internet : seul l'état est visible.</div>
      <div v-if="c.online === false" class="dev-note bad"><Icone n="warn" />{{ c.lastError || 'Injoignable' }}</div>
      <template v-else><div v-for="n in c.notes || []" :key="n" class="dev-note"><Icone n="info" /><span>{{ n }}</span></div></template>
    </div>
    <div data-f="relays"><Relais title="Sorties relais de la caméra" :rows="sorties" /></div>
  </article>
</template>

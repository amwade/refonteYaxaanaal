<!-- Une caméra trouvée sur le réseau -->
<script setup>
import { computed } from 'vue';
import Icone from '../../commun/Icone.vue';
import { camTitle, scanUsable } from './recherche.js';

const p = defineProps({ c: Object, i: Number, sel: Boolean, etat: { type: Object, default: null }, bloque: Boolean });
defineEmits(['cocher']);
const NOTE = { run: 'info', wait: 'info', skip: 'info', ok: 'ok', fail: 'warn' };
const usable = computed(() => scanUsable(p.c));
const faits = computed(() => [p.c.address, p.c.mac && `MAC ${p.c.mac}`, `trouvée par ${p.c.via.join(', ')}`].filter(Boolean).join(' · '));
const notes = computed(() => {
  const c = p.c, b = p.etat, out = [];
  if (b) out.push([NOTE[b.state], b.state === 'run' ? 'Ajout en cours…' : b.state === 'wait' ? 'En attente' : b.text]);
  else if (c.known) out.push(['ok', `Déjà ajoutée : ${c.known.name}`]);
  else if (!c.onLan) out.push(['warn', `${c.hint}${c.mask ? ` Réglage actuel : masque ${c.mask}, passerelle ${c.gateway || 'aucune'}${c.dhcp ? ', DHCP' : ''}.` : ''}`]);
  if (c.activated === false) out.push(['warn', "Caméra non activée : créez d'abord son mot de passe sur sa page web (ou avec l'outil du fabricant), puis recherchez de nouveau."]);
  if (usable.value && c.refusedAt && !b) {
    const at = new Date(c.refusedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    out.push(['warn', `Mot de passe refusé à ${at} : dans un ajout groupé, cette caméra est essayée en dernier. Après plusieurs refus, beaucoup de caméras bloquent l'accès (30 min sur Hikvision).`]);
  }
  if (usable.value && !c.onvif && !b) out.push(['info', "Pas de réponse ONVIF à la recherche : à l'ajout, la passerelle essaiera ONVIF, puis le flux RTSP."]);
  return out;
});
</script>

<template>
  <div class="scan-it" :class="{ off: !usable, sel, run: etat?.state === 'run' }">
    <span class="dev-ic"><Icone n="cam" /></span>
    <div class="grow">
      <div class="dev-n">{{ camTitle(c) }}</div>
      <div class="dev-m num">{{ faits }}</div>
      <div v-for="[k, t] in notes" :key="t" class="dev-note" :class="k === 'info' ? '' : k"><Icone :n="k === 'ok' ? 'ok' : k === 'warn' ? 'warn' : 'info'" /><span>{{ t }}</span></div>
    </div>
    <label v-if="usable" class="scan-ck"><input type="checkbox" :data-scan-sel="i" :checked="sel" :disabled="bloque" @change="$emit('cocher', $event.target.checked)"><span class="sr">Sélectionner {{ camTitle(c) }} {{ c.address }}</span></label>
    <a v-else-if="c.activated === false && c.onLan" class="btn-ghost sm" :href="c.webUrl" target="_blank" rel="noopener noreferrer"><Icone n="ext" />Activer</a>
  </div>
</template>

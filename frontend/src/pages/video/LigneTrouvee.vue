<!-- Une caméra trouvée sur le réseau : ce qu'on sait d'elle sans mot de passe, et l'avancement de son ajout -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Ico from '../../ui/Ico.vue';
import { hhmm } from '../../commun/outils.js';
import { ajoutable, titreTrouvee } from './ajout.js';

const p = defineProps({ c: { type: Object, required: true }, choisie: Boolean, etat: { type: Object, default: null }, bloque: Boolean });
defineEmits(['cocher']);
const possible = computed(() => ajoutable(p.c));
const faits = computed(() => [p.c.address, p.c.mac && `MAC ${p.c.mac}`, `trouvée par ${p.c.via.join(', ')}`].filter(Boolean).join(' · '));
const notes = computed(() => {
  const c = p.c, a = p.etat, out = [];
  if (a) out.push([a.etat === 'echec' ? 'bad' : a.etat === 'non' ? 'warn' : '', { attente: 'En attente', cours: 'Ajout en cours…' }[a.etat] || a.texte]);
  else if (c.known) out.push(['', `Déjà ajoutée : ${c.known.name}`]);
  else if (!c.onLan) out.push(['warn', `${c.hint || "Sur un autre réseau que la passerelle."}${c.mask ? ` Réglage actuel : masque ${c.mask}, passerelle ${c.gateway || 'aucune'}${c.dhcp ? ', DHCP' : ''}.` : ''}`]);
  if (c.activated === false) out.push(['warn', "Caméra non activée : créez d'abord son mot de passe sur sa page web (ou avec l'outil du fabricant), puis recherchez de nouveau."]);
  if (possible.value && !a && c.refusedAt) out.push(['warn', `Mot de passe refusé à ${hhmm(c.refusedAt)} : dans un ajout groupé, cette caméra est essayée en dernier. Après plusieurs refus, beaucoup de caméras bloquent l'accès (30 min sur Hikvision).`]);
  if (possible.value && !a && !c.onvif) out.push(['', "Pas de réponse ONVIF à la recherche : à l'ajout, la passerelle essaiera ONVIF, puis le flux RTSP."]);
  return out;
});
</script>

<template>
  <div class="site-row" :class="{ choisie }"><div class="cell-flex"><span class="device-logo"><Ico n="camera" /></span><div><b>{{ titreTrouvee(c) }}</b><span class="small">{{ faits }}</span><span v-for="[ton, t] in notes" :key="t" class="small" :class="ton">{{ t }}</span></div></div>
    <label v-if="possible" class="coche vid-coche"><input type="checkbox" :checked="choisie" :disabled="bloque" @change="$emit('cocher', $event.target.checked)"><span class="sr">Choisir {{ titreTrouvee(c) }} {{ c.address }}</span></label>
    <Bouton v-else-if="c.activated === false && c.onLan" ico="external" :href="c.webUrl" target="_blank" rel="noopener noreferrer">Activer</Bouton></div>
</template>

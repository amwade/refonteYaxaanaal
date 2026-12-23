<!-- Scènes rapides (fonction scenesPanel) : quatre scènes par site. Une scène non réglée ne commande rien : elle ouvre son réglage. -->
<script setup>
import { computed, ref } from 'vue';
import Etat from '../ui/Etat.vue';
import Ico from '../ui/Ico.vue';
import { hhmm } from '../commun/outils.js';
import { post } from '../etat/api.js';
import { rafraichir } from '../etat/donnees.js';
import { useLecture } from '../etat/lecture.js';
import { compteLimite, droits } from '../etat/session.js';
import { avecSite, siteId } from '../etat/site.js';
import { aller, page } from '../coque/navigation.js';
import { demander, ouvrir } from '../ui/fenetres.js';
import { toast } from '../ui/message.js';

const ICONES = { arrival: 'sun', night: 'moon', away: 'door', eco: 'leaf' };
const permis = computed(() => droits.gerer && !compteLimite.value);
const s = useLecture(() => (permis.value ? avecSite('/scenes') : ''), 30000);
const occupee = ref('');

async function envoyer(sc, code) {
  occupee.value = sc.id;
  try {
    const r = await post(`/scenes/${sc.id}/run`, { site: siteId.value, ...(code && { code }) });
    const reste = [...(r.failed || []).map((x) => `${x.name} : ${x.error}`), ...(r.skipped || []).map((x) => `${x.name} : ${x.reason}`)];
    toast(`${sc.name} : ${r.result}${reste.length ? `. ${reste.join(' ; ')}` : ''}`);
    await Promise.all([s.recharger(), rafraichir()]);
  } finally { occupee.value = ''; }
}
async function appliquer(sc) {
  if (!sc.configured) { ouvrir('scene', { id: sc.id }); return; }
  if (sc.needsCode) { demander({ titre: sc.name, texte: `${sc.description}. L'armement demande le code de commande de la centrale.`, code: true, ok: 'Appliquer' }, (code) => envoyer(sc, code)); return; }
  try { await envoyer(sc); } catch (e) { toast(e.message); }
}
defineExpose({ appliquer: (id) => { const sc = s.v?.scenes.find((x) => x.id === id); if (sc) appliquer(sc); } });
// Sur la page des automatisations, « Gérer » mène au réglage des scènes, plus bas
const gerer = () => (page.value === 'automations' ? document.getElementById('reglage-scenes')?.scrollIntoView({ block: 'start' }) : aller('automations'));
const detail = (sc) => (!sc.configured ? 'À régler' : sc.active && sc.last ? `Appliquée à ${hhmm(sc.last.at)}` : sc.detail);
</script>

<template>
  <div v-if="permis" class="panel"><div class="panel-head"><h2>Scènes rapides</h2><button type="button" class="text-btn" @click="gerer">Gérer</button></div>
    <Etat v-if="!s.v" nu :charge="s.charge" :erreur="s.erreur" @essayer="s.recharger()" />
    <div v-else class="scene-grid"><button v-for="sc in s.v.scenes" :key="sc.id" type="button" class="scene" :class="{ active: sc.active }" :disabled="Boolean(occupee)" :aria-busy="occupee === sc.id || undefined" :title="sc.description || 'Scène à régler'" @click="appliquer(sc)"><Ico :n="ICONES[sc.id]" :s="23" /><span>{{ sc.name }}</span><small>{{ detail(sc) }}</small></button></div></div>
</template>

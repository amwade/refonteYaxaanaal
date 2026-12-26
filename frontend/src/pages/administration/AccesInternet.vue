<!-- Accès depuis Internet : par site, module et rôle, le contenu ou l'état seulement -->
<script setup>
import { ref } from 'vue';
import Etat from '../../ui/Etat.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';

const lu = useLecture('/internet-access', 0);
const erreur = ref(''), occupe = ref('');
async function changer(site, module, role, ev) {
  const c = ev.target, allowed = c.checked;
  occupe.value = `${site}|${module}|${role}`; erreur.value = '';
  try { lu.poser(await post('/internet-access', { site, module, role, allowed })); toast(allowed ? 'Contenu autorisé depuis Internet' : "Seul l'état est visible depuis Internet"); }
  catch (e) { c.checked = !allowed; erreur.value = e.message; } finally { occupe.value = ''; }
}
</script>

<template>
  <SectionTitre titre="Accès depuis Internet" />
  <p class="small">Qui voit le contenu de la vidéosurveillance, de l'alarme et du contrôle d'accès, et les pièces en 3D, depuis Internet. Sans autorisation, le compte voit l'état (en ligne, armée, porte) et ne peut rien commander ; les pièces en 3D ne s'ouvrent pas. Le réseau local et les administrateurs ne sont jamais limités. Une exception par compte se règle dans « Modifier ». Les pièces en 3D demandent en plus que le compte soit autorisé, administrateur compris, dans Domotique, onglet « Jumeau numérique » d'une pièce.</p>
  <Etat v-if="!lu.v" :charge="lu.charge" :erreur="lu.erreur" @essayer="lu.recharger()" />
  <Tableau v-else id="acces-internet" titre="Accès depuis Internet" :cols="['Site', 'Module', ...lu.v.roles.map((r) => r.label)]">
    <template v-for="s in lu.v.sites" :key="s.id"><tr v-for="(m, i) in lu.v.modules" :key="m.id"><td><b v-if="i === 0">{{ s.name }}</b></td><td>{{ m.label }}</td>
      <td v-for="r in lu.v.roles" :key="r.id"><label class="coche"><input type="checkbox" :checked="lu.v.rules[s.id][m.id][r.id]" :disabled="occupe === `${s.id}|${m.id}|${r.id}`" :aria-label="`${r.label}, ${m.label}, ${s.name} : contenu visible depuis Internet`" @change="changer(s.id, m.id, r.id, $event)"><span>Contenu</span></label></td></tr></template>
  </Tableau>
  <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
</template>

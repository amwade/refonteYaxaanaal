<!-- Accès depuis Internet : par site, module et rôle, contenu ou état seulement -->
<script setup>
import { onMounted, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { api, post } from '../api.js';

const reglage = ref(null), erreur = ref(''), occupe = ref('');
async function charger() {
  try { reglage.value = await api('/internet-access'); erreur.value = ''; } catch (e) { erreur.value = e.message; }
}
async function changer(site, module, role, e) {
  const box = e.target, cle = `${site}|${module}|${role}`;
  occupe.value = cle; erreur.value = '';
  try { reglage.value = await post('/internet-access', { site, module, role, allowed: box.checked }); toast(box.checked ? 'Contenu autorisé depuis Internet' : 'Seul l\'état est visible depuis Internet'); }
  catch (err) { box.checked = !box.checked; erreur.value = err.message; }
  finally { occupe.value = ''; }
}
onMounted(charger);
</script>

<template>
  <div class="card stack" id="cpt-internet">
    <div><h2>Accès depuis Internet</h2>
      <p class="muted small">Pour chaque site, choisissez qui voit le contenu de la vidéosurveillance, de l'alarme et du contrôle d'accès depuis Internet. Sans autorisation, le compte voit l'état (en ligne, armée, porte) et ne peut rien commander. Le réseau local et les administrateurs ne sont jamais limités. Une exception par compte se règle dans <i>Modifier</i>.</p></div>
    <p class="form-err" :hidden="!erreur">{{ erreur }}</p>
    <div v-if="reglage" class="zone-wrap"><table class="zones acc-table">
      <thead><tr><th scope="col">Site</th><th scope="col">Module</th><th v-for="r in reglage.roles" :key="r.id" scope="col">{{ r.label }}</th></tr></thead>
      <tbody>
        <template v-for="s in reglage.sites" :key="s.id">
          <tr v-for="(m, i) in reglage.modules" :key="s.id + m.id">
            <td><b v-if="i === 0">{{ s.name }}</b></td>
            <td>{{ m.label }}</td>
            <td v-for="r in reglage.roles" :key="r.id"><label class="check"><input type="checkbox" :checked="reglage.rules[s.id][m.id][r.id]" :disabled="occupe === `${s.id}|${m.id}|${r.id}`" :aria-label="`${r.label}, ${m.label}, ${s.name} : contenu visible depuis Internet`" @change="changer(s.id, m.id, r.id, $event)"><span>Contenu</span></label></td>
          </tr>
        </template>
      </tbody>
    </table></div>
  </div>
</template>

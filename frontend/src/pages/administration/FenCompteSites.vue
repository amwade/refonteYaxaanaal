<!-- Sites visibles avec un compte : « local » donne tous ceux de cette passerelle, « local:<site> » certains, les autres sont ceux de la console -->
<script setup>
import { computed, ref } from 'vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { plusieursSites, sites as ici } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import { qui } from './comptes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const a = p.ctx.compte;
const locaux = computed(() => (plusieursSites.value ? ici.value.map((s) => ({ id: `local:${s.id}`, name: s.name })) : []));
const liste = computed(() => [{ id: 'local', name: plusieursSites.value ? 'Tous les sites de cette passerelle' : `${ici.value[0].name} (ce site)` }, ...locaux.value, ...(p.ctx.sites || [])]);
const tous = ref(!a.sites), choix = ref(a.sites ? [...a.sites] : ['local', ...(p.ctx.sites || []).map((s) => s.id)]);
const sousLocal = (id) => id.startsWith('local:') && choix.value.includes('local');
const coche = (id) => tous.value || choix.value.includes(id) || sousLocal(id);
function basculer(id, on) { choix.value = on ? [...choix.value, id] : choix.value.filter((x) => x !== id); }
async function enregistrer() {
  const permis = tous.value ? null : liste.value.map((s) => s.id).filter((id) => choix.value.includes(id) && !sousLocal(id));
  if (permis && !permis.length) throw new Error('Cochez au moins un site');
  await post(`/auth/accounts/${enc(a.username)}/sites`, { sites: permis });
  toast('Sites permis enregistrés : ses sessions ouvertes sont fermées'); relire('/auth/accounts');
}
</script>

<template>
  <FormFenetre titre="Sites permis" :texte="qui(a)" :envoyer="enregistrer">
    <fieldset><legend>Sites visibles avec ce compte</legend>
      <label class="coche"><input v-model="tous" type="checkbox" name="all"><span>Tous les sites, y compris ceux ajoutés plus tard</span></label>
      <div class="defile"><label v-for="s in liste" :key="s.id" class="coche" :class="{ 'adm-retrait': s.id.startsWith('local:') }"><input type="checkbox" name="site" :value="s.id" :checked="coche(s.id)" :disabled="tous || sousLocal(s.id)" @change="basculer(s.id, $event.target.checked)"><span>{{ s.name }}</span></label></div>
    </fieldset>
    <p class="aide">Un site de cette passerelle donne accès à son espace client, selon le rôle du compte. Si vous n'en cochez que certains, le compte ne voit que leurs équipements, chiffres, alertes et journal. Sans aucun site de la passerelle, il ne voit que la page Sites et bâtiments, pour les sites cochés. Ses sessions ouvertes sont fermées.</p>
  </FormFenetre>
</template>

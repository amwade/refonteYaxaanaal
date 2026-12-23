<!-- Programmer un rapport ou modifier un programme : rapport, fréquence, heure, format, destinataires. ctx : { id? } -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { CAL_ORDER, DAYS, cap1 } from '../../commun/outils.js';
import { del, enc, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, default: null } });
const l = useLecture('/scheduled-reports', 30000), id = p.ctx?.id || '';
const programme = computed(() => l.v?.programs.find((x) => x.id === id) || null);
const f = reactive({ kind: 'bilan', freq: 'monthly', weekday: 1, day: 1, hour: 8, site: '', meterId: '', formats: ['pdf'], recipients: [] }), pret = ref(false);
watch(() => l.v, (v) => {
  if (!v || pret.value) return;
  const x = programme.value;
  if (x) Object.assign(f, { kind: x.kind, freq: x.freq, weekday: x.weekday ?? 1, day: x.day ?? 1, hour: x.hour, site: x.site || '', meterId: x.meterId || '', formats: [...x.formats], recipients: [...x.recipients] });
  pret.value = true;
}, { immediate: true });
const genre = computed(() => l.v?.kinds.find((k) => k.id === f.kind));
watch(genre, (g) => { if (!g) return; if (!g.weekly) f.freq = 'monthly'; if (g.meter && !f.meterId) f.meterId = l.v.meters[0]?.id || ''; });
const canal = (r) => [r.channel === 'telegram' ? 'Telegram' : 'E-mail', !r.enabled && 'suspendu', r.sites?.length && 'limité à certains sites'].filter(Boolean).join(' · ');

async function enregistrer() {
  if (!f.formats.length) throw new Error('Choisissez PDF, Excel ou les deux');
  if (!f.recipients.length) throw new Error('Choisissez au moins un destinataire');
  const corps = { ...f, site: f.site || null, formats: ['pdf', 'xlsx'].filter((x) => f.formats.includes(x)) };
  l.poser(id ? await post(`/scheduled-reports/${enc(id)}`, corps) : await post('/scheduled-reports', corps));
  toast(id ? 'Programme modifié' : 'Rapport programmé');
}
async function retirer() {
  try { l.poser(await del(`/scheduled-reports/${enc(id)}`)); fermer(); toast('Programme retiré'); } catch (e) { toast(e.message); }
}
</script>

<template>
  <Fenetre v-if="!pret || (id && !programme)" titre="Rapport programmé"><Etat nu :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()">Ce programme a été retiré.</Etat></Fenetre>
  <FormFenetre v-else :titre="id ? 'Modifier le rapport programmé' : 'Programmer un rapport'" :ok="id ? 'Enregistrer' : 'Programmer'" :envoyer="enregistrer">
    <Champ v-slot="{ id: c }" libelle="Rapport"><select :id="c" v-model="f.kind" name="kind"><option v-for="k in l.v.kinds" :key="k.id" :value="k.id" :disabled="k.meter && !l.v.meters.length">{{ k.label }}{{ k.meter && !l.v.meters.length ? ' (aucun compteur)' : '' }}</option></select></Champ>
    <Champ v-if="genre.meter" v-slot="{ id: c }" libelle="Compteur"><select :id="c" v-model="f.meterId" name="meterId"><option v-for="m in l.v.meters" :key="m.id" :value="m.id">{{ m.name }}</option></select></Champ>
    <Champ v-if="genre.site && l.v.sites.length > 1" v-slot="{ id: c }" libelle="Site"><select :id="c" v-model="f.site" name="site"><option value="">Tous les sites</option><option v-for="s in l.v.sites" :key="s.id" :value="s.id">{{ s.name }}</option></select></Champ>
    <div class="champs">
      <Champ v-slot="{ id: c }" libelle="Fréquence"><select :id="c" v-model="f.freq" name="freq"><option value="monthly">Chaque mois (mois écoulé)</option><option v-if="genre.weekly" value="weekly">Chaque semaine (7 derniers jours)</option></select></Champ>
      <Champ v-if="f.freq === 'weekly'" v-slot="{ id: c }" libelle="Jour"><select :id="c" v-model="f.weekday" name="weekday"><option v-for="d in CAL_ORDER" :key="d" :value="d">{{ cap1(DAYS[d]) }}</option></select></Champ>
      <Champ v-else v-slot="{ id: c }" libelle="Jour du mois"><select :id="c" v-model="f.day" name="day"><option v-for="d in 28" :key="d" :value="d">{{ d }}</option></select></Champ>
      <Champ v-slot="{ id: c }" libelle="Heure"><select :id="c" v-model="f.hour" name="hour"><option v-for="h in 24" :key="h" :value="h - 1">{{ String(h - 1).padStart(2, '0') }}:00</option></select></Champ>
    </div>
    <fieldset><legend>Format</legend><div class="rang"><label class="coche"><input v-model="f.formats" type="checkbox" name="format" value="pdf">PDF</label><label class="coche"><input v-model="f.formats" type="checkbox" name="format" value="xlsx">Excel</label></div></fieldset>
    <fieldset><legend>Destinataires</legend><div class="defile"><label v-for="r in l.v.recipients" :key="r.id" class="coche"><input v-model="f.recipients" type="checkbox" name="recipient" :value="r.id"><span>{{ r.name || 'Sans nom' }}<small>{{ canal(r) }}</small></span></label></div>
      <p class="aide">Un destinataire limité à certains sites ne reçoit que les rapports de ses sites, jamais un rapport de tous les sites.</p></fieldset>
    <template v-if="id" #gauche><BoutonConfirme ico="trash" class="al-gauche" question="Confirmer le retrait" @confirme="retirer">Retirer</BoutonConfirme></template>
  </FormFenetre>
</template>

<!-- Rapport mensuel de la qualité du courant : coupures, tensions anormales, redémarrages (PDF ou classeur) -->
<script setup>
import { computed, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { API, download, enc } from '../api.js';
import { lsMulti, lsSites } from '../parametres/sites-locaux.js';

// Les 12 derniers mois, du plus récent au plus ancien
const mois = computed(() => {
  const d = new Date(), out = [];
  for (let i = 0; i < 12; i++) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ ym: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`, label: x.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) });
  }
  return out;
});
const month = ref(mois.value[0].ym), site = ref(''), prepare = ref('');
async function telecharger(format) {
  prepare.value = format;
  try { await download(`${API}/power/report.${format}?month=${enc(month.value)}${site.value ? `&site=${enc(site.value)}` : ''}`); }
  catch (err) { toast(err.message); }
  finally { prepare.value = ''; }
}
</script>

<template>
  <div class="card narrow" id="pw-report-card">
    <div class="card-h">
      <div><h2>Qualité du courant</h2><p class="muted small">Coupures, pannes du réseau, tensions anormales et redémarrages échelonnés du mois, avec leur durée et les équipements touchés.</p></div>
      <div class="tools">
        <select aria-label="Site du rapport" :hidden="!lsMulti()" v-model="site"><template v-if="lsMulti()"><option value="">Ensemble des sites</option><option v-for="x in lsSites()" :key="x.id" :value="x.id">{{ x.name }}</option></template></select>
        <select aria-label="Mois du rapport" v-model="month"><option v-for="m in mois" :key="m.ym" :value="m.ym">{{ m.label }}</option></select>
      </div>
    </div>
    <div class="form-actions">
      <button type="button" class="btn-primary" :disabled="!!prepare" @click="telecharger('pdf')">{{ prepare === 'pdf' ? 'Préparation…' : 'Télécharger le rapport (PDF)' }}</button>
      <button type="button" class="btn-ghost" :disabled="!!prepare" @click="telecharger('xlsx')">{{ prepare === 'xlsx' ? 'Préparation…' : 'Télécharger le classeur (Excel)' }}</button>
    </div>
  </div>
</template>

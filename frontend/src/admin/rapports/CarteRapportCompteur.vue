<!-- Rapports du compteur général : rapport d'un mois (PDF, Excel) et tranches de 10 min d'une période (CSV) -->
<script setup>
import { computed, onMounted, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { API, download, enc } from '../api.js';
import { chargerCompteurs, compteurs } from '../energie/compteurs.js';
import { lsMulti, lsSite } from '../parametres/sites-locaux.js';

onMounted(chargerCompteurs);
const mois = computed(() => {
  const d = new Date(), out = [];
  for (let i = 0; i < 12; i++) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ ym: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`, label: x.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) });
  }
  return out;
});
const jourIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const choix = ref(''), month = ref(mois.value[0].ym), prepare = ref('');
const aujourdhui = jourIso(new Date()), debut = jourIso(new Date(Date.now() - 29 * 86400000));
const du = ref(debut), au = ref(aujourdhui);
const id = computed(() => choix.value || compteurs.value[0]?.id || '');
const libelle = (m) => (lsMulti() ? `${m.name} · ${lsSite(m.site).name}` : m.name);
const periodeOk = computed(() => du.value && au.value && du.value <= au.value && (new Date(au.value) - new Date(du.value)) / 86400000 < 400);

async function telecharger(format) {
  prepare.value = format;
  try { await download(`${API}/meters/${enc(id.value)}/report.${format}?month=${enc(month.value)}`); } catch (err) { toast(err.message); } finally { prepare.value = ''; }
}
async function csv() {
  prepare.value = 'csv';
  try {
    const from = new Date(`${du.value}T00:00:00`).getTime(), to = new Date(`${au.value}T00:00:00`).getTime() + 86400000;
    await download(`${API}/meters/${enc(id.value)}/export.csv?from=${from}&to=${to}`);
  } catch (err) { toast(err.message); } finally { prepare.value = ''; }
}
</script>

<template>
  <div class="card narrow stack" id="meter-report-card">
    <div class="card-h">
      <div><h2>Compteur général</h2><p class="muted small">Énergie par jour, pointe et hors pointe, puissance maximale face à la souscription, profil par heure, facteur de puissance, déséquilibre des courants et énergie non suivie par des modules.</p></div>
    </div>
    <p v-if="!compteurs.length" class="muted">Aucun compteur général sur cette passerelle. Il s'ajoute dans <em>Domotique et énergie</em>.</p>
    <template v-else>
      <div class="form-grid">
        <label v-if="compteurs.length > 1">Compteur<select v-model="choix"><option v-for="m in compteurs" :key="m.id" :value="m.id">{{ libelle(m) }}</option></select></label>
        <label>Mois du rapport<select v-model="month"><option v-for="m in mois" :key="m.ym" :value="m.ym">{{ m.label }}</option></select></label>
      </div>
      <div class="form-actions">
        <button type="button" class="btn-primary" :disabled="!!prepare" @click="telecharger('pdf')">{{ prepare === 'pdf' ? 'Préparation…' : 'Télécharger le rapport (PDF)' }}</button>
        <button type="button" class="btn-ghost" :disabled="!!prepare" @click="telecharger('xlsx')">{{ prepare === 'xlsx' ? 'Préparation…' : 'Télécharger le classeur (Excel)' }}</button>
      </div>
      <h3>Tranches de 10 minutes (CSV)</h3>
      <p class="muted small">Puissance moyenne et maximale, énergie, part en pointe, puissance apparente et déséquilibre de chaque tranche. 400 jours au plus.</p>
      <div class="form-grid">
        <label>Du<input type="date" v-model="du" :max="au"></label>
        <label>Au<input type="date" v-model="au" :min="du" :max="aujourdhui"></label>
      </div>
      <div class="form-actions"><button type="button" class="btn-ghost" :disabled="!!prepare || !periodeOk" @click="csv">{{ prepare === 'csv' ? 'Préparation…' : 'Télécharger les tranches (CSV)' }}</button></div>
      <p v-if="!periodeOk" class="hint">Choisissez une période valide : début avant la fin, moins de 400 jours.</p>
    </template>
  </div>
</template>

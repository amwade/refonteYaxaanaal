<!-- Grille tarifaire Senelec : prix, seuils, TVA, prélèvements du prépaiement et réglages du conseil ; vaut pour tous les sites qui la suivent -->
<script setup>
import { computed, reactive, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { api, del, post } from '../api.js';
import { majCfg, S } from '../etat.js';
import { useEnvoi } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';

const etat = ref(null), erreur = ref(''), g = reactive({ categories: [], woyofal: {}, advice: {}, since: '', source: '' });
const envoi = useEnvoi();
const date = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

function remplir(r) {
  etat.value = r;
  const x = JSON.parse(JSON.stringify(r.grid));
  Object.assign(g, { categories: x.categories, woyofal: x.woyofal, advice: x.advice, since: x.since || '', source: x.source || '' });
}
async function charger() {
  erreur.value = '';
  try { remplir(await api('/tariff-grid')); } catch (e) { erreur.value = e.message; }
}
charger();
const tranches = computed(() => g.categories.filter((c) => c.kind === 'tranches'));
const pointes = computed(() => g.categories.filter((c) => c.kind === 'pointe'));
// Les prix changés valent tout de suite : la configuration affichée (prix retenus par site) est relue
const relire = async () => { try { majCfg(await api('/config')); } catch { /* la page se relit à la prochaine ouverture */ } };
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  remplir(await post('/tariff-grid', JSON.parse(JSON.stringify(g))));
  await relire(); toast('Grille tarifaire enregistrée, valable pour tous les sites');
});
async function remettre() {
  try { remplir(await del('/tariff-grid')); await relire(); toast('Grille de la plateforme rétablie'); } catch (e) { toast(e.message); }
}
</script>

<template>
  <div class="card narrow stack" id="grille-card" data-need="admin">
    <h2>Grille tarifaire</h2>
    <p class="form-err" v-if="erreur">{{ erreur }}</p>
    <template v-if="etat">
      <p class="muted small" id="grille-etat">
        {{ etat.custom ? `Grille modifiée le ${date(etat.grid.updatedAt)}.` : `Grille de la plateforme (version ${etat.builtin.version}).` }}
        {{ g.source ? `Source : ${g.source}.` : '' }} Elle vaut pour tous les sites de cette passerelle qui n'ont pas saisi leurs propres prix.
      </p>
      <p class="hint" v-if="etat.outdated" id="grille-ancienne"><b>La plateforme fournit une grille plus récente (version {{ etat.builtin.version }}).</b> Rétablissez-la pour en profiter.</p>
      <form @submit.prevent="enregistrer">
        <div class="form-grid">
          <label>Applicable depuis<input v-model="g.since" type="date"></label>
          <label>Source<input v-model="g.source" maxlength="160" placeholder="décision du régulateur"></label>
        </div>

        <h3>Catégories à tranches (basse tension)</h3>
        <div class="zone-wrap"><table class="zones acc-table gr-t">
          <thead><tr><th scope="col">Catégorie</th><th scope="col" class="r">Tranche 1</th><th scope="col" class="r">Tranche 2</th><th scope="col" class="r">Tranche 3</th><th scope="col" class="r">Fin tranche 1</th><th scope="col" class="r">Fin tranche 2</th><th scope="col" class="r">TVA tranche 3</th></tr></thead>
          <tbody><tr v-for="c in tranches" :key="c.code">
            <th scope="row">{{ c.name }}<span class="muted small"> ({{ c.code }})</span></th>
            <td v-for="i in 3" :key="i"><input v-model.number="c.prices[i - 1]" type="number" min="0" step="0.01" inputmode="decimal" :aria-label="`${c.code}, prix du kWh, tranche ${i}`" required></td>
            <td v-for="i in 2" :key="'l' + i"><input v-model.number="c.limits[i - 1]" type="number" min="1" step="1" inputmode="numeric" :aria-label="`${c.code}, seuil ${i} en kWh`" required></td>
            <td><input v-model.number="c.vat" type="number" min="0" max="100" step="0.1" inputmode="decimal" :aria-label="`${c.code}, TVA en %`" required></td>
          </tr></tbody></table></div>
        <p class="hint">Prix en {{ S.cfg.currency }} par kWh hors taxes ; seuils en kWh par mois.</p>

        <h3>Catégories à heures de pointe</h3>
        <div class="zone-wrap"><table class="zones acc-table gr-t">
          <thead><tr><th scope="col">Catégorie</th><th scope="col" class="r">Hors pointe</th><th scope="col" class="r">Pointe</th><th scope="col" class="r">Prime fixe par kW</th></tr></thead>
          <tbody><tr v-for="c in pointes" :key="c.code">
            <th scope="row">{{ c.name }}<span class="muted small"> ({{ c.code }})</span></th>
            <td><input v-model.number="c.off" type="number" min="0" step="0.01" inputmode="decimal" :aria-label="`${c.code}, hors pointe`" required></td>
            <td><input v-model.number="c.peak" type="number" min="0" step="0.01" inputmode="decimal" :aria-label="`${c.code}, pointe`" required></td>
            <td><input v-model.number="c.fixedPerKw" type="number" min="0" step="0.01" inputmode="decimal" :aria-label="`${c.code}, prime fixe par kW`" required></td>
          </tr></tbody></table></div>

        <h3>Prépaiement (Woyofal)</h3>
        <div class="form-grid">
          <label>Redevance au premier achat du mois ({{ S.cfg.currency }})<input v-model.number="g.woyofal.redevance" type="number" min="0" step="1" required></label>
          <label>Taxe communale (%)<input v-model.number="g.woyofal.communalTaxPct" type="number" min="0" max="100" step="0.1" required></label>
          <label>Droit de timbre au-dessus de ({{ S.cfg.currency }})<input v-model.number="g.woyofal.stampFrom" type="number" min="0" step="1" required></label>
          <label>Recharge minimale ({{ S.cfg.currency }})<input v-model.number="g.woyofal.minRecharge" type="number" min="0" step="1" required></label>
        </div>
        <label class="check"><input v-model="g.woyofal.thirdAtSecond" type="checkbox"><span>Au-delà de la tranche 2, valoriser au prix de la tranche 2 (règle du prépaiement)</span></label>
        <p class="hint">Redevance et taxe communale d'après Senpages, recoupées avec les seuils publiés par 7infos : aucun document officiel ne les donne. Comparez avec un ticket de recharge.</p>

        <h3>Conseil d'achat</h3>
        <div class="form-grid">
          <label>Marge de sécurité (jours de crédit)<input v-model.number="g.advice.marginDays" type="number" min="0" max="30" step="0.5" required></label>
          <label>Jours de consommation pour la moyenne<input v-model.number="g.advice.averageDays" type="number" min="3" max="60" step="1" required></label>
          <label>Fin de mois : conseil de reporter à moins de (jours)<input v-model.number="g.advice.endWindowDays" type="number" min="0" max="28" step="1" required></label>
          <label>Alerte de crédit bas (jours de crédit estimé)<input v-model.number="g.advice.lowDays" type="number" min="0" max="60" step="0.5" required></label>
          <label>Alerte de crédit bas (kWh, sans consommation mesurée)<input v-model.number="g.advice.lowKwh" type="number" min="0" max="100000" step="1" required></label>
        </div>
        <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
        <div class="form-actions">
          <button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer la grille' }}</button>
          <BoutonConfirme v-if="etat.custom" class="btn-ghost" confirm="Confirmer le retour à la grille de la plateforme" @ok="remettre">Rétablir celle de la plateforme</BoutonConfirme>
        </div>
      </form>
    </template>
    <p class="muted small" v-else-if="!erreur">Lecture de la grille…</p>
  </div>
</template>

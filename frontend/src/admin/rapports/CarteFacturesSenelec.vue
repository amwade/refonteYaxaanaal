<!-- Factures Senelec saisies à la main, comparées au compteur général sur les mêmes dates -->
<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { toast } from '../../commun/session.js';
import { api, del, enc, post } from '../api.js';
import { chargerCompteurs, compteurs } from '../energie/compteurs.js';
import { lsMulti, lsSite } from '../parametres/sites-locaux.js';

const choix = ref(''), factures = ref(null), erreur = ref(''), ouverte = ref(''), envoi = ref(false), formOuvert = ref(false);
const id = computed(() => choix.value || compteurs.value[0]?.id || '');
const m = computed(() => compteurs.value.find((x) => x.id === id.value));
const monnaie = computed(() => m.value?.currency || 'FCFA');
const libelle = (c) => (lsMulti() ? `${c.name} · ${lsSite(c.site).name}` : c.name);
const nf = (n, d = 0) => (n == null ? '–' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const jour = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const VERDICT = { ok: 'Cohérent', check: 'À vérifier', impossible: 'Comparaison impossible' };
const gapEnergie = (f) => f.cmp.lines.find((l) => l.key === 'energy')?.diffPct;
const signe = (n) => (n == null ? '–' : `${n > 0 ? '+' : ''}${nf(n, 1)} %`);

const CHAMPS = [
  ['kwh', 'Énergie facturée (kWh)'], ['peakKwh', 'Dont pointe (kWh)'], ['offKwh', 'Dont hors pointe (kWh)'],
  ['maxKw', 'Puissance maximale lue (kW)'], ['subscribedKw', 'Puissance souscrite (kW)'], ['fixed', 'Prime fixe'],
  ['penalty', 'Pénalités de dépassement'], ['taxes', 'Autres taxes et redevances'], ['total', 'Montant total à payer']
];
const vide = () => ({ from: '', to: '', ...Object.fromEntries(CHAMPS.map(([k]) => [k, ''])) });
const form = ref(vide());
const cle = ref(0);

async function charger() {
  factures.value = null; erreur.value = '';
  if (!id.value) return;
  try { factures.value = await api(`/meters/${enc(id.value)}/invoices`); } catch (e) { erreur.value = e.message; }
}
onMounted(async () => { await chargerCompteurs(); charger(); });
watch(id, charger);

async function ajouter() {
  envoi.value = true;
  try {
    factures.value = await post(`/meters/${enc(id.value)}/invoices`, form.value);
    toast('Facture enregistrée');
    form.value = vide(); cle.value += 1; formOuvert.value = false;
  } catch (e) { toast(e.message); } finally { envoi.value = false; }
}
async function retirer(f) {
  if (!confirm(`Retirer la facture du ${jour(f.from)} au ${jour(f.to)} ?`)) return;
  try { factures.value = await del(`/meters/${enc(id.value)}/invoices/${enc(f.id)}`); } catch (e) { toast(e.message); }
}
</script>

<template>
  <div class="card narrow stack" id="invoice-card">
    <div class="card-h">
      <div><h2>Factures Senelec</h2><p class="muted small">Saisissez les chiffres d'une facture : la plateforme les compare au compteur général sur les mêmes dates. Le compteur de la Senelec fait foi, quelques pour cent d'écart sont normaux. Les factures restent sur cette passerelle (36 par compteur).</p></div>
    </div>
    <p v-if="!compteurs.length" class="muted">Aucun compteur général sur cette passerelle. Il s'ajoute dans <em>Domotique et énergie</em>.</p>
    <template v-else>
      <label v-if="compteurs.length > 1">Compteur<select v-model="choix"><option v-for="c in compteurs" :key="c.id" :value="c.id">{{ libelle(c) }}</option></select></label>
      <div class="form-actions"><button type="button" class="btn-primary" :aria-expanded="formOuvert" aria-controls="inv-form" @click="formOuvert = !formOuvert">{{ formOuvert ? 'Fermer la saisie' : 'Saisir une facture' }}</button></div>
      <form v-if="formOuvert" id="inv-form" :key="cle" class="stack" @submit.prevent="ajouter">
        <div class="form-grid">
          <label>Début de la période<input type="date" v-model="form.from" required :max="form.to || undefined"></label>
          <label>Fin de la période<input type="date" v-model="form.to" required :min="form.from || undefined"></label>
          <label v-for="[k, nom] in CHAMPS" :key="k">{{ nom }}<input type="number" step="any" min="0" inputmode="decimal" v-model="form[k]"></label>
        </div>
        <p class="hint">Tous les chiffres sont facultatifs, mais il en faut au moins un parmi l'énergie, la puissance maximale et le montant. Ce que vous ne saisissez pas n'est pas comparé.</p>
        <div class="form-actions"><button type="submit" class="btn-primary" :disabled="envoi">{{ envoi ? 'Enregistrement…' : 'Enregistrer la facture' }}</button></div>
      </form>
      <p v-if="erreur" class="hint" role="alert">{{ erreur }}</p>
      <p v-else-if="factures === null" class="muted">Chargement…</p>
      <p v-else-if="!factures.length" class="muted">Aucune facture saisie pour ce compteur.</p>
      <div v-else class="zone-wrap">
        <table class="zones">
          <thead><tr><th>Période</th><th class="num">kWh facturés</th><th class="num">Montant ({{ monnaie }})</th><th class="num">Écart d'énergie</th><th>Résultat</th><th></th></tr></thead>
          <tbody>
            <template v-for="f in factures" :key="f.id">
              <tr>
                <td>{{ jour(f.from) }} au {{ jour(f.to) }}</td>
                <td class="num">{{ nf(f.kwh) }}</td>
                <td class="num">{{ nf(f.total) }}</td>
                <td class="num">{{ signe(gapEnergie(f)) }}</td>
                <td><span class="pill" :class="f.cmp.verdict === 'check' ? 'alarm' : f.cmp.verdict === 'impossible' ? 'off' : ''">{{ VERDICT[f.cmp.verdict] }}</span></td>
                <td class="num"><button type="button" class="btn-ghost" :aria-expanded="ouverte === f.id" @click="ouverte = ouverte === f.id ? '' : f.id">{{ ouverte === f.id ? 'Replier' : 'Détail' }}</button></td>
              </tr>
              <tr v-if="ouverte === f.id">
                <td colspan="6" class="stack">
                  <table v-if="f.cmp.lines.length" class="zones">
                    <thead><tr><th>Grandeur</th><th class="num">Facture</th><th class="num">Compteur général</th><th class="num">Écart</th><th>Jugement</th></tr></thead>
                    <tbody><tr v-for="l in f.cmp.lines" :key="l.key"><td>{{ l.label }}</td><td class="num">{{ nf(l.billed, l.unit === 'kW' ? 1 : 0) }} {{ l.unit }}</td><td class="num">{{ nf(l.measured, l.unit === 'kW' ? 1 : 0) }} {{ l.unit }}</td><td class="num">{{ signe(l.diffPct) }}</td><td>{{ l.level === 'ok' ? 'Cohérent' : 'À vérifier' }}</td></tr></tbody>
                  </table>
                  <ul><li v-for="(n, i) in f.cmp.notes" :key="i">{{ n }}</li></ul>
                  <p class="muted small">Mesures du compteur général sur {{ f.cmp.coverage }} % de la période.</p>
                  <div class="form-actions"><button type="button" class="btn-ghost" @click="retirer(f)">Retirer cette facture</button></div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>

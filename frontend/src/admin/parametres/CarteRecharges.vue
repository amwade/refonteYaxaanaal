<!-- Compteur prépayé Woyofal : journal des recharges du site, tranche du mois, conseil d'achat (calculs sur la passerelle) -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { nf } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { api, del, enc, post } from '../api.js';

defineProps({ visible: { type: Boolean, default: true } });
import { S, reglages } from '../etat.js';
import { useEnvoi } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { LS, lsSite } from './sites-locaux.js';

const actif = computed(() => lsSite(LS.site).tariffPlan?.meter === 'woyofal');
const v = ref(null), erreur = ref(''), charge = ref(false);
const form = reactive({ at: '', amount: '', kwh: '', reading: '' });
const apercu = ref(null);
const envoi = useEnvoi(), lecture = useEnvoi();
const maintenant = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const q = () => `?site=${enc(LS.site)}`;
const cur = computed(() => S.cfg.currency || 'FCFA');
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const heure = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const moisNom = (ym) => new Date(`${ym}-15`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const f1 = (x) => nf(x, 1);

async function charger() {
  if (!actif.value) { v.value = null; return; }
  charge.value = true; erreur.value = '';
  try { v.value = await api(`/recharges${q()}`); } catch (e) { erreur.value = e.message; v.value = null; } finally { charge.value = false; }
}
watch([() => LS.site, actif, () => reglages.n], () => { form.at = maintenant(); charger(); }, { immediate: true });

// Énergie attendue pour le montant saisi (calcul de la passerelle, sur le cumul du mois en cours)
let delai = null;
watch(() => [form.amount, form.at], () => {
  clearTimeout(delai); apercu.value = null;
  const a = Number(form.amount);
  if (!(a > 0) || !actif.value) return;
  delai = setTimeout(async () => {
    try { apercu.value = await post(`/recharges/simulate${q()}`, { amount: a }); } catch { apercu.value = null; }
  }, 350);
});

const mois = computed(() => v.value?.month || null);
const limites = computed(() => v.value?.category.limits || [0, 0]);
// Jauge : cumul d'achats du mois face aux deux seuils (le texte dit la même chose que la barre)
const echelle = computed(() => Math.max(limites.value[1] * 1.15, (mois.value?.cumKwh || 0) * 1.05, 1));
const pct = (x) => `${Math.min(100, Math.max(0, (x / echelle.value) * 100))}%`;

const conseil = computed(() => {
  const a = v.value?.advice;
  if (!a) return [];
  const l = [];
  if (a.daily != null) {
    l.push(`Consommation moyenne : ${f1(a.daily)} kWh par jour (${a.dailyDays} jours, ${a.source === 'compteur' ? 'compteur général' : 'équipements suivis'}).`);
    if (a.balance) l.push(`Crédit estimé : ${f1(a.balance.kwh)} kWh, soit environ ${f1(a.creditDays)} jour(s).`);
    if (a.minimum.kwh > 0) l.push(`Pour tenir jusqu'au 1er du mois prochain avec ${nf(a.marginDays, 0)} jour(s) de marge : au moins ${nf(a.minimum.amount)} ${cur.value} (environ ${f1(a.minimum.kwh)} kWh).`);
    else if (a.balance) l.push("Le crédit suffit jusqu'au 1er du mois prochain avec la marge choisie : rien à acheter pour l'instant.");
    if (a.kind === 'defer') l.push(`Fin de mois et achats déjà en tranche 2 : achetez seulement le minimum maintenant et le reste (environ ${f1(a.defer.usualKwh)} kWh par recharge d'habitude) après le 1er. Économie estimée : ${nf(a.defer.saving)} ${cur.value}, tant que vos achats du mois prochain restent sous ${nf(limites.value[0])} kWh (place prévue : ${f1(a.defer.nextRoomKwh)} kWh).`);
    if (a.untilTranche) l.push(`Il reste ${f1(a.untilTranche.kwh)} kWh avant la tranche 2 : ${nf(a.untilTranche.amount)} ${cur.value} pour les atteindre.`);
  }
  return [...l, ...a.notes];
});

const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const body = { amount: Number(form.amount), at: new Date(form.at).getTime() };
  if (form.kwh !== '') body.kwh = Number(form.kwh);
  v.value = await post(`/recharges${q()}`, body);
  const g = v.value.added?.gap;
  form.amount = ''; form.kwh = ''; form.at = maintenant(); apercu.value = null;
  toast(g == null ? 'Recharge enregistrée' : `Recharge enregistrée, écart avec le calcul : ${g > 0 ? '+' : ''}${nf(g, 2)} kWh`);
});
const noter = () => lecture.envoyer('Enregistrement…', async () => {
  v.value = await post(`/recharges/reading${q()}`, { kwh: Number(form.reading) });
  form.reading = ''; toast('Crédit restant noté');
});
async function retirer(id) { try { v.value = await del(`/recharges/${enc(id)}${q()}`); toast('Recharge retirée'); } catch (e) { toast(e.message); } }
</script>

<template>
  <div v-if="actif && visible" data-onglet="energie" class="card narrow stack" id="recharges-card">
    <h2>Recharges Woyofal</h2>
    <p class="muted small" v-if="charge && !v">Lecture du journal…</p>
    <p class="form-err" v-if="erreur">{{ erreur }}</p>
    <template v-if="v">
      <p class="muted small">Le prix du kWh dépend de ce que vous avez acheté depuis le 1er du mois, pas de ce que vous consommez. Les achats repartent de la tranche 1 chaque mois ; le crédit non consommé est reporté.</p>
      <div class="rch-jauge" role="img" :aria-label="`${f1(mois.cumKwh)} kWh achetés ce mois, tranche ${mois.tranche}`">
        <div class="rch-fill" :style="{ width: pct(mois.cumKwh) }" :data-t="mois.tranche"></div>
        <i class="rch-seuil" :style="{ left: pct(limites[0]) }"></i><i class="rch-seuil" :style="{ left: pct(limites[1]) }"></i>
      </div>
      <dl class="kv num" id="rch-etat">
        <dt>{{ moisNom(mois.ym) }}</dt><dd>{{ f1(mois.cumKwh) }} kWh achetés, {{ nf(mois.spent) }} {{ cur }} payés</dd>
        <dt>Tranche atteinte</dt><dd>{{ mois.tranche }} sur 3 (seuils : {{ nf(limites[0]) }} et {{ nf(limites[1]) }} kWh)</dd>
        <dt>Prochain kWh</dt><dd>{{ nf(mois.nextPerKwh, 2) }} {{ cur }}, taxe communale comprise<template v-if="mois.roomKwh != null"> ; {{ f1(mois.roomKwh) }} kWh avant la tranche suivante</template></dd>
        <dt>Redevance</dt><dd>{{ mois.first ? `${nf(v.params.redevance)} ${cur} au prochain achat (premier du mois)` : 'déjà payée ce mois-ci' }}</dd>
      </dl>

      <form class="rch-form" @submit.prevent="enregistrer">
        <h3>Enregistrer une recharge</h3>
        <div class="form-grid">
          <label>Date et heure<input v-model="form.at" type="datetime-local" required></label>
          <label>Montant payé ({{ cur }})<input v-model="form.amount" type="number" min="1" step="1" inputmode="numeric" required></label>
          <label>Énergie du ticket (kWh, facultatif)<input v-model="form.kwh" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="vide : calculée"></label>
        </div>
        <p class="hint num" v-if="apercu" id="rch-apercu">Environ {{ nf(apercu.kwh, 2) }} kWh<template v-if="apercu.fee"> après {{ nf(apercu.fee) }} {{ cur }} de redevance</template><template v-if="apercu.parts.length > 1"> ({{ apercu.parts.map((p) => `${nf(p.kwh, 2)} kWh en tranche ${p.tranche}`).join(', ') }})</template>.<template v-if="apercu.belowMin"> Recharge minimale : {{ nf(v.params.minRecharge) }} {{ cur }}.</template><template v-if="apercu.stamp"> Droit de timbre applicable, non compté ici.</template></p>
        <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
        <div class="form-actions"><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer la recharge' }}</button></div>
      </form>

      <form class="rch-form" @submit.prevent="noter">
        <h3>Crédit restant du compteur</h3>
        <div class="form-grid">
          <label>Crédit lu avec le code 801 (kWh)<input v-model="form.reading" type="number" min="0" step="0.01" inputmode="decimal" required></label>
        </div>
        <p class="hint num">{{ v.reading ? `Dernière lecture : ${f1(v.reading.kwh)} kWh le ${jour(v.reading.at)} à ${heure(v.reading.at)}.` : 'Aucune lecture : le conseil ne connaît pas votre crédit.' }}</p>
        <p class="form-err" :hidden="!lecture.erreur">{{ lecture.erreur }}</p>
        <div class="form-actions"><button class="btn-ghost" :disabled="Boolean(lecture.attente)">{{ lecture.attente || 'Noter le crédit' }}</button></div>
      </form>

      <div id="rch-conseil" class="rch-conseil">
        <h3>Combien acheter</h3>
        <ul class="ntf-rules"><li v-for="(l, i) in conseil" :key="i">{{ l }}</li></ul>
        <p class="hint">Estimation d'après la consommation mesurée. Elle ne remplace pas le compteur : le crédit réel se lit avec le code 801.</p>
      </div>

      <div v-if="mois.recharges.length" class="zone-wrap"><table class="zones acc-table rch-t">
        <caption class="sr">Recharges du mois</caption>
        <thead><tr><th scope="col">Date</th><th scope="col" class="r">Montant</th><th scope="col" class="r">Énergie créditée</th><th scope="col" class="r">Écart avec le calcul</th><th scope="col"><span class="sr">Actions</span></th></tr></thead>
        <tbody class="num"><tr v-for="r in mois.recharges" :key="r.id">
          <td>{{ jour(r.at) }}, {{ heure(r.at) }}</td><td class="r">{{ nf(r.amount) }} {{ cur }}</td>
          <td class="r">{{ nf(r.kwh, 2) }} kWh<span class="muted small">{{ r.ticket ? ' (ticket)' : ' (calculée)' }}</span></td>
          <td class="r">{{ r.gap == null ? '–' : `${r.gap > 0 ? '+' : ''}${nf(r.gap, 2)} kWh` }}</td>
          <td class="r"><BoutonConfirme class="btn-ghost sm btn-danger" confirm="Confirmer le retrait" @ok="retirer(r.id)">Retirer</BoutonConfirme></td>
        </tr></tbody></table></div>
      <p class="muted small" v-else>Aucune recharge enregistrée ce mois-ci.</p>
      <p class="hint" v-if="mois.recharges.some((r) => r.gap != null && Math.abs(r.gap) > 0.5)">Un écart régulier avec le ticket vient d'un prélèvement différent : l'administrateur peut ajuster la redevance et la taxe dans la grille tarifaire.</p>

      <div v-if="v.history.length"><h3>Mois précédents</h3>
        <ul class="ntf-rules num"><li v-for="h in v.history" :key="h.ym">{{ moisNom(h.ym) }} : {{ h.recharges }} recharge(s), {{ nf(h.amount) }} {{ cur }}, {{ f1(h.kwh) }} kWh, tranche {{ h.tranche }}</li></ul></div>
    </template>
  </div>
</template>

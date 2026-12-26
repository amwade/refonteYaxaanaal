<!-- Compteur principal du site, phase par phase (fonction meterPanel). Une valeur que le module ne donne pas s'affiche « – ».
     Le type de réseau est choisi par l'administrateur, jamais déduit d'une phase absente. -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Ico from '../ui/Ico.vue';
import Pastille from '../ui/Pastille.vue';
import { nf } from '../commun/outils.js';
import { enc, post } from '../etat/api.js';
import { rafraichir } from '../etat/donnees.js';
import { quand } from '../etat/equipements.js';
import { droits } from '../etat/session.js';
import { ouvrir } from '../ui/fenetres.js';
import { toast } from '../ui/message.js';

const p = defineProps({ m: { type: Object, required: true } });
const v = (x, d, u) => (x == null ? '–' : `${nf(x, d)} ${u}`.trim());
const e = computed(() => p.m.extra || {});
const nb = computed(() => p.m.phaseCount ?? 3);
const totalW = computed(() => (p.m.powerKw == null ? null : p.m.powerKw * 1000));
const phases = computed(() => (p.m.phases || []).slice(0, nb.value).map((f, i) => ({ nom: nb.value === 1 ? 'Phase L' : `Phase L${i + 1}`, w: f.kw == null ? null : f.kw * 1000, v: f.v, a: f.a, va: f.kva == null ? null : f.kva * 1000, pf: f.pf })));
const part = (f) => `${totalW.value > 0 && f.w > 0 ? Math.min(100, Math.max(3, (f.w / totalW.value) * 100)) : 0}%`;
const facteur = computed(() => (e.value.totalKva > 0 && p.m.powerKw != null ? Math.min(1, p.m.powerKw / e.value.totalKva) : null));
const calcule = (k) => e.value.calculated?.includes(k); // valeur calculée par la passerelle, pas mesurée par le compteur
const ETATS = { ok: ['good', 'En ligne'], offline: ['bad', 'Hors ligne'], waiting: ['', 'En attente de raccordement'], wait: ['', 'En attente de mesure'] };
const etat = computed(() => ETATS[p.m.state] || ETATS.wait);
const sous = computed(() => [p.m.modelLabel, p.m.protocol].filter(Boolean).join(' · ') || 'Arrivée électrique du site');

const occupe = ref(false);
async function changerType(ev) {
  const n = Number(ev.target.value);
  occupe.value = true;
  try { await post(`/meters/${enc(p.m.id)}/settings`, { phases: n }); toast(`Compteur ${n === 1 ? 'monophasé' : 'triphasé'} configuré`); await rafraichir(); }
  catch (err) { toast(err.message); } finally { occupe.value = false; ev.target.value = String(nb.value); }
}
</script>

<template>
  <section class="panel main-meter" aria-label="Compteur principal">
    <div class="panel-head meter-heading"><div class="meter-ident"><div class="kpi-icon energy"><Ico n="zap" :s="24" /></div><div><h2>{{ m.name }}</h2><p class="small no-margin">{{ sous }}</p></div></div>
      <div class="meter-actions"><Pastille :ton="etat[0]" point>{{ etat[1] }}</Pastille><Bouton v-if="droits.administrer" ico="settings" @click="ouvrir('compteur', { id: m.id })">Configurer</Bouton></div></div>
    <div class="meter-summary"><div><div class="small">Puissance active totale</div><strong>{{ totalW == null ? '–' : nf(totalW) }} <span>W</span></strong></div>
      <div class="meter-type-select"><label for="meter-type">Type de réseau</label><select id="meter-type" :value="String(nb)" :disabled="!droits.administrer || occupe" @change="changerType"><option value="1">Monophasé (L + N)</option><option value="3">Triphasé (L1, L2, L3)</option></select></div></div>
    <div v-if="phases.length" class="phase-grid" :class="nb === 3 ? 'three' : 'single'">
      <article v-for="(f, i) in phases" :key="f.nom" class="phase-card"><div class="phase-title"><span class="phase-dot" :class="`phase-${i}`"></span><b>{{ f.nom }}</b><span class="small">Phase-neutre</span></div>
        <div class="phase-power">{{ f.w == null ? '–' : nf(f.w) }} <span>W</span></div><div class="phase-gauge"><div :style="{ width: part(f), background: `var(--phase-${i})` }"></div></div>
        <div class="phase-metrics"><div><span>Tension</span><strong>{{ v(f.v, 1, 'V') }}</strong></div><div><span>Courant</span><strong>{{ v(f.a, 2, 'A') }}</strong></div><div><span>Apparente{{ calcule('kva') ? ' (calculée)' : '' }}</span><strong>{{ v(f.va, 0, 'VA') }}</strong></div><div><span>Facteur de puissance{{ calcule('pf') ? ' (calculé)' : '' }}</span><strong>{{ v(f.pf, 2, '') }}</strong></div></div></article>
    </div>
    <div v-else class="empty">{{ m.state === 'offline' ? `Compteur hors ligne${m.lastSeen ? ` depuis ${quand(m.lastSeen)}` : ''}${m.lastError ? ` : ${m.lastError}` : ''}` : etat[1] }}</div>
    <div class="meter-totals"><div><span>Puissance apparente totale{{ calcule('kva') ? ' (calculée)' : '' }}</span><strong>{{ v(e.totalKva == null ? null : e.totalKva * 1000, 0, 'VA') }}</strong></div><div><span>Facteur de puissance global{{ calcule('pf') ? ' (calculé)' : '' }}</span><strong>{{ v(facteur, 2, '') }}</strong></div><div><span>Fréquence</span><strong>{{ v(e.hz, 1, 'Hz') }}</strong></div>
      <div><span>Énergie du jour{{ calcule('kwh') ? ' (calculée)' : '' }}</span><strong>{{ v(m.today?.kwh, 2, 'kWh') }}</strong></div><div v-if="nb === 3"><span>Déséquilibre des courants</span><strong>{{ v(e.imbalancePct, 0, '%') }}</strong></div><div v-if="nb === 3 && e.neutralA != null"><span>Courant de neutre</span><strong>{{ v(e.neutralA, 2, 'A') }}</strong></div></div>
    <p v-if="m.delayed && m.lastSeen" class="small meter-note" role="note">Dernière mesure : {{ quand(m.lastSeen) }}.{{ m.countedTo ? ` Dernier relevé d'énergie : ${quand(m.countedTo)}.` : '' }} Ce compteur est lu par Internet : ses mesures arrivent avec 5 à 40 minutes de retard.</p>
    <p class="small meter-note">Mesures à l'arrivée électrique du site. Le compteur principal mesure le total ; les équipements suivis ne s'y ajoutent pas.</p>
  </section>
</template>

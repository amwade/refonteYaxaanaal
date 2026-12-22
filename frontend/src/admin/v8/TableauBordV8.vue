<!-- Tableau de bord de la refonte V8 (reference/index.html, fonction dashboard) : une composition par interface,
     alimentée par les relevés réels. Les panneaux À traiter et Journal de la vue d'ensemble actuelle restent dessous. -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { S } from '../etat.js';
import { api } from '../api.js';
import { can } from '../../commun/session.js';
import { hhmm, nf, plural } from '../../commun/outils.js';
import Interrupteur from '../../commun/Interrupteur.vue';
import { habillage } from '../../commun/habillage.js';
import { openModal } from '../ui.js';
import { LS, lsMulti, lsName, lsOf, lsPick, lsQ, lsSites } from '../parametres/sites-locaux.js';
import { compteurs, chargerCompteurs } from '../energie/compteurs.js';
import { SEN } from '../energie/releves.js';
import { SCN, loadScn } from '../scenarios/scenarios.js';
import IconeV8 from './IconeV8.vue';
import { ouvrir } from './nav.js';
import { auSite, enMarche, etatEquipement, etiquette, iconePiece, iconeType, puissanceW, serie, trier } from './donnees.js';

const ui = computed(() => habillage.ui);
const site = computed(() => lsName(LS.site));
const devs = computed(() => S.devices.filter(auSite));
const enLigne = computed(() => devs.value.filter((d) => d.online).length);
const eclairages = computed(() => devs.value.filter((d) => d.type === 'light'));
const enMarcheN = computed(() => devs.value.filter(enMarche).length);
const compteur = computed(() => compteurs.value.find((m) => !lsMulti() || (m.site || 'principal') === LS.site) || null);
const compteurW = computed(() => (compteur.value?.online && compteur.value.powerKw != null ? compteur.value.powerKw * 1000 : null));
const suiviW = computed(() => devs.value.reduce((a, d) => a + puissanceW(d), 0));
const typeCompteur = computed(() => {
  const n = compteur.value?.phases?.length || 0;
  return n === 3 ? 'Triphasé' : n === 1 ? 'Monophasé' : 'Type non mesuré';
});
const centrales = computed(() => S.alarms.filter(auSite));
const securite = computed(() => {
  const a = centrales.value;
  if (!a.length) return ['Aucune centrale', 'Alarme non raccordée'];
  const parts = a.flatMap((c) => c.subsystems || []);
  const enCours = parts.some((s) => s.alarm);
  const armees = parts.filter((s) => s.arming && s.arming !== 'disarm').length;
  const etat = enCours ? 'Alarme en cours' : !parts.length ? 'État inconnu' : armees === parts.length ? 'Armée' : armees ? 'Armée en partie' : 'Désarmée';
  return [etat, `${nf(a.filter((c) => c.online).length)} ${plural(a.length, 'centrale')} en ligne sur ${nf(a.length)}`];
});
// Connect Home : température du premier capteur du site qui en donne une, sinon la puissance
const temperature = computed(() => {
  const s = SEN.list.find((x) => auSite(x) && x.state === 'ok' && Number.isFinite(x.values?.temperature));
  return s ? { v: s.values.temperature, nom: s.name } : null;
});
const pieces = computed(() => {
  const m = new Map();
  for (const d of devs.value) { const k = d.room || 'Sans pièce'; const x = m.get(k) || { nom: k, n: 0, actifs: 0 }; x.n += 1; if (enMarche(d)) x.actifs += 1; m.set(k, x); }
  return [...m.values()].sort((a, b) => (a.nom === 'Sans pièce') - (b.nom === 'Sans pièce') || a.nom.localeCompare(b.nom, 'fr')).slice(0, 8);
});
const liste = computed(() => trier(devs.value).slice(0, ui.value === 'home' ? 3 : 6));
const scenarios = computed(() => (can('manage') ? (SCN.v?.scenarios || []).slice(0, 4) : []));
const sites = computed(() => lsSites().map((x) => { const ds = S.devices.filter((d) => lsOf(d) === x.id); return { ...x, total: ds.length, enLigne: ds.filter((d) => d.online).length }; }));
const evenements = computed(() => S.events.slice(0, 3));
const alerteEvt = (e) => ['error', 'offline', 'alarm', 'power', 'intrusion', 'forced'].includes(e.kind);

// Courbe : historique des équipements suivis (même route que la supervision), réponse d'un ancien site ignorée
const PERIODES = [['1d', 'Jour'], ['7d', 'Semaine'], ['month', 'Mois']];
const periode = ref('1d');
const hist = ref(null), histErreur = ref(false);
let jeton = 0;
async function chargerHistorique() {
  const n = ++jeton, p = periode.value;
  try {
    const v = await api(lsQ(`/energy/history?period=${p}`));
    if (n === jeton) { hist.value = { p, v }; histErreur.value = false; }
  } catch { if (n === jeton) histErreur.value = true; }
}
const courbe = computed(() => (hist.value?.p === periode.value ? serie(hist.value.v) : null));
const haut = computed(() => Math.max(...(courbe.value?.barres || []).map((b) => b.wh), 0));
const kwh = (wh) => nf(wh / 1000, wh < 10000 ? 2 : 1);

let minuteur;
const visible = () => S.page === 'overview' && !document.hidden;
onMounted(() => {
  chargerCompteurs(); chargerHistorique();
  minuteur = setInterval(() => { if (visible()) { chargerCompteurs(); chargerHistorique(); } }, 60000);
});
onBeforeUnmount(() => { clearInterval(minuteur); jeton += 1; });
watch(() => [periode.value, LS.site], chargerHistorique);
// Le rôle n'est connu qu'après la lecture de la session : les scénarios se chargent à ce moment.
watch(() => can('manage'), (oui) => { if (oui && !SCN.v) loadScn(); }, { immediate: true });
watch(() => S.page, (p) => { if (p === 'overview') { chargerCompteurs(); chargerHistorique(); } });
const ajouter = () => openModal('add');
const voirJournal = () => document.getElementById('journal')?.scrollIntoView({ block: 'start' });
</script>

<template>
  <section class="page x-dash" :class="ui" :hidden="S.page !== 'overview'" aria-label="Tableau de bord">
    <!-- Connect Home : bandeau d'accueil -->
    <div v-if="ui === 'home'" class="x-hero">
      <div>
        <span class="x-small">Bienvenue chez vous · {{ site }}</span>
        <h1>Votre maison, sous contrôle.</h1>
        <p>Confort, énergie et tranquillité au quotidien.</p>
      </div>
      <div class="x-hero-metric">
        <template v-if="temperature"><strong class="num">{{ nf(temperature.v, 0) }}°</strong><small>Température intérieure · {{ temperature.nom }}</small></template>
        <template v-else><strong class="num">{{ nf(compteurW ?? suiviW) }} W</strong><small>Puissance actuelle</small></template>
      </div>
    </div>
    <div v-else class="x-head">
      <div>
        <h1>{{ ui === 'business' ? 'Supervision des bâtiments' : 'Tableau de bord' }}</h1>
        <p>{{ ui === 'business' ? 'Vue opérationnelle' : 'Supervision intelligente' }} · {{ site }}</p>
      </div>
      <button v-if="can('admin')" type="button" class="x-btn x-primary" @click="ajouter"><IconeV8 n="plus" :s="16" />{{ ui === 'business' ? 'Ajouter un équipement' : 'Ajouter un appareil' }}</button>
    </div>

    <!-- Chiffres clés -->
    <div class="x-kpis">
      <div class="x-panel x-kpi"><div class="x-kpi-icon energy"><IconeV8 n="zap" :s="20" /></div><small>Puissance actuelle</small>
        <div class="x-value num">{{ compteurW != null ? nf(compteurW) : nf(suiviW) }} W</div>
        <small v-if="compteurW != null">{{ nf(compteur.today?.kwh, 2) }} kWh · compteur général</small><small v-else>Somme des équipements suivis</small></div>
      <div class="x-panel x-kpi"><div class="x-kpi-icon"><IconeV8 n="devices" :s="20" /></div><small>Équipements</small>
        <div class="x-value num">{{ enLigne }}/{{ devs.length }}</div><small>En ligne · {{ nf(devs.length - enLigne) }} hors ligne</small></div>
      <div class="x-panel x-kpi"><div class="x-kpi-icon"><IconeV8 n="light" :s="20" /></div><small>Éclairages actifs</small>
        <div class="x-value num">{{ eclairages.filter(enMarche).length }}/{{ eclairages.length }}</div><small>{{ nf(enMarcheN) }} {{ plural(enMarcheN, 'équipement') }} en marche au total</small></div>
      <div v-if="ui !== 'home'" class="x-panel x-kpi"><div class="x-kpi-icon"><IconeV8 n="shield" :s="20" /></div><small>Sécurité</small>
        <div class="x-value">{{ securite[0] }}</div><small>{{ securite[1] }}</small></div>
    </div>

    <!-- Compteur principal -->
    <div class="x-panel x-meter">
      <div class="x-meter-ident"><div class="x-kpi-icon energy"><IconeV8 n="zap" :s="23" /></div>
        <div><h2>{{ compteur ? compteur.name : 'Compteur principal' }}</h2><p class="x-small">{{ compteur ? `${typeCompteur} · ${compteur.online ? 'en ligne' : 'hors ligne'}` : 'Aucun compteur général sur ce site' }}</p></div></div>
      <template v-if="compteur">
        <div class="x-meter-stat"><span class="x-small">Puissance totale</span><b class="num">{{ compteurW != null ? `${nf(compteurW)} W` : 'Indisponible' }}</b></div>
        <div class="x-meter-stat"><span class="x-small">Énergie du jour</span><b class="num">{{ compteur.today?.kwh != null ? `${nf(compteur.today.kwh, 2)} kWh` : 'Indisponible' }}</b></div>
        <button type="button" class="x-btn" @click="ouvrir('energy-meter')">Détails du compteur</button>
      </template>
      <button v-else-if="can('admin')" type="button" class="x-btn" @click="ouvrir('energy-meter')">Ajouter un compteur général</button>
    </div>

    <!-- Connect Home : pièces -->
    <template v-if="ui === 'home'">
      <div class="x-section-head"><h2>Mes espaces</h2><button type="button" class="x-text-btn" @click="ouvrir('rooms')">Tous les espaces</button></div>
      <div v-if="pieces.length" class="x-rooms">
        <button v-for="r in pieces" :key="r.nom" type="button" class="x-room" @click="ouvrir('rooms')"><IconeV8 :n="iconePiece(r.nom)" :s="29" /><strong>{{ r.nom }}</strong><small>{{ nf(r.n) }} {{ plural(r.n, 'équipement') }}</small><div class="x-room-foot"><span>{{ nf(r.actifs) }} {{ plural(r.actifs, 'actif') }}</span><IconeV8 n="arrow" :s="15" /></div></button>
      </div>
      <div v-else class="x-panel x-empty">Aucun équipement sur ce site.</div>
    </template>

    <div class="x-dash-grid">
      <!-- Courbe de consommation -->
      <div class="x-panel" :style="{ order: ui === 'home' ? 2 : 1 }">
        <div class="x-panel-head"><div><h2>Consommation électrique</h2><span class="x-small">Équipements suivis</span></div>
          <div class="x-legend" role="group" aria-label="Période"><button v-for="[k, l] in PERIODES" :key="k" type="button" class="x-segment" :class="{ active: periode === k }" :aria-pressed="periode === k" @click="periode = k">{{ l }}</button></div></div>
        <p v-if="histErreur && !courbe" class="x-small">Historique indisponible : la passerelle n'a pas répondu.</p>
        <p v-else-if="!courbe" class="x-small">Chargement…</p>
        <template v-else>
          <div class="x-chart-summary"><strong class="num">{{ kwh(courbe.total) }} <span class="x-small">kWh</span></strong>
            <span v-if="courbe.ecart != null" class="x-positive num">{{ courbe.ecart > 0 ? '+' : '−' }}{{ nf(Math.abs(courbe.ecart)) }} % vs période précédente</span></div>
          <div v-if="haut > 0" class="x-chart" role="img" :aria-label="`Consommation par ${periode === '1d' ? 'heure' : 'jour'}, ${kwh(courbe.total)} kWh au total`">
            <div class="x-axis num"><span>{{ kwh(haut) }}</span><span>{{ kwh(haut * 0.75) }}</span><span>{{ kwh(haut * 0.5) }}</span><span>{{ kwh(haut * 0.25) }}</span><span>0</span></div>
            <div class="x-bars"><div v-for="(b, i) in courbe.barres" :key="b.key" class="x-bar-slot"><div class="x-bar" :style="{ height: `${Math.max(1.5, (b.wh / haut) * 100)}%` }" :title="`${etiquette(periode, b.key)} : ${kwh(b.wh)} kWh`"></div><span v-if="courbe.barres.length <= 12 || i % Math.ceil(courbe.barres.length / 12) === 0" class="x-bar-label">{{ etiquette(periode, b.key) }}</span></div></div>
          </div>
          <p v-else class="x-small">Aucune consommation mesurée sur cette période.</p>
        </template>
      </div>
      <!-- Scénarios (Connect Home, Nexus) ou sites (Control Center) -->
      <div v-if="ui === 'business'" class="x-panel" style="order: 2">
        <div class="x-panel-head"><h2>État des sites</h2><span class="x-pill good">{{ nf(sites.length) }} {{ plural(sites.length, 'site') }}</span></div>
        <div v-for="x in sites" :key="x.id" class="x-site-row"><div class="x-cell-flex"><span class="x-device-logo"><IconeV8 n="building" /></span><div><b>{{ x.name }}</b><span class="x-small">{{ nf(x.enLigne) }}/{{ nf(x.total) }} équipements en ligne</span></div></div>
          <button type="button" class="x-btn" :disabled="x.id === LS.site" @click="lsPick(x.id)">{{ x.id === LS.site ? 'Actuel' : 'Ouvrir' }}</button></div>
      </div>
      <div v-else-if="can('manage')" class="x-panel" :style="{ order: ui === 'home' ? 1 : 2 }">
        <div class="x-panel-head"><h2>Scénarios</h2><button type="button" class="x-text-btn" @click="ouvrir('automations')">Gérer</button></div>
        <div v-if="scenarios.length" class="x-scene-grid"><button v-for="sc in scenarios" :key="sc.id" type="button" class="x-scene" @click="ouvrir('automations')"><IconeV8 n="activity" :s="23" /><span>{{ sc.name }}</span><small>{{ sc.enabled ? sc.summary : 'Suspendu' }}</small></button></div>
        <p v-else class="x-small">{{ SCN.v ? 'Aucun scénario. Créez-en un dans Automatisations.' : 'Chargement…' }}</p>
      </div>
    </div>

    <!-- Équipements -->
    <div class="x-section-head"><h2>{{ ui === 'home' ? 'Contrôles favoris' : ui === 'business' ? 'État des équipements' : 'Équipements en temps réel' }}</h2>
      <button type="button" class="x-text-btn" @click="ouvrir('devices')">{{ ui === 'business' ? 'Inventaire complet' : 'Tous les équipements' }}</button></div>
    <div v-if="!liste.length" class="x-panel x-empty">Aucun équipement sur ce site.</div>
    <div v-else-if="ui === 'business'" class="x-panel x-table-wrap"><table>
      <thead><tr><th>Équipement</th><th>Modèle</th><th>Espace</th><th>État</th><th>Puissance</th><th>Action</th></tr></thead>
      <tbody><tr v-for="d in liste" :key="d.id">
        <td><div class="x-cell-flex"><span class="x-device-logo"><IconeV8 :n="iconeType(d.type)" :s="17" /></span><b>{{ d.name }}</b></div></td>
        <td>{{ d.modelLabel || d.typeLabel }}<br><span class="x-small">{{ d.typeLabel }}</span></td>
        <td>{{ [d.building, d.room].filter(Boolean).join(' · ') || '–' }}</td>
        <td><span class="x-pill" :class="etatEquipement(d)[0]"><span class="x-dot" :class="{ off: !d.online }"></span>{{ etatEquipement(d)[1] }}</span></td>
        <td class="num">{{ d.online ? `${nf(puissanceW(d))} W` : '–' }}</td>
        <td><Interrupteur v-if="d.relay" kind="dev" :id="d.id" :on="Boolean(d.status?.output)" :label="d.name" :disabled="!d.online" /><span v-else>–</span></td>
      </tr></tbody></table></div>
    <div v-else class="x-devices-grid">
      <div v-for="d in liste" :key="d.id" class="x-panel x-device" :class="{ on: enMarche(d) }">
        <div class="x-device-top"><div class="x-device-logo"><IconeV8 :n="iconeType(d.type)" :s="23" /></div>
          <Interrupteur v-if="d.relay" kind="dev" :id="d.id" :on="Boolean(d.status?.output)" :label="d.name" :disabled="!d.online" />
          <span v-else class="x-pill" :class="d.online ? 'good' : 'warn'">{{ d.online ? 'En ligne' : 'Hors ligne' }}</span></div>
        <div><strong>{{ d.name }}</strong><div class="x-brand-line">{{ d.typeLabel }}{{ d.room ? ` · ${d.room}` : '' }}</div></div>
        <div class="x-device-footer"><span class="x-state-label">{{ etatEquipement(d)[1] }}{{ d.online ? ` · ${nf(puissanceW(d))} W` : '' }}</span><span class="x-small">{{ d.building || '' }}</span></div>
      </div>
    </div>

    <!-- Événements récents -->
    <div v-if="ui !== 'home'" class="x-dash-grid" :class="{ single: ui !== 'business' || !can('manage') }">
      <div class="x-panel">
        <div class="x-panel-head"><h2>Événements récents</h2><button type="button" class="x-text-btn" @click="voirJournal">Voir tout</button></div>
        <div v-for="(e, i) in evenements" :key="`${e.ts}-${i}`" class="x-event-row"><div class="x-cell-flex"><span class="x-device-logo" :class="{ warn: alerteEvt(e) }"><IconeV8 :n="alerteEvt(e) ? 'warning' : 'check'" :s="18" /></span><div><b>{{ e.text }}</b><span v-if="e.detail" class="x-small">{{ e.detail }}</span></div></div><span class="x-small num">{{ hhmm(e.ts) }}</span></div>
        <p v-if="!evenements.length" class="x-small">Le journal se remplit au fil des événements.</p>
      </div>
      <div v-if="ui === 'business' && can('manage')" class="x-panel">
        <div class="x-panel-head"><h2>Scénarios</h2><button type="button" class="x-text-btn" @click="ouvrir('automations')">Gérer</button></div>
        <div v-if="scenarios.length" class="x-scene-grid"><button v-for="sc in scenarios" :key="sc.id" type="button" class="x-scene" @click="ouvrir('automations')"><IconeV8 n="activity" :s="23" /><span>{{ sc.name }}</span><small>{{ sc.enabled ? sc.summary : 'Suspendu' }}</small></button></div>
        <p v-else class="x-small">{{ SCN.v ? 'Aucun scénario. Créez-en un dans Automatisations.' : 'Chargement…' }}</p>
      </div>
    </div>
  </section>
</template>

<!-- Compteur général de chaque site : puissance face à la souscription, mois en pointe et hors pointe -->
<script setup>
import { onMounted, onUnmounted, watch } from 'vue';
import Icone from '../../commun/Icone.vue';
import CompteurVerdict from '../../commun/CompteurVerdict.vue';
import CompteurJour from '../../commun/CompteurJour.vue';
import CompteurQualite from '../../commun/CompteurQualite.vue';
import CourbePuissance from '../../commun/CourbePuissance.vue';
import CarteDelestage from './CarteDelestage.vue';
import { can, toast } from '../../commun/session.js';
import { hhmm, nf } from '../../commun/outils.js';
import { api, del, enc, post } from '../api.js';
import { S, go } from '../etat.js';
import { openModal } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { lsMulti, lsSite } from '../parametres/sites-locaux.js';
import { chargerCompteurs, compteurs } from './compteurs.js';

let minuterie = null;
onMounted(() => { minuterie = setInterval(() => { if (S.page === 'devices' && !document.hidden) chargerCompteurs(); }, 5000); });
onUnmounted(() => clearInterval(minuterie));
watch(() => S.page, (p) => { if (p === 'devices') chargerCompteurs(); }, { immediate: true });

const ETATS = { ok: ['ok', 'En ligne'], offline: ['bad', 'Hors ligne'], waiting: ['off', 'En attente de raccordement'], wait: ['off', 'En attente de mesure'] };
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const argent = (m, v) => (v == null ? '' : `${nf(v, 0)} ${m.currency}`);
const energie = (v) => nf(v, v < 100 ? 1 : 0);
// Nom du site et façon dont le compteur est joint ; « Compteur général » seulement si son nom ne le dit pas
const sousTitre = (m) => [m.name === 'Compteur général' ? '' : 'Compteur général', lsMulti() ? lsSite(m.site).name : '',
  m.boxName ? `boîtier « ${m.boxName} »` : m.internet ? 'par Internet' : ''].filter(Boolean).join(' · ');
// Le mois en quatre tuiles : montant, énergie, maximum face à la souscription, dépassements
const mois = (m) => {
  const abo = 'Abonnement à renseigner';
  const cout = m.month.cost == null;
  return [
    { k: 'Montant estimé du mois', val: cout ? abo : nf(m.month.cost, 0), u: cout ? '' : m.currency, s: cout ? '' : m.month.fixedCost == null ? 'hors prime fixe' : `dont prime fixe ${argent(m, m.month.fixedCost)}`, vide: cout },
    { k: 'Énergie du mois', val: energie(m.month.kwh), u: 'kWh', s: `Pointe ${energie(m.month.peakKwh)} kWh${m.month.peakCost == null ? '' : ` (${argent(m, m.month.peakCost)})`} · hors pointe ${energie(m.month.offKwh)} kWh${m.month.offCost == null ? '' : ` (${argent(m, m.month.offCost)})`}` },
    { k: 'Maximum du mois (10 min)', val: m.month.maxKw == null ? '–' : nf(m.month.maxKw, 1), u: m.month.maxKw == null ? '' : 'kW',
      s: m.month.maxKw == null ? 'pas encore assez de mesures' : `${m.contract.subscribedKw ? `sur ${nf(m.contract.subscribedKw, 0)} kW souscrits, ` : ''}le ${jour(m.month.maxTs)} à ${hhmm(m.month.maxTs)}` },
    { k: 'Dépassements', val: m.month.exceed == null ? 'Souscription à renseigner' : nf(m.month.exceed, 0), u: '', s: m.month.exceed == null ? '' : 'tranches de 10 min au-dessus de la souscription', vide: m.month.exceed == null }
  ];
};
async function nouvelleAdresse(m) {
  try { const r = await post(`/meters/${enc(m.id)}/link`); openModal('link', { ...r, name: m.name }); chargerCompteurs(); } catch (e) { toast(e.message); }
}
function versRapports() { window.dispatchEvent(new CustomEvent('yax-onglet', { detail: { cle: 'yax.rapports.onglet', k: 'compteur' } })); try { localStorage.setItem('yax.rapports.onglet', 'compteur'); } catch { /* choix non gardé */ } go('reports'); }
async function retirer(m) {
  try { await del(`/meters/${enc(m.id)}`); toast(`Compteur « ${m.name} » retiré`); } catch (e) { toast(e.message); }
  chargerCompteurs();
}
</script>

<template>
  <section v-for="m in compteurs" :key="m.id" class="card stack meter-card" id="meter-card" :aria-label="m.name">
    <div class="card-h">
      <div><h2>{{ m.name }}</h2><p v-if="sousTitre(m)" class="muted small">{{ sousTitre(m) }}</p></div>
      <span class="state" :class="ETATS[m.state][0]">{{ ETATS[m.state][1] }}</span>
    </div>
    <p v-if="m.state === 'offline' && m.lastError" class="err-line">{{ m.lastError }}</p>
    <CompteurVerdict :m="m" admin>
      <template #abonnement><button v-if="can('manage')" type="button" class="btn-primary sm" @click="openModal('abonnement', m)">Renseigner l'abonnement</button></template>
    </CompteurVerdict>
    <template v-if="m.state === 'ok'"><CompteurJour :m="m" /><CourbePuissance :m="m" :charger="api" /></template>
    <h3 class="cm-t">Le mois</h3>
    <div class="detail-grid num cm-mois"><div v-for="t in mois(m)" :key="t.k" class="metric"><span>{{ t.k }}</span><b v-if="!t.vide">{{ t.val }}<small v-if="t.u">{{ t.u }}</small></b><b v-else class="cm-vide">{{ t.val }}</b><small v-if="t.s" class="muted small meter-s">{{ t.s }}</small></div></div>
    <h3 class="cm-t">Qualité du courant</h3>
    <CompteurQualite :m="m" />
    <CarteDelestage :m="m" />
    <p class="hint">Mesures sur {{ m.month.coverage }} % du mois écoulé. Estimation : le compteur Senelec fait foi pour la facture.</p>
    <div class="form-actions">
      <button v-if="can('manage')" type="button" class="btn-ghost sm meter-contract" @click="openModal('abonnement', m)">Abonnement</button>
      <button v-if="can('manage')" type="button" class="btn-ghost sm meter-report" @click="versRapports">Rapports du compteur</button>
      <template v-if="can('admin')">
        <button type="button" class="btn-ghost sm" @click="openModal('compteur', m)">Modifier</button>
        <button v-if="m.internet" type="button" class="btn-ghost sm" @click="nouvelleAdresse(m)">Nouvelle adresse de raccordement</button>
        <BoutonConfirme class="btn-ghost sm btn-danger" confirm="Confirmer : les mesures seront effacées" @ok="retirer(m)">Retirer</BoutonConfirme>
      </template>
    </div>
  </section>
  <div v-if="!compteurs.length && can('admin')" class="card stack meter-card" id="meter-card">
    <h2>Compteur général</h2>
    <p class="muted small">Un compteur triphasé posé sur l'arrivée générale du site suit la puissance appelée face à la puissance souscrite, et la consommation en heures de pointe et hors pointe.</p>
    <div class="form-actions"><button type="button" class="btn-ghost" id="meter-add" @click="openModal('compteur')"><Icone n="plus" />Ajouter un compteur général</button></div>
  </div>
</template>

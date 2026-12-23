<!-- Grille tarifaire Senelec (administrateur) : prix, seuils, TVA, prélèvements du prépaiement, réglages du conseil. Elle vaut pour tous les
     sites qui n'ont pas saisi leurs propres prix. -->
<script setup>
import { computed, reactive, watch } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import Tableau from '../../ui/Tableau.vue';
import { del, post } from '../../etat/api.js';
import { lireConfig } from '../../etat/donnees.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { monnaie } from '../../etat/site.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { jourAn } from './textes.js';

const l = useLecture('/tariff-grid', 0);
const g = reactive({ categories: [], woyofal: {}, advice: {}, since: '', source: '' });
watch(() => l.v, (v) => { if (v) { const x = JSON.parse(JSON.stringify(v.grid)); Object.assign(g, { categories: x.categories, woyofal: x.woyofal, advice: x.advice, since: x.since || '', source: x.source || '' }); } }, { immediate: true });
const tranches = computed(() => g.categories.filter((c) => c.kind === 'tranches')), pointes = computed(() => g.categories.filter((c) => c.kind === 'pointe'));
const WOYOFAL = computed(() => [['redevance', `Redevance au premier achat du mois (${monnaie.value})`, 1, null], ['communalTaxPct', 'Taxe communale (%)', 0.1, 100], ['stampFrom', `Droit de timbre au-dessus de (${monnaie.value})`, 1, null], ['minRecharge', `Recharge minimale (${monnaie.value})`, 1, null]]);
const CONSEIL = [['marginDays', 'Marge de sécurité (jours de crédit)', 0, 30, 0.5], ['averageDays', 'Jours de consommation pour la moyenne', 3, 60, 1], ['endWindowDays', 'Fin de mois : conseil de reporter à moins de (jours)', 0, 28, 1], ['lowDays', 'Alerte de crédit bas (jours de crédit estimé)', 0, 60, 0.5], ['lowKwh', 'Alerte de crédit bas (kWh, sans consommation mesurée)', 0, 100000, 1]];
const suite = async (v, texte) => { l.poser(v); await lireConfig().catch(() => {}); relire('/recharges'); relire('/energy'); toast(texte); };
const enregistrer = async () => suite(await post('/tariff-grid', JSON.parse(JSON.stringify(g))), 'Grille tarifaire enregistrée, valable pour tous les sites');
const retablir = async () => { await suite(await del('/tariff-grid'), 'Grille de la plateforme rétablie'); fermer(); };
</script>

<template>
  <Fenetre v-if="!l.v" large titre="Grille tarifaire"><Etat nu :charge="l.charge" :erreur="l.erreur" attente="Lecture de la grille…" @essayer="l.recharger()" /></Fenetre>
  <FormFenetre v-else large titre="Grille tarifaire" ok="Enregistrer la grille" :envoyer="enregistrer"
    :texte="`${l.v.custom ? `Grille modifiée le ${jourAn(l.v.grid.updatedAt)}.` : `Grille de la plateforme (version ${l.v.builtin.version}).`}${g.source ? ` Source : ${g.source}.` : ''} Elle vaut pour tous les sites de cette passerelle qui n'ont pas saisi leurs propres prix.`">
    <template #default="{ envoi }">
      <p v-if="l.v.outdated" class="warn"><b>La plateforme fournit une grille plus récente (version {{ l.v.builtin.version }}).</b> Rétablissez-la pour en profiter.</p>
      <div class="champs"><Champ v-slot="{ id }" libelle="Applicable depuis"><input :id="id" v-model="g.since" name="since" type="date" @vue:mounted="({ el }) => el.focus()"></Champ><Champ v-slot="{ id }" libelle="Source"><input :id="id" v-model="g.source" name="source" maxlength="160" placeholder="décision du régulateur" autocomplete="off"></Champ></div>
      <h3>Catégories à tranches (basse tension)</h3>
      <Tableau nu class="gestion-grille" :cols="['Catégorie', 'Tranche 1', 'Tranche 2', 'Tranche 3', 'Fin tranche 1', 'Fin tranche 2', 'TVA tranche 3']">
        <tr v-for="c in tranches" :key="c.code"><td class="texte">{{ c.name }} <span class="muted">({{ c.code }})</span></td>
          <td v-for="i in 3" :key="i"><input v-model.number="c.prices[i - 1]" class="champ" type="number" min="0" step="0.01" inputmode="decimal" :aria-label="`${c.code}, prix du kWh, tranche ${i}`"></td>
          <td v-for="i in 2" :key="`l${i}`"><input v-model.number="c.limits[i - 1]" class="champ" type="number" min="1" step="1" inputmode="numeric" :aria-label="`${c.code}, seuil ${i} en kWh`"></td>
          <td><input v-model.number="c.vat" class="champ" type="number" min="0" max="100" step="0.1" inputmode="decimal" :aria-label="`${c.code}, TVA en %`"></td></tr>
      </Tableau>
      <p class="aide">Prix en {{ monnaie }} par kWh hors taxes ; seuils en kWh par mois.</p>
      <h3>Catégories à heures de pointe</h3>
      <Tableau nu class="gestion-grille" :cols="['Catégorie', 'Hors pointe', 'Pointe', 'Prime fixe par kW']">
        <tr v-for="c in pointes" :key="c.code"><td class="texte">{{ c.name }} <span class="muted">({{ c.code }})</span></td>
          <td v-for="[k, t] in [['off', 'hors pointe'], ['peak', 'pointe'], ['fixedPerKw', 'prime fixe par kW']]" :key="k"><input v-model.number="c[k]" class="champ" type="number" min="0" step="0.01" inputmode="decimal" :aria-label="`${c.code}, ${t}`"></td></tr>
      </Tableau>
      <h3>Prépaiement (Woyofal)</h3>
      <div class="champs"><Champ v-for="[k, t, pas, max] in WOYOFAL" :key="k" v-slot="{ id }" :libelle="t"><input :id="id" v-model.number="g.woyofal[k]" :name="k" type="number" min="0" :max="max" :step="pas" inputmode="decimal"></Champ></div>
      <label class="coche"><input v-model="g.woyofal.thirdAtSecond" name="thirdAtSecond" type="checkbox"><span>Au-delà de la tranche 2, valoriser au prix de la tranche 2 (règle du prépaiement)</span></label>
      <p class="aide">Redevance et taxe communale d'après Senpages, recoupées avec les seuils publiés par 7infos : aucun document officiel ne les donne. Comparez avec un ticket de recharge.</p>
      <h3>Conseil d'achat</h3>
      <div class="champs"><Champ v-for="[k, t, min, max, pas] in CONSEIL" :key="k" v-slot="{ id }" :libelle="t"><input :id="id" v-model.number="g.advice[k]" :name="k" type="number" :min="min" :max="max" :step="pas" inputmode="decimal"></Champ></div>
      <BoutonConfirme v-if="l.v.custom" ico="refresh" question="Confirmer le retour à la grille de la plateforme" :disabled="envoi.occupe" @confirme="envoi.envoyer(retablir)">Rétablir celle de la plateforme</BoutonConfirme>
    </template>
  </FormFenetre>
</template>

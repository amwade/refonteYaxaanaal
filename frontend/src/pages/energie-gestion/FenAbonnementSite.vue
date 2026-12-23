<!-- Abonnement Senelec du site : le prix du kWh vient de lui (tranche atteinte, ou pointe et hors pointe). Sans abonnement, prix unique. -->
<script setup>
import { computed, reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { nf } from '../../commun/outils.js';
import { S } from '../../etat/donnees.js';
import { monnaie, site } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import { prix, reglerSite } from './textes.js';

const catalogue = computed(() => S.cfg.tariffCatalog || []), chercher = (c) => catalogue.value.find((x) => x.code === c) || null;
const avant = site.value.tariffPlan || null, unique = (site.value.manualTariff !== undefined ? site.value.manualTariff : avant ? null : site.value.tariffPerKwh) ?? '';
// Un abonnement qui suit la grille montre les prix actuels de la grille
const g = avant?.custom === false ? chercher(avant.code) : null;
const suivis = g?.kind === 'tranches' ? [g.prices[0], g.prices[1], avant.meter === 'woyofal' ? g.prices[1] : g.prices[2]] : null;
const f = reactive({ code: avant?.code || '', meter: avant?.meter || 'facture', prices: suivis || (avant?.prices ? [...avant.prices] : ['', '', '']), tranche: avant?.tranche || 1, vat: avant?.vat ?? 0, off: avant?.off ?? '', peak: avant?.peak ?? '', manuel: unique });
const c = computed(() => chercher(f.code)), tranches = computed(() => c.value?.kind === 'tranches'), woyofal = computed(() => f.meter === 'woyofal');
const bornes = computed(() => { const [a, b] = c.value?.limits || []; return [`0 à ${a} kWh`, `${a + 1} à ${b} kWh`, `plus de ${b} kWh`]; });
function preremplir() {
  const x = c.value;
  if (!x) return;
  if (x.kind === 'pointe') Object.assign(f, { off: x.off, peak: x.peak });
  else Object.assign(f, { meter: 'facture', prices: [...x.prices], tranche: 1, vat: x.vat });
}
async function envoyer() {
  const b = {};
  if (f.code) b.tariffPlan = tranches.value ? { code: f.code, meter: f.meter, prices: [...f.prices], tranche: Number(f.tranche), vat: f.vat } : { code: f.code, off: f.off, peak: f.peak };
  else {
    if (avant) b.tariffPlan = null;
    if (String(f.manuel) !== String(unique)) b.tariffPerKwh = f.manuel === '' ? null : Number(f.manuel);
    if (!Object.keys(b).length) return;
  }
  await reglerSite(b);
  toast(f.code ? 'Abonnement Senelec enregistré' : 'Prix unique enregistré');
}
</script>

<template>
  <FormFenetre titre="Abonnement Senelec" :texte="site.name" :envoyer="envoyer">
    <Champ v-slot="{ id }" libelle="Abonnement"><select :id="id" v-model="f.code" name="tariffCode" autofocus @change="preremplir"><option value="">Prix unique, saisi à la main</option><option v-for="x in catalogue" :key="x.code" :value="x.code">{{ x.name }} ({{ x.code }})</option></select></Champ>
    <Champ v-if="!c" v-slot="{ id }" :libelle="`Prix du kWh (${monnaie})`" aide="Sans tarif, le coût n'est pas affiché."><input :id="id" v-model="f.manuel" name="tariffPerKwh" type="number" min="0" max="100000" step="0.01" inputmode="decimal"></Champ>
    <template v-else-if="tranches">
      <div class="champs">
        <Champ v-slot="{ id }" libelle="Compteur"><select :id="id" v-model="f.meter" name="meterKind"><option value="facture">Facturé après consommation</option><option value="woyofal">Woyofal (prépayé)</option></select></Champ>
        <Champ v-slot="{ id }" libelle="Tranche atteinte d'habitude"><select :id="id" v-model="f.tranche" name="tranche"><option v-for="n in 3" :key="n" :value="n">Tranche {{ n }} : {{ bornes[n - 1] }}</option></select></Champ>
        <Champ v-for="i in woyofal ? 2 : 3" :key="i" v-slot="{ id }" :libelle="`Tranche ${i} (${monnaie} par kWh)`"><input :id="id" v-model="f.prices[i - 1]" :name="`price${i}`" type="number" min="0" step="0.01" inputmode="decimal"></Champ>
        <Champ v-if="!woyofal" v-slot="{ id }" libelle="TVA sur la tranche 3 (%)"><input :id="id" v-model="f.vat" name="vat" type="number" min="0" max="100" step="0.1" inputmode="decimal"></Champ>
      </div>
      <p class="aide">Avec un compteur principal installé, la tranche est calculée d'après sa consommation.<template v-if="woyofal"> Woyofal n'a pas de tranche 3 : le prix de la tranche 2 continue. À vérifier sur un reçu de recharge.</template></p>
    </template>
    <template v-else>
      <div class="champs">
        <Champ v-slot="{ id }" :libelle="`Hors pointe (${monnaie} par kWh)`"><input :id="id" v-model="f.off" name="off" type="number" min="0" step="0.01" inputmode="decimal"></Champ>
        <Champ v-slot="{ id }" :libelle="`Pointe, 19 h à 23 h (${monnaie} par kWh)`"><input :id="id" v-model="f.peak" name="peak" type="number" min="0" step="0.01" inputmode="decimal"></Champ>
      </div>
      <p class="aide">Le prix utilisé est la moyenne des deux, d'après la part de la consommation mesurée en heures de pointe. La prime fixe ({{ nf(c.fixedPerKw, 2) }} {{ monnaie }} par kW) est comptée avec le compteur principal.</p>
    </template>
    <p v-if="c" class="aide">Prix de la grille tarifaire de la plateforme (CRSE, 1er janvier 2026). Un administrateur peut la mettre à jour dans Grille tarifaire : elle vaut alors pour tous les sites dont les prix ne sont pas saisis ici.</p>
    <p v-if="c && avant && site.tariffInfo">Prix utilisé : <b>{{ prix(site.tariffInfo.price) }} {{ monnaie }} par kWh</b> ({{ site.tariffInfo.text }})</p>
  </FormFenetre>
</template>

<!-- Paramètres du site (configSite) : l'objectif et le tarif de la maquette, puis l'identité du site. Seul chemin d'un gestionnaire, ouvert
     aussi dans Connect Home. Seuls les champs changés partent : rien n'écrase ce qu'un autre poste vient de régler. -->
<script setup>
import { computed, reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { nf } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { lireConfig, rafraichir } from '../../etat/donnees.js';
import { relire } from '../../etat/lecture.js';
import { TYPES_SITE, monnaie, plusieursSites, site as choisi, sites } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import LogoSite from './LogoSite.vue';

const p = defineProps({ ctx: { type: Object, default: null } });
const id = p.ctx?.id || choisi.value.id;
const s = computed(() => sites.value.find((x) => x.id === id) || choisi.value);
const nombre = (v) => (v === '' || v == null ? null : Number(v));
const lu = (x) => ({ objectiveKwh: x.objectiveKwh ?? '', tariffPerKwh: (x.manualTariff !== undefined ? x.manualTariff : x.tariffPerKwh) ?? '', siteName: x.name || '', city: x.city || '', kind: x.kind || '', clientId: x.clientId || '', address: x.address || '', phone: x.phone || '' });
const avant = lu(s.value), f = reactive({ ...avant });
const abonne = computed(() => (s.value.tariffPlan ? s.value.tariffPerKwh : null));
const equivalent = computed(() => { const o = Number(f.objectiveKwh), t = Number(abonne.value ?? f.tariffPerKwh); return o > 0 && t > 0 ? `Soit environ ${nf(o * t)} ${monnaie.value} par mois au tarif actuel. ` : ''; });

async function enregistrer() {
  const b = {};
  for (const [k, v] of Object.entries(f)) {
    const net = typeof v === 'string' ? v.trim() : v;
    if (String(net) === String(avant[k])) continue;
    b[k] = k === 'objectiveKwh' || k === 'tariffPerKwh' ? nombre(net) : k === 'kind' ? net || null : net;
  }
  if (b.siteName === '') throw new Error('Donnez un nom au site');
  if (b.objectiveKwh != null && !(b.objectiveKwh >= 1)) throw new Error("Objectif : 1 kWh au moins, ou laissez vide pour ne pas en suivre");
  if (b.tariffPerKwh != null && !(b.tariffPerKwh >= 0)) throw new Error('Tarif invalide');
  if (!Object.keys(b).length) return;
  await post('/settings', { site: id, ...b });
  await lireConfig(); // la vue relue est celle du compte : un compte limité à un site n'y voit que les siens
  relire('/local-sites'); rafraichir();
  toast('Paramètres du site enregistrés');
}
</script>

<template>
  <FormFenetre titre="Paramètres du site" :texte="s.name" :envoyer="enregistrer">
    <div class="champs">
      <Champ v-slot="{ id: c }" libelle="Objectif mensuel en kWh"><input :id="c" v-model="f.objectiveKwh" name="objectiveKwh" type="number" min="1" max="10000000" step="0.1" inputmode="decimal" placeholder="aucun"></Champ>
      <Champ v-slot="{ id: c }" :libelle="`Tarif manuel en ${monnaie}/kWh`"><input :id="c" v-model="f.tariffPerKwh" name="tariffPerKwh" type="number" min="0" max="100000" step="0.01" inputmode="decimal" placeholder="non renseigné"></Champ>
    </div>
    <p class="aide no-margin">{{ equivalent }}L'objectif suit la consommation des équipements suivis, pas celle de la facture : une alerte à 80 %, une autre au dépassement. {{ abonne != null ? `Ce site suit son abonnement Senelec (${nf(abonne, 2)} ${monnaie}/kWh en ce moment) : le tarif manuel ne sert que sans abonnement.` : `Sans tarif, le coût ${plusieursSites ? "de ce site n'est pas affiché, ni celui de l'ensemble des sites" : "n'est pas affiché"}.` }}</p>
    <h3>Identité du site</h3>
    <div class="champs">
      <Champ v-slot="{ id: c }" libelle="Nom du site"><input :id="c" v-model="f.siteName" name="siteName" maxlength="60" autocomplete="off"></Champ>
      <Champ v-slot="{ id: c }" libelle="Type de site"><select :id="c" v-model="f.kind" name="kind"><option value="">Non précisé</option><option v-for="(t, k) in TYPES_SITE" :key="k" :value="k">{{ t }}</option></select></Champ>
      <Champ v-slot="{ id: c }" libelle="Ville"><input :id="c" v-model="f.city" name="city" maxlength="60" autocomplete="address-level2" placeholder="non renseignée"></Champ>
      <Champ v-slot="{ id: c }" libelle="Téléphone"><input :id="c" v-model="f.phone" name="phone" type="tel" maxlength="24" autocomplete="tel" placeholder="non renseigné"></Champ>
    </div>
    <Champ v-slot="{ id: c }" libelle="ID client" aide="Votre référence pour ce client : numéro de contrat ou de dossier. 30 signes au plus."><input :id="c" v-model="f.clientId" name="clientId" maxlength="30" autocomplete="off" placeholder="non renseigné"></Champ>
    <Champ v-slot="{ id: c }" libelle="Adresse" aide="ID client, adresse, téléphone et logo figurent en tête des rapports PDF et Excel. Un champ vide n'est pas affiché."><input :id="c" v-model="f.address" name="address" maxlength="160" autocomplete="street-address" placeholder="non renseignée"></Champ>
    <LogoSite :site="s" />
    <p class="aide no-margin">Horaires d'ouverture : Domotique, Horaires et plannings. Abonnement Senelec ou Woyofal : Énergie, Senelec et Woyofal.</p>
  </FormFenetre>
</template>

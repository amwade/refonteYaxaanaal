<!-- Ajouter un site suivi par cette passerelle, avec les bâtiments qui lui reviennent -->
<script setup>
import { computed, reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { plural } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { S, majCfg, rafraichir } from '../../etat/donnees.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { monnaie, nomSite, sites } from '../../etat/site.js';
import { toast } from '../../ui/message.js';

const locaux = useLecture('/local-sites', 60000);
const f = reactive({ name: '', hours: 'same', tariffPerKwh: (S.cfg.manualTariff !== undefined ? S.cfg.manualTariff : S.cfg.tariffPerKwh) ?? '', buildings: [] });
const batiments = computed(() => {
  const m = new Map();
  for (const x of locaux.v?.items || []) {
    if (!x.building) continue;
    const cle = x.building.toLocaleLowerCase('fr'), b = m.get(cle) || { nom: x.building, n: 0, sites: new Set() };
    b.n++; b.sites.add(nomSite(x.site)); m.set(cle, b);
  }
  return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
});
async function ajouter() {
  if (!f.name.trim()) throw new Error('Donnez un nom au site');
  const r = await post('/local-sites', { name: f.name.trim(), hours: f.hours, tariffPerKwh: f.tariffPerKwh === '' ? null : Number(f.tariffPerKwh), buildings: f.buildings });
  majCfg({ sites: r.sites }); relire('/local-sites'); rafraichir();
  toast(`Site ${nomSite(r.added)} ajouté${r.moved ? `, ${r.moved} ${plural(r.moved, 'appareil rattaché', 'appareils rattachés')}` : ''}`);
}
</script>

<template>
  <FormFenetre titre="Ajouter un site" texte="Un autre lieu suivi par cette passerelle, avec ses horaires, son tarif du kWh et sa partie du bilan mensuel. Les coupures de courant et les modules injoignables y sont jugés à part." ok="Ajouter le site" attente="Ajout…" :envoyer="ajouter">
    <Champ v-slot="{ id }" libelle="Nom du site"><input :id="id" v-model="f.name" name="name" maxlength="60" autocomplete="off" placeholder="ex. Ma maison"></Champ>
    <fieldset><legend>Horaires d'ouverture</legend>
      <label class="coche"><input v-model="f.hours" type="radio" name="hours" value="same"><span>Mêmes horaires que {{ sites[0].name }}<small>Semaine type, jours fériés et périodes copiés, à modifier ensuite dans Horaires et plannings.</small></span></label>
      <label class="coche"><input v-model="f.hours" type="radio" name="hours" value="always"><span>Toujours occupé<small>Rien n'est compté hors horaires : logement habité, local ouvert jour et nuit.</small></span></label>
    </fieldset>
    <Champ v-slot="{ id }" :libelle="`Tarif du kWh en ${monnaie}`"><input :id="id" v-model="f.tariffPerKwh" name="tariffPerKwh" type="number" min="0" max="100000" step="0.01" inputmode="decimal" placeholder="non renseigné"></Champ>
    <fieldset v-if="batiments.length"><legend>Bâtiments à rattacher à ce site (facultatif)</legend>
      <div class="defile"><label v-for="b in batiments" :key="b.nom" class="coche"><input v-model="f.buildings" type="checkbox" name="bld" :value="b.nom"><span>{{ b.nom }}<small>{{ b.n }} {{ plural(b.n, 'appareil') }} · aujourd'hui : {{ [...b.sites].join(', ') }}</small></span></label></div>
    </fieldset>
  </FormFenetre>
</template>

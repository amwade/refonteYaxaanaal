<!-- Changer des appareils de site : ils suivent ensuite les horaires de leur nouveau site -->
<script setup>
import { computed, ref, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { plural } from '../../commun/outils.js';
import { enc, post } from '../../etat/api.js';
import { lireConfig, rafraichir } from '../../etat/donnees.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { nomSite, siteId, sites } from '../../etat/site.js';
import { toast } from '../../ui/message.js';

const locaux = useLecture('/local-sites', 60000);
const vers = ref(siteId.value), coches = ref([]);
watch(vers, () => (coches.value = []));
const items = computed(() => locaux.v?.items || []);
const ici = computed(() => items.value.filter((x) => x.site === vers.value).length);
const groupes = computed(() => sites.value.filter((s) => s.id !== vers.value).map((s) => ({ s, liste: items.value.filter((x) => x.site === s.id) })).filter((g) => g.liste.length));
async function rattacher() {
  if (!coches.value.length) throw new Error('Cochez au moins un appareil');
  const r = await post(`/local-sites/${enc(vers.value)}/attach`, { ids: coches.value });
  toast(`${r.moved} ${plural(r.moved, 'appareil rattaché', 'appareils rattachés')} à ${nomSite(vers.value)}`);
  await lireConfig(); relire('/local-sites'); rafraichir();
}
</script>

<template>
  <FormFenetre titre="Rattacher des appareils" texte="Les appareils cochés suivent les horaires du site choisi. Leur consommation du mois passe dans sa partie du bilan ; les jours déjà écoulés gardent les horaires d'alors pour le hors horaires." ok="Rattacher" :envoyer="rattacher">
    <Champ v-slot="{ id }" libelle="Site" :aide="locaux.v ? `${ici} ${plural(ici, 'appareil')} déjà sur ce site.` : ''"><select :id="id" v-model="vers" name="site"><option v-for="s in sites" :key="s.id" :value="s.id">{{ s.name }}</option></select></Champ>
    <Etat v-if="!locaux.v" nu :charge="locaux.charge" :erreur="locaux.erreur" @essayer="locaux.recharger()" />
    <template v-else>
      <fieldset v-for="g in groupes" :key="`${vers}:${g.s.id}`"><legend>{{ g.s.name }}</legend>
        <div class="defile"><label v-for="x in g.liste" :key="x.id" class="coche"><input v-model="coches" type="checkbox" name="id" :value="x.id"><span>{{ x.name }}<small>{{ [x.kindLabel, [x.building, x.room].filter(Boolean).join(' › ')].filter(Boolean).join(' · ') }}</small></span></label></div>
      </fieldset>
      <p v-if="!groupes.length" class="empty">Tous les appareils sont déjà sur ce site.</p>
    </template>
  </FormFenetre>
</template>

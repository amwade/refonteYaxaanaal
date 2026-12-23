<!-- Horaires d'ouverture du site affiché (semaine type). La saisie n'est pas remplacée par une relecture : elle repart au changement de site. -->
<script setup>
import { computed, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Etat from '../../ui/Etat.vue';
import Panneau from '../../ui/Panneau.vue';
import { useEnvoi } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import Semaine from '../../blocs/Semaine.vue';
import { pourEditer, pourEnvoyer } from '../../blocs/semaine.js';
import { calTodayText } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { S, majCfg, rafraichir } from '../../etat/donnees.js';
import { calendrier, nomSite, plusieursSites, siteId } from '../../etat/site.js';

const semaine = ref(null), envoi = useEnvoi();
const deLaPasserelle = () => { const o = S.cfg.occupancy; return calendrier.value?.week || (o ? Array.from({ length: 7 }, (_, j) => (o.days.includes(j) ? [[o.start, o.end]] : [])) : null); };
const reprendre = () => { semaine.value = pourEditer(deLaPasserelle()); };
watch(() => S.cfgLue, (lue) => { if (lue && !semaine.value) reprendre(); }, { immediate: true });
const modifie = computed(() => semaine.value && JSON.stringify(semaine.value) !== JSON.stringify(pourEditer(deLaPasserelle())));
const aujourdhui = computed(() => (calendrier.value ? calTodayText(calendrier.value) : ''));
const enregistrer = () => envoi.envoyer(async () => {
  const week = pourEnvoyer(semaine.value);
  if (!week.some((r) => r.length)) throw new Error('Ouvrez au moins un jour de la semaine.');
  majCfg(await post('/settings', { site: siteId.value, week }));
  reprendre(); toast("Horaires d'ouverture enregistrés");
  await rafraichir(); // prochaines actions des équipements
});
</script>

<template>
  <Panneau titre="Horaires d’ouverture" :sous="[plusieursSites && nomSite(siteId), aujourdhui].filter(Boolean).join(' · ') || 'Semaine type du site'">
    <Etat v-if="!semaine" nu charge attente="Lecture des horaires…" />
    <form v-else novalidate @submit.prevent="enregistrer"><Semaine v-model="semaine" />
      <p class="small">Jusqu'à 3 plages par jour (par exemple 08:00 à 13:00 et 15:00 à 17:30 le vendredi). En dehors de ces plages et les jours fériés, la consommation est comptée « hors horaires » et signalée en orange. Les équipements qui suivent les horaires du site s'éteignent à chaque fermeture.</p>
      <p v-if="envoi.erreur" class="error form-erreur" role="alert">{{ envoi.erreur }}</p>
      <div class="rang"><Bouton type="submit" primaire :occupe="envoi.occupe" :disabled="!modifie">{{ envoi.occupe ? 'Enregistrement…' : 'Enregistrer les horaires' }}</Bouton><Bouton v-if="modifie" :disabled="envoi.occupe" @click="reprendre">Annuler les changements</Bouton></div></form>
  </Panneau>
</template>

<!-- Ajouter un capteur : ceux déjà associés aux modules, lus par la passerelle dans chaque module -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import Ico from '../../ui/Ico.vue';
import { toast } from '../../ui/message.js';
import ChampSite from '../../blocs/ChampSite.vue';
import ChampsLieu from '../../blocs/ChampsLieu.vue';
import { nf, plural, senValues, senWhen } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { iconeCapteur } from '../../etat/equipements.js';
import { plusieursSites, siteId } from '../../etat/site.js';
import { signal } from './textes.js';

const f = reactive({ name: '', building: '', room: '', site: siteId.value });
const res = ref(null), occupe = ref(false), choix = ref('');
const choisi = computed(() => res.value?.sensors?.find((c) => c.addr === choix.value && !c.known) || null);
async function chercher() {
  occupe.value = true;
  try { res.value = await post('/sensors/discover'); } catch (e) { res.value = { erreur: e.message }; } finally { occupe.value = false; }
}
chercher();
function choisir(c) {
  const avant = choisi.value?.name;
  choix.value = c.addr;
  // Nom proposé par le module ; lieu du module relais, le capteur est en général dans la même pièce
  if (!f.name.trim() || f.name === avant) f.name = c.name;
  const relais = S.tous.devices.find((d) => d.host === c.host);
  if (relais && !f.building.trim() && !f.room.trim()) { f.building = relais.building || ''; f.room = relais.room || ''; }
}
const faits = (c) => [c.kindLabel, senValues(c), c.values?.battery != null && `pile ${nf(c.values.battery)} %`, `relayé par ${c.module}`, signal(c.rssi) && `signal ${signal(c.rssi)}`, c.heardAt && `dernière mesure ${senWhen(c.heardAt)}`, c.known && `déjà ajouté : ${c.known}`].filter(Boolean).join(' · ');
const etat = computed(() => {
  if (occupe.value) return 'Lecture des capteurs associés à chaque module…';
  const r = res.value;
  if (!r) return '';
  if (r.erreur) return r.erreur;
  const n = r.sensors.length, connus = r.sensors.filter((c) => c.known).length;
  if (!r.modules) return "Aucun module sur la plateforme : ajoutez d'abord le module qui relaie le capteur.";
  if (!n) return `Aucun capteur associé ${r.modules > 1 ? `aux ${nf(r.modules)} modules` : 'au module'} de la plateforme.`;
  return `${nf(n)} ${plural(n, 'capteur trouvé', 'capteurs trouvés')} sur ${nf(r.modules)} ${plural(r.modules, 'module')}${connus ? `, dont ${nf(connus)} déjà ${plural(connus, 'ajouté')}` : ''}.`;
});
async function ajouter() {
  const c = choisi.value;
  if (!c) throw new Error('Choisissez un capteur dans la liste.');
  const s = await post('/sensors', { addr: c.addr, host: c.host, name: f.name.trim() || c.name, building: f.building.trim(), room: f.room.trim(), ...(plusieursSites.value ? { site: f.site } : {}) });
  toast(`${s.name} ajouté. Ses mesures sont lues toutes les ${nf(S.cfg.pollIntervalSeconds || 10)} s.`);
  await rafraichir();
}
</script>

<template>
  <FormFenetre titre="Ajouter un capteur" texte="Capteur Bluetooth (température et humidité, mouvement et luminosité) déjà associé à un module depuis l'interface web de ce module. La passerelle lit ses mesures par le module." ok="Ajouter" attente="Ajout…" :envoyer="ajouter">
    <Champ v-slot="{ id }" libelle="Nom"><input :id="id" v-model="f.name" maxlength="60" placeholder="Ex. température salle serveur" autocomplete="off"></Champ>
    <ChampsLieu v-model:batiment="f.building" v-model:piece="f.room" />
    <ChampSite v-model="f.site" />
    <section class="recherche"><div class="panel-head"><h3 class="no-margin">Capteurs associés aux modules</h3><Bouton ico="search" :occupe="occupe" @click="chercher">{{ occupe ? 'Recherche…' : 'Rechercher de nouveau' }}</Bouton></div>
      <p class="small" role="status">{{ etat }}</p>
      <div v-if="!occupe && res && !res.erreur" class="defile">
        <div v-for="c in res.sensors" :key="c.addr" class="site-row" :class="{ choisie: choix === c.addr }"><div class="cell-flex"><span class="device-logo"><Ico :n="iconeCapteur(c)" /></span><div><b>{{ c.name }}</b><span class="small">{{ faits(c) }}</span></div></div>
          <Bouton v-if="!c.known" :primaire="choix === c.addr" :aria-pressed="choix === c.addr" @click="choisir(c)">{{ choix === c.addr ? 'Choisi' : 'Choisir' }}</Bouton></div>
        <p v-for="e in res.errors || []" :key="e.module" class="small warn">{{ e.module }} : {{ e.error }}</p>
        <p v-if="res.modules && !res.sensors.length" class="small">Associez le capteur au module depuis l'interface web du module (ajout d'un appareil Bluetooth, le capteur à moins de 10 m environ), puis relancez la recherche.</p>
      </div></section>
  </FormFenetre>
</template>

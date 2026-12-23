<!-- Alarme et vidéo liées (gestionnaire) : caméras de chaque zone, et images gardées à chaque intrusion -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { plural } from '../../commun/outils.js';
import { del, enc } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { surSite } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { image, instant } from './intrusions.js';

const l = useLecture('/intrusions', 30000), occupe = ref('');
const alarmes = computed(() => (l.v?.alarms || []).filter(surSite)), evenements = computed(() => (l.v?.events || []).filter(surSite));
const liees = (a) => { const n = a.zones.filter((z) => z.cameras.length).length; return !a.zones.length ? 'Zones non lues : centrale injoignable.' : `${n} ${plural(n, 'zone')} ${plural(n, 'liée')} à une caméra, sur ${a.zones.length}`; };
async function retirer(e) {
  occupe.value = e.id;
  try { l.poser(await del(`/intrusions/${enc(e.id)}`)); toast("Images de l'intrusion supprimées"); } catch (x) { toast(x.message); } finally { occupe.value = ''; }
}
</script>

<template>
  <template v-if="alarmes.length || evenements.length || l.erreur">
    <SectionTitre titre="Alarme et vidéo liées" />
    <Panneau><p class="small no-margin">Quand une zone liée déclenche l'alarme, la passerelle prend une image de chaque caméra liée, puis une seconde 10 s plus tard. Elle les envoie avec l'alerte aux destinataires de l'alarme et les garde 30 jours (50 événements au plus).</p>
      <p v-if="l.erreur" class="bad small" role="alert">{{ l.erreur }}</p>
      <LigneReglage v-for="a in alarmes" :key="a.id" :titre="a.name" :texte="l.v.cameras.length ? liees(a) : 'Aucune caméra sur cette passerelle : ajoutez-en dans Vidéosurveillance.'"><Bouton ico="link" :disabled="!l.v.cameras.length || !a.zones.length" @click="ouvrir('lier-cameras', { id: a.id })">Lier des caméras</Bouton></LigneReglage></Panneau>
    <SectionTitre titre="Intrusions récentes" />
    <Tableau titre="Intrusions récentes" :cols="['Date', 'Centrale et zone', 'Images', 'Envoi', { t: 'Action', cache: true }]" :nombre="evenements.length" vide="Aucune intrusion enregistrée. Les images apparaissent ici dès qu'une zone liée déclenche l'alarme."><tr v-for="e in evenements" :key="e.id">
      <td>{{ instant(e.ts) }}</td><td class="sec-nom">{{ e.alarmName }}{{ e.subsystemName ? ` · ${e.subsystemName}` : '' }}<small class="small sec-sous">{{ e.zones.map((z) => z.name).join(', ') }}</small></td>
      <td><div class="sec-images"><template v-for="s in e.shots" :key="s.n"><button v-if="s.ok" type="button" class="sec-image" :aria-label="`Agrandir : ${s.camName}, ${s.at ? `${s.at} s plus tard` : 'au déclenchement'}`" @click="ouvrir('image-intrusion', { e, n: s.n })"><img :src="image(e, s.n)" alt="" loading="lazy" width="96" height="54"></button><span v-else class="small">{{ s.camName }} : {{ s.error || 'indisponible' }}</span></template></div></td>
      <td>{{ e.sent ? 'Envoyées' : 'Non envoyées' }}</td><td class="droite"><BoutonConfirme ico="trash" question="Supprimer les images ?" :occupe="occupe === e.id" @confirme="retirer(e)">Supprimer</BoutonConfirme></td></tr></Tableau>
  </template>
</template>

<!-- Réglages de la reconnaissance : marche, ce que chaque caméra repère, alertes hors horaires, conservation -->
<script setup>
import { computed, ref } from 'vue';
import Etat from '../../ui/Etat.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import Tableau from '../../ui/Tableau.vue';
import { toast } from '../../ui/message.js';
import { nf, plural } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { quand } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';

const COLONNES = [['personne', 'Personnes'], ['animal', 'Animaux'], ['vehicule', 'Véhicules'], ['plaque', 'Plaques']];
const ALERTES = [['personne', 'Une personne est vue'], ['animal', 'Un animal est vu'], ['inconnu', 'Une plaque non enregistrée est lue']];
const lecture = useLecture('/detection', 5000);
const r = computed(() => lecture.v), erreur = ref(''), occupe = ref(false), tour = ref(0);
const modifiable = computed(() => droits.gerer && !occupe.value);
const marche = computed(() => {
  const { moteur: m, actif, cameras } = r.value;
  if (!m.installe) return "Le moteur de reconnaissance n'est pas installé sur la passerelle. Dans un terminal, depuis le dossier du projet : bash backend/ia/installer.sh, puis relancez la passerelle.";
  if (actif && !cameras.some((c) => Object.values(c.choix).some(Boolean))) return 'Cochez au moins une case dans le tableau ci-dessous.';
  if (actif && m.images) return `Chaque caméra est regardée environ toutes les ${nf(Math.max(1, m.cycle / 1000), 1)} s ; une image est analysée en ${nf(m.ms / 1000, 2)} s.`;
  return "La reconnaissance tourne tant que l'ordinateur de la passerelle est allumé et sur le même réseau que les caméras. En veille, rien n'est vu.";
});
const jours = computed(() => [...new Set([1, 7, 15, 30, 60, 90, r.value.joursGardes])].sort((a, b) => a - b));
const etatCamera = (c) => (!c.image ? ['warn', 'Sans image fixe'] : c.erreur ? ['bad', c.erreur] : c.online === false ? ['', 'Hors ligne'] : c.derniere && r.value.actif ? ['', `Vue ${quand(c.derniere)}`] : null);

async function regler(corps, message) {
  occupe.value = true; erreur.value = '';
  try { lecture.poser(await post('/detection', corps)); if (message) toast(message); } catch (e) { erreur.value = e.message; }
  occupe.value = false; tour.value++; // refus : les cases reprennent l'état de la passerelle
}
const cocher = (c, genre, v) => regler({ cameras: { [c.id]: { ...c.choix, [genre]: v } } });
function colonne(genre) {
  const v = !r.value.cameras.every((c) => c.choix[genre]);
  regler({ cameras: Object.fromEntries(r.value.cameras.map((c) => [c.id, { ...c.choix, [genre]: v }])) });
}
</script>

<template>
  <Etat v-if="!r" :charge="lecture.charge" :erreur="lecture.erreur" attente="Lecture des réglages…" @essayer="lecture.recharger()" />
  <div v-else class="pile">
    <p v-if="erreur" class="error form-erreur" role="alert">{{ erreur }}</p>
    <Panneau titre="Marche"><LigneReglage titre="Reconnaissance sur les images"><template #texte><span :class="{ warn: !r.moteur.installe }">{{ marche }}</span><span v-if="r.moteur.erreur" class="bad vid-suite" role="alert">Moteur : {{ r.moteur.erreur }}</span></template><Interrupteur v-if="r.moteur.installe" :actif="r.actif" libelle="Reconnaissance sur les images" :disabled="!modifiable" @basculer="regler({ actif: $event }, $event ? 'Reconnaissance activée' : 'Reconnaissance arrêtée')" /></LigneReglage></Panneau>
    <Panneau titre="Ce que chaque caméra repère" sous="Plaques : seulement pour une caméra qui voit l'arrière ou l'avant des véhicules de près. Une plaque lue de loin ou de biais est fausse ou illisible.">
      <div v-if="droits.gerer && r.cameras.length" class="rang vid-colonnes"><span class="small">Tout cocher ou décocher :</span><button v-for="[g, l] in COLONNES" :key="g" type="button" class="segment" :disabled="!modifiable" @click="colonne(g)">{{ l }}</button></div>
      <Tableau :key="tour" class="vid-choix" nu titre="Ce que chaque caméra repère" :cols="['Caméra', ...COLONNES.map((c) => c[1])]" :nombre="r.cameras.length" vide="Aucune caméra."><tr v-for="c in r.cameras" :key="c.id"><td class="texte"><b>{{ c.name }}</b><span v-if="etatCamera(c)" class="small vid-suite" :class="etatCamera(c)[0]">{{ etatCamera(c)[1] }}</span></td><td v-for="[g, l] in COLONNES" :key="g"><label class="coche vid-coche"><input type="checkbox" :checked="c.choix[g]" :disabled="!modifiable || !c.image" :aria-label="`${l}, ${c.name}`" @change="cocher(c, g, $event.target.checked)"></label></td></tr></Tableau>
    </Panneau>
    <Panneau titre="Alertes hors horaires" sous="En dehors des horaires du site, envoyées aux destinataires des alertes de vidéosurveillance."><LigneReglage v-for="[g, l] in ALERTES" :key="g" :titre="l"><Interrupteur :actif="Boolean(r.alertes[g])" :libelle="l" :disabled="!modifiable" @basculer="regler({ alertes: { [g]: $event } })" /></LigneReglage><p v-if="!r.envoi" class="small warn">L'envoi des alertes est désactivé : il se règle dans Alertes, Destinataires.</p></Panneau>
    <Panneau titre="Conservation"><LigneReglage titre="Garder les détections et leurs images" texte="Les images de personnes et les plaques sont des données personnelles. Avant un usage réel, déclarez le traitement à la CDP (loi n° 2008-12) et affichez que le site est filmé."><select :key="tour" class="champ" :value="r.joursGardes" aria-label="Durée de conservation" :disabled="!modifiable" @change="regler({ joursGardes: Number($event.target.value) }, 'Durée de conservation enregistrée')"><option v-for="n in jours" :key="n" :value="n">{{ nf(n) }} {{ plural(n, 'jour') }}</option></select></LigneReglage></Panneau>
  </div>
</template>

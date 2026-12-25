<!-- Fiche courte de l'équipement d'un repère : état, mesures datées, réglage, Allumer ou Éteindre. La même dans la liste et sur la vue (téléphone, plein écran). -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Ico from '../../ui/Ico.vue';
import ReglageNiveau from '../../blocs/ReglageNiveau.vue';
import { basculer } from '../../etat/relais.js';
import { droits } from '../../etat/session.js';
import { ouvrir } from '../../ui/fenetres.js';

const p = defineProps({ x: { type: Object, required: true } });
const commandable = computed(() => droits.commander && p.x.d?.relay);
const marche = computed(() => p.x.on === true);
</script>

<template>
  <div class="jumeau-fiche">
    <p v-if="x.phrase && !x.attente" class="no-margin">{{ x.phrase }}<template v-if="x.d.name !== x.nom"> · {{ x.d.name }}</template></p>
    <p v-else-if="x.attente" class="no-margin" role="status">Commande envoyée : l'état changera quand le module l'aura confirmée.</p>
    <p v-if="x.d?.guarded" class="jumeau-protege"><Ico n="lock" :s="15" /><span>Protégé contre les arrêts : aucun arrêt groupé, planning, scénario ni délestage ne l'éteint.</span></p>
    <dl v-if="x.mesures.length" class="jumeau-mesures"><div v-for="[nom, valeur, de] in x.mesures" :key="nom + de"><dt>{{ nom }}</dt><dd>{{ valeur }}<small v-if="de">{{ de }}</small></dd></div></dl>
    <p v-if="x.role === 'tv' && x.d" class="small no-margin">La puissance dit si le téléviseur consomme ; son propre état (chaîne, veille) n'est pas fourni par le module.</p>
    <ReglageNiveau v-if="x.d" :d="x.d" />
    <div class="rang"><Bouton v-if="commandable" ico="power" :primaire="!marche" :occupe="x.attente" :disabled="x.on === null" @click="basculer({ kind: 'dev', id: x.d.id, sub: x.d.channel, on: marche, label: x.d.name })">{{ x.attente ? 'En attente…' : marche ? 'Éteindre' : 'Allumer' }}</Bouton>
      <Bouton v-if="x.d || x.s" ico="info" @click="ouvrir(x.d ? 'equipement' : 'capteur', { id: (x.d || x.s).id })">{{ x.d ? 'Fiche de l’équipement' : 'Fiche du capteur' }}</Bouton><slot /></div>
  </div>
</template>

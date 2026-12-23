<!-- Contrôle d'accès (cas « access » de la maquette) : portes, passages. Dessous : chiffres, pointage (supervision), personnes, terminaux. -->
<script setup>
import { computed, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import { nf } from '../../commun/outils.js';
import { SUPERVISION } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { compteLimite, droits } from '../../etat/session.js';
import { site } from '../../etat/site.js';
import { aller, visible } from '../../coque/navigation.js';
import { ouvrir } from '../../ui/fenetres.js';
import { compter, useTerminaux, verifierAttente } from './acces.js';
import Passages from './Passages.vue';
import Personnes from './Personnes.vue';
import PointageJour from './PointageJour.vue';
import Porte from './Porte.vue';
import Terminaux from './Terminaux.vue';

const t = useTerminaux();
const gestion = computed(() => droits.gerer && !compteLimite.value && Boolean(t.l.v) && !t.limite);
const personnes = useLecture(() => (gestion.value ? '/access/users' : ''), 3000);
watch(() => personnes.v, (l) => { if (Array.isArray(l)) verifierAttente(l); });
const c = computed(() => t.l.v?.counts), enLigne = computed(() => t.liste.filter((x) => x.online).length);
const pct = (n, total) => (total ? `${nf(Math.round((n / total) * 100))} %` : '–');
const chiffres = computed(() => [["Passages aujourd'hui", nf(c.value.today), 'autorisés ou refusés'], ["Refus aujourd'hui", nf(c.value.refusedToday), c.value.today ? `${pct(c.value.refusedToday, c.value.today)} des passages` : '–', c.value.refusedToday ? 'warn' : ''],
  ['Terminaux en ligne', nf(enLigne.value), `sur ${nf(t.liste.length)}`], ['Personnes enregistrées', nf(c.value.users), compter(c.value.active, 'active')],
  ...(SUPERVISION ? [] : [['Visages enregistrés', nf(c.value.face), pct(c.value.face, c.value.users)], ['Empreintes', nf(c.value.finger), c.value.finger > 1 ? 'personnes' : 'personne']])]);
</script>

<template>
  <Entete titre="Contrôle d’accès" :sous="`Portes et passages · ${site.name}`" />
  <Etat v-if="!t.l.v" :charge="t.l.charge" :erreur="t.l.erreur" attente="Lecture des terminaux…" @essayer="t.l.recharger()" />
  <template v-else>
    <Panneau v-if="!t.liste.length" titre="Portes"><LigneReglage titre="Serrure" texte="Aucun terminal d'accès sur ce site."><Bouton v-if="droits.administrer" ico="plus" primaire @click="ouvrir('ajouter-terminal', {})">Ajouter un terminal</Bouton></LigneReglage></Panneau>
    <div v-else :class="t.liste.length > 2 ? 'security-grid' : 'pile'"><Porte v-for="x in t.liste" :key="x.id" :t="x" /></div>
    <p v-if="t.limite" class="small" role="status">Contenu non autorisé depuis Internet : seul l'état des terminaux est visible. Les passages, les personnes et les commandes ne sont pas disponibles.</p>
    <Passages v-else :terminaux="t.liste" />
    <Panneau v-if="!t.limite" class="espace-haut" titre="Chiffres du contrôle d’accès"><template v-if="visible('reports')" #tete><button type="button" class="text-btn" @click="aller('reports')">Exporter le journal</button></template>
      <div v-if="c" class="meter-totals bilan"><div v-for="[l, v, d, ton] in chiffres" :key="l"><span>{{ l }}</span><strong :class="ton">{{ v }}</strong><span class="small">{{ d }}</span></div></div><p v-else class="small no-margin">Les totaux ne sont pas donnés à ce compte.</p></Panneau>
    <PointageJour v-if="SUPERVISION && !compteLimite && !t.limite" />
    <Personnes v-if="gestion" :lecture="personnes" :terminaux="t.l.v.terminals" />
    <Terminaux v-if="!SUPERVISION" :t="t" />
  </template>
</template>

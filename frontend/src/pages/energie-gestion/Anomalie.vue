<!-- Une anomalie : constat chiffré, décision, courbe des 35 derniers jours avec sa référence, coût estimé -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Courbe from '../../ui/Courbe.vue';
import Etat from '../../ui/Etat.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import { nf } from '../../commun/outils.js';
import { SUPERVISION, enc, post } from '../../etat/api.js';
import { equipements } from '../../etat/donnees.js';
import { lieu } from '../../etat/equipements.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { ouvrir, useEnvoi } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { CONSIGNE } from './anomalies.js';
import { jour } from './textes.js';

const p = defineProps({ a: { type: Object, required: true }, monnaie: { type: String, default: 'FCFA' } });
const emit = defineEmits(['change']);
const dev = computed(() => (p.a.kind === 'device' ? equipements.value.find((d) => d.id === p.a.target) : null) || null);
const statut = computed(() => (p.a.status === 'open' ? `Ouverte depuis le ${jour(p.a.since || p.a.openedAt)}` : p.a.ignoredUntil ? `Ignorée jusqu'au ${jour(p.a.ignoredUntil)}` : 'Ignorée définitivement'));
const texte = computed(() => [statut.value, p.a.status === 'open' ? CONSIGNE[p.a.rule] : !SUPERVISION && p.a.ignoreReason && `motif : ${p.a.ignoreReason}`].filter(Boolean).join(' · '));
// L'état de marche d'un relais n'a pas de courbe
const c = useLecture(() => (p.a.rule === 'sansconso' ? '' : `/anomalies/${enc(p.a.id)}/series`), 0);
const pts = computed(() => c.v?.points || []), mesures = computed(() => pts.value.filter((x) => x.v != null).length);
const dec = computed(() => (['kW', 'h'].includes(c.v?.unit) ? 1 : 0));
const series = computed(() => [{ nom: 'Mesuré', points: pts.value.map((x) => [x.ts, x.v]) }]);
const bandes = computed(() => pts.value.filter((x) => x.flagged).map((x) => ({ de: x.ts - 43200000, a: x.ts + 43200000, titre: 'Jours concernés' })));
const lignes = computed(() => (c.v?.reference != null ? [{ v: c.v.reference, nom: `Référence ${nf(c.v.reference, dec.value)} ${c.v.unit}`, couleur: '#94a3b8' }] : []));
const envoi = useEnvoi();
const decider = (chemin, corps, fait) => envoi.envoyer(async () => { await post(chemin, corps); toast(fait); relire('/anomalies'); emit('change'); });
</script>

<template>
  <Panneau :titre="a.label" :sous="[a.name, dev && lieu(dev)].filter(Boolean).join(' · ')"><template v-if="dev" #tete><button type="button" class="text-btn" @click="ouvrir('equipement', { id: dev.id })">Voir l'équipement</button></template>
    <LigneReglage :titre="a.text" :texte="texte"><div v-if="droits.gerer" class="rang gestion-rang"><template v-if="a.status === 'open'"><Bouton ico="clock" :occupe="envoi.occupe" @click="decider(`/anomalies/${enc(a.id)}/ignore`, { days: 7, reason: '' }, 'Anomalie ignorée pendant 7 jours')">Ignorer 7 jours</Bouton><button type="button" class="text-btn" @click="ouvrir('anomalie-ignorer', { a })">Autre durée</button></template>
      <Bouton v-else ico="clock" :occupe="envoi.occupe" @click="decider(`/anomalies/${enc(a.id)}/reopen`, {}, 'Anomalie rouverte')">Rouvrir</Bouton></div></LigneReglage>
    <p v-if="envoi.erreur" class="bad small" role="alert">{{ envoi.erreur }}</p>
    <p v-if="a.monthlyKwh != null && a.status === 'open'" class="small">Coût estimé si cela continue : <b>{{ nf(a.monthlyKwh) }} kWh</b><template v-if="a.monthlyCost != null">, <b>{{ nf(a.monthlyCost) }} {{ monnaie }}</b></template> par mois (estimation prudente).</p>
    <template v-if="a.rule !== 'sansconso'"><Etat v-if="!c.v" nu :charge="c.charge" :erreur="c.erreur && 'Courbe indisponible pour le moment.'" attente="Lecture de la courbe…" @essayer="c.recharger()" />
      <Courbe v-else-if="mesures >= 2" :series="series" :unite="c.v.unit || ''" :dec="dec" :bandes="bandes" :lignes="lignes" :hauteur="160" :resume="`${a.label}, ${a.name} : ${mesures} jours mesurés, ${bandes.length} concernés`" /><p v-else class="small">Pas assez de points pour tracer une courbe.</p></template>
  </Panneau>
</template>

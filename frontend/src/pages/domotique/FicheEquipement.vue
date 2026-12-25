<!-- Fiche d'un équipement : état et commandes, mesures, courbe, puis planning et module (espace client). Lecture seule sans droit. -->
<script setup>
import { computed, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Courbe from '../../ui/Courbe.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import Ico from '../../ui/Ico.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import Segments from '../../ui/Segments.vue';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { aller } from '../../coque/navigation.js';
import { cap1, dur, hhmm, kwh, nf, uptime } from '../../commun/outils.js';
import { SUPERVISION, enc, post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { enMarche, estVolet, etatCourt, etatLong, lieu, protocole } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { basculer, cleRelais, enCours, reglerNiveau } from '../../etat/relais.js';
import { compteLimite, droits } from '../../etat/session.js';
import { monnaie, siteDe, sites } from '../../etat/site.js';
import { copieModule, etatLien, notesEquipement, planRegle, planSuite, surReseau } from './textes.js';
import { bandesHors, pasReleve, tranches } from './series.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const d = computed(() => S.tous.devices.find((x) => x.id === p.ctx.id) || null);
const s = computed(() => d.value?.status || {});
const client = !SUPERVISION;
const sous = computed(() => [d.value.typeLabel, lieu(d.value), d.value.modelLabel, d.value.firmware && `version ${d.value.firmware}`].filter(Boolean).join(' · '));
const notes = computed(() => notesEquipement(d.value, { client }));

// Commandes
const occupe = computed(() => enCours.has(cleRelais('dev', d.value.id, d.value.channel)));
const niveau = ref(d.value?.level ?? 0);
watch(() => d.value?.level, (v) => { niveau.value = v ?? 0; });
const regler = (v) => reglerNiveau(d.value, v).finally(() => { niveau.value = d.value?.level ?? 0; });
const reglable = computed(() => droits.commander && d.value.online && d.value.control);
const curseur = computed(() => d.value.level != null && (!estVolet(d.value) || d.value.cover?.canPosition));

// Mesures du moment et du jour ; une valeur que le module ne donne pas reste un tiret
const tarif = computed(() => { const x = sites.value.find((y) => y.id === siteDe(d.value)); return (x?.main ? S.cfg.tariffPerKwh : x?.tariffPerKwh) ?? null; });
const u = (v, dec, unite) => (v == null || !Number.isFinite(Number(v)) ? '–' : `${nf(v, dec)} ${unite}`.trim());
const mesures = computed(() => {
  const x = d.value, ici = (v) => (x.online ? v : null);
  return [
    ['Puissance', u(ici(s.value.apower), 1, 'W')], ['Tension', u(ici(s.value.voltage), 1, 'V')], ['Courant', u(ici(s.value.current), 3, 'A')],
    ['Fréquence', u(ici(s.value.freq), 1, 'Hz')], ['Facteur de puissance', u(ici(s.value.pf), 2, '')], ['Température du module', u(ici(s.value.tempC), 1, '°C')],
    ['Énergie aujourd’hui', `${kwh(x.todayWh)} kWh`], ...(tarif.value ? [['Coût estimé du jour', `${nf((x.todayWh / 1000) * tarif.value)} ${monnaie.value}`]] : []),
    [`Hier à ${hhmm(Date.now())}`, `${kwh(x.yesterdaySameTimeWh)} kWh`], ['Hors horaires, 24 h', `${kwh(x.offHours24hWh)} kWh`],
    ['Temps de marche du jour', dur(x.onMinutesToday)], ['Module en marche depuis', x.online && s.value.uptime != null ? uptime(s.value.uptime) : '–']
  ];
});

// Courbe
const MESURES = { avgPower: ['Puissance', 'W', 1], energyWh: ['Énergie', 'Wh', 1], voltage: ['Tension', 'V', 1], current: ['Courant', 'A', 2], tempC: ['Température', '°C', 1] };
const PERIODES = [[6, '6 h'], [24, '24 h'], [168, '7 jours'], [720, '30 jours']];
const mesure = ref('avgPower'), heures = ref(24);
const historique = useLecture(() => (d.value ? `/devices/${enc(p.ctx.id)}/history?hours=${heures.value}` : ''), 60000);
const serie = computed(() => tranches(historique.v, heures.value, heures.value > 168 ? 3600000 : pasReleve(), { avgPower: 'moyenne', energyWh: 'somme', voltage: 'moyenne', current: 'moyenne', tempC: 'moyenne' }));
const bandes = computed(() => bandesHors(serie.value.de, serie.value.a));
const legende = computed(() => { const [nom, unite] = MESURES[mesure.value], n = serie.value.n; return `${nom} (${unite}) par tranche de ${serie.value.pas === 3600000 ? '1 h' : `${serie.value.pas / 60000} min`} · ${nf(n)} ${n > 1 ? 'tranches mesurées' : 'tranche mesurée'} sur la période`; });

// Espace client : anomalie en cours, planning, module, autres relais
const anomalies = useLecture(() => (client && droits.operer && !compteLimite.value ? '/anomalies' : ''), 0);
const anomalie = computed(() => anomalies.v?.items?.find((x) => x.status === 'open' && x.severity === 'warning' && x.target === p.ctx.id) || null);
const copie = computed(() => copieModule(d.value));
const planning = computed(() => [cap1(planSuite(d.value)), d.value.autoOffAt && `arrêt chaque jour à ${d.value.autoOffAt}`, copie.value.court].filter(Boolean).join(' · ') || 'Aucune action programmée.');
const module = computed(() => {
  const x = d.value;
  return [x.internet ? `Par Internet, ${etatLien(x)}` : x.host, x.boxName && `boîtier « ${x.boxName} »`, x.channelCount > 1 && `relais ${x.channel + 1} sur ${x.channelCount}`, !x.internet && (x.protected ? 'protégé par mot de passe' : 'sans mot de passe'),
    !x.relay && !estVolet(x) && 'mesure seule, sans relais', x.codeLock && 'code de commande posé', x.onThresholdW != null && `seuil de marche ${nf(x.onThresholdW, 1)} W`].filter(Boolean).join(' · ');
});
const manquants = computed(() => (client ? d.value.missingChannels || [] : []));
const ajout = ref(false);
async function ajouterRelais() {
  ajout.value = true;
  try {
    const r = await post(`/devices/${enc(p.ctx.id)}/channels`);
    toast(`${r.added.length > 1 ? `${r.added.length} relais ajoutés` : `${r.added[0].name} ajouté`} : renommez-les avec « Modifier »`);
    await rafraichir();
  } catch (e) { toast(e.message); } finally { ajout.value = false; }
}
</script>

<template>
  <Fenetre v-if="!d" titre="Équipement introuvable" texte="Il n'est plus sur la plateforme, ou votre compte n'y a pas accès."><template #actions><Bouton @click="fermer">Fermer</Bouton></template></Fenetre>
  <Fenetre v-else large :titre="d.name" :texte="sous">
    <LigneReglage titre="État" :texte="etatLong(d)">
      <Interrupteur v-if="d.relay" :actif="enMarche(d)" :libelle="d.name" :disabled="!d.online" :occupe="occupe" @basculer="basculer({ kind: 'dev', id: d.id, sub: d.channel, on: enMarche(d), label: d.name })" />
      <Pastille v-else :ton="etatCourt(d).ton">{{ etatCourt(d).texte }}</Pastille>
    </LigneReglage>
    <LigneReglage v-if="d.control" :titre="estVolet(d) ? 'Ouverture' : 'Luminosité'" :texte="d.level == null ? (estVolet(d) ? 'Position inconnue : volet pas encore calibré.' : 'Intensité inconnue.') : `${nf(niveau)} %`">
      <div v-if="reglable" class="rang dom-reglage"><input v-if="curseur" type="range" min="0" max="100" :value="niveau" :aria-label="`${d.name}, ${estVolet(d) ? 'ouverture' : 'luminosité'}`" @input="niveau = Number($event.target.value)" @change="regler(Number($event.target.value))">
        <template v-if="estVolet(d)"><Bouton ico="up" @click="regler('open')">Ouvrir</Bouton><Bouton ico="stop" @click="regler('stop')">Arrêter</Bouton><Bouton ico="down" @click="regler('close')">Fermer</Bouton></template></div>
    </LigneReglage>
    <p v-for="[ton, ico, texte] in notes" :key="texte" class="dom-note" :class="ton"><Ico :n="ico" :s="16" /><span>{{ texte }}</span></p>
    <p v-if="anomalie" class="dom-note warn"><Ico n="warning" :s="16" /><span>Anomalie en cours : {{ anomalie.label.toLowerCase() }}, depuis le {{ new Date(anomalie.since || anomalie.openedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) }}. <button type="button" class="text-btn" @click="aller('anomalies')">Voir les anomalies</button></span></p>
    <div v-if="manquants.length && droits.administrer" class="rang"><Bouton ico="plus" :occupe="ajout" @click="ajouterRelais">Ajouter {{ manquants.length > 1 ? 'les autres relais' : `le relais ${manquants[0] + 1}` }}</Bouton></div>

    <h3>Mesures</h3>
    <div class="meter-totals bilan"><div v-for="[l, v] in mesures" :key="l"><span>{{ l }}</span><strong>{{ v }}</strong></div></div>

    <h3>Historique</h3>
    <div class="rang dom-choix"><Segments v-model="mesure" libelle="Mesure" :options="Object.entries(MESURES).map(([k, m]) => [k, m[0]])" /><Segments v-model="heures" class="pousse" libelle="Période" :options="PERIODES" /></div>
    <Etat v-if="!historique.v" nu :charge="historique.charge" :erreur="historique.erreur" attente="Lecture de l'historique…" @essayer="historique.recharger()" />
    <template v-else><Courbe :series="[{ nom: MESURES[mesure][0], points: serie.points[mesure], aire: mesure !== 'voltage' && mesure !== 'tempC' }]" :unite="MESURES[mesure][1]" :dec="MESURES[mesure][2]" :min="mesure === 'voltage' || mesure === 'tempC' ? null : 0" :de="serie.de" :a="serie.a" :bandes="bandes" :resume="`${MESURES[mesure][0]} de ${d.name}`">Pas encore de mesure sur cette période.</Courbe>
      <p class="small">{{ legende }}</p></template>

    <template v-if="client && droits.operer">
      <h3>{{ d.relay ? 'Planning et module' : 'Module' }}</h3>
      <LigneReglage v-if="d.relay" :titre="planRegle(d)"><template #texte><span :class="{ bad: copie.mal }" :title="copie.texte || d.planningText || undefined">{{ planning }}</span></template><div class="rang"><Bouton ico="clock" @click="ouvrir('arret-equipement', { id: d.id })">Programmer l'arrêt</Bouton><Bouton v-if="droits.gerer" ico="calendar" @click="ouvrir('planning', { id: d.id })">Planning</Bouton></div></LigneReglage>
      <LigneReglage v-if="d.relay && (d.guarded || droits.administrer)" titre="Protection contre les arrêts" :texte="d.guarded ? 'Protégé : aucun arrêt groupé, planning, scénario ni délestage ne l’éteint. Une alerte part s’il s’éteint, ne répond plus ou ne consomme plus.' : 'Non protégé. À poser sur un réfrigérateur ou un serveur, qui marche en continu.'"><Bouton v-if="droits.administrer" ico="lock" @click="ouvrir('protection', { id: d.id })">{{ d.guarded ? 'Régler' : 'Protéger' }}</Bouton></LigneReglage>
      <LigneReglage :titre="protocole(d)" :texte="module"><Bouton v-if="surReseau(d) && droits.administrer" ico="external" :href="`http://${d.host}`" target="_blank" rel="noopener noreferrer">Page du module</Bouton></LigneReglage>
    </template>
    <template #actions><Bouton v-if="client && droits.gerer" ico="edit" @click="ouvrir('modifier-equipement', { id: d.id })">Modifier</Bouton><Bouton primaire @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>

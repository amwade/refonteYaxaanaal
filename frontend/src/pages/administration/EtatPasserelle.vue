<!-- Contrôles de la passerelle : disque, base, envoi des alertes, certificat, vidéo, démarrages ; seuils du disque -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { dur, nf, plural } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';
import { dateHeure } from './passerelles.js';

const lu = useLecture('/health', 30000), v = computed(() => lu.v);
const f = reactive({ warn: '', crit: '' }), occupe = ref(false), erreur = ref('');
watch(() => JSON.stringify(v.value?.settings), () => { if (v.value) Object.assign(f, { warn: v.value.settings.diskWarnPct, crit: v.value.settings.diskCritPct }); }, { immediate: true });
const NIVEAUX = { critical: ['bad', 'Critique'], warning: ['warn', 'À surveiller'] }, niveau = (l) => NIVEAUX[l] || ['good', 'Normal'];
// [contrôle, mesure, état] ; sans état : rien à juger
const lignes = computed(() => {
  const x = v.value;
  return [
    ['Disque', x.disk ? `${nf(x.disk.freePct, 1)} % libre (${nf(x.disk.freeGb, 1)} Go sur ${nf(x.disk.totalGb, 1)} Go)` : 'Mesure indisponible', x.disk && niveau(x.disk.level)],
    ['Base de données', !x.base ? 'Fichiers sur le disque, pas de base' : x.base.pending ? `${nf(x.base.pending)} ${plural(x.base.pending, 'écriture')} en attente` : 'À jour', x.base && niveau(x.base.level)],
    ...(x.delivery.length ? x.delivery.map((d) => [`Envoi des alertes (${d.channel === 'telegram' ? 'Telegram' : 'e-mail'})`, d.failing ? `${nf(d.failing)} sur ${nf(d.recipients)} ${plural(d.recipients, 'destinataire')} sans réception` : `${nf(d.recipients)} ${plural(d.recipients, 'destinataire')}, aucun échec`, niveau(d.failing && 'warning')]) : [['Envoi des alertes', 'Aucun destinataire', null]]),
    ['Certificat HTTPS', x.cert ? `Valable jusqu'au ${new Date(x.cert.validTo).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} (${x.cert.days < 0 ? 'expiré' : `${nf(x.cert.days)} ${plural(x.cert.days, 'jour')}`})` : 'HTTPS non actif', x.cert && niveau(x.cert.level)],
    ...(x.video ? [['Service vidéo', x.video.running ? 'En marche' : x.video.error || 'Arrêté', niveau(!x.video.running && 'warning')]] : []),
    ['Dernier démarrage', `${dateHeure(x.startedAt)}, en marche depuis ${dur(x.uptimeMin)}`, null],
    ['Démarrages en 24 h', `${nf(x.starts.count24h)}, hors relances demandées`, niveau(x.starts.count24h > 3 && 'warning')]];
});
async function enregistrer() {
  erreur.value = '';
  const w = Number(f.warn), c = Number(f.crit);
  if (!(w >= 1 && w <= 50 && c >= 1 && c < w)) { erreur.value = 'Seuils de 1 à 50 %, le seuil critique sous celui d\'avertissement'; return; }
  occupe.value = true;
  try { lu.poser(await post('/health/settings', { diskWarnPct: w, diskCritPct: c })); toast('Seuils de disque enregistrés'); } catch (e) { erreur.value = e.message; } finally { occupe.value = false; }
}
</script>

<template>
  <SectionTitre titre="État de la passerelle" />
  <Etat v-if="!v" :charge="lu.charge" :erreur="lu.erreur" @essayer="lu.recharger()" />
  <div v-else id="etat-passerelle" class="panel">
    <p class="small no-margin">Contrôles faits toutes les 15 secondes. Une anomalie qui dure apparaît dans les alertes et part aux destinataires. Éteinte, la passerelle ne peut pas prévenir : la console centrale signale un site muet.</p>
    <LigneReglage v-for="[t, x, e] in lignes" :key="t" :titre="t" :texte="x"><Pastille v-if="e" :ton="e[0]">{{ e[1] }}</Pastille></LigneReglage>
    <form novalidate @submit.prevent="enregistrer"><div class="champs"><Champ v-slot="{ id }" libelle="Disque : avertir sous (% libre)"><input :id="id" v-model="f.warn" name="diskWarnPct" type="number" min="1" max="50" step="1" inputmode="numeric"></Champ><Champ v-slot="{ id }" libelle="Disque : critique sous (% libre)"><input :id="id" v-model="f.crit" name="diskCritPct" type="number" min="1" max="49" step="1" inputmode="numeric"></Champ></div>
      <p v-if="erreur" class="error" role="alert">{{ erreur }}</p><Bouton type="submit" :occupe="occupe">Enregistrer les seuils</Bouton></form>
  </div>
</template>

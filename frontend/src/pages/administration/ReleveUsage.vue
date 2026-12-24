<!-- Relevé d'usage envoyé à la console de l'éditeur (/api/subscription, administrateur). Désactivé tant que l'adresse et la clé
     ne sont pas saisies ; ce qui part est montré avant l'activation. La clé n'est ni relue ni gardée à l'écran. -->
<script setup>
import { computed, ref } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { nf, plural } from '../../commun/outils.js';
import { del, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';
import { dateHeure, ilYA } from './passerelles.js';

const lu = useLecture('/subscription', 30000);
const v = computed(() => lu.v);
const url = ref(''), cle = ref(''), occupe = ref(''), erreur = ref('');
const etat = computed(() => (!v.value.enabled ? ['', 'Désactivé'] : v.value.stopped ? ['warn', 'Arrêté'] : v.value.lastError ? ['warn', 'En échec'] : ['good', 'Activé']));
const contenu = computed(() => {
  const s = v.value.sent || {};
  return [`version ${s.version}`, `${nf(s.sites)} ${plural(s.sites, 'site')}`, `${nf(s.devices)} ${plural(s.devices, 'équipement')}`, `dont ${nf(s.devicesOnline)} en ligne`].join(', ');
});
const lignes = computed(() => [
  ['Console', v.value.url.replace(/^https?:\/\//, '')],
  ['Activation', `${dateHeure(v.value.linkedAt)}${v.value.linkedBy ? ` par ${v.value.linkedBy}` : ''}`],
  ['Dernier envoi réussi', v.value.lastSentAt ? ilYA(v.value.lastSentAt) : 'Aucun depuis le démarrage'],
  ...(v.value.lastError ? [['Dernière erreur', v.value.lastError]] : [])]);
async function activer() {
  if (!url.value.trim() || !cle.value.trim()) { erreur.value = "Saisissez l'adresse de la console et la clé d'usage"; return; }
  occupe.value = 'activer'; erreur.value = '';
  try { lu.poser(await post('/subscription', { url: url.value.trim(), key: cle.value.trim() })); url.value = ''; toast("Relevé d'usage activé"); }
  catch (e) { erreur.value = e.message; } finally { cle.value = ''; occupe.value = ''; }
}
async function retirer() {
  occupe.value = 'retirer'; erreur.value = '';
  try { lu.poser(await del('/subscription')); toast("Relevé d'usage désactivé"); } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; }
}
</script>

<template>
  <SectionTitre titre="Console de l'éditeur" />
  <Etat v-if="!v" :charge="lu.charge" :erreur="lu.erreur" @essayer="lu.recharger()" />
  <Panneau v-else id="releve-usage" titre="Relevé d'usage" :sous="`Sert à suivre votre abonnement Yaxaanaal. Envoyé toutes les ${v.everyMin} min, sans nom, adresse ni mesure ; la console ne peut rien commander ici.`">
    <template #tete><Pastille :ton="etat[0]">{{ etat[1] }}</Pastille></template>
    <LigneReglage :titre="v.enabled && !v.stopped ? 'Ce qui est envoyé' : 'Ce qui serait envoyé'" :texte="contenu" />
    <template v-if="v.enabled"><LigneReglage v-for="[t, x] in lignes" :key="t" :titre="t" :texte="x" /></template>
    <p v-if="v.enabled && v.stopped" class="warn">La console a refusé la clé : plus rien n'est envoyé. Saisissez une nouvelle clé, remise par votre fournisseur.</p>
    <form v-if="!v.enabled || v.stopped" novalidate @submit.prevent="activer">
      <Champ v-slot="{ id }" libelle="Adresse de la console"><input :id="id" v-model="url" name="url" type="url" spellcheck="false" autocomplete="off" placeholder="ex. https://console.exemple.sn"></Champ>
      <Champ v-slot="{ id }" libelle="Clé d'usage" aide="Remise par votre fournisseur. Elle n'est plus affichée après l'activation."><input :id="id" v-model="cle" name="key" type="password" maxlength="60" spellcheck="false" autocomplete="off"></Champ>
      <div class="rang espace-haut"><Bouton type="submit" :occupe="occupe === 'activer'">{{ v.enabled ? 'Remplacer la clé' : 'Activer le relevé' }}</Bouton></div>
    </form>
    <div v-if="v.enabled" class="rang espace-haut"><BoutonConfirme question="Confirmer la désactivation" :occupe="occupe === 'retirer'" @confirme="retirer">Désactiver le relevé</BoutonConfirme></div>
    <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
  </Panneau>
</template>

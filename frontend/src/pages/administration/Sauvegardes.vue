<!-- Sauvegarde chiffrée : phrase, téléchargement, sauvegardes automatiques et fichiers du dossier -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { cap1, nf, plural } from '../../commun/outils.js';
import { enc, post, telecharger } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { quandLe, taille } from './sauvegarde.js';

const lu = useLecture('/backup', 30000), v = computed(() => lu.v), auto = computed(() => lu.v?.auto);
const f = reactive({ frequency: 'weekly', hour: 3, keep: 8, dir: '' });
// Rempli seulement quand les réglages changent : une relecture n'efface pas une saisie en cours
watch(() => auto.value && JSON.stringify([auto.value.frequency, auto.value.hour, auto.value.keep, auto.value.dir]), () => { if (auto.value) { const { frequency, hour, keep, dir } = auto.value; Object.assign(f, { frequency, hour, keep, dir }); } }, { immediate: true });
const restauree = computed(() => {
  const r = v.value.restored;
  return !r ? '' : r.error ? `Dernière restauration refusée le ${quandLe(r.at)} : ${r.error} (rien n'a été changé).` : `Sauvegarde du ${quandLe(r.from)} restaurée le ${quandLe(r.at)}. Les données d'avant sont gardées sur la passerelle dans data/${r.safety}.`;
});
const echec = computed(() => Boolean(auto.value.enabled && v.value.lastAuto && !v.value.lastAuto.ok));
const etat = computed(() => {
  const a = auto.value, d = v.value.lastAuto, s = d?.sent;
  return [!v.value.key ? "Choisissez d'abord la phrase de sauvegarde." : a.enabled ? `${cap1(a.describe)}, ${nf(a.keep)} gardées.${a.next ? ` Prochaine : ${quandLe(a.next)}.` : ''}` : 'Désactivées.',
    !d ? '' : d.ok ? `Dernière : ${quandLe(d.at)} (${taille(d.size)}${s?.recipients ? `, envoyée à ${s.sent} ${plural(s.sent, 'destinataire')} sur ${s.recipients}${s.tooBig ? `, ${s.tooBig} trop volumineuse pour le canal` : ''}` : ''}).` : `Dernière tentative en échec le ${quandLe(d.at)} : ${d.error}`].filter(Boolean).join(' ');
});
const occupe = ref(''), erreur = ref('');
async function faire(quoi, action) { occupe.value = quoi; erreur.value = ''; try { await action(); } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; } }
const regler = (enabled) => post('/backup/auto', { enabled, frequency: f.frequency, hour: Number(f.hour), keep: Number(f.keep), dir: f.dir.trim() });
const enregistrer = () => faire('auto', async () => { if (!(f.keep >= 1 && f.keep <= 60)) throw new Error('Gardez de 1 à 60 sauvegardes'); lu.poser(await regler(auto.value.enabled)); toast('Sauvegardes automatiques enregistrées'); });
const activer = (on) => faire('activer', async () => { lu.poser(await regler(on)); toast(on ? `Sauvegardes automatiques activées : ${auto.value.describe}` : 'Sauvegardes automatiques désactivées'); });
const lancer = () => faire('lancer', async () => {
  try { const r = await post('/backup/run'); lu.poser(r); toast(`Sauvegarde faite : ${r.result.file}${r.result.sent?.recipients ? ` · envoyée à ${r.result.sent.sent} ${plural(r.result.sent.sent, 'destinataire')}` : ''}`); } catch (e) { lu.recharger(); throw e; }
});
const complete = () => faire('telecharger', async () => { await telecharger('/backup/download', { corps: {}, defaut: 'yaxaanaal.yaxsave' }); toast('Sauvegarde téléchargée. Rangez-la hors de cette passerelle : clé USB, autre ordinateur.'); lu.recharger(); });
const recuperer = (nom) => faire(nom, () => telecharger(`/backup/files/${enc(nom)}`, { defaut: nom }));
</script>

<template>
  <SectionTitre titre="Sauvegarde chiffrée"><Bouton v-if="v?.key" ico="download" :occupe="occupe === 'telecharger'" @click="complete">Télécharger une sauvegarde</Bouton></SectionTitre>
  <Etat v-if="!v" :charge="lu.charge" :erreur="lu.erreur" @essayer="lu.recharger()" />
  <div v-else id="sauvegardes" class="panel">
    <p class="small no-margin">Tout ce qu'il faut pour remplacer cette passerelle sans rien ressaisir : réglages, modules, caméras, centrales et terminaux (avec leurs mots de passe), alertes, scénarios, plannings, comptes, base des personnes du contrôle d'accès (photos et empreintes comprises), historique, autorité HTTPS.</p>
    <p v-if="erreur" class="error" role="alert">{{ erreur }}</p><p v-if="restauree" class="small">{{ restauree }}</p>
    <LigneReglage titre="Phrase de sauvegarde" :texte="v.key ? `Choisie le ${quandLe(v.key.createdAt)} · clé n° ${v.key.keyId}` : 'Aucune pour l\'instant. Choisissez-la d\'abord : elle protège toutes les sauvegardes.'"><div class="rang"><Bouton ico="key" :primaire="!v.key" @click="ouvrir('phrase', { existe: Boolean(v.key), mini: v.minPhrase })">{{ v.key ? 'Changer la phrase' : 'Choisir la phrase' }}</Bouton><Bouton v-if="v.key" ico="check" @click="ouvrir('verifier-phrase')">Vérifier la phrase</Bouton></div></LigneReglage>
    <p class="aide">Le fichier est chiffré : sans la phrase, personne ne peut le lire, ni le modifier sans que la passerelle le remarque. La passerelle ne garde pas la phrase. <b>Phrase perdue, sauvegardes illisibles</b> : notez-la sur papier, hors de cette passerelle.</p>
    <LigneReglage titre="Sauvegardes automatiques"><template #texte><span :class="{ warn: echec }">{{ etat }}</span></template><Interrupteur :actif="auto.enabled" libelle="Sauvegardes automatiques" :disabled="!v.key" :occupe="occupe === 'activer'" @basculer="activer" /></LigneReglage>
    <form novalidate @submit.prevent="enregistrer"><div class="champs">
      <Champ v-slot="{ id }" libelle="Fréquence"><select :id="id" v-model="f.frequency" name="frequency"><option value="weekly">Chaque semaine (le lundi)</option><option value="daily">Chaque jour</option></select></Champ>
      <Champ v-slot="{ id }" libelle="Heure"><select :id="id" v-model="f.hour" name="hour"><option v-for="h in 24" :key="h" :value="h - 1">{{ String(h - 1).padStart(2, '0') }} h</option></select></Champ>
      <Champ v-slot="{ id }" libelle="Sauvegardes gardées"><input :id="id" v-model="f.keep" name="keep" type="number" min="1" max="60" inputmode="numeric"></Champ>
      <Champ v-slot="{ id }" libelle="Dossier (chemin complet)"><input :id="id" v-model="f.dir" name="dir" spellcheck="false" autocomplete="off" :placeholder="auto.defaultDir"></Champ></div>
      <p class="aide">De préférence un dossier sur un autre disque : clé USB, disque externe ou dossier partagé. Une copie gardée sur le même disque ne survit pas à une panne. Les destinataires qui ont coché « Sauvegardes chiffrées » (Alertes, Destinataires) reçoivent aussi chaque fichier : {{ v.recipients ? `${nf(v.recipients)} ${plural(v.recipients, 'destinataire')} actuellement` : 'aucun actuellement' }}.</p>
      <div class="rang"><Bouton type="submit" :occupe="occupe === 'auto'">Enregistrer</Bouton><Bouton ico="refresh" :disabled="!v.key || v.running" :occupe="occupe === 'lancer'" @click="lancer">{{ v.running || occupe === 'lancer' ? 'Sauvegarde en cours…' : 'Sauvegarder maintenant' }}</Bouton></div></form>
    <template v-if="v.files.length"><h3 class="adm-fichiers">Dans le dossier {{ auto.effectiveDir }}</h3>
      <div class="defile"><div v-for="x in v.files" :key="x.name" class="site-row"><div class="cell-flex"><div><b>{{ x.name }}</b><span class="small">{{ quandLe(x.at) }} · {{ taille(x.size) }}{{ x.auto ? '' : ' · manuelle' }}</span></div></div><Bouton ico="download" :occupe="occupe === x.name" @click="recuperer(x.name)">Télécharger</Bouton></div></div></template>
  </div>
</template>

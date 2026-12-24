<!-- Compteur de production solaire du site : ajout, réglages, retrait. Fabricant, modèle et protocole sont lus sur le module. -->
<script setup>
import { computed, reactive } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import ChampSite from '../../blocs/ChampSite.vue';
import { EN_LIGNE, del, enc, post } from '../../etat/api.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { siteId } from '../../etat/site.js';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const m = p.ctx.compteur || null, lieu = siteId.value;
const f = reactive({ name: m?.name || 'Production solaire', site: lieu, phases: String(m?.phaseCount ?? 1), peakKwp: m?.peakKwp ?? '', ou: m ? m.via || '' : EN_LIGNE ? 'internet' : '', host: m?.host || '', password: '' });
const boites = useLecture('/boxes', 0);
const boitiers = computed(() => (Array.isArray(boites.v) ? boites.v : []));
const reseau = computed(() => !m?.internet && f.ou !== 'internet');
const relireTout = () => Promise.all([relire('/solar'), relire('/energy/chart')]);

async function envoyer() {
  const name = f.name.trim(), phases = Number(f.phases), peakKwp = f.peakKwp === '' ? null : Number(f.peakKwp);
  if (!name) throw new Error('Donnez un nom au compteur');
  if (reseau.value && !f.host.trim()) throw new Error("Saisissez l'adresse IP du compteur");
  const cible = reseau.value ? { host: f.host.trim(), password: f.password, via: f.ou } : {};
  if (m) {
    await post(`/solar/${enc(lieu)}/settings`, { name, peakKwp, ...cible, ...(phases !== m.phaseCount ? { phases } : {}) });
    await relireTout(); fermer(); toast('Compteur de production enregistré');
    return;
  }
  const r = await post('/solar', { site: f.site, name, phases, peakKwp, ...(reseau.value ? cible : { internet: true }) });
  await relireTout();
  if (r.linkUrl) { ouvrir('raccordement', { nom: r.name || name, linkUrl: r.linkUrl, linkCode: r.linkCode, linkCa: r.linkCa, linkLocal: r.linkLocal }); return; }
  fermer(); toast(`${r.name || name} ajouté`);
}
async function retirer() { await del(`/solar/${enc(lieu)}`); await relireTout(); fermer(); toast('Compteur de production retiré'); }
</script>

<template>
  <FormFenetre :titre="m ? 'Configurer le compteur de production' : 'Ajouter le compteur de production'" texte="Un seul par site, posé sur la sortie de l'onduleur par un électricien." :ok="m ? 'Enregistrer' : 'Tester et ajouter'" :attente="reseau ? 'Connexion au compteur…' : 'Enregistrement…'" :envoyer="envoyer" reste>
    <template #default="{ envoi }">
      <Champ v-slot="{ id }" libelle="Nom"><input :id="id" v-model="f.name" name="name" maxlength="60" autocomplete="off" autofocus></Champ>
      <ChampSite v-if="!m" v-model="f.site" />
      <Champ v-slot="{ id }" libelle="Type de compteur"><select :id="id" v-model="f.phases" name="phases"><option value="1">Monophasé (L + N)</option><option value="3">Triphasé (L1, L2, L3)</option></select></Champ>
      <Champ v-slot="{ id }" libelle="Puissance installée (kWc)" aide="Facultatif : puissance des panneaux, lue sur le devis ou la plaque."><input :id="id" v-model="f.peakKwp" name="peakKwp" type="number" min="0" step="any" inputmode="decimal"></Champ>
      <Champ v-if="!m?.internet" v-slot="{ id }" libelle="Le compteur est" :aide="f.ou === 'internet' ? 'Le compteur est créé tout de suite ; la fenêtre suivante donne le code à coller dans l\'outil de raccordement.' : ''"><select :id="id" v-model="f.ou" name="ou"><option v-if="!EN_LIGNE" value="">sur le réseau de la passerelle</option><option v-for="b in boitiers" :key="b.id" :value="b.id">sur le site du boîtier « {{ b.name }} »{{ b.connected ? '' : ' (hors ligne)' }}</option><option v-if="!m" value="internet">raccordé par Internet, sans boîtier</option></select></Champ>
      <template v-if="reseau">
        <Champ v-slot="{ id }" libelle="Adresse IP"><input :id="id" v-model="f.host" name="host" placeholder="ex. 192.168.1.40" autocomplete="off" spellcheck="false"></Champ>
        <Champ v-slot="{ id }" libelle="Mot de passe du module" :aide="m ? 'Laissez vide pour le garder.' : 'Seulement si le module en a un.'"><input :id="id" v-model="f.password" name="password" type="password" autocomplete="new-password"></Champ>
      </template>
      <p v-if="m?.internet" class="aide">Compteur raccordé par Internet : son adresse de raccordement n'est montrée qu'à l'ajout. Pour en obtenir une nouvelle, retirez-le puis ajoutez-le.</p>
      <LigneReglage v-if="m" titre="Retirer ce compteur" texte="Ses mesures de production sont effacées."><BoutonConfirme ico="trash" question="Confirmer le retrait" :disabled="envoi.occupe" @confirme="envoi.envoyer(retirer)">Retirer</BoutonConfirme></LigneReglage>
    </template>
  </FormFenetre>
</template>

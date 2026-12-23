<!-- Compteur principal du site (fonction fieldsForMeter) : ajout ou réglage. Fabricant, modèle et protocole sont lus sur le module. -->
<script setup>
import { computed, reactive } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import ChampSite from '../../blocs/ChampSite.vue';
import { EN_LIGNE, del, enc, post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { siteId } from '../../etat/site.js';
import { aller } from '../../coque/navigation.js';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const m = S.tous.meters.find((x) => x.id === p.ctx.id) || null;
const f = reactive({ name: m?.name || 'Compteur principal', phases: String(m?.phaseCount ?? 3), site: siteId.value, ou: m ? m.via || '' : EN_LIGNE ? 'internet' : '', host: m?.host || '', password: '' });
const boites = useLecture('/boxes', 0);
const boitiers = computed(() => (Array.isArray(boites.v) ? boites.v : []));
const reseau = computed(() => !m?.internet && f.ou !== 'internet'); // joint par une adresse, donc adresse et mot de passe à saisir

const raccorder = (r) => ouvrir('raccordement', { nom: r.name || m?.name || f.name, linkUrl: r.linkUrl, linkCode: r.linkCode, linkCa: r.linkCa, linkLocal: r.linkLocal });
async function envoyer() {
  const name = f.name.trim(), phases = Number(f.phases);
  if (!name) throw new Error('Donnez un nom au compteur');
  if (reseau.value && !f.host.trim()) throw new Error("Saisissez l'adresse IP du compteur");
  const cible = reseau.value ? { host: f.host.trim(), password: f.password, via: f.ou } : {};
  if (m) {
    await post(`/meters/${enc(m.id)}/settings`, { name, ...cible, ...(phases !== (m.phaseCount ?? 3) ? { phases } : {}) });
    await rafraichir(); fermer(); aller('energy-meter'); toast('Compteur principal enregistré');
    return;
  }
  const r = await post('/meters', { name, site: f.site, phases, ...(reseau.value ? cible : { internet: true }) });
  await rafraichir();
  if (r.linkUrl) { raccorder(r); return; }
  fermer(); aller('energy-meter'); toast(`${r.name || name} ajouté`);
}
const nouvelleAdresse = async () => raccorder(await post(`/meters/${enc(m.id)}/link`, {}));
async function retirer() { await del(`/meters/${enc(m.id)}`); await rafraichir(); fermer(); toast(`${m.name} retiré`); }
</script>

<template>
  <FormFenetre :titre="m ? 'Configurer le compteur principal' : 'Ajouter le compteur principal'" :texte="m ? 'Un seul compteur de référence par site.' : 'Un seul compteur de référence par site, posé sur l\'arrivée générale du tableau par un électricien.'" :ok="m ? 'Enregistrer' : 'Tester et ajouter'" :attente="reseau ? 'Connexion au compteur…' : 'Enregistrement…'" :envoyer="envoyer" reste>
    <template #default="{ envoi }">
      <Champ v-slot="{ id }" libelle="Nom"><input :id="id" v-model="f.name" maxlength="60" autocomplete="off" autofocus></Champ>
      <ChampSite v-if="!m" v-model="f.site" />
      <Champ v-slot="{ id }" libelle="Type de compteur"><select :id="id" v-model="f.phases"><option value="1">Monophasé (L + N)</option><option value="3">Triphasé (L1, L2, L3)</option></select></Champ>
      <template v-if="m">
        <Champ v-slot="{ id }" libelle="Fabricant"><input :id="id" :value="m.brand || '–'" readonly></Champ>
        <Champ v-slot="{ id }" libelle="Modèle / référence" :aide="m.modelLabel ? '' : 'Lu sur le module au premier relevé.'"><input :id="id" :value="m.modelLabel || '–'" readonly></Champ>
        <Champ v-slot="{ id }" libelle="Protocole"><input :id="id" :value="m.protocol || '–'" readonly></Champ>
      </template>
      <Champ v-if="!m?.internet" v-slot="{ id }" libelle="Le compteur est" :aide="f.ou === 'internet' ? 'Le compteur est créé tout de suite ; la fenêtre suivante donne le code à coller dans l\'outil de raccordement.' : ''"><select :id="id" v-model="f.ou"><option v-if="!EN_LIGNE" value="">sur le réseau de la passerelle</option><option v-for="b in boitiers" :key="b.id" :value="b.id">sur le site du boîtier « {{ b.name }} »{{ b.connected ? '' : ' (hors ligne)' }}</option><option v-if="!m" value="internet">raccordé par Internet, sans boîtier</option></select></Champ>
      <template v-if="reseau">
        <Champ v-slot="{ id }" libelle="Adresse IP"><input :id="id" v-model="f.host" placeholder="ex. 192.168.1.40" autocomplete="off" spellcheck="false"></Champ>
        <Champ v-slot="{ id }" libelle="Mot de passe du module" :aide="m ? 'Laissez vide pour le garder.' : 'Seulement si le module en a un.'"><input :id="id" v-model="f.password" type="password" autocomplete="new-password"></Champ>
      </template>
      <LigneReglage v-if="m?.internet" titre="Raccordement par Internet" texte="Une nouvelle adresse remplace l'ancienne, qui cesse aussitôt de marcher."><BoutonConfirme ico="link" question="Confirmer la nouvelle adresse" :danger="false" :disabled="envoi.occupe" @confirme="envoi.envoyer(nouvelleAdresse)">Nouvelle adresse</BoutonConfirme></LigneReglage>
      <LigneReglage v-if="m" titre="Retirer ce compteur" texte="Ses mesures, ses factures et ses réglages de délestage sont effacés."><BoutonConfirme ico="trash" question="Confirmer le retrait" :disabled="envoi.occupe" @confirme="envoi.envoyer(retirer)">Retirer</BoutonConfirme></LigneReglage>
    </template>
  </FormFenetre>
</template>

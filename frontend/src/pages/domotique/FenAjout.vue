<!-- Ajouter un équipement (fonction fieldsForDevice) : nom, catégorie, protocole, espace. Le fabricant et le modèle sont lus sur le module.
     Le protocole dit le chemin : réseau local (recherche, adresse, mot de passe) ou liaison ouverte par le module à travers Internet. -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import ChampSite from '../../blocs/ChampSite.vue';
import ChampsLieu from '../../blocs/ChampsLieu.vue';
import ChoixBoitier from '../../blocs/ChoixBoitier.vue';
import RechercheReseau from '../../blocs/RechercheReseau.vue';
import { EN_LIGNE, post } from '../../etat/api.js';
import { rafraichir } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { plusieursSites, siteId } from '../../etat/site.js';
import { CATEGORIES, exiger } from './textes.js';

const f = reactive({ name: '', categorie: 'light', building: '', room: '', site: siteId.value, host: '', password: '', via: '' });
const boites = useLecture('/boxes', 0);
const boitiers = computed(() => (Array.isArray(boites.v) ? boites.v : []));
const chemin = ref(EN_LIGNE ? 'internet' : 'lan');
let choisi = false;
watch(boitiers, (l) => { if (EN_LIGNE && l.length && !choisi) chemin.value = 'lan'; }, { immediate: true });
const libelleLocal = computed(() => (EN_LIGNE ? 'HTTP · par un boîtier du site' : boitiers.value.length ? "HTTP · réseau d'un site" : 'HTTP · réseau de la passerelle'));
const local = computed(() => chemin.value === 'lan');
const pret = computed(() => !local.value || !EN_LIGNE || Boolean(f.via));
watch(() => f.categorie, (c) => { if (c === 'capteur') ouvrir('ajouter-capteur'); });

async function ajouter() {
  const corps = { name: exiger(f.name, "Donnez un nom à l'équipement."), type: f.categorie === 'volet' ? 'other' : f.categorie, building: f.building.trim(), room: f.room.trim(), ...(plusieursSites.value ? { site: f.site } : {}) };
  if (!local.value) {
    const d = await post('/devices', { ...corps, internet: true });
    rafraichir();
    ouvrir('raccordement', { ...d, nom: d.name }); // affiché une seule fois : la fenêtre remplace celle-ci
    return;
  }
  const d = await post('/devices', { ...corps, host: exiger(f.host, "Choisissez un module dans la liste, ou saisissez son adresse IP."), password: f.password, ...(f.via ? { via: f.via } : {}) });
  const n = d.added?.length || 1;
  fermer();
  toast(n > 1 ? `${d.modelLabel || 'Module'} : ${n} relais ajoutés, un équipement par relais. Renommez-les avec « Modifier ».` : `${d.name} ajouté (${d.modelLabel || 'module'}${d.relay === false && !d.control ? ', mesure seule' : ''})`);
  await rafraichir();
}
</script>

<template>
  <FormFenetre reste titre="Ajouter un équipement" texte="Module Wi-Fi de mesure ou de relais (Gen2, Gen3 ou Gen4). Son modèle et ses mesures sont lus dans le module." ok="Ajouter" :attente="local ? 'Connexion au module…' : 'Création…'" :disabled="!pret" :envoyer="ajouter">
    <Champ v-slot="{ id }" libelle="Nom"><input :id="id" v-model="f.name" maxlength="60" placeholder="Ex. éclairage terrasse" autocomplete="off"></Champ>
    <Champ v-slot="{ id }" libelle="Catégorie" :aide="f.categorie === 'volet' ? 'Le module dit lui-même qu\'il pilote un volet : ses commandes Ouvrir, Arrêter et Fermer apparaissent après l\'ajout.' : ''"><select :id="id" v-model="f.categorie"><option v-for="[v, t] in CATEGORIES" :key="v" :value="v">{{ t }}</option><option value="volet">Volets</option><option value="capteur">Capteur</option></select></Champ>
    <Champ v-slot="{ id }" libelle="Protocole" :aide="local ? `Le module est sur le même réseau que ${f.via ? 'le boîtier' : 'la passerelle'}. La connexion est essayée avant l'ajout.` : 'Le module est sur un site sans passerelle : il se connecte lui-même par Internet. L\'équipement est créé tout de suite, puis la fenêtre donne le code à coller dans l\'outil de raccordement.'"><select :id="id" v-model="chemin" @change="choisi = true"><option value="lan">{{ libelleLocal }}</option><option value="internet">WebSocket · par Internet</option></select></Champ>
    <ChampsLieu v-model:batiment="f.building" v-model:piece="f.room" />
    <ChampSite v-model="f.site" />
    <template v-if="local">
      <ChoixBoitier v-model="f.via" quoi="Le module" />
      <RechercheReseau v-model="f.host" genre="modules" :boitier="f.via" :actif="pret" />
      <div class="champs"><Champ v-slot="{ id }" libelle="Adresse IP du module"><input :id="id" v-model="f.host" placeholder="Ex. 192.168.1.20" autocomplete="off" spellcheck="false"></Champ>
        <Champ v-slot="{ id }" libelle="Mot de passe du module (si activé)"><input :id="id" v-model="f.password" type="password" maxlength="64" autocomplete="new-password"></Champ></div>
    </template>
  </FormFenetre>
</template>

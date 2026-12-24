<!-- Ajouter une ou plusieurs caméras : recherche sur le réseau de la passerelle ou d'un boîtier, puis un seul couple d'identifiants -->
<script setup>
import { computed, reactive, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import ChampSite from '../../blocs/ChampSite.vue';
import ChoixBoitier from '../../blocs/ChoixBoitier.vue';
import { nf, plural } from '../../commun/outils.js';
import { EN_LIGNE, post } from '../../etat/api.js';
import { rafraichir } from '../../etat/donnees.js';
import { plusieursSites, siteId } from '../../etat/site.js';
import ChampEspace from './ChampEspace.vue';
import LigneTrouvee from './LigneTrouvee.vue';
import { titreTrouvee, useAjout } from './ajout.js';

const f = reactive({ via: '', host: '', username: 'admin', password: '', name: '', room: '', site: siteId.value });
const site = () => (plusieursSites.value ? { site: f.site } : {});
const { e, trouvees, utilisables, tout, seule, etat, chercher, repartir, cocher, toutCocher, ajouterGroupe, arreter } = useAjout(f, site);
const possible = computed(() => !EN_LIGNE || Boolean(f.via)); // serveur en ligne : seulement par un boîtier de site
watch(() => f.via, () => repartir(possible.value));
if (possible.value) chercher();
const n = computed(() => e.choisies.size), groupe = computed(() => n.value > 1);

async function ajouter() {
  if (groupe.value) {
    const b = await ajouterGroupe();
    if (b?.ok) await rafraichir();
    if (b?.ok && !b.reste) { fermer(); toast(`${nf(b.ok)} ${plural(b.ok, 'caméra ajoutée', 'caméras ajoutées')}. Renommez-les avec « Modifier ».`); }
    return;
  }
  if (!f.host.trim()) throw new Error("Choisissez une caméra dans la liste, ou saisissez son adresse IP.");
  const c = await post('/cameras', { host: f.host.trim(), username: f.username.trim() || 'admin', password: f.password, name: f.name.trim(), room: f.room.trim(), ...site(), ...(f.via ? { via: f.via } : {}) });
  fermer();
  toast(`Caméra ${c.name} ajoutée · ${c.method === 'onvif' ? 'ONVIF' : 'RTSP'} · ${c.streams.length} flux`);
  await rafraichir();
}
</script>

<template>
  <FormFenetre reste large titre="Ajouter une caméra" texte="Toutes marques. La passerelle lit elle-même la marque, le modèle et les flux vidéo (ONVIF, sinon RTSP), et essaie la connexion avant l'ajout." :ok="groupe ? `Ajouter les ${nf(n)} caméras` : 'Détecter et ajouter'" :attente="groupe ? 'Ajout en cours…' : 'Connexion à la caméra…'" :annuler="e.etats.size ? 'Fermer' : 'Annuler'" :disabled="!possible" :envoyer="ajouter">
    <ChoixBoitier v-model="f.via" quoi="La caméra" />
    <section v-if="possible" class="recherche">
      <div class="panel-head vid-titre"><h3 class="no-margin">{{ f.via ? 'Caméras trouvées sur le site' : 'Caméras trouvées sur le réseau' }}</h3><Bouton ico="search" :occupe="e.cherche" :disabled="e.encours" @click="chercher">{{ e.cherche ? 'Recherche…' : 'Rechercher de nouveau' }}</Bouton></div>
      <p class="small" role="status">{{ etat }}</p>
      <div v-if="utilisables.length > 1" class="rang"><Bouton :disabled="e.encours" @click="toutCocher">{{ tout ? 'Tout désélectionner' : `Tout sélectionner (${nf(utilisables.length)})` }}</Bouton><span class="small">{{ n ? `${nf(n)} ${plural(n, 'cochée')}` : '' }}</span></div>
      <div v-if="e.res" class="defile">
        <LigneTrouvee v-for="c in trouvees" :key="c.address" :c="c" :choisie="e.choisies.has(c.address)" :etat="e.etats.get(c.address)" :bloque="e.encours" @cocher="cocher(c, $event)" />
        <p v-if="!trouvees.length" class="small">{{ f.via ? "Une caméra peut ne pas répondre si elle est éteinte ou si son réseau n'est pas relié à celui du boîtier (un autre VLAN s'indique ci-dessous). Saisissez sinon son adresse IP." : "Une caméra peut ne pas répondre si elle est éteinte, si son réseau n'est pas relié à celui de la passerelle, ou si ONVIF est désactivé et qu'elle est dans un autre réseau non indiqué ci-dessous. Saisissez alors son adresse IP." }}</p>
      </div>
      <details><summary>Autres réseaux de caméras (VLAN){{ e.reseaux && !e.modifie ? ` : ${e.reseaux}` : '' }}</summary>
        <Champ v-slot="{ id }" libelle="Réseaux analysés adresse par adresse" :aide="`Le réseau ${f.via ? 'du boîtier' : 'de la passerelle'} est toujours parcouru. Séparez par une virgule, 1 024 adresses au plus chacun. Ils sont retenus pour les prochaines recherches.`"><input :id="id" v-model="e.reseaux" placeholder="ex. 10.10.10.0/24" autocomplete="off" spellcheck="false" @input="e.modifie = true" @keydown.enter.prevent="chercher"></Champ></details>
    </section>
    <p v-if="groupe" class="aide"><b>{{ nf(n) }} caméras cochées.</b> Même identifiant et même mot de passe pour toutes. Ils sont d'abord essayés sur une seule caméra : les autres ne sont contactées que s'ils sont acceptés, pour ne bloquer aucun compte. Noms donnés d'office (« Caméra 11 » pour l'adresse en .11), à changer ensuite avec « Modifier ».</p>
    <div v-else class="champs"><Champ v-slot="{ id }" libelle="Adresse IP"><input :id="id" v-model="f.host" placeholder="Ex. 192.168.1.64" autocomplete="off" spellcheck="false"></Champ><Champ v-slot="{ id }" libelle="Nom (facultatif)"><input :id="id" v-model="f.name" maxlength="60" :placeholder="seule?.model ? `Ex. ${titreTrouvee(seule)}` : 'Ex. Entrée principale'" autocomplete="off"></Champ></div>
    <div class="champs"><Champ v-slot="{ id }" libelle="Identifiant"><input :id="id" v-model="f.username" autocomplete="off" spellcheck="false"></Champ><Champ v-slot="{ id }" libelle="Mot de passe"><input :id="id" v-model="f.password" type="password" autocomplete="new-password"></Champ></div>
    <ChampEspace v-model="f.room" />
    <ChampSite v-model="f.site" />
    <p class="aide">Sur Hikvision, ONVIF est souvent désactivé : la caméra sera alors ajoutée par son flux RTSP. Pour tout récupérer, activez ONVIF dans la caméra (Réseau, Paramètres avancés, Protocole d'intégration).</p>
    <p v-if="e.bilan" class="small" :class="{ warn: e.bilan.attention }" role="status">{{ e.bilan.texte }}</p>
    <template #gauche><Bouton v-if="e.encours" class="vid-gauche" ico="stop" :disabled="e.arret" @click="arreter">{{ e.arret ? 'Arrêt après les caméras en cours…' : 'Arrêter' }}</Bouton></template>
  </FormFenetre>
</template>

<!-- Ajouter une passerelle à la console, ou donner une nouvelle clé à un site. La clé n'est montrée qu'une fois : la fenêtre ne se ferme
     alors que par son bouton, et la clé disparaît avec elle. -->
<script setup>
import { reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { fermer, useGarde } from '../../ui/fenetres.js';
import CodeUnique from './CodeUnique.vue';
import { dateHeure } from './passerelles.js';

const p = defineProps({ ctx: { type: Object, default: null } });
const existant = p.ctx?.id || '';
const lu = useLecture('/sites', 15000);
const f = reactive({ name: '', url: lu.v?.defaultUrl || '' });
const cle = ref(null);
useGarde(() => !cle.value);
async function creer() {
  if (!existant && !f.name.trim()) throw new Error('Donnez un nom au site');
  if (!f.url.trim()) throw new Error("Indiquez l'adresse de cette console, vue depuis le site");
  cle.value = existant ? await post(`/sites/${enc(existant)}/key`, { url: f.url.trim() }) : await post('/sites/invite', { name: f.name.trim(), url: f.url.trim() });
  relire('/sites');
}
</script>

<template>
  <Fenetre v-if="cle" titre="Clé de rattachement" :texte="`${cle.site.name} · à utiliser une seule fois, avant le ${dateHeure(cle.expires)}`">
    <CodeUnique :code="cle.key" libelle="Clé de rattachement" bouton="Copier la clé" />
    <ol class="aide adm-etapes"><li>Sur le PC du site, ouvrez l'espace client : Administration, Passerelles et intégrations, puis « Rattacher à une console ».</li><li>Collez cette clé et validez.</li><li>Le site apparaît ici comme « Joignable » dans la minute.</li></ol>
    <p class="aide">Transmettez-la par un canal sûr : jusqu'à son utilisation, elle permet à une passerelle de s'inscrire comme ce site. Elle ne sera plus affichée.</p>
    <template #actions><Bouton primaire @click="fermer">Terminer</Bouton></template>
  </Fenetre>
  <FormFenetre v-else reste :titre="existant ? `Nouvelle clé · ${ctx.nom}` : 'Ajouter une passerelle'" :texte="existant ? 'Pour remplacer le PC du site sans sauvegarde, ou si la clé a été perdue. La liaison actuelle reste valable jusqu\'à l\'utilisation de la nouvelle clé.' : 'Cette passerelle devient la console centrale. Chaque site s\'y rattache avec une clé à usage unique, valable 24 heures.'" ok="Créer la clé" attente="Création…" :envoyer="creer">
    <Champ v-if="!existant" v-slot="{ id }" libelle="Nom du site"><input :id="id" v-model="f.name" name="name" maxlength="60" autocomplete="off" placeholder="ex. Lycée de Thiès"></Champ>
    <Champ v-slot="{ id }" libelle="Adresse de cette console, vue depuis le site" aide="Le site doit pouvoir joindre cette adresse en HTTPS : même réseau, VPN (par exemple Tailscale) ou port HTTPS de la box redirigé vers cette passerelle. Rien n'est à ouvrir sur le site lui-même."><input :id="id" v-model="f.url" name="url" spellcheck="false" autocomplete="off" placeholder="https://192.168.1.10:3443"></Champ>
  </FormFenetre>
</template>

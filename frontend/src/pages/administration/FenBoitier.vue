<!-- Ajouter un boîtier de site, ou lui donner un nouveau code. Le code n'est montré qu'une fois : la fenêtre ne se ferme alors que par son
     bouton. -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { fermer, useGarde } from '../../ui/fenetres.js';
import CodeUnique from './CodeUnique.vue';

const p = defineProps({ ctx: { type: Object, default: null } });
const existant = p.ctx?.id || '';
const nom = ref(''), recu = ref(null);
const commande = computed(() => `node backend/tools/boitier.js ${recu.value?.code || ''}`);
useGarde(() => !recu.value);
async function creer() {
  if (!existant && !nom.value.trim()) throw new Error('Donnez un nom au boîtier');
  recu.value = existant ? await post(`/boxes/${enc(existant)}/code`) : await post('/boxes', { name: nom.value.trim() });
  relire('/boxes');
}
</script>

<template>
  <Fenetre v-if="recu" titre="Code du boîtier" :texte="recu.box.name">
    <p v-if="recu.local" class="warn"><b>Adresse du réseau local.</b> Le boîtier ne joindra la passerelle que sur ce réseau. Pour un autre site, ouvrez l'espace client par l'adresse publique de la plateforme, puis créez un nouveau code.</p>
    <CodeUnique :code="commande" libelle="Sur le boîtier, dans le dossier de Yaxaanaal, lancez cette commande" bouton="Copier la commande" />
    <p class="aide">Affiché une seule fois. Il permet de prendre la place de ce boîtier : transmettez-le par un canal sûr. Le code reste sur le boîtier : ensuite, <code>node backend/tools/boitier.js</code> suffit.</p>
    <template #actions><Bouton primaire @click="fermer">Terminer</Bouton></template>
  </Fenetre>
  <FormFenetre v-else reste :titre="existant ? 'Nouveau code' : 'Ajouter un boîtier'" :texte="existant ? `${ctx.nom} : le code actuel cesse de marcher tout de suite. Le boîtier reste hors ligne jusqu'à ce qu'il soit relancé avec le nouveau code.` : 'Un code de raccordement sera affiché une seule fois, à saisir sur le boîtier.'" :ok="existant ? 'Créer le nouveau code' : 'Ajouter'" attente="Création…" :envoyer="creer">
    <Champ v-if="!existant" v-slot="{ id }" libelle="Nom du boîtier"><input :id="id" v-model="nom" name="name" maxlength="60" autocomplete="off" placeholder="ex. École, bâtiment A"></Champ>
  </FormFenetre>
</template>

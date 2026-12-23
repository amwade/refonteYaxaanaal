<!-- Vérifier que la phrase notée est la bonne, sans rien restaurer -->
<script setup>
import { ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { toast } from '../../ui/message.js';

const phrase = ref('');
async function verifier() { if (!phrase.value) throw new Error('Saisissez la phrase'); await post('/backup/key/check', { passphrase: phrase.value }); toast('Phrase correcte : elle ouvre les sauvegardes de cette clé.'); }
</script>

<template>
  <FormFenetre titre="Vérifier la phrase de sauvegarde" texte="Pour vous assurer que la phrase notée est la bonne, sans rien restaurer." ok="Vérifier" attente="Vérification…" :envoyer="verifier"><Champ v-slot="{ id }" libelle="Phrase de sauvegarde"><input :id="id" v-model="phrase" name="phrase" type="password" autocomplete="off" spellcheck="false" maxlength="200"></Champ></FormFenetre>
</template>

<!-- Choisir ou changer la phrase de sauvegarde. Une phrase proposée est affichée : la fenêtre ne se ferme alors que par ses boutons. -->
<script setup>
import { ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { useGarde } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { proposer } from './sauvegarde.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const mini = p.ctx.mini || 12;
const un = ref(''), deux = ref(''), visible = ref(false), notee = ref(false), proposee = ref(false);
useGarde(() => !proposee.value);
function suggerer() { un.value = proposer(); deux.value = ''; visible.value = true; proposee.value = true; }
async function enregistrer() {
  if (un.value.length < mini) throw new Error(`Phrase trop courte : ${mini} caractères au moins`);
  if (un.value !== deux.value) throw new Error('Les deux phrases ne sont pas identiques');
  if (!notee.value) throw new Error('Notez la phrase en lieu sûr, puis cochez la case');
  const v = await post('/backup/key', { passphrase: un.value, replace: p.ctx.existe });
  toast(p.ctx.existe ? `Nouvelle phrase enregistrée (clé n° ${v.key.keyId})` : `Phrase enregistrée (clé n° ${v.key.keyId}) : téléchargez une première sauvegarde.`); relire('/backup');
}
</script>

<template>
  <FormFenetre :titre="ctx.existe ? 'Changer la phrase de sauvegarde' : 'Choisir la phrase de sauvegarde'" :texte="`Quelques mots faciles à retenir, ${mini} caractères au moins. Notez-la sur papier et rangez-la hors de cette passerelle (coffre, direction) : sans elle, aucune sauvegarde ne peut être restaurée, même par le support.`" :ok="ctx.existe ? 'Remplacer la phrase' : 'Enregistrer la phrase'" attente="Chiffrement…" :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Phrase"><input :id="id" v-model="un" name="phrase" :type="visible ? 'text' : 'password'" autocomplete="new-password" spellcheck="false" autocapitalize="none" maxlength="200"></Champ>
    <Champ v-slot="{ id }" libelle="Confirmer la phrase" :aide="proposee ? 'Phrase proposée : recopiez-la sur papier, puis tapez-la ici.' : ''"><input :id="id" v-model="deux" name="phrase2" :type="visible ? 'text' : 'password'" autocomplete="new-password" spellcheck="false" autocapitalize="none" maxlength="200"></Champ>
    <div class="rang"><Bouton @click="suggerer">Proposer une phrase</Bouton><label class="coche"><input v-model="visible" type="checkbox" name="afficher"><span>Afficher</span></label></div>
    <label class="coche"><input v-model="notee" type="checkbox" name="noted"><span>J'ai noté la phrase en lieu sûr, hors de cette passerelle</span></label>
    <p v-if="ctx.existe" class="warn">Les sauvegardes déjà faites gardent l'ancienne phrase : conservez-la aussi tant que vous gardez ces fichiers.</p>
  </FormFenetre>
</template>

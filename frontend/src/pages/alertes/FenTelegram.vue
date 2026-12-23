<!-- Bot Telegram qui envoie les alertes : jeton saisi, jamais réaffiché -->
<script setup>
import { ref } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const l = useLecture('/notifications', 30000), jeton = ref('');
async function connecter() {
  if (!jeton.value) throw new Error('Collez le jeton donné par @BotFather');
  const v = await post('/notifications/telegram', { token: jeton.value });
  jeton.value = ''; l.poser(v); toast(`Bot connecté : ${v.telegram.bot || v.telegram.botName}`);
}
async function retirer() { try { l.poser(await post('/notifications/telegram', { token: '' })); fermer(); toast('Bot Telegram retiré'); } catch (e) { toast(e.message); } }
</script>

<template>
  <FormFenetre titre="Telegram" :texte="l.v?.telegram.configured ? `Bot connecté : ${[l.v.telegram.botName, l.v.telegram.bot].filter(Boolean).join(' ')}` : 'Aucun bot connecté.'" :ok="l.v?.telegram.configured ? 'Changer de bot' : 'Connecter le bot'" attente="Connexion à Telegram…" :envoyer="connecter">
    <ol class="aide al-etapes"><li>Dans Telegram, écrivez <b>/newbot</b> à <b>@BotFather</b>, puis choisissez un nom (ex. « Alertes école ») et un identifiant finissant par « bot ».</li><li>Collez ci-dessous le jeton qu'il donne.</li><li>Chaque personne écrit <b>/start</b> au bot ; pour un groupe, ajoutez-y le bot. Puis ajoutez le destinataire.</li></ol>
    <Champ v-slot="{ id }" libelle="Jeton du bot" aide="Le jeton reste sur la passerelle et n'est jamais réaffiché. Quiconque le possède peut écrire au nom du bot : ne le partagez pas."><input :id="id" v-model.trim="jeton" name="token" type="password" autocomplete="off" spellcheck="false" placeholder="123456789:ABC…"></Champ>
    <template v-if="l.v?.telegram.configured" #gauche><BoutonConfirme ico="trash" class="al-gauche" question="Confirmer le retrait" @confirme="retirer">Retirer le bot</BoutonConfirme></template>
  </FormFenetre>
</template>

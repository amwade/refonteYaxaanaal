<!-- Serveur d'envoi des e-mails : mot de passe saisi, jamais réaffiché ; laissé vide, il est inchangé -->
<script setup>
import { reactive, ref, watch } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const PORTS = { starttls: 587, tls: 465, none: 25 };
const l = useLecture('/notifications', 30000), pret = ref(false);
const f = reactive({ host: '', secure: 'starttls', port: '', username: '', password: '', fromAddress: '', fromName: '' });
watch(() => l.v, (v) => {
  if (!v || pret.value) return;
  const m = v.email;
  Object.assign(f, { host: m.host, secure: m.secure, port: m.port || '', username: m.username, fromAddress: m.fromAddress, fromName: m.fromName === 'Yaxaanaal' ? '' : m.fromName });
  pret.value = true;
}, { immediate: true });
async function enregistrer() {
  const corps = { host: f.host.trim(), secure: f.secure, port: String(f.port).trim(), username: f.username.trim(), fromAddress: f.fromAddress.trim(), fromName: f.fromName.trim(), ...(f.password && { password: f.password }) };
  if (!corps.host) throw new Error("Nom du serveur d'envoi requis (ex. smtp.gmail.com)");
  l.poser(await post('/notifications/email', corps));
  toast("Serveur d'envoi enregistré : ajoutez un destinataire e-mail et envoyez-lui un essai.");
}
async function retirer() { try { l.poser(await post('/notifications/email', { host: '' })); fermer(); toast("Serveur d'envoi retiré"); } catch (e) { toast(e.message); } }
</script>

<template>
  <Fenetre v-if="!pret" titre="E-mail"><Etat nu :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()" /></Fenetre>
  <FormFenetre v-else titre="E-mail" :texte="l.v.email.configured ? `Envoi par ${l.v.email.host}, expéditeur ${l.v.email.fromAddress}` : 'Aucun serveur d\'envoi renseigné.'" :envoyer="enregistrer">
    <div class="champs">
      <Champ v-slot="{ id }" libelle="Serveur d'envoi (SMTP)"><input :id="id" v-model="f.host" name="host" placeholder="ex. smtp.gmail.com" autocomplete="off" spellcheck="false"></Champ>
      <Champ v-slot="{ id }" libelle="Sécurité"><select :id="id" v-model="f.secure" name="secure"><option value="starttls">STARTTLS (port 587)</option><option value="tls">SSL/TLS (port 465)</option><option value="none">Aucune (port 25, sans mot de passe)</option></select></Champ>
      <Champ v-slot="{ id }" libelle="Port"><input :id="id" v-model="f.port" name="port" type="number" min="1" max="65535" inputmode="numeric" :placeholder="PORTS[f.secure]"></Champ>
      <Champ v-slot="{ id }" libelle="Identifiant"><input :id="id" v-model="f.username" name="username" autocomplete="off" spellcheck="false" placeholder="ex. alertes@monecole.sn"></Champ>
      <Champ v-slot="{ id }" libelle="Mot de passe"><input :id="id" v-model="f.password" name="password" type="password" autocomplete="new-password" :placeholder="l.v.email.hasPassword ? 'Inchangé si vide' : ''"></Champ>
      <Champ v-slot="{ id }" libelle="Adresse de l'expéditeur"><input :id="id" v-model="f.fromAddress" name="fromAddress" type="email" placeholder="ex. alertes@monecole.sn" spellcheck="false"></Champ>
      <Champ v-slot="{ id }" libelle="Nom affiché"><input :id="id" v-model="f.fromName" name="fromName" maxlength="60" placeholder="Yaxaanaal"></Champ>
    </div>
    <p class="aide">Gmail : activez la validation en deux étapes du compte, puis créez un « mot de passe d'application » et saisissez-le ici. Le mot de passe reste sur la passerelle, n'est jamais réaffiché et ne part que chiffré (SSL/TLS ou STARTTLS).</p>
    <template v-if="l.v.email.configured" #gauche><BoutonConfirme ico="trash" class="al-gauche" question="Confirmer le retrait" @confirme="retirer">Retirer</BoutonConfirme></template>
  </FormFenetre>
</template>

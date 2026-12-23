<!-- Ajouter ou modifier un destinataire des alertes : canal, niveau, second niveau, modules, sites, bilan et sauvegardes. ctx : { id? } -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { del, enc, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { plusieursSites, sites } from '../../etat/site.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, default: null } });
const l = useLecture('/notifications', 30000), autres = useLecture('/sites', 0);
const id = p.ctx?.id || '', r0 = computed(() => l.v?.recipients.find((x) => x.id === id) || null);
const f = reactive({ channel: 'telegram', name: '', level: 'warning', to: '', report: false, backup: false, sites: false, localSites: [], modules: [], second: false, apres: 10 });
const pret = ref(false), choisie = ref(null), avant = reactive({ sites: false, second: false });
let nomRepris = false;
watch(() => l.v, (v) => {
  if (!v || pret.value) return;
  const r = r0.value;
  Object.assign(avant, { sites: Boolean(r?.sites), second: Boolean(r?.escalateAfter) });
  Object.assign(f, { channel: r ? r.channel : v.telegram.configured || !v.email.configured ? 'telegram' : 'email', name: r?.name || '', level: r?.level || 'warning', to: r?.channel === 'email' ? r.to : '',
    report: Boolean(r?.report), backup: Boolean(r?.backup), sites: Boolean(r?.sites), second: Boolean(r?.escalateAfter), apres: r?.escalateAfter || 10,
    localSites: r?.localSites?.length ? [...r.localSites] : sites.value.map((s) => s.id), // liste vide : tous les sites
    modules: Object.keys(v.modules).filter((k) => !r?.modules.length || r.modules.includes(k)) });
  pret.value = true;
}, { immediate: true });

// Conversations du bot : la passerelle interroge Telegram à la demande
const bot = reactive({ liste: null, cherche: false, erreur: '' });
async function chercher() {
  if (bot.cherche) return;
  bot.cherche = true; bot.erreur = '';
  try { bot.liste = (await post('/notifications/telegram/chats')).chats; } catch (e) { bot.liste = null; bot.erreur = e.message; } finally { bot.cherche = false; }
}
watch([pret, () => f.channel], () => { if (pret.value && !id && f.channel === 'telegram' && l.v.telegram.configured && !bot.liste) chercher(); }, { immediate: true });
const etatBot = computed(() => {
  if (!l.v.telegram.configured) return "Aucun bot connecté : connectez-le d'abord, dans Réglages de l'envoi, Telegram.";
  if (bot.cherche) return 'Recherche des conversations du bot…';
  if (bot.erreur) return bot.erreur;
  const n = l.v.telegram.bot || 'au bot';
  return bot.liste?.length ? `Choisissez la personne ou le groupe. Absent de la liste ? Écrivez /start à ${n} (ou ajoutez-le au groupe), puis « Rechercher de nouveau ».` : `Personne n'a encore écrit au bot. Dans Telegram, écrivez /start à ${n}, ou ajoutez-le à un groupe, puis « Rechercher de nouveau ».`;
});
const prise = (c) => l.v.recipients.some((r) => r.channel === 'telegram' && r.to === c.id);
function choisir(c) { choisie.value = c; if (!f.name.trim() || nomRepris) { f.name = c.name; nomRepris = true; } }

async function enregistrer() {
  const modules = Object.keys(l.v.modules).filter((k) => f.modules.includes(k)), ids = sites.value.map((s) => s.id), choisis = ids.filter((x) => f.localSites.includes(x));
  if (!modules.length) throw new Error('Cochez au moins un module');
  if (plusieursSites.value && !choisis.length) throw new Error('Cochez au moins un site');
  const corps = { name: f.name.trim(), level: f.level, modules, report: f.report, backup: f.backup, sites: f.sites, ...(plusieursSites.value && { localSites: choisis.length === ids.length ? [] : choisis }),
    ...((f.second || avant.second) && { escalateAfter: f.second ? Number(f.apres) : null }) };
  if (id) { l.poser(await post(`/notifications/recipients/${enc(id)}`, corps)); toast('Destinataire enregistré'); return; }
  corps.channel = f.channel;
  if (f.channel === 'telegram') {
    if (!choisie.value) throw new Error('Choisissez une conversation dans la liste (elle apparaît après un message au bot)');
    corps.to = choisie.value.id; corps.name ||= choisie.value.name;
  } else corps.to = f.to.trim();
  l.poser(await post('/notifications/recipients', corps));
  toast('Destinataire ajouté : envoyez-lui un essai pour vérifier.');
}
async function retirer() {
  try { const nom = r0.value.name; l.poser(await del(`/notifications/recipients/${enc(id)}`)); fermer(); toast(`${nom} ne recevra plus les alertes`); } catch (e) { toast(e.message); }
}
</script>

<template>
  <Fenetre v-if="!pret || (id && !r0)" titre="Destinataire"><Etat nu :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()">Ce destinataire a été retiré.</Etat></Fenetre>
  <FormFenetre v-else :titre="id ? 'Modifier le destinataire' : 'Ajouter un destinataire'" :ok="id ? 'Enregistrer' : 'Ajouter'" :envoyer="enregistrer">
    <Champ v-slot="{ id: c }" libelle="Envoyer par"><select :id="c" v-model="f.channel" name="channel" :disabled="Boolean(id)"><option value="telegram">Telegram</option><option value="email">E-mail</option></select></Champ>
    <section v-if="f.channel === 'telegram' && !id" class="recherche"><div class="panel-head"><h3>Conversations du bot</h3><Bouton ico="refresh" :occupe="bot.cherche" :disabled="!l.v.telegram.configured" @click="chercher">Rechercher de nouveau</Bouton></div>
      <p class="aide" role="status">{{ etatBot }}</p>
      <div v-if="bot.liste?.length" class="defile"><label v-for="c in bot.liste" :key="c.id" class="coche"><input type="radio" name="chat" :value="c.id" :checked="choisie?.id === c.id" :disabled="prise(c)" @change="choisir(c)"><span>{{ c.name }}<small>{{ [c.type, c.username && `@${c.username}`, prise(c) && 'déjà destinataire'].filter(Boolean).join(' · ') }}</small></span></label></div></section>
    <Champ v-if="f.channel === 'email'" v-slot="{ id: c }" libelle="Adresse e-mail"><input :id="c" v-model="f.to" name="to" type="email" spellcheck="false" autocomplete="off" placeholder="ex. gardien@monecole.sn" :readonly="Boolean(id)"></Champ>
    <Champ v-slot="{ id: c }" libelle="Nom"><input :id="c" v-model="f.name" name="name" maxlength="60" placeholder="ex. Groupe sécurité" @input="nomRepris = false"></Champ>
    <Champ v-slot="{ id: c }" libelle="Alertes à envoyer"><select :id="c" v-model="f.level" name="level"><option value="critical">Urgentes seulement : intrusion, porte forcée, appareil injoignable</option><option value="warning">Urgentes et avertissements : aussi équipements allumés hors horaires, autoprotection</option><option value="info">Toutes : aussi piles faibles et mises à jour</option></select></Champ>
    <fieldset><legend>Niveau</legend>
      <label class="coche"><input v-model="f.second" type="radio" name="second" :value="false"><span>Premier niveau<small>Reçoit les alertes dès leur apparition.</small></span></label>
      <label class="coche"><input v-model="f.second" type="radio" name="second" :value="true"><span>Second niveau<small>Reçoit seulement les alertes escaladées, restées sans prise en charge : ni avertissements, ni informations.</small></span></label>
      <Champ v-if="f.second" v-slot="{ id: c }" libelle="Après (minutes, 1 à 240)"><input :id="c" v-model="f.apres" name="apres" type="number" min="1" max="240" step="1" inputmode="numeric"></Champ></fieldset>
    <fieldset><legend>Modules</legend><label v-for="(t, k) in l.v.modules" :key="k" class="coche"><input v-model="f.modules" type="checkbox" name="module" :value="k">{{ t }}</label></fieldset>
    <fieldset v-if="plusieursSites"><legend>Sites</legend><label v-for="s in sites" :key="s.id" class="coche"><input v-model="f.localSites" type="checkbox" name="site" :value="s.id">{{ s.name }}</label></fieldset>
    <fieldset><legend>Reçoit aussi</legend>
      <label class="coche"><input v-model="f.report" type="checkbox" name="report"><span>Bilan mensuel de l'énergie<small>Le 1er du mois à 8 h, avec le PDF et le classeur Excel.</small></span></label>
      <label class="coche"><input v-model="f.backup" type="checkbox" name="backup"><span>Sauvegardes chiffrées de la passerelle<small>Fichier joint à chaque sauvegarde automatique.</small></span></label>
      <label v-if="autres.v?.mode === 'console' || avant.sites" class="coche"><input v-model="f.sites" type="checkbox" name="sites"><span>Alertes des autres sites rattachés à cette console<small>Selon le niveau et les modules choisis.</small></span></label></fieldset>
    <template v-if="id" #gauche><BoutonConfirme ico="trash" class="al-gauche" question="Confirmer le retrait" @confirme="retirer">Retirer</BoutonConfirme></template>
  </FormFenetre>
</template>

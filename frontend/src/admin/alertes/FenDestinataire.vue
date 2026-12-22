<!-- Fenêtre « Ajouter un destinataire » ou « Modifier le destinataire » -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { ST } from '../sites/sites.js';
import { lsMulti, lsSites } from '../parametres/sites-locaux.js';
import { NTF } from './alertes.js';

const envoi = useEnvoi('notif');
const vide = () => ({ channel: 'telegram', name: '', level: 'warning', to: '', report: false, backup: false, sites: false, localSites: [], modules: [], second: false, apres: 10 });
const f = reactive(vide());
const edit = ref(null), pick = ref(null), sitesAvant = ref(false), secondAvant = ref(false);
let auto = false;
const v = computed(() => NTF.v);
const tg = computed(() => f.channel === 'telegram');

useFenetre('notif', (ctx) => {
  if (!NTF.v) { closeModal(); return; }
  const r = ctx?.id ? NTF.v.recipients.find((x) => x.id === ctx.id) : null;
  edit.value = r ? r.id : null; pick.value = null; auto = false; sitesAvant.value = Boolean(r?.sites); secondAvant.value = Boolean(r?.escalateAfter);
  const t = NTF.v.telegram.configured;
  Object.assign(f, vide(), {
    channel: r ? r.channel : t || !NTF.v.email.configured ? 'telegram' : 'email',
    name: r ? r.name : '', level: r ? r.level : 'warning', to: r && r.channel === 'email' ? r.to : '',
    report: Boolean(r?.report), backup: Boolean(r?.backup), sites: Boolean(r?.sites), second: Boolean(r?.escalateAfter), apres: r?.escalateAfter || 10,
    // vide = tous les sites : on coche tout ; une liste limitée ne coche que les siens
    localSites: r?.localSites?.length ? [...r.localSites] : lsSites().map((x) => x.id),
    modules: Object.keys(NTF.v.modules).filter((k) => !r || !r.modules.length || r.modules.includes(k))
  });
  if (!r && f.channel === 'telegram' && t) chercher();
});

async function chercher() {
  if (NTF.chatsBusy) return;
  NTF.chatsBusy = true; NTF.chatsErr = '';
  try { NTF.chats = (await post('/notifications/telegram/chats')).chats; } catch (err) { NTF.chats = null; NTF.chatsErr = err.message; }
  finally { NTF.chatsBusy = false; }
}
const changerCanal = () => { if (tg.value && !NTF.chats && NTF.v.telegram.configured) chercher(); };
const chats = computed(() => (v.value?.telegram.configured && !NTF.chatsBusy && !NTF.chatsErr ? NTF.chats || [] : []));
const etat = computed(() => {
  if (!v.value) return '';
  if (!v.value.telegram.configured) return "Aucun bot connecté : connectez-le d'abord dans la partie Telegram de cette page.";
  if (NTF.chatsBusy) return 'Recherche des conversations du bot…';
  if (NTF.chatsErr) return NTF.chatsErr;
  const bot = v.value.telegram.bot || 'au bot';
  return chats.value.length
    ? `Choisissez la personne ou le groupe. Absent de la liste ? Écrivez /start à ${bot} (ou ajoutez-le au groupe), puis « Rechercher de nouveau ».`
    : `Personne n'a encore écrit au bot. Dans Telegram, écrivez /start à ${bot}, ou ajoutez-le à un groupe, puis « Rechercher de nouveau ».`;
});
const pris = (c) => v.value.recipients.some((r) => r.channel === 'telegram' && r.to === c.id);
function choisir(c) {
  pick.value = c;
  if (!f.name.trim() || auto) { f.name = c.name; auto = true; }
}

const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const modules = Object.keys(NTF.v.modules).filter((k) => f.modules.includes(k));
  if (!modules.length) throw new Error('Cochez au moins un module');
  const ids = lsSites().map((x) => x.id), choisis = ids.filter((x) => f.localSites.includes(x));
  if (lsMulti() && !choisis.length) throw new Error('Cochez au moins un site');
  const body = { name: f.name.trim(), level: f.level, modules, report: f.report, backup: f.backup, sites: f.sites, ...(lsMulti() ? { localSites: choisis.length === ids.length ? [] : choisis } : {}),
    ...(f.second || secondAvant.value ? { escalateAfter: f.second ? Number(f.apres) : null } : {}) };
  if (edit.value) NTF.v = await post(`/notifications/recipients/${enc(edit.value)}`, body);
  else {
    body.channel = f.channel;
    if (body.channel === 'telegram') {
      if (!pick.value) throw new Error("Choisissez une conversation dans la liste (elle apparaît après un message au bot)");
      body.to = pick.value.id; body.name = body.name || pick.value.name;
    } else body.to = f.to.trim();
    NTF.v = await post('/notifications/recipients', body);
  }
  closeModal();
  toast(edit.value ? 'Destinataire enregistré' : 'Destinataire ajouté : envoyez-lui un essai pour vérifier.');
});
</script>

<template>
  <form class="modal" id="m-notif" :hidden="fenetre.nom !== 'notif'" @submit.prevent="enregistrer">
    <h3 id="m-notif-t">{{ edit ? 'Modifier le destinataire' : 'Ajouter un destinataire' }}</h3>
    <fieldset class="ntf-ch" id="notif-ch">
      <legend>Envoyer par</legend>
      <label><input type="radio" name="channel" value="telegram" v-model="f.channel" :disabled="Boolean(edit)" @change="changerCanal"> Telegram</label>
      <label><input type="radio" name="channel" value="email" v-model="f.channel" :disabled="Boolean(edit)" @change="changerCanal"> E-mail</label>
    </fieldset>
    <section class="scan" id="notif-tg" aria-labelledby="notif-tg-t" :hidden="!tg || Boolean(edit)">
      <div class="scan-h"><b id="notif-tg-t">Conversations du bot</b><button type="button" class="btn-ghost sm" id="notif-chats-btn" :disabled="NTF.chatsBusy || !v?.telegram.configured" @click="chercher">Rechercher de nouveau</button></div>
      <p class="scan-st muted small" id="notif-chats-st" role="status">{{ etat }}</p>
      <div class="scan-list" id="notif-chats">
        <label v-for="(c, i) in chats" :key="c.id" class="scan-it" :class="{ off: pris(c), sel: pick?.id === c.id }">
          <span class="dev-ic"><Icone :n="c.type === 'personne' ? 'user' : 'users'" /></span>
          <span class="grow"><span class="dev-n">{{ c.name }}</span><span class="dev-m">{{ c.type }}{{ c.username ? ` · @${c.username}` : '' }}{{ pris(c) ? ' · déjà destinataire' : '' }}</span></span>
          <span class="scan-ck"><input type="radio" name="chat" :value="i" :checked="pick?.id === c.id" :disabled="pris(c)" :aria-label="c.name" @change="choisir(c)"></span>
        </label>
      </div>
    </section>
    <label id="notif-mail" :hidden="tg">Adresse e-mail<input name="to" v-model="f.to" type="email" spellcheck="false" autocomplete="off" placeholder="ex. gardien@monecole.sn" :readonly="Boolean(edit)" :required="!tg && !edit"></label>
    <label>Nom<input name="name" v-model="f.name" maxlength="60" placeholder="ex. Groupe sécurité" @input="auto = false"></label>
    <label>Alertes à envoyer<select name="level" v-model="f.level">
      <option value="critical">Urgentes seulement : intrusion, porte forcée, appareil injoignable</option>
      <option value="warning">Urgentes et avertissements : aussi équipements allumés hors horaires, autoprotection</option>
      <option value="info">Toutes : aussi piles faibles et mises à jour</option>
    </select></label>
    <fieldset class="ntf-mods" id="notif-esc"><legend>Niveau</legend>
      <label><input type="radio" name="niveau" :value="false" v-model="f.second"> Premier niveau : reçoit les alertes dès leur apparition</label>
      <label><input type="radio" name="niveau" :value="true" v-model="f.second"> Second niveau : reçoit seulement les alertes restées sans prise en charge</label>
      <label v-if="f.second" class="ntf-apres">Après (minutes)<input name="apres" type="number" min="1" max="240" step="1" inputmode="numeric" v-model="f.apres" required></label>
      <p v-if="f.second" class="hint">Un destinataire de second niveau ne reçoit ni les avertissements, ni les informations, ni les événements : seulement les alertes escaladées (par défaut, les alertes critiques d'alarme et de contrôle d'accès).</p>
    </fieldset>
    <fieldset class="ntf-mods" id="notif-mods"><legend>Modules</legend>
      <label v-for="(label, k) in v?.modules" :key="k"><input type="checkbox" name="mod" :value="k" v-model="f.modules"> {{ label }}</label>
    </fieldset>
    <fieldset class="ntf-mods" id="notif-sites" v-if="lsMulti()"><legend>Sites</legend>
      <label v-for="s in lsSites()" :key="s.id"><input type="checkbox" name="localSite" :value="s.id" v-model="f.localSites"> {{ s.name }}</label>
    </fieldset>
    <div class="ntf-mods"><label><input type="checkbox" name="report" v-model="f.report"> Bilan mensuel de l'énergie (le 1er du mois à 8 h, avec le classeur Excel)</label>
      <label><input type="checkbox" name="backup" v-model="f.backup"> Sauvegardes chiffrées de la passerelle (fichier joint à chaque sauvegarde automatique)</label>
      <label id="ntf-sites-l" :hidden="!(ST.v?.mode === 'console' || sitesAvant)"><input type="checkbox" name="sites" v-model="f.sites"> Alertes des autres sites rattachés à cette console (selon le niveau et les modules choisis)</label></div>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || (edit ? 'Enregistrer' : 'Ajouter') }}</button></div>
  </form>
</template>

<!-- Ce site rattaché à une console : état de la liaison, commandes permises, adresse de retour, détachement -->
<script setup>
import { computed, ref, watch } from 'vue';
import { toast } from '../../commun/session.js';
import { api, post } from '../api.js';
import { can } from '../etat.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { ST, loadSites, stAgo, stWhen } from './sites.js';

const l = computed(() => (ST.v?.mode === 'site' ? ST.v.link : null));
const admin = computed(() => can('admin'));
const tard = computed(() => Boolean(l.value && (!l.value.lastOk || Date.now() - l.value.lastOk > 3 * 60000)));
const erreur = ref(''), occupe = ref(false), adresse = ref(null), detache = ref(false);
watch(l, (v) => { const champ = adresse.value; if (v && champ && document.activeElement !== champ) champ.value = v.siteUrl || ''; }, { flush: 'post' });

const lignes = computed(() => {
  const x = l.value; if (!x) return [];
  return [
    ['Console', `${x.console.name} · ${x.console.host}${x.console.pinned ? ' · certificat vérifié' : ''}`],
    ['Rattaché', `${stWhen(x.linkedAt)}${x.linkedBy ? ` par ${x.linkedBy}` : ''}`],
    ['Dernier envoi réussi', x.lastOk ? stAgo(x.lastOk) : 'aucun pour l\'instant'],
    ...(x.lastError ? [['Dernière erreur', `${x.lastError} (${stAgo(x.lastErrorAt)})`]] : []),
    ...(x.lastCommand ? [['Dernière commande reçue', `${stAgo(x.lastCommand.at)} · ${x.lastCommand.ok ? 'exécutée' : 'refusée'}`]] : [])
  ];
});

async function options(body, fait) {
  erreur.value = '';
  try { ST.v.link = await post('/sites/link/options', body); toast(fait); }
  catch (err) { erreur.value = err.message; }
}
async function commandes() {
  const on = !l.value.commands;
  occupe.value = true;
  await options({ commands: on }, on ? 'La console peut maintenant allumer et éteindre les équipements de ce site' : 'Commandes de la console refusées');
  occupe.value = false;
}
async function detacher() {
  detache.value = true;
  try { await api('/sites/link', { method: 'DELETE' }); toast('Ce site est détaché de la console'); await loadSites(); }
  catch (err) { erreur.value = err.message; }
  finally { detache.value = false; }
}
</script>

<template>
  <section class="card narrow stack" id="st-link" :hidden="!l">
    <div class="ntf-head"><div class="grow"><h2>Console centrale</h2><p class="muted small" id="sl-sub">{{ l ? `Ce site est rattaché à « ${l.console.name} » sous le nom « ${l.siteLabel || ST.v.consoleName} ». Il lui envoie son état chaque minute, et tout de suite quand une alerte apparaît ou disparaît.` : '' }}</p></div>
      <span class="pill" :class="{ alarm: l && (l.revoked || tard) }" id="sl-pill">{{ !l ? '–' : l.revoked ? 'Retiré par la console' : tard ? 'Sans nouvelles' : 'En liaison' }}</span></div>
    <dl class="kv small" id="sl-kv"><template v-for="[k, x] in lignes" :key="k"><dt>{{ k }}</dt><dd>{{ x }}</dd></template></dl>
    <p class="warn-text small" id="sl-revoked" :hidden="!l?.revoked">La console a retiré ce site : plus rien n'est envoyé. Détachez-le, puis rattachez-le avec une nouvelle clé si besoin.</p>
    <div class="ntf-head">
      <div class="grow"><b>Commandes de la console</b><p class="muted small">Permet aux comptes de la console d'allumer et d'éteindre les équipements de ce site. Chaque commande est inscrite au journal de ce site avec le nom de son auteur.</p></div>
      <div class="ntf-on"><span id="sl-cmd-state">{{ l?.commands ? 'Permises' : 'Refusées' }}</span><button type="button" class="switch" role="switch" id="sl-cmd" aria-labelledby="sl-cmd-state" :aria-checked="String(Boolean(l?.commands))" :disabled="!l || !admin || occupe" @click="commandes"></button></div>
    </div>
    <form class="stack" id="sl-url" @submit.prevent="options({ siteUrl: adresse.value.trim() }, 'Adresse enregistrée')">
      <label>Adresse de ce back-office pour la console (facultatif)<input name="siteUrl" ref="adresse" spellcheck="false" autocomplete="off" placeholder="ex. https://192.168.1.20:3443" :disabled="!admin"></label>
      <p class="hint">Si la console peut joindre ce site (même réseau ou VPN), elle affiche un lien « Ouvrir son back-office ». Il faut alors un compte sur ce site.</p>
      <div class="form-actions" data-need="admin"><button class="btn-ghost">Enregistrer l'adresse</button>
        <span class="grow"></span><BoutonConfirme class="btn-ghost btn-danger" id="sl-detach" confirm="Confirmer le détachement" :disabled="detache" @ok="detacher">Détacher de la console</BoutonConfirme></div>
    </form>
    <p class="form-err" id="sl-err" :hidden="!erreur">{{ erreur }}</p>
  </section>
</template>

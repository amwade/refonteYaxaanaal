<!-- Bouton du profil (barre du haut) : compte, interface, paramètres du site, supervision, déconnexion -->
<script setup>
import { computed, nextTick, ref } from 'vue';
import { S } from '../etat.js';
import { can } from '../../commun/session.js';
import { habillage, INTERFACES, choisirInterface } from '../../commun/habillage.js';
import { openMe, logout } from '../comptes/comptes.js';
import IconeV8 from './IconeV8.vue';
import { ouvrir } from './nav.js';

const props = defineProps({ ouvert: Boolean });
const emit = defineEmits(['update:ouvert']);
const pop = ref(null);
const u = computed(() => S.me?.user);
async function basculer() {
  emit('update:ouvert', !props.ouvert);
  if (!props.ouvert) { await nextTick(); pop.value?.querySelector('button, input')?.focus(); }
}
const agir = (f) => { emit('update:ouvert', false); f(); };
const echap = (e) => { if (e.key === 'Escape') { emit('update:ouvert', false); document.querySelector('.x-profile')?.focus(); } };
</script>

<template>
  <div class="x-profile-w" @keydown="echap">
    <button type="button" class="x-btn x-profile" aria-haspopup="dialog" :aria-expanded="ouvert" @click.stop="basculer"><IconeV8 n="settings" :s="15" />{{ u?.roleLabel || 'Compte' }} ▾</button>
    <div v-if="ouvert" ref="pop" class="x-profile-pop" role="dialog" aria-label="Profil">
      <div class="x-profile-id"><b>{{ u?.name || '–' }}</b><small>{{ u ? `${u.roleLabel || 'Compte'} · ${u.username}` : '' }}</small></div>
      <button type="button" class="x-profile-option" @click="agir(openMe)">Mon compte</button>
      <button v-if="habillage.ui === 'home' && can('manage')" type="button" class="x-profile-option" @click="agir(() => ouvrir('settings'))">Paramètres du site</button>
      <fieldset class="x-profile-ui"><legend>Interface</legend>
        <label v-for="i in INTERFACES" :key="i.id"><input type="radio" name="x-ui" :value="i.id" :checked="habillage.ui === i.id" @change="choisirInterface(i.id)"><span><b>{{ i.label }}</b><small>{{ i.desc }}</small></span></label>
      </fieldset>
      <a class="x-profile-option" href="/" target="_blank" rel="noopener">Ouvrir la supervision</a>
      <button type="button" class="x-profile-option" @click="agir(logout)">Se déconnecter</button>
    </div>
  </div>
</template>

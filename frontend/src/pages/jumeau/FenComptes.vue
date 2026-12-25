<!-- Comptes autorisés à voir les jumeaux numériques (pièces en 3D et photos) d'un site (administrateur). Aucun rôle n'y donne droit d'office, ni celui d'administrateur. -->
<script setup>
import { reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { lireSession, session } from '../../etat/session.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const lu = useLecture('/auth/accounts', 0), occupe = reactive(new Set()), erreur = ref('');
const ouvert = (a) => (a.interieurs || []).includes(p.ctx.site.id);
async function changer(a, ev) {
  const c = ev.target, on = c.checked, sites = on ? [...(a.interieurs || []), p.ctx.site.id] : a.interieurs.filter((x) => x !== p.ctx.site.id);
  occupe.add(a.username); erreur.value = '';
  try {
    await post(`/auth/accounts/${enc(a.username)}/interiors`, { sites });
    await lu.recharger();
    if (a.username === session.me?.username) await lireSession();
    relire('/twins'); toast(on ? `${a.name} peut voir les pièces en 3D et les photos` : `${a.name} ne voit plus les pièces en 3D ni les photos`);
  } catch (e) { c.checked = !on; erreur.value = e.message; } finally { occupe.delete(a.username); }
}
</script>

<template>
  <Fenetre titre="Comptes autorisés" :texte="`Pièces en 3D et photos de ${ctx.site.name}`">
    <p class="aide">Ces images montrent l'intérieur des lieux. Aucun rôle n'y donne accès d'office, y compris celui d'administrateur. L'accès support n'y a jamais droit. Les opérateurs et la supervision ne voient que les pièces publiées.</p>
    <Etat v-if="!lu.v" nu :charge="lu.charge" :erreur="lu.erreur" @essayer="lu.recharger()" />
    <div v-else class="defile"><label v-for="a in lu.v.accounts.filter((x) => !x.support)" :key="a.username" class="coche"><input type="checkbox" :checked="ouvert(a)" :disabled="occupe.has(a.username)" @change="changer(a, $event)"><span>{{ a.name }}<small>{{ a.username }} · {{ a.roleLabel }}</small></span></label></div>
    <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
    <template #actions><Bouton primaire @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>

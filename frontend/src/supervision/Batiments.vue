<!-- Équipements et capteurs par bâtiment : ce qui demande attention d'abord ; un bâtiment tout éteint se réduit à une ligne -->
<script setup>
import { computed, nextTick, watch } from 'vue';
import Icone from '../commun/Icone.vue';
import LigneEquipement from './LigneEquipement.vue';
import LigneCapteur from './LigneCapteur.vue';
import BoutonEteindre from './BoutonEteindre.vue';
import { plural } from '../commun/outils.js';
import { BACK, S, matches, places } from './etat.js';
import { aucunIci, buildingGroups, devState, senRowState, watts } from './lieux.js';

const ST_RANK = { bad: 0, warn: 1, on: 2, off: 3 };
const groupes = computed(() => buildingGroups(places()).map((g) => {
  const devs = g.items.filter((x) => !x.sensor), sens = g.items.filter((x) => x.sensor);
  const lignes = devs.map((d, i) => ({ d, i, etat: devState(d), cache: !matches(d) }))
    .sort((a, b) => (ST_RANK[a.etat[0]] ?? 4) - (ST_RANK[b.etat[0]] ?? 4) || a.i - b.i);
  const capteurs = sens.map((s) => ({ s, etat: senRowState(s), cache: !matches(s) }));
  const vus = lignes.filter((l) => !l.cache), capteursVus = capteurs.filter((c) => !c.cache);
  const repliable = vus.length >= 3 && vus.every((l) => l.etat[0] === 'off') && capteurs.every((c) => c.cache || !['warn', 'bad'].includes(c.etat[0]));
  const nombre = repliable ? `${vus.length} équipements, tous éteints`
    : [vus.length && `${vus.length} ${plural(vus.length, 'équipement')}`, capteursVus.length && `${capteursVus.length} ${plural(capteursVus.length, 'capteur')}`].filter(Boolean).join(' · ');
  // aucun équipement joignable : pas de « 0 W », rien n'est mesuré
  const puissance = vus.some((l) => l.d.online) ? watts(vus.reduce((a, l) => a + (l.d.online ? l.d.status?.apower || 0 : 0), 0)) : '';
  return { label: g.label, devs, sens, lignes, capteurs, cache: !vus.length && !capteursVus.length, repliable, replie: repliable && !S.openBld.has(g.label), nombre, puissance };
}));
const plier = (cle) => (S.openBld.has(cle) ? S.openBld.delete(cle) : S.openBld.add(cle));

// Une ligne déplacée garde le focus du clavier
watch(groupes, async () => {
  const f = document.activeElement?.closest('#dev-grid') ? document.activeElement : null;
  if (!f) return;
  await nextTick();
  if (document.activeElement !== f) f.focus({ preventScroll: true });
});
</script>

<template>
  <div class="dash-list" id="dev-grid">
    <section v-if="!S.built" class="card bld" aria-busy="true">
      <div class="bld-h"><h2>Équipements</h2><span class="muted" role="status">{{ S.gw === 'down' ? 'Pas de réponse de la passerelle' : 'Lecture des modules…' }}</span></div>
      <div class="dev-row" aria-hidden="true"><span class="sk sk-i"></span><span class="grow sk-t"><span class="sk" style="width: 60%"></span><span class="sk sm" style="width: 40%"></span></span><span class="sk sk-w"></span></div>
      <div class="dev-row" aria-hidden="true"><span class="sk sk-i"></span><span class="grow sk-t"><span class="sk" style="width: 50%"></span><span class="sk sm" style="width: 30%"></span></span><span class="sk sk-w"></span></div>
      <div class="dev-row" aria-hidden="true"><span class="sk sk-i"></span><span class="grow sk-t"><span class="sk" style="width: 55%"></span><span class="sk sm" style="width: 35%"></span></span><span class="sk sk-w"></span></div>
    </section>
    <section v-else-if="!groupes.length" class="card bld">
      <h2>Équipements</h2>
      <p class="empty-t">Aucun équipement sur ce site.</p>
      <p class="muted">Chaque relais d'un module devient un équipement. Les modules s'ajoutent dans le back-office, page Domotique et énergie, où la passerelle les cherche sur le réseau.</p>
      <a class="btn-primary" :href="`${BACK}#devices`">Ajouter un module</a>
    </section>
    <template v-else>
      <section v-for="g in groupes" :key="g.label" class="card bld" :class="{ 'is-folded': g.replie }" :hidden="g.cache"
        :data-ids="g.devs.map((d) => d.id).join(' ')" :data-sids="g.sens.map((s) => s.id).join(' ')" :data-key="g.label">
        <div class="bld-h"><h2>{{ g.label }}</h2><span class="muted" data-g-n>{{ g.nombre }}</span><span class="bld-w num" data-g-w>{{ g.puissance }}</span>
          <BoutonEteindre :devs="g.devs" :lieu="g.label" />
          <button type="button" class="btn-ghost sm bld-fold" data-fold :aria-expanded="!g.replie" :hidden="!g.repliable"
            :aria-label="`${g.replie ? 'Afficher' : 'Masquer'} les équipements : ${g.label}`" @click="plier(g.label)"><span>{{ g.replie ? 'Afficher' : 'Masquer' }}</span><Icone n="chev" /></button></div>
        <LigneEquipement v-for="l in g.lignes" :key="l.d.id" :d="l.d" :i="l.i" :etat="l.etat" :hidden="l.cache" />
        <div v-if="g.sens.length" class="sen-rows"><LigneCapteur v-for="c in g.capteurs" :key="c.s.id" :s="c.s" :etat="c.etat" :hidden="c.cache" /></div>
      </section>
      <div class="card muted small" data-place-none :hidden="!aucunIci()">Aucun équipement à cet endroit. Choisissez un autre bâtiment ou une autre pièce, ou effacez la recherche.</div>
    </template>
  </div>
</template>

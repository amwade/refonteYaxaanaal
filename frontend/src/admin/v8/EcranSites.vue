<!-- Sites et espaces › Sites et bâtiments (reference/index.html, page sites) : sites de cette passerelle, bâtiments du site
     affiché ; la page Sites actuelle (console centrale, autres passerelles) suit dessous. -->
<script setup>
import { computed } from 'vue';
import { S } from '../etat.js';
import { can } from '../../commun/session.js';
import { nf } from '../../commun/outils.js';
import { habillage } from '../../commun/habillage.js';
import { SEN } from '../energie/releves.js';
import { stRemoteOnly } from '../sites/sites.js';
import EnteteV8 from './EnteteV8.vue';
import IconeV8 from './IconeV8.vue';
import PanneauSitesV8 from './PanneauSitesV8.vue';
import { auSite, enMarche } from './donnees.js';
import { nav, ouvrir } from './nav.js';

const actif = computed(() => S.page === 'sites' && nav.sous === 'sites');
// Compte limité à d'autres passerelles : rien de ce site
const local = computed(() => !stRemoteOnly());
const net = (v) => String(v || '').trim();
const batiments = computed(() => {
  const m = new Map();
  const ligne = (b) => m.get(b) || { nom: b || 'Sans bâtiment', pieces: new Set(), equipements: 0, enMarche: 0, capteurs: 0 };
  for (const d of S.devices.filter(auSite)) {
    const x = ligne(net(d.building)); if (net(d.room)) x.pieces.add(net(d.room));
    x.equipements += 1; if (enMarche(d)) x.enMarche += 1; m.set(net(d.building), x);
  }
  for (const s of SEN.list.filter(auSite)) {
    const x = ligne(net(s.building)); if (net(s.room)) x.pieces.add(net(s.room));
    x.capteurs += 1; m.set(net(s.building), x);
  }
  return [...m.entries()].sort(([a], [b]) => (!a) - (!b) || a.localeCompare(b, 'fr')).map(([, x]) => x);
});
</script>

<template>
  <section class="page x-ecran" :class="habillage.ui" :hidden="!actif" aria-label="Sites et bâtiments">
    <EnteteV8 titre="Sites et bâtiments" phrase="Consultez les sites et leurs passerelles.">
      <button v-if="local && can('manage')" type="button" class="x-btn" @click="ouvrir('settings')"><IconeV8 n="settings" :s="16" />Paramétrer le site</button>
    </EnteteV8>
    <template v-if="local">
      <PanneauSitesV8 />
      <div class="x-section-head"><h2>Organisation du site sélectionné</h2></div>
      <div v-if="batiments.length" class="x-panel x-table-wrap x-module-table"><table>
        <thead><tr><th>Bâtiment</th><th>Espaces</th><th>Équipements</th><th>En marche</th><th>Capteurs</th></tr></thead>
        <tbody><tr v-for="b in batiments" :key="b.nom">
          <td>{{ b.nom }}</td>
          <td class="num">{{ nf(b.pieces.size) }}</td><td class="num">{{ nf(b.equipements) }}</td><td class="num">{{ nf(b.enMarche) }}</td><td class="num">{{ nf(b.capteurs) }}</td>
        </tr></tbody>
      </table></div>
      <div v-else class="x-panel x-empty">Aucun équipement ni capteur sur ce site.</div>
    </template>
    <div class="x-section-head"><h2>Console centrale</h2></div>
  </section>
</template>

<!-- Modules d'un site rangés par bâtiment puis par pièce, « Sans bâtiment » et « Sans pièce » en dernier -->
<script setup>
import { computed } from 'vue';
import Icone from '../../commun/Icone.vue';
import { plural } from '../../commun/outils.js';
import { trimmed } from '../parametres/sites-locaux.js';
import Groupe from './Groupe.vue';
import { resume, visibles } from './lieux.js';

const p = defineProps({ list: Array, hb: String, hr: String });
const cmp = (a, z) => (!a - !z) || a.localeCompare(z, 'fr', { numeric: true });
const arbre = computed(() => {
  const tree = new Map();
  for (const d of p.list) {
    const b = trimmed(d.building), r = trimmed(d.room);
    if (!tree.has(b)) tree.set(b, new Map());
    const rooms = tree.get(b);
    if (!rooms.has(r)) rooms.set(r, []);
    rooms.get(r).push(d);
  }
  return [...tree.entries()].sort(([a], [z]) => cmp(a, z)).map(([b, rooms]) => ({
    b, rooms: [...rooms.entries()].sort(([a], [z]) => cmp(a, z)).map(([r, items]) => ({ r, items: [...items].sort((x, y) => x.name.localeCompare(y.name, 'fr', { numeric: true })) }))
  }));
});
const avecBatiment = computed(() => arbre.value.some((g) => g.b));
const tous = (g) => g.rooms.flatMap((x) => x.items);
const ids = (list) => list.map((d) => d.id).join(' ');
const nombre = (items) => (visibles(items).length > 1 ? `${visibles(items).length} ${plural(visibles(items).length, 'équipement')}` : '');
</script>

<template>
  <template v-for="g in arbre" :key="g.b">
    <component :is="avecBatiment ? 'section' : 'div'" :class="avecBatiment ? 'dev-bld' : null" :style="avecBatiment ? null : 'display: contents'"
      :data-ids="avecBatiment ? ids(tous(g)) : null" :aria-label="avecBatiment ? g.b || 'Sans bâtiment' : null" :hidden="avecBatiment && !visibles(tous(g)).length">
      <div v-if="avecBatiment" class="place-h"><component :is="hb"><Icone n="building" /><span>{{ g.b || 'Sans bâtiment' }}</span></component><span class="muted small num" data-g-sum>{{ resume(visibles(tous(g))) }}</span></div>
      <Groupe v-if="g.rooms.length === 1 && !g.rooms[0].r" :items="g.rooms[0].items" />
      <div v-else class="dev-rooms">
        <section v-for="x in g.rooms" :key="x.r" class="dev-room" :style="{ '--n': x.items.length }" :data-ids="ids(x.items)" :aria-label="x.r || 'Sans pièce'" :hidden="!visibles(x.items).length">
          <component :is="hr" class="dev-room-h"><Icone n="pin" /><span>{{ x.r || 'Sans pièce' }}</span><span class="muted small num" data-g-n>{{ nombre(x.items) }}</span></component>
          <Groupe :items="x.items" />
        </section>
      </div>
    </component>
  </template>
</template>

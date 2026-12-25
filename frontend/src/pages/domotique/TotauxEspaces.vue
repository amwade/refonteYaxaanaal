<!-- Totaux par bâtiment et par espace, sous la liste des équipements : en marche, puissance, énergie du jour, et « Éteindre » pour un
     poste qui peut commander (seulement si un relais y est en marche). -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { ouvrir } from '../../ui/fenetres.js';
import { kwh } from '../../commun/outils.js';
import { attendRaccordement, batimentDe, clePiece, enMarche, parLieu, pieceDe, puissance, watts } from '../../etat/equipements.js';
import { droits } from '../../etat/session.js';
import { S } from '../../etat/magasin.js';

const p = defineProps({ liste: { type: Array, required: true } });
const cols = computed(() => ['Espace', { t: 'Équipements', droite: true }, { t: 'En marche', droite: true }, { t: 'Hors ligne', droite: true }, { t: 'Puissance', droite: true }, { t: 'Aujourd’hui', droite: true }, ...(droits.commander ? [{ t: 'Action', droite: true }] : [])]);
const somme = (ds) => ({ n: ds.length, marche: ds.filter(enMarche).length, hors: ds.filter((d) => !d.online && !attendRaccordement(d)).length, w: ds.some((d) => puissance(d) != null) ? ds.reduce((a, d) => a + (puissance(d) || 0), 0) : null,
  wh: ds.reduce((a, d) => a + (d.todayWh || 0), 0), relais: ds.filter((d) => d.relay && enMarche(d) && !d.guarded).length, ids: ds.map((d) => d.id) });
const lignes = computed(() => {
  const ds = [...p.liste].sort(parLieu), batiments = [...new Set(ds.map(batimentDe))], out = [];
  for (const b of batiments) {
    const duBatiment = ds.filter((d) => batimentDe(d) === b), nom = b || (batiments.length > 1 ? 'Sans bâtiment' : '');
    if (nom) out.push({ cle: `b${b}`, nom, batiment: true, titre: `Éteindre : ${nom}`, ...somme(duBatiment) });
    for (const k of new Set(duBatiment.map(clePiece))) {
      const x = duBatiment.filter((d) => clePiece(d) === k), piece = pieceDe(x[0]) || 'Sans pièce';
      out.push({ cle: `p${k}`, nom: piece, sous: Boolean(nom), titre: `Éteindre : ${[b, piece].filter(Boolean).join(' › ')}`, ...somme(x) });
    }
  }
  return out;
});
</script>

<template>
  <SectionTitre titre="Totaux par espace" />
  <Tableau :cols="cols" :nombre="lignes.length" titre="Totaux par espace">
    <tr v-for="l in lignes" :key="l.cle"><td :class="{ 'dom-piece': l.sous }"><b v-if="l.batiment">{{ l.nom }}</b><template v-else>{{ l.nom }}</template></td><td class="droite">{{ l.n }}</td><td class="droite">{{ l.marche }}</td><td class="droite" :class="{ warn: l.hors }">{{ l.hors }}</td><td class="droite">{{ watts(l.w) }}</td><td class="droite">{{ kwh(l.wh) }} kWh</td>
      <td v-if="droits.commander" class="droite"><Bouton v-if="l.relais" :aria-label="l.titre" :disabled="S.gw === 'down'" @click="ouvrir('eteindre', { titre: l.titre, ids: l.ids })">Éteindre</Bouton><template v-else>–</template></td></tr>
  </Tableau>
</template>

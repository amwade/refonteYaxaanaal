<!-- Bilan du jour et du mois : comparaisons, objectif, économies, hors horaires, coupures. Absent de la maquette, présenté avec ses
     composants ; aucun chiffre n'est calculé sans mesure. -->
<script setup>
import { computed } from 'vue';
import Panneau from '../ui/Panneau.vue';
import Jauge from '../ui/Jauge.vue';
import { DAYS, dur, hhmm, kwh, nf, plural } from '../commun/outils.js';
import { useLecture } from '../etat/lecture.js';
import { horsHorairesWh } from '../etat/equipements.js';
import { avecSite, monnaie, tarif } from '../etat/site.js';
import { aller, visible } from '../coque/navigation.js';

const jour = useLecture(() => avecSite('/energy/today'));
const mois = useLecture(() => avecSite('/energy/history?period=month'));
const eco = useLecture(() => avecSite('/savings/summary'));
const courant = useLecture(() => avecSite('/power'));

const nomMois = computed(() => new Date().toLocaleDateString('fr-FR', { month: 'long' }));
const en = (m) => (/^[aeiou]/.test(m) ? `d'${m}` : `de ${m}`);
// Consommation depuis le 1er, face aux mêmes jours du mois précédent si les deux sont mesurés
const conso = computed(() => {
  const v = mois.v;
  if (!v?.devices?.length) return null;
  let wh = 0, debut = null;
  for (const b of v.buckets) { const j = Object.values(b.d || {}); if (j.length && debut == null) debut = b.ts; wh += j.reduce((a, [w]) => a + w, 0); }
  if (debut == null) return null;
  const c = v.devices.filter((d) => d.cmp && (d.cmp.wh > 0 || d.cmp.prevWh > 0)), avant = c.reduce((a, d) => a + d.cmp.prevWh, 0), pendant = c.reduce((a, d) => a + d.cmp.wh, 0);
  const pct = c.length && c.every((d) => d.cmp.ok) && avant >= 50 ? Math.round(((pendant - avant) / avant) * 100) : null;
  const p = new Date(v.buckets[0].ts), precedent = new Date(p.getFullYear(), p.getMonth() - 1, 1).toLocaleDateString('fr-FR', { month: 'long' });
  const texte = pct != null ? (pct === 0 ? `autant que les mêmes jours ${en(precedent)}` : `${nf(Math.abs(pct))} % de ${pct < 0 ? 'moins' : 'plus'} que les mêmes jours ${en(precedent)}`)
    : debut > v.buckets[0].ts ? `mesures depuis le ${new Date(debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : '';
  return { wh, texte: [tarif.value && `≈ ${nf((wh / 1000) * tarif.value)} ${monnaie.value}`, texte].filter(Boolean).join(', ') };
});
const objectif = computed(() => {
  const o = mois.v?.objective;
  if (!o) return null;
  const fin = new Date(); fin.setMonth(fin.getMonth() + 1, 0);
  const alerte = o.wh >= o.targetWh * 0.8;
  return { pct: o.pct, alerte, valeur: `${o.pct} % de ${kwh(o.targetWh)} kWh`,
    texte: o.wh > o.targetWh ? `Objectif dépassé de ${kwh(o.wh - o.targetWh)} kWh.` : o.projectedWh ? `Au rythme actuel : environ ${kwh(o.projectedWh)} kWh au ${fin.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.` : '' };
});
const cases = computed(() => {
  const out = [], v = jour.v, c = v?.compare, e = eco.v, m = courant.v?.month;
  if (v?.peak) out.push(['Pointe du jour sur 5 min', `${nf(v.peak.w)} W`, `à ${hhmm(v.peak.ts)}`]);
  if (c) out.push([`Face à ${DAYS[new Date().getDay()]} dernier`, Math.abs(c.pct) < 1 ? 'Identique' : `${c.pct > 0 ? '+' : '−'}${nf(Math.abs(c.pct))} %`, 'à la même heure']);
  if (horsHorairesWh.value >= 5) out.push(["Hors horaires aujourd'hui", `${kwh(horsHorairesWh.value)} kWh`, '', 'warn']);
  if (conso.value) out.push([`Consommé en ${nomMois.value}`, `${kwh(conso.value.wh)} kWh`, conso.value.texte]);
  if (e) out.push([`Économisé en ${nomMois.value}`, e.savedCost != null ? `${nf(e.savedCost)} ${e.currency}` : `${kwh(e.savedWh)} kWh`, e.cuts ? `${e.savedCost != null ? `${kwh(e.savedWh)} kWh évités, ` : ''}${e.cuts} ${plural(e.cuts, 'coupure')}` : 'aucune coupure comptée']);
  if (e?.offWh != null) out.push([`Hors horaires en ${nomMois.value}`, `${kwh(e.offWh)} kWh`, e.offCost != null ? `≈ ${nf(e.offCost)} ${e.currency}` : '', e.offWh >= 5 ? 'warn' : '']);
  if (m) out.push([`Coupures de courant en ${nomMois.value}`, m.cuts ? String(m.cuts) : 'Aucune', m.cuts && m.cutMs ? `${dur(m.cutMs / 60000)} au total` : '']);
  return out;
});
</script>

<template>
  <Panneau v-if="cases.length" titre="Bilan du jour et du mois" sous="Équipements suivis du site">
    <template #tete><button v-if="visible('energy-savings')" type="button" class="text-btn" @click="aller('energy-savings')">Voir le bilan</button></template>
    <div class="meter-totals bilan"><div v-for="[t, val, d, ton] in cases" :key="t"><span>{{ t }}</span><strong :class="ton">{{ val }}</strong><span v-if="d" class="small">{{ d }}</span></div></div>
    <template v-if="objectif"><Jauge :libelle="`Objectif du mois`" :valeur="objectif.valeur" :pct="objectif.pct" :couleur="objectif.alerte ? '#f59e0b' : undefined" /><p v-if="objectif.texte" class="small no-margin">{{ objectif.texte }}</p></template>
  </Panneau>
</template>

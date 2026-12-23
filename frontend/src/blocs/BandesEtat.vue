<!-- Ce qui demande une action maintenant, et seulement quand c'est le cas : équipements en marche hors horaires, crédit prépayé bas,
     groupe électrogène en marche, courant coupé. Même bandeau que la maquette (offline-banner). -->
<script setup>
import { computed } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Ico from '../ui/Ico.vue';
import { hhmm, nf, plural } from '../commun/outils.js';
import { SUPERVISION } from '../etat/api.js';
import { S } from '../etat/magasin.js';
import { horsHorairesListe, puissance, quand, watts } from '../etat/equipements.js';
import { useLecture } from '../etat/lecture.js';
import { compteGere, droits } from '../etat/session.js';
import { avecSite, monnaie, tarif } from '../etat/site.js';
import { ouvrir } from '../ui/fenetres.js';
import { aller, visible } from '../coque/navigation.js';

const credit = useLecture(() => avecSite('/recharges/summary'), 60000);
const courant = useLecture(() => avecSite('/power'), 10000);

const hh = computed(() => {
  const l = horsHorairesListe.value;
  if (!l.length) return null;
  const w = l.reduce((a, d) => a + (puissance(d) || 0), 0), sans = l.filter((d) => !d.relay).length;
  return { titre: `${l.length} ${plural(l.length, 'équipement')} en marche hors horaires`, k: l.length - sans,
    texte: `${watts(w)} en ce moment${tarif.value ? `, soit ≈ ${nf((w / 1000) * tarif.value)} ${monnaie.value} par heure` : ''}.${sans ? ` ${sans} sans relais, à éteindre sur place.` : ''}` };
});
const bas = computed(() => {
  const r = credit.v;
  if (!r?.active || !r.low) return null;
  const c = r.credit, j = (ts) => new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  const etat = c?.days != null ? `environ ${nf(c.days, 1)} ${plural(c.days, 'jour')} de crédit (${nf(c.kwh, 1)} kWh estimés)` : r.reading ? `${nf(r.reading.kwh, 1)} kWh restants à la lecture du ${j(r.reading.at)}` : 'crédit bas';
  return { titre: `Compteur prépayé : ${etat}`, texte: [r.next && (r.next.inDays < 0.5 ? 'À recharger maintenant.' : `À recharger avant le ${j(r.next.by)}.`), r.tips?.[0]].filter(Boolean).join(' ') };
});
const groupe = computed(() => (S.generator?.configured && S.generator.state === 'run' ? `Groupe électrogène en marche${S.generator.since ? ` depuis ${hhmm(S.generator.since)}` : ''}` : ''));
const coupure = computed(() => (courant.v?.state === 'dark' ? { titre: courant.v.since ? `Modules injoignables depuis ${quand(courant.v.since)}` : 'Tous les modules sont injoignables', texte: `${courant.v.darkWhy || 'Coupure de courant ou panne du réseau'}.` } : null));
</script>

<template>
  <div v-if="coupure" class="offline-banner" role="status"><Ico n="zap" /><span><b>{{ coupure.titre }}</b> {{ coupure.texte }}</span></div>
  <div v-if="hh" class="offline-banner" role="status"><Ico n="clock" /><span><b>{{ hh.titre }}</b> {{ hh.texte }}</span>
    <span class="banniere-actions"><a v-if="SUPERVISION && compteGere" class="btn" href="/admin/#schedules">Programmer l'arrêt</a><Bouton v-else-if="visible('schedules')" @click="aller('schedules')">Programmer l'arrêt</Bouton><Bouton v-if="hh.k && droits.operer" primaire @click="ouvrir('eteindre', { hors: true })">{{ hh.k === 1 ? "Éteindre l'équipement" : `Éteindre les ${hh.k}` }}</Bouton></span></div>
  <div v-if="bas" class="offline-banner" role="status"><Ico n="warning" /><span><b>{{ bas.titre }}.</b> {{ bas.texte }}</span><span v-if="visible('energy-tariffs')" class="banniere-actions"><Bouton @click="aller('energy-tariffs')">Noter une recharge</Bouton></span></div>
  <div v-if="groupe" class="offline-banner" role="status"><Ico n="fuel" /><span><b>{{ groupe }}.</b></span><span v-if="visible('energy-generator')" class="banniere-actions"><Bouton @click="aller('energy-generator')">Voir le groupe</Bouton></span></div>
</template>

<!-- Exemple à placer avec compteur.mjs dans frontend/src/admin/energie.
     Le parent fournit exclusivement le compteur sélectionné et autorisé. -->
<script setup>
import {computed} from 'vue'
import {carte} from './compteur.mjs'
const props=defineProps({compteur:Object,chargement:Boolean,erreur:String})
const m=computed(()=>carte(props.compteur))
const nombre=new Intl.NumberFormat('fr-SN',{maximumFractionDigits:2})
const fmt=(n,u)=>n==null?'—':nombre.format(n)+' '+u
</script>
<template>
  <section class="panel main-meter" aria-label="Compteur principal">
    <h2>{{m.nom}}</h2>
    <p v-if="chargement" role="status">Lecture en cours…</p>
    <p v-else-if="erreur" role="alert">{{erreur}}</p>
    <p v-else-if="!compteur">Aucun compteur pour ce site.</p>
    <template v-else>
      <p v-if="m.etat!=='ok'" role="status">Mesure instantanée indisponible</p>
      <strong v-else>{{fmt(m.total,'W')}}</strong>
      <p>Aujourd’hui · {{fmt(m.energie,'kWh')}} · Couverture {{fmt(m.couverture,'%')}}</p>
      <div class="phases">
        <article v-for="p in m.phases" :key="p.phase" class="phase-card">
          <b>{{p.phase}}</b><div class="phase-power">{{fmt(p.p,'W')}}</div>
          <small>{{fmt(p.v,'V')}} · {{fmt(p.a,'A')}} · {{fmt(p.hz,'Hz')}}</small>
        </article>
      </div>
    </template>
  </section>
</template>
<style scoped>.phases{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,155px),1fr));gap:12px}</style>

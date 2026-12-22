<!-- À traiter : fenêtre ouverte par la cloche (postes connectés au back-office seulement) -->
<script setup>
import Icone from '../commun/Icone.vue';
import AlerteActions from '../commun/AlerteActions.vue';
import { BACK, S, alertesVisibles, openAlerts, refresh } from './etat.js';
const ANCRE = { off: 'devices', schedule: 'devices', open: 'devices', alarm: 'alarm', access: 'access' };
</script>

<template>
  <section class="pop" id="alerts-pop" role="dialog" aria-modal="false" aria-labelledby="alerts-pop-t" :hidden="!S.alertesOuvertes">
    <div class="pop-h"><h2 id="alerts-pop-t">À traiter</h2><span class="muted small num" id="alerts-n">{{ alertesVisibles.length ? `${alertesVisibles.length} alerte${alertesVisibles.length > 1 ? 's' : ''}` : '' }}</span><span class="grow"></span>
      <button type="button" class="icon-btn sm" data-pop-close aria-label="Fermer" @click="openAlerts(false)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div id="alerts" class="stack pop-b">
      <template v-if="S.lu">
        <div v-if="!alertesVisibles.length" class="all-good"><Icone n="ok" />Tout est normal. Les alertes apparaîtront ici et sur la cloche.</div>
        <div v-for="a in alertesVisibles" :key="a.title" class="alert" :class="a.level"><Icone :n="a.level === 'info' ? 'info' : 'warn'" />
          <div class="grow"><b>{{ a.title }}</b><p>{{ a.text }}</p>
            <div v-if="a.action || a.level === 'info'" class="alert-a">
              <a v-if="a.action" class="btn-ghost sm" :href="`${BACK}#${ANCRE[a.action] || 'overview'}`"><Icone n="lock" />Traiter dans le back-office</a>
              <button v-if="a.level === 'info'" type="button" class="btn-ghost sm" :data-dismiss="a.title" @click.stop="S.dismissed.add(a.title)">Masquer</button>
            </div>
            <AlerteActions :a="a" @fait="refresh(true)" /></div></div>
      </template>
      <a v-if="S.anomalies" id="alerts-anom" class="alert info" :href="`${BACK}#devices`"><Icone n="info" /><div class="grow"><b>{{ S.anomalies }} anomalie{{ S.anomalies > 1 ? 's' : '' }} de consommation à vérifier</b><p>Le détail est dans le back-office, Domotique et énergie.</p></div></a>
    </div>
  </section>
</template>

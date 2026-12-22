<!-- Carte Sécurité : centrales, caméras, terminaux, trois derniers passages sans nom (hors session) -->
<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import VignetteCamera from './VignetteCamera.vue';
import { session } from '../commun/session.js';
import { accResult, accTermState, cap1, dayLabel, plural } from '../commun/outils.js';
import { S, acc, camApercu, when } from './etat.js';

const partitions = computed(() => S.alarms.flatMap((a) => a.subsystems.map((s) => ({
  cle: `${a.id}:${s.id}`, nom: S.alarms.length > 1 ? `${a.name} · ${s.name}` : s.name,
  classe: s.alarm ? 'warn' : s.arming === 'disarm' ? '' : 'on', texte: s.alarm ? 'Alarme en cours' : cap1(s.label)
}))));
const enPanne = computed(() => S.alarms.filter((a) => a.online === false || a.pausedUntil));
const horsLigne = computed(() => S.cameras.filter((c) => c.online === false));
const apercu = computed(camApercu);
// les caméras montrées en image disent déjà qu'elles sont hors ligne
const horsApercu = computed(() => horsLigne.value.filter((c) => !apercu.value.includes(c)));
const terms = computed(() => acc.st?.terminals || []);
const recents = computed(() => (acc.recent || []).slice(0, 3).map((e) => ({ ...e, res: accResult(e) })));
</script>

<template>
  <section class="card" id="dash-sec">
    <h2>Sécurité</h2>
    <p class="m sec-none" id="dash-none">Aucune centrale, caméra ni terminal sur ce site.</p>
    <ul class="sec-list" id="dash-sensors">
      <template v-if="S.alarmesLues">
        <li v-if="!S.alarms.length" class="m"><Icone n="shield" /><span class="grow">Aucune centrale d'alarme</span></li>
        <li v-for="p in partitions" :key="p.cle"><Icone n="shield" /><span class="grow">{{ p.nom }}</span><b :class="p.classe">{{ p.texte }}</b></li>
        <li v-for="a in enPanne" :key="a.id"><Icone n="shield" /><span class="grow">{{ a.name }}</span><b class="bad">{{ a.pausedUntil ? 'Mot de passe refusé' : 'Hors ligne' }}</b></li>
      </template>
    </ul>
    <ul class="sec-list" id="dash-cams">
      <template v-if="S.lu">
        <li v-if="!S.cameras.length" class="m"><Icone n="cam" /><span class="grow">Aucune caméra</span></li>
        <template v-else>
          <li><Icone n="cam" /><span class="grow">Vidéosurveillance</span><b :class="horsLigne.length ? 'bad' : 'ok'">{{ horsLigne.length
            ? `${S.cameras.length - horsLigne.length} ${plural(S.cameras.length - horsLigne.length, 'caméra')} sur ${S.cameras.length} en ligne`
            : `${S.cameras.length} ${plural(S.cameras.length, 'caméra')} en ligne` }}</b></li>
          <li v-for="c in horsApercu.slice(0, 3)" :key="c.id" class="sec-sub"><span class="grow">{{ c.name }}</span><b class="bad">Hors ligne{{ c.lastSeen ? ` depuis ${when(c.lastSeen)}` : '' }}</b></li>
          <li v-if="horsApercu.length > 3" class="sec-sub m">et {{ horsApercu.length - 3 }} {{ plural(horsApercu.length - 3, 'autre') }} hors ligne</li>
        </template>
      </template>
    </ul>
    <div class="sec-cams" v-if="S.lu && apercu.length">
      <VignetteCamera v-for="c in apercu" :key="c.id" :c="c" mini />
    </div>
    <ul class="sec-list" id="dash-doors">
      <template v-if="acc.st">
        <li v-if="!terms.length" class="m"><Icone n="key" /><span class="grow">Aucun terminal d'accès</span></li>
        <li v-for="t in terms" :key="t.id"><Icone n="key" /><span class="grow">{{ t.name }}</span><b :class="accTermState(t)[0]">{{ accTermState(t)[1] }}</b></li>
      </template>
    </ul>
    <div id="dash-pass" :hidden="!acc.st || session.control || !terms.length">
      <h3 class="sec-h3">Derniers passages</h3>
      <ul class="pass-list num" id="dash-pass-l">
        <template v-if="acc.st">
          <li v-for="(e, i) in recents" :key="i"><time :datetime="new Date(e.ts).toISOString()">{{ dayLabel(e.ts) }}</time><span class="grow">{{ e.terminalName }}</span><b :class="e.res[0]">{{ e.res[1].split(' · ')[0] }}</b></li>
          <li v-if="!recents.length" class="m">Aucun passage enregistré pour l'instant.</li>
        </template>
      </ul>
    </div>
    <a class="feed-all" href="#cameras" id="dash-cams-a" :hidden="!S.cameras.length">Voir les caméras</a>
  </section>
</template>

<!-- Carte d'une centrale d'alarme. admin : commandes et retrait (back-office) ; sinon consultation seule. -->
<script setup>
import { computed } from 'vue';
import Icone from './Icone.vue';
import Relais from './Relais.vue';
import { session } from './session.js';
import { alarmMatches, hhmm, inPart, nf, partState, plural, zoneState } from './outils.js';

const p = defineProps({ a: Object, admin: Boolean, search: { type: String, default: '' } });
// Contenu coupé depuis Internet : aucune commande, même au back-office
const adm = computed(() => p.admin && !p.a.restricted);
const etat = computed(() => {
  const a = p.a;
  return a.pausedUntil ? ['bad', 'Mot de passe refusé'] : a.online === false ? ['bad', 'Hors ligne'] : a.online ? ['ok', 'En ligne'] : ['off', 'Vérification en cours'];
});
const notes = computed(() => {
  const a = p.a, out = [];
  if (a.pausedUntil) out.push(['bad', `Mot de passe refusé : la passerelle ne réessaiera qu'à ${hhmm(a.pausedUntil)} pour ne pas bloquer le compte.${p.admin ? " S'il a été changé dans la centrale, retirez-la puis ajoutez-la de nouveau." : ''}`]);
  else if (a.online === false) out.push(['bad', a.lastError || 'Centrale injoignable']);
  if (a.controlsLockedUntil > Date.now()) out.push(['warn', `Trop de codes erronés : commandes bloquées jusqu'à ${hhmm(a.controlsLockedUntil)}.`]);
  return out;
});
const partitions = computed(() => p.a.subsystems.map((s) => {
  const zs = p.a.zones.filter((z) => inPart(z, s));
  return { s, etat: partState(s), zones: zs.length, ouvertes: zs.filter((z) => z.status === 'trigger' || z.open).length, contournees: zs.filter((z) => z.bypassed).length };
}));
const lieu = computed(() => {
  const a = p.a;
  return [a.room, [a.manufacturer, a.model].filter(Boolean).join(' '), a.host && `${a.host}${a.port ? `:${a.port}` : ''}`, a.firmware && `firmware ${a.firmware}`].filter(Boolean).join(' · ');
});
const sorties = computed(() => (p.a.outputs || []).map((o) => ({ kind: 'alarm', id: p.a.id, sub: o.id, name: o.name, on: o.on,
  disabled: !p.a.online || p.a.controlsLockedUntil > Date.now() || o.fault, state: o.fault ? 'module hors ligne' : o.on ? 'activée' : 'désactivée' })));
const COMMANDES = [['disarm', 'Désarmer', 'disarm'], ['stay', 'Armer partiel', 'stay'], ['away', 'Armer total', 'away']];
</script>

<template>
  <article class="card alarm-panel" :id="`alc-${a.id}`">
    <div class="dev-h">
      <span class="dev-ic"><Icone n="shield" /></span>
      <div class="grow"><div class="dev-n">{{ a.name }}</div><div class="dev-m num">{{ lieu }}</div></div>
      <span class="state" :class="etat[0]">{{ etat[1] }}</span>
    </div>
    <div v-if="a.restricted" class="dev-note"><Icone n="info" /><span>Contenu non autorisé depuis Internet : seul l'état est visible.</span></div>
    <div v-for="[c, t] in notes" :key="t" class="dev-note" :class="c"><Icone n="warn" /><span>{{ t }}</span></div>
    <div class="parts">
      <div v-for="x in partitions" :key="x.s.id" class="part" :class="x.etat[0]">
        <div class="part-h"><span class="part-n">{{ x.s.name }}</span><span class="part-s">{{ x.etat[1] }}</span></div>
        <div class="part-m num">{{ x.zones }} {{ plural(x.zones, 'zone') }}{{ x.ouvertes ? ` · ${x.ouvertes} ${plural(x.ouvertes, 'ouverte')} ou en détection` : '' }}{{ x.contournees ? ` · ${x.contournees} ${plural(x.contournees, 'contournée')}` : '' }}</div>
        <button v-if="adm && x.s.alarm" type="button" class="btn-warn" data-alarm-cmd="disarm" :data-al="a.id" :data-sub="x.s.id">Arrêter l'alarme (désarmer)</button>
        <div v-if="adm" class="seg" role="group" :aria-label="`Commande de la partition ${x.s.name}`">
          <button v-for="[cmd, l, arm] in COMMANDES" :key="cmd" type="button" :data-alarm-cmd="cmd" :data-al="a.id" :data-sub="x.s.id" :aria-pressed="x.s.arming === arm">{{ l }}</button>
        </div>
      </div>
      <p v-if="!partitions.length" class="muted small">Aucune partition active.</p>
    </div>
    <div v-if="a.zones.length" class="zone-wrap"><table class="zones">
      <thead><tr><th scope="col">Zone</th><th scope="col">Partition</th><th scope="col">Détecteur</th><th scope="col">Type</th><th scope="col">État</th><th scope="col" class="r">Pile</th><th v-if="adm" scope="col"><span class="sr">Action</span></th></tr></thead>
      <tbody>
        <tr v-for="z in a.zones" :key="z.id" :class="z.alarm ? 'is-alarm' : ''" :data-zrow="`${a.id}:${z.id}`" :hidden="!alarmMatches(a, z, search)">
          <td><b>{{ z.name }}</b><span v-if="z.bypassed" class="tag">contournée</span><span v-if="z.stayAway" class="tag">ignorée en partiel</span></td>
          <td>{{ z.subsystemName || '–' }}</td><td>{{ z.detectorLabel }}</td><td>{{ z.zoneTypeLabel }}</td>
          <td><span class="zst" :class="zoneState(z)[0]">{{ zoneState(z)[1] }}</span></td>
          <td class="r num" :class="{ low: z.lowBattery }">{{ z.battery != null ? `${nf(z.battery)} %` : '–' }}</td>
          <td v-if="adm" class="r"><button type="button" class="btn-ghost sm" :data-alarm-bypass="z.id" :data-al="a.id" :data-on="!z.bypassed">{{ z.bypassed ? 'Rétablir' : 'Contourner' }}</button></td>
        </tr>
      </tbody></table></div>
    <div v-if="a.devices.length" class="periph"><span v-for="(d, i) in a.devices" :key="i" class="chip" :class="{ warn: d.fault || d.tamper || d.lowBattery }">{{ d.kind }} · {{ d.name }}{{ d.battery != null ? ` · pile ${nf(d.battery)} %` : '' }}{{ d.fault ? ` · ${d.fault}` : '' }}{{ d.tamper ? ' · autoprotection' : '' }}</span></div>
    <Relais :title="`Sorties relais${session.control ? ' · code de la centrale demandé' : ''}`" :rows="sorties" />
    <div v-if="adm" class="tools">
      <template v-if="a.subsystems.length > 1"><button type="button" class="btn-ghost sm" data-alarm-cmd="away" :data-al="a.id" data-sub="all">Armer tout</button><button type="button" class="btn-ghost sm" data-alarm-cmd="disarm" :data-al="a.id" data-sub="all">Désarmer tout</button></template>
      <a v-if="a.webUrl" class="btn-ghost sm" data-need="admin" :href="a.webUrl" target="_blank" rel="noopener"><Icone n="ext" />Interface de la centrale</a>
      <span class="grow"></span>
      <button type="button" class="btn-ghost sm btn-danger" :data-alarm-remove="a.id">Retirer</button>
    </div>
  </article>
</template>

<!-- Vue d'ensemble : chiffres du site, alertes à traiter et journal -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Icone from '../../commun/Icone.vue';
import { calWhen, dayLabel, dur, nf, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { basculer } from '../../commun/relais.js';
import { api, enc, post } from '../api.js';
import CreditPrepaye from '../../commun/CreditPrepaye.vue';
import RechargesWoyofal from '../../commun/RechargesWoyofal.vue';
import AlerteCredit from '../../commun/AlerteCredit.vue';
import AlerteActions from '../../commun/AlerteActions.vue';
import { lsMulti, lsSites } from '../parametres/sites-locaux.js';
import { S, refresh } from '../etat.js';
import { openModal } from '../ui.js';
import { PW } from '../energie/releves.js';
import { ACC } from '../acces/acces.js';
import { SAV } from '../rapports/bilan.js';

const onl = (list) => list.filter((x) => x.online).length;
const pwDur = (ms) => (ms < 60000 ? "moins d'1 min" : dur(ms / 60000));
const stats = computed(() => {
  const st = ACC.st, terms = st ? st.terminals : [], eco = SAV.sum, pw = PW.v;
  return [
    ['Équipements en ligne', nf(onl(S.devices)), `sur ${nf(S.devices.length)}`, 'devices'],
    ['Caméras en ligne', nf(onl(S.cameras)), `sur ${nf(S.cameras.length)}`, 'cameras'],
    ["Centrales d'alarme", nf(onl(S.alarms)), `en ligne sur ${nf(S.alarms.length)}`, 'alarm'],
    ["Terminaux d'accès", st ? nf(onl(terms)) : '–', st ? `en ligne sur ${nf(terms.length)}` : '', 'access'],
    ['Personnes', st?.counts ? nf(st.counts.users) : '–', st?.counts ? `${nf(st.counts.active)} ${plural(st.counts.active, 'active')}` : '', 'access'],
    ['Économisé ce mois', eco ? nf(eco.savedCost ?? eco.savedWh / 1000, eco.savedCost != null ? 0 : 1) : '–',
      eco ? `${eco.savedCost != null ? eco.currency : 'kWh'} · ${eco.cuts} ${plural(eco.cuts, 'coupure')}` : '', 'reports'],
    ['Coupures de courant', pw ? nf(pw.month.cuts) : '–', pw ? (pw.month.cuts ? `ce mois · ${pwDur(pw.month.cutMs)}` : 'ce mois') : '', 'devices']
  ];
});
// Compteurs prépayés : une carte par site de la passerelle abonné au prépaiement (rien pour les autres)
const credits = ref([]);
const abonnes = computed(() => lsSites().filter((x) => x.tariffPlan?.meter === 'woyofal'));
async function chargerCredits() {
  if (S.page !== 'overview') return;
  const l = await Promise.all(abonnes.value.map((x) => api(`/recharges/summary?site=${enc(x.id)}`).then((r) => ({ ...r, nom: x.name })).catch(() => null)));
  credits.value = l.filter((r) => r?.active);
}
let minuterie = null;
onMounted(() => { minuterie = setInterval(chargerCredits, 60000); });
onBeforeUnmount(() => clearInterval(minuterie));
watch([() => S.page, () => abonnes.value.map((x) => `${x.id}:${x.tariffPlan?.code}`).join()], chargerCredits, { immediate: true });
const alertes = computed(() => S.alerts.filter((a) => !S.dismissed.has(a.title)));
const appareil = (a) => S.devices.find((x) => x.id === a.deviceId);
const masquer = (a) => { S.dismissed = new Set([...S.dismissed, a.title]); };
const sous = (e) => [e.detail, e.by && `par ${e.by}`].filter(Boolean).join(' · ');

async function agir(ev, a, quoi) {
  const b = ev.currentTarget;
  b.disabled = true;
  try {
    if (quoi === 'off') { await basculer({ kind: 'dev', id: a.deviceId, on: true, label: S.devices.find((x) => x.id === a.deviceId)?.name || 'Équipement' }); }
    else {
      const d = await post(`/devices/${enc(a.deviceId)}/planning`, { planning: { mode: 'site', offAfter: 0, on: false } });
      toast(`${d.name} : arrêt à chaque fermeture du site${d.nextAction ? `, prochain ${calWhen(d.nextAction.ts)}` : ''}`);
    }
    await refresh();
  } catch (err) { toast(err.message); b.disabled = false; }
}
</script>

<template>
  <section class="page" id="page-overview" :hidden="S.page !== 'overview'">
    <AlerteCredit v-for="c in credits.filter((x) => x.low)" :key="`bas-${c.site}`" :r="c" :site="lsMulti() ? c.nom : ''" :lien="true" />
    <dl class="card acc-stats ov-stats num" id="ov-stats">
      <div v-for="[l, v, s, page] in stats" :key="l"><dt><a :href="`#${page}`" :data-page-link="page">{{ l }}</a></dt><dd>{{ v }}<small>{{ s }}</small></dd></div>
    </dl>
    <div v-if="credits.length" class="ov-credits">
      <section v-for="c in credits" :key="c.site" class="card stack credit-card woy-full" :aria-label="`Compteur prépayé${lsMulti() ? `, ${c.nom}` : ''}`">
        <div class="card-h"><h2>Compteur prépayé</h2><span v-if="lsMulti()" class="muted small">{{ c.nom }}</span></div>
        <div class="woy-grid">
          <CreditPrepaye :r="c" :lien="true" plat />
          <RechargesWoyofal :r="c" plat />
        </div>
      </section>
    </div>
    <div class="row-2">
      <section class="card ov-col">
        <div class="card-h"><h2>À traiter</h2><span class="muted small num" id="alerts-n">{{ alertes.length || '' }}</span></div>
        <div id="alerts" class="stack">
          <div v-for="a in alertes" :key="a.deviceId + a.title" class="alert" :class="a.level">
            <Icone :n="a.level === 'info' ? 'info' : 'warn'" />
            <div class="grow"><b>{{ a.title }}</b><p>{{ a.text }}</p>
              <div v-if="a.action === 'off'" class="alert-a"><button type="button" class="btn-warn" data-act="off" :data-id="a.deviceId" @click="agir($event, a, 'off')">Éteindre maintenant</button><button type="button" class="btn-ghost sm" :data-timer="a.deviceId" @click="openModal('timer', { id: a.deviceId })">Programmer l'arrêt</button></div>
              <div v-else-if="a.action === 'schedule'" class="alert-a"><button type="button" class="btn-warn" data-act="site-plan" :data-id="a.deviceId" @click="agir($event, a, 'plan')">Éteindre à chaque fermeture du site</button><button type="button" class="btn-ghost sm" :data-plan="a.deviceId" @click="openModal('plan', { id: a.deviceId })">Planning…</button><button type="button" class="btn-ghost sm" :data-dismiss="a.title" @click="masquer(a)">Plus tard</button></div>
              <div v-else-if="a.action === 'alarm'" class="alert-a"><a class="btn-ghost sm" href="#alarm" data-page-link="alarm">Ouvrir l'alarme</a></div>
              <div v-else-if="a.action === 'access'" class="alert-a"><a class="btn-ghost sm" href="#access" data-page-link="access">Ouvrir le contrôle d'accès</a></div>
              <div v-else-if="a.action === 'open' && appareil(a) && !appareil(a).internet" class="alert-a"><a class="btn-ghost sm" data-need="admin" :href="`http://${appareil(a).host}`" target="_blank" rel="noopener noreferrer">Ouvrir le module</a><button type="button" class="btn-ghost sm" :data-dismiss="a.title" @click="masquer(a)">Masquer</button></div>
              <AlerteActions :a="a" @fait="refresh()" />
            </div>
          </div>
          <div v-if="!alertes.length" class="all-good"><Icone n="ok" />Tout est normal. Les alertes apparaîtront ici.</div>
        </div>
      </section>
      <section class="card ov-col">
        <div class="card-h"><div><h2>Journal</h2><p class="muted small">Les 100 derniers événements, avec l'auteur des actions du back-office.</p></div></div>
        <ol id="journal" class="events">
          <li v-for="(e, i) in S.events" :key="`${e.ts}-${i}`"><time class="num" :datetime="new Date(e.ts).toISOString()" :title="new Date(e.ts).toLocaleString('fr-FR')">{{ dayLabel(e.ts) }}</time><div>{{ e.text }}<small v-if="sous(e)">{{ sous(e) }}</small></div></li>
          <li v-if="!S.events.length" class="muted small">Le journal se remplit au fil des événements.</li>
        </ol>
      </section>
    </div>
  </section>
</template>

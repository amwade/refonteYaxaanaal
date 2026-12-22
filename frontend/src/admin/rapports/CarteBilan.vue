<script setup>
import { computed, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import { dayLabel, dur, kwh, nf, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { API, download, enc, post } from '../api.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { lsMulti, lsSites } from '../parametres/sites-locaux.js';
import { SAV, chiffresBilan, loadSav, savMoney, savPct } from './bilan.js';

const v = computed(() => SAV.v);
const t = computed(() => v.value?.totals);
const cur = computed(() => v.value?.currency);
const money = computed(() => t.value?.cost != null);
const chiffres = computed(() => (v.value ? chiffresBilan(v.value) : []));
const note = computed(() => {
  const x = v.value; if (!x) return '';
  const notes = [], p = x.previous;
  if (p) {
    const parts = [['consommation', p.whPct], ['hors horaires', p.offPct], ['économies', p.savedPct]].filter(([, y]) => y != null).map(([l, y]) => `${l} ${savPct(y)}`);
    if (parts.length) notes.push(`Par rapport à ${p.label} : ${parts.join(', ')}.`);
  }
  if (x.totals.openCuts) notes.push(`${x.totals.openCuts} ${plural(x.totals.openCuts, 'coupure')} encore en cours de comptage.`);
  const sans = (x.sites || []).filter((s) => s.tariff == null).map((s) => s.name);
  if (!money.value) notes.push(sans.length ? `Renseignez le tarif du kWh de ${sans.join(', ')} dans Paramètres du site pour obtenir les montants de l'ensemble.` : 'Renseignez le tarif du kWh dans Paramètres du site pour obtenir les montants.');
  return notes.join(' ');
});
const objectif = (o) => (o ? `objectif de ${kwh(o.targetWh)} kWh : ${o.pct} %` : '');
const equipements = computed(() => (v.value?.devices || []).filter((d) => d.wh > 0 || d.savedWh > 0));
const coupures = computed(() => (v.value?.cuts || []).slice(0, 10));
const dernier = computed(() => {
  const r = v.value?.report; if (!r?.last) return '';
  return `Dernier envoi : ${v.value.months.find((m) => m.month === r.last.month)?.label || r.last.month}, ${dayLabel(r.last.at)}`
    + (r.last.disabled ? ' (envoi des alertes désactivé)' : ` à ${r.last.sent} ${plural(r.last.sent, 'destinataire')}${r.last.failed ? `, ${r.last.failed} en échec` : ''}`) + '.';
});
const detail = (d) => [v.value.sites && d.siteName, d.typeLabel, d.room, d.removed && 'retiré depuis'].filter(Boolean).join(' · ');

const prepare = ref(''), envoi = ref(false);
// format : « xlsx » (classeur) ou « pdf » ; le site choisi dans la carte suit le téléchargement
async function telecharger(format) {
  prepare.value = format;
  try { await download(`${API}/savings/report.${format}?month=${enc(SAV.month)}${SAV.site ? `&site=${enc(SAV.site)}` : ''}`); SAV.erreur = ''; }
  catch (err) { SAV.erreur = err.message; }
  finally { prepare.value = ''; }
}
async function envoyer() {
  envoi.value = true;
  try {
    const l = (await post('/savings/report/send', { month: SAV.month })).last;
    toast(l.failed ? `Bilan envoyé à ${l.sent} ${plural(l.sent, 'destinataire')}, ${l.failed} en échec (voir Envoi des alertes)` : `Bilan envoyé à ${l.sent} ${plural(l.sent, 'destinataire')}`);
  } catch (err) { SAV.erreur = err.message; }
  finally { envoi.value = false; await loadSav(); }
}
</script>

<template>
  <div class="card narrow sav-card" id="sav-card">
    <div class="card-h">
      <div><h2>Bilan et économies</h2><p class="muted small">Énergie évitée par les coupures de la plateforme, consommation et hors horaires du mois. Le classeur sert de justificatif.</p></div>
      <div class="tools">
        <select id="sav-site" aria-label="Site du bilan" :hidden="!lsMulti()" v-model="SAV.site" @change="loadSav"><template v-if="lsMulti()"><option value="">Ensemble des sites</option><option v-for="x in lsSites()" :key="x.id" :value="x.id">{{ x.name }}</option></template></select>
        <select id="sav-month" aria-label="Mois du bilan" v-model="SAV.month" @change="loadSav"><option v-for="m in v?.months || []" :key="m.month" :value="m.month">{{ m.label }}</option></select>
      </div>
    </div>
    <dl class="acc-stats num" id="sav-kpis"><div v-for="[l, val, sub, cls] in chiffres" :key="l"><dt>{{ l }}</dt><dd :class="cls">{{ val }}<small>{{ sub }}</small></dd></div></dl>
    <p class="exp-sum" id="sav-note" :hidden="!note">{{ note }}</p>
    <p v-if="v?.objective" class="exp-sum sav-obj" :class="{ 'warn-t': v.objective.wh > v.objective.targetWh }">Consommation du mois face à l'{{ objectif(v.objective) }}.</p>
    <div class="sav-detail" id="sav-detail">
      <template v-if="v">
        <template v-if="v.sites">
          <h3>Par site</h3>
          <div class="zone-wrap"><table class="zones acc-table sav-table">
            <thead><tr><th scope="col">Site</th><th scope="col" class="r">Consommation</th><th scope="col" class="r">Hors horaires</th><th scope="col" class="r">Économisé</th><th scope="col" class="r">Jours mesurés</th></tr></thead>
            <tbody><tr v-for="x in v.sites" :key="x.name"><td>{{ x.name }}<small>{{ x.tariff != null ? `${nf(x.tariff, 2)} ${cur}/kWh` : 'tarif non renseigné' }}</small></td>
              <td class="r num">{{ kwh(x.totals.wh) }} kWh<small v-if="x.totals.cost != null">≈ {{ nf(x.totals.cost) }} {{ cur }}</small><small v-if="x.objective" class="sav-obj">{{ objectif(x.objective) }}</small></td>
              <td class="r num" :class="{ 'warn-t': x.totals.offWh >= 1000 }">{{ kwh(x.totals.offWh) }} kWh<small>{{ x.totals.wh > 0 ? `${nf((x.totals.offWh / x.totals.wh) * 100, 1)} %` : '' }}</small></td>
              <td class="r num">{{ x.totals.savedWh > 0 ? savMoney(x.totals.savedCost, x.totals.savedWh, cur) : '–' }}</td><td class="r num">{{ x.measuredDays }}</td></tr></tbody>
          </table></div>
        </template>
        <h3>Économies par règle</h3>
        <ul v-if="v.byOrigin.length" class="sav-orig"><li v-for="o in v.byOrigin" :key="o.label"><span>{{ o.label }}</span><b class="num">{{ savMoney(o.savedCost, o.savedWh, cur) }}</b><small>{{ o.cuts }} {{ plural(o.cuts, 'coupure') }}</small></li></ul>
        <p v-else class="muted small">Aucune coupure comptée ce mois-ci. Les économies viennent des scénarios, de l'arrêt quotidien programmé, des minuteries et des coupures à distance faites hors horaires.</p>
        <h3>Par équipement</h3>
        <div v-if="equipements.length" class="zone-wrap"><table class="zones acc-table sav-table">
          <thead><tr><th scope="col">Équipement</th><th scope="col" class="r">Consommation</th><th scope="col" class="r">Hors horaires</th><th scope="col" class="r">Économisé</th><th scope="col" class="r">Coupures</th></tr></thead>
          <tbody><tr v-for="(d, i) in equipements" :key="i"><td>{{ d.name }}<small>{{ detail(d) }}</small></td>
            <td class="r num">{{ kwh(d.wh) }} kWh</td><td class="r num" :class="{ 'warn-t': d.offWh >= 1000 }">{{ kwh(d.offWh) }} kWh</td>
            <td class="r num">{{ d.savedWh > 0 ? savMoney(d.savedCost, d.savedWh, cur) : '–' }}</td><td class="r num">{{ d.cuts || '–' }}</td></tr></tbody>
        </table></div>
        <p v-else class="muted small">Pas encore de mesure ce mois-ci.</p>
        <template v-if="coupures.length">
          <h3>Dernières coupures comptées</h3>
          <div class="zone-wrap"><table class="zones acc-table sav-table">
            <thead><tr><th scope="col">Coupure</th><th scope="col">Équipement</th><th scope="col" class="r">Éteint hors horaires</th><th scope="col" class="r">Économisé</th></tr></thead>
            <tbody><tr v-for="(c, i) in coupures" :key="i"><td class="num">{{ dayLabel(c.ts) }}<small>{{ c.label || c.originLabel }}</small></td>
              <td>{{ c.name }}<small>{{ nf(c.powerW) }} W avant la coupure</small></td>
              <td class="r num">{{ c.offMin ? dur(c.offMin) : '–' }}<small>{{ c.endLabel }}</small></td>
              <td class="r num">{{ savMoney(c.savedCost, c.savedWh, cur) }}</td></tr></tbody>
          </table></div>
          <p v-if="v.cuts.length > coupures.length" class="hint">{{ v.cuts.length - coupures.length }} {{ plural(v.cuts.length - coupures.length, 'autre coupure', 'autres coupures') }} dans le classeur.</p>
        </template>
      </template>
    </div>
    <details class="sav-method"><summary>Méthode de calcul</summary>
      <p class="hint">Une coupure est comptée quand la plateforme éteint un équipement : scénario, arrêt quotidien programmé ou minuterie (à toute heure), ou commande à distance faite hors horaires d'occupation. L'interrupteur mural et l'application du fabricant ne comptent jamais.</p>
      <p class="hint">Énergie évitée = puissance mesurée dans les 30 minutes avant la coupure × temps passé éteint hors horaires, jusqu'au rallumage, à la reprise des horaires et 12 h au plus. Sans mesure (module injoignable, passerelle arrêtée), rien n'est compté : c'est une estimation prudente. Montants = énergie × tarif du kWh des Paramètres du site.</p>
    </details>
    <p class="form-err" id="sav-err" :hidden="!SAV.erreur">{{ SAV.erreur }}</p>
    <div class="form-actions">
      <button type="button" class="btn-primary" id="sav-dl" :disabled="Boolean(prepare)" @click="telecharger('xlsx')"><template v-if="prepare === 'xlsx'">Préparation du fichier…</template><template v-else><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>Télécharger le bilan (Excel)</template></button>
      <button type="button" class="btn-primary" id="sav-dl-pdf" :disabled="Boolean(prepare)" @click="telecharger('pdf')"><template v-if="prepare === 'pdf'">Préparation du fichier…</template><template v-else><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>Télécharger le bilan (PDF)</template></button>
      <BoutonConfirme class="btn-ghost" id="sav-send" confirm="Confirmer l'envoi" :disabled="envoi || (v ? !v.report.recipients : false)" :title="v && !v.report.recipients ? 'Aucun destinataire du bilan' : ''" @ok="envoyer"><template v-if="envoi">Envoi…</template><template v-else><Icone n="send" />Envoyer maintenant</template></BoutonConfirme>
    </div>
    <p class="hint" id="sav-auto">
      <template v-if="v && v.report.recipients">Envoi automatique du bilan du mois écoulé le 1<sup>er</sup> de chaque mois à 8 h, à {{ v.report.recipients }} {{ plural(v.report.recipients, 'destinataire') }} (Telegram, e-mail, avec le classeur). {{ dernier }}</template>
      <template v-else-if="v">Aucun destinataire ne reçoit le bilan : cochez « Bilan mensuel » sur un destinataire dans <a href="#notifications" data-page-link="notifications">Envoi des alertes</a>. {{ dernier }}</template>
    </p>
  </div>
</template>

<!-- Bilan d'un mois : chiffres, comparaison, par site, par règle, par équipement, coupures comptées, méthode, envoi aux destinataires -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Etat from '../../ui/Etat.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { cap1, dayLabel, dur, kwh, nf, plural } from '../../commun/outils.js';
import { enc, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { compteLimite, droits } from '../../etat/session.js';
import { avecSite, plusieursSites, site } from '../../etat/site.js';
import { aller, visible } from '../../coque/navigation.js';
import { toast } from '../../ui/message.js';
import { signe } from './textes.js';

const mois = ref(''), ensemble = ref(false); // ensemble : tous les sites de la passerelle
const l = useLecture(() => { const q = mois.value ? `?month=${enc(mois.value)}` : ''; return ensemble.value ? `/savings${q}` : avecSite(`/savings${q}`); });
const v = computed(() => l.v), t = computed(() => v.value.totals), cur = computed(() => v.value.currency), argent = computed(() => t.value.cost != null);
// Mois proposés : ceux de la dernière réponse reçue, pour garder la liste pendant qu'un autre mois se lit
const liste = ref([]);
const moisListe = computed(() => { if (l.v?.months) liste.value = l.v.months; return liste.value; });
const montant = (cost, wh) => (cost != null ? `${nf(cost)} ${cur.value}` : `${kwh(wh)} kWh`);
const chiffres = computed(() => {
  const x = v.value, tt = t.value, part = tt.wh > 0 ? (tt.offWh / tt.wh) * 100 : 0;
  return [['Économisé', montant(tt.savedCost, tt.savedWh), `${argent.value ? `${kwh(tt.savedWh)} kWh · ` : ''}${tt.cuts} ${plural(tt.cuts, 'coupure')}`],
    ['Consommation', `${kwh(tt.wh)} kWh`, argent.value ? `≈ ${nf(tt.cost)} ${cur.value}` : 'tarif non renseigné'],
    ['Hors horaires', `${kwh(tt.offWh)} kWh`, `${nf(part, 1)} %${argent.value ? ` · ${nf(tt.offCost)} ${cur.value}` : ''}`, part >= 5 ? 'warn' : ''],
    ['Jours mesurés', `${x.measuredDays} / ${x.complete ? x.totalDays : x.elapsedDays}`, x.complete ? 'mois complet' : 'mois en cours']];
});
const objectif = (o) => (o ? `objectif de ${kwh(o.targetWh)} kWh : ${o.pct} %` : '');
const notes = computed(() => {
  const x = v.value, p = x.previous, n = [];
  if (p) {
    const parts = [['consommation', p.whPct], ['hors horaires', p.offPct], ['économies', p.savedPct]].filter(([, y]) => y != null).map(([nom, y]) => `${nom} ${signe(y, 0)} %`);
    if (parts.length) n.push(`Par rapport à ${p.label} : ${parts.join(', ')}.`);
  }
  if (x.totals.openCuts) n.push(`${x.totals.openCuts} ${plural(x.totals.openCuts, 'coupure')} encore en cours de comptage.`);
  const sans = (x.sites || []).filter((s) => s.tariff == null).map((s) => s.name);
  if (!argent.value) n.push(sans.length ? `Renseignez le tarif du kWh de ${sans.join(', ')} (Senelec et Woyofal) pour obtenir les montants de l'ensemble.` : 'Renseignez le tarif du kWh (Senelec et Woyofal) pour obtenir les montants.');
  if (x.objective) n.push(`Consommation du mois face à l'${objectif(x.objective)}.`);
  return n;
});
const equipements = computed(() => v.value.devices.filter((d) => d.wh > 0 || d.savedWh > 0));
const detail = (d) => [v.value.sites && d.siteName, d.typeLabel, d.room, d.removed && 'retiré depuis'].filter(Boolean).join(' · ');
const r = computed(() => v.value.report);
const dernier = computed(() => {
  const x = r.value?.last;
  if (!x) return '';
  return `Dernier envoi : ${moisListe.value.find((m) => m.month === x.month)?.label || x.month}, ${dayLabel(x.at)}${x.disabled ? ' (envoi des alertes désactivé)' : ` à ${x.sent} ${plural(x.sent, 'destinataire')}${x.failed ? `, ${x.failed} en échec` : ''}`}.`;
});
const envoi = ref(false), echec = ref('');
async function envoyer() {
  envoi.value = true; echec.value = '';
  try {
    const x = (await post('/savings/report/send', { month: v.value.month })).last;
    toast(`Bilan envoyé à ${x.sent} ${plural(x.sent, 'destinataire')}${x.failed ? `, ${x.failed} en échec (voir Destinataires)` : ''}`);
    l.recharger();
  } catch (e) { echec.value = e.message; } finally { envoi.value = false; }
}
</script>

<template>
  <SectionTitre titre="Bilan du mois"><div class="rang"><select v-if="plusieursSites && !compteLimite" v-model="ensemble" class="champ" aria-label="Sites du bilan"><option :value="false">{{ site.name }}</option><option :value="true">Ensemble des sites</option></select>
    <select class="champ" aria-label="Mois du bilan" :value="mois || v?.month" :disabled="!moisListe.length" @change="mois = $event.target.value"><option v-for="m in moisListe" :key="m.month" :value="m.month">{{ cap1(m.label) }}</option></select></div></SectionTitre>
  <Etat v-if="!v" :charge="l.charge" :erreur="l.erreur" attente="Calcul du bilan…" @essayer="l.recharger()" />
  <div v-else class="pile">
    <Panneau><div class="meter-totals bilan"><div v-for="[k, val, d, ton] in chiffres" :key="k"><span>{{ k }}</span><strong :class="ton">{{ val }}</strong><span>{{ d }}</span></div></div><p v-if="notes.length" class="small">{{ notes.join(' ') }}</p></Panneau>
    <Panneau v-if="v.sites" titre="Par site"><Tableau nu :cols="['Site', 'Consommation', 'Hors horaires', 'Économisé', 'Jours mesurés']" :nombre="v.sites.length">
      <tr v-for="x in v.sites" :key="x.name"><td><b>{{ x.name }}</b><span class="sous-nom small">{{ x.tariff != null ? `${nf(x.tariff, 2)} ${cur}/kWh` : 'tarif non renseigné' }}</span></td><td>{{ kwh(x.totals.wh) }} kWh<span class="sous-nom small">{{ [x.totals.cost != null && `≈ ${nf(x.totals.cost)} ${cur}`, objectif(x.objective)].filter(Boolean).join(' · ') }}</span></td>
        <td :class="{ warn: x.totals.offWh >= 1000 }">{{ kwh(x.totals.offWh) }} kWh<span class="sous-nom small">{{ x.totals.wh > 0 ? `${nf((x.totals.offWh / x.totals.wh) * 100, 1)} %` : '' }}</span></td><td>{{ x.totals.savedWh > 0 ? montant(x.totals.savedCost, x.totals.savedWh) : '–' }}</td><td>{{ x.measuredDays }}</td></tr></Tableau></Panneau>
    <Panneau titre="Économies par règle"><LigneReglage v-for="o in v.byOrigin" :key="o.origin" :titre="o.label" :texte="`${o.cuts} ${plural(o.cuts, 'coupure')}`"><b>{{ montant(o.savedCost, o.savedWh) }}</b></LigneReglage>
      <p v-if="!v.byOrigin.length" class="small no-margin">Aucune coupure comptée ce mois-ci. Les économies viennent des scénarios, de l'arrêt quotidien programmé, des minuteries et des coupures à distance faites hors horaires.</p></Panneau>
    <Panneau titre="Par équipement"><Tableau nu :cols="['Équipement', 'Consommation', 'Hors horaires', 'Économisé', 'Coupures']" :nombre="equipements.length" vide="Pas encore de mesure ce mois-ci.">
      <tr v-for="d in equipements" :key="d.id"><td class="nom-long"><b>{{ d.name }}</b><span class="sous-nom small">{{ detail(d) }}</span></td><td>{{ kwh(d.wh) }} kWh</td><td :class="{ warn: d.offWh >= 1000 }">{{ kwh(d.offWh) }} kWh</td><td>{{ d.savedWh > 0 ? montant(d.savedCost, d.savedWh) : '–' }}</td><td>{{ d.cuts || '–' }}</td></tr></Tableau></Panneau>
    <Panneau v-if="v.cuts?.length" titre="Coupures comptées"><Tableau nu :cols="['Coupure', 'Équipement', 'Éteint hors horaires', 'Économisé']" :nombre="v.cuts.length">
      <tr v-for="(c, i) in v.cuts" :key="i"><td>{{ dayLabel(c.ts) }}<span class="sous-nom small">{{ c.label || c.originLabel }}</span></td><td class="nom-long">{{ c.name }}<span class="sous-nom small">{{ nf(c.powerW) }} W avant la coupure</span></td><td>{{ c.offMin ? dur(c.offMin) : '–' }}<span class="sous-nom small">{{ c.endLabel }}</span></td><td>{{ montant(c.savedCost, c.savedWh) }}</td></tr></Tableau></Panneau>
    <Panneau titre="Envoi du bilan" :sous="r?.recipients ? `Automatique le 1er de chaque mois à 8 h, à ${r.recipients} ${plural(r.recipients, 'destinataire')} (Telegram, e-mail, avec le classeur).` : 'Aucun destinataire ne reçoit le bilan : cochez « Bilan mensuel » sur un destinataire des alertes.'">
      <LigneReglage :titre="`Bilan : ${v.label}`" :texte="dernier || 'Aucun envoi pour le moment.'"><div class="rang gestion-rang"><Bouton v-if="visible('channels')" @click="aller('channels')">Destinataires</Bouton><Bouton v-if="visible('reports')" ico="download" @click="aller('reports')">Télécharger le bilan</Bouton><BoutonConfirme v-if="droits.gerer && !compteLimite" ico="send" :danger="false" question="Confirmer l'envoi" :occupe="envoi" :disabled="!r?.recipients" @confirme="envoyer">{{ envoi ? 'Envoi…' : 'Envoyer maintenant' }}</BoutonConfirme></div></LigneReglage>
      <p v-if="echec" class="bad small" role="alert">{{ echec }}</p>
      <details><summary>Méthode de calcul</summary>
        <p class="small">Une coupure est comptée quand la plateforme éteint un équipement : scénario, arrêt quotidien programmé ou minuterie (à toute heure), ou commande à distance faite hors horaires d'occupation. L'interrupteur mural et l'application du fabricant ne comptent jamais.</p>
        <p class="small">Énergie évitée = puissance mesurée dans les 30 minutes avant la coupure × temps passé éteint hors horaires, jusqu'au rallumage, à la reprise des horaires et 12 h au plus. Sans mesure (module injoignable, passerelle arrêtée), rien n'est compté : c'est une estimation prudente. Montants = énergie × tarif du kWh du site.</p></details>
    </Panneau>
  </div>
</template>

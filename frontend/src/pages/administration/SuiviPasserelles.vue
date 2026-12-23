<!-- Console centrale : état de chaque passerelle rattachée. Absent quand cette passerelle n'est pas une console. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { nf, plural } from '../../commun/outils.js';
import { SUPERVISION } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { compteDistant, droits } from '../../etat/session.js';
import { ouvrir } from '../../ui/fenetres.js';
import { alarmeDe, alertesDe, courantDe, economieDe, enKwh, etatDe, quandDe, rattache, sauvegardeDe } from './passerelles.js';

const lu = useLecture(() => (SUPERVISION ? '' : '/sites'), 15000);
const v = computed(() => lu.v);
const console_ = computed(() => Boolean(v.value && (v.value.sites.length || compteDistant.value)));
const inviter = computed(() => droits.administrer && !v.value.restricted && v.value.mode !== 'site');
const liste = computed(() => (console_.value ? [...(v.value.local ? [v.value.local] : []), ...v.value.sites] : []));

const chiffres = computed(() => {
  const r = liste.value.filter(rattache), joints = r.filter((s) => s.local || s.state === 'ok');
  const al = r.reduce((a, s) => { const x = alertesDe(s.report); return { u: a.u + x.urgentes, t: a.t + x.total }; }, { u: 0, t: 0 });
  // Les économies ne s'additionnent qu'entre passerelles de même monnaie
  const m = v.value.local?.report?.currency || r.find((s) => s.report)?.report.currency || 'FCFA', couts = r.filter((s) => s.report?.savings?.savedCost != null && (s.report.currency || 'FCFA') === m);
  const coupures = r.reduce((a, s) => a + (s.report?.savings?.cuts || 0), 0), anormaux = r.filter((s) => s.report?.power && s.report.power.state !== 'normal').length;
  return [
    ['Sites joignables', `${nf(joints.length)} sur ${nf(r.length)}`, '', joints.length < r.length],
    ['À traiter', nf(al.t), al.u ? `${nf(al.u)} ${plural(al.u, 'urgente')}` : 'sur tous les sites', al.t > 0],
    ['Économisé ce mois', couts.length ? `${nf(couts.reduce((a, s) => a + s.report.savings.savedCost, 0))} ${m}` : '–', couts.length ? `${nf(coupures)} ${plural(coupures, 'coupure')}` : ''],
    ["Consommation aujourd'hui", `${nf(r.reduce((a, s) => a + (s.report?.energy?.todayWh || 0), 0) / 1000, 1)} kWh`, ''],
    ['Courant anormal', nf(anormaux), anormaux ? plural(anormaux, 'site') : 'sur aucun site', anormaux > 0]
  ];
});
const lignes = computed(() => liste.value.map((s) => {
  const r = s.report, devs = r?.devices || [];
  return { s, r, etat: etatDe(s), quand: quandDe(s), alertes: alertesDe(r), marche: `${nf(devs.filter((d) => d.on).length)} sur ${nf(devs.length)}`, cases: r ? [courantDe(r), alarmeDe(r), sauvegardeDe(r)] : [] };
}));
const cols = ['Site', 'État', 'À traiter', 'En marche', "Aujourd'hui", 'Économisé ce mois', 'Courant', 'Alarme', 'Sauvegarde', { t: 'Détail', cache: true }];
</script>

<template>
  <template v-if="console_">
    <SectionTitre titre="Console centrale"><Bouton v-if="inviter" ico="plus" @click="ouvrir('cle-site')">Ajouter une passerelle</Bouton></SectionTitre>
    <Panneau id="suivi-passerelles" titre="Passerelles suivies" :sous="v.restricted ? 'Sites permis à votre compte.' : 'Chaque passerelle envoie son état à celle-ci chaque minute.'">
      <div class="meter-totals bilan"><div v-for="[t, val, sous, alerte] in chiffres" :key="t"><span>{{ t }}</span><strong :class="{ warn: alerte }">{{ val }}</strong><span v-if="sous">{{ sous }}</span></div></div>
      <Tableau nu class="espace-haut" titre="Passerelles suivies par la console" :cols="cols" :nombre="lignes.length" vide="Aucune passerelle permise à votre compte.">
        <tr v-for="l in lignes" :key="l.s.id">
          <td><b><button type="button" class="nom-lien" @click="ouvrir('site-distant', { id: l.s.id })">{{ l.s.name }}</button></b><template v-if="l.r?.name && l.r.name !== l.s.name"><br><span class="small">nom sur place : {{ l.r.name }}</span></template></td>
          <td><Pastille :ton="l.etat[0]" point>{{ l.etat[1] }}</Pastille><br><span class="small">{{ l.quand }}</span></td>
          <template v-if="l.r">
            <td :class="{ warn: l.alertes.total }">{{ l.alertes.total ? nf(l.alertes.total) : 'Rien' }}<template v-if="l.alertes.urgentes"><br><span class="small">{{ nf(l.alertes.urgentes) }} {{ plural(l.alertes.urgentes, 'urgente') }}</span></template></td>
            <td>{{ l.marche }}</td><td>{{ enKwh(l.r.energy?.todayWh) }}</td><td>{{ economieDe(l.r) }}</td>
            <td v-for="([t, ton], i) in l.cases" :key="i" :class="ton">{{ t }}</td>
          </template>
          <td v-else colspan="7" class="muted">Aucun état reçu pour l'instant</td>
          <td class="droite"><Bouton @click="ouvrir('site-distant', { id: l.s.id })">Détail</Bouton></td>
        </tr>
      </Tableau>
      <p v-if="droits.administrer && !v.restricted" class="aide">L'état part aussi tout de suite quand une alerte change ; un site est dit injoignable après 3 minutes sans nouvelles. Pour recevoir les alertes des sites par Telegram ou e-mail, cochez « Alertes des autres sites » sur un destinataire (Alertes, Destinataires). Le bilan mensuel envoyé par cette passerelle comprend tous les sites. Pour limiter un compte à certains sites : Administration, Utilisateurs et rôles.</p>
    </Panneau>
  </template>
</template>

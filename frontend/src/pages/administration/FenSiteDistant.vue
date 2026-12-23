<!-- Fiche d'une autre passerelle suivie par la console centrale : chiffres, alertes, équipements (commandés si ce site le permet) -->
<script setup>
import { computed, onScopeDispose, reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import Ico from '../../ui/Ico.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import Tableau from '../../ui/Tableau.vue';
import { nf, plural } from '../../commun/outils.js';
import { api, enc, post } from '../../etat/api.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { alarmeDe, alertesDe, courantDe, dateHeure, economieDe, enKwh, etatDe, ilYA, sauvegardeDe } from './passerelles.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const id = p.ctx.id, ici = id === 'local';
const liste = useLecture('/sites', 15000);
const fiche = useLecture(() => (ici ? '' : `/sites/${enc(id)}`), 15000);
// La lecture de la fiche demande un état frais au site : il arrive une ou deux secondes plus tard
if (!ici) { const t = setTimeout(() => fiche.recharger(), 2000); onScopeDispose(() => clearTimeout(t)); }
const s = computed(() => (ici ? liste.v?.local : fiche.v || liste.v?.sites.find((x) => x.id === id)) || null);
const r = computed(() => s.value?.report || null);
const gere = computed(() => Boolean(droits.administrer && s.value && !ici && !liste.v?.restricted));
const lien = computed(() => (/^https?:\/\//.test(s.value?.siteUrl || '') ? `${s.value.siteUrl}/admin/` : ''));
const sousTitre = computed(() => (!s.value ? '' : [ici ? '' : `Dernier contact ${ilYA(s.value.lastSeen)}`, r.value?.today, r.value && (r.value.offHours ? 'hors horaires' : "pendant les horaires d'ouverture")].filter(Boolean).join(' · ')));
const absent = computed(() => (s.value?.state === 'invited' ? `En attente du site : sa clé de rattachement est valable jusqu'au ${dateHeure(s.value.invitedUntil)}.`
  : s.value?.state === 'detached' ? "Ce site s'est détaché de la console depuis son propre espace client." : "Aucun état reçu pour l'instant."));

const devs = computed(() => r.value?.devices || []);
const al = computed(() => alertesDe(r.value));
const chiffres = computed(() => { const x = r.value, c = x.savings?.cuts || 0, n = x.power?.monthCuts || 0; return [
  ['Équipements en marche', `${nf(devs.value.filter((d) => d.on).length)} sur ${nf(devs.value.length)}`, ''],
  ["Aujourd'hui", enKwh(x.energy?.todayWh ?? 0), x.energy?.powerW ? `${nf(x.energy.powerW)} W en ce moment` : ''],
  ['Économisé ce mois', economieDe(x), `${nf(c)} ${plural(c, 'coupure')}`],
  ['Coupures de courant', nf(n), 'ce mois'],
  ['À traiter', nf(al.value.total), al.value.urgentes ? `${nf(al.value.urgentes)} ${plural(al.value.urgentes, 'urgente')}` : '', al.value.total > 0]]; });
const details = computed(() => {
  const x = r.value, n = (k, un, des) => `${nf(k)} ${plural(k, un, des)}`;
  return [
    ['Alarme', x.alarms?.length ? x.alarms.map((a) => `${a.name} : ${a.online ? a.partitions.map((q) => `${q.name} ${q.alarm ? 'en alarme' : (q.label || '').toLowerCase()}`).join(', ') : 'injoignable'}`).join(' · ') : alarmeDe(x)[0]],
    ["Contrôle d'accès", x.access?.terminals ? `${nf(x.access.online)} sur ${n(x.access.terminals, 'terminal', 'terminaux')} en ligne · ${n(x.access.today, "passage aujourd'hui", "passages aujourd'hui")}${x.access.refusedToday ? `, ${n(x.access.refusedToday, 'refusé')}` : ''}` : 'Aucun terminal'],
    ['Vidéosurveillance', x.cameras?.total ? `${nf(x.cameras.online)} sur ${n(x.cameras.total, 'caméra')} en ligne · la vidéo se regarde sur le site` : 'Aucune caméra'],
    ['Courant', courantDe(x)[0]],
    ['Sauvegarde', `${sauvegardeDe(x)[0]}${x.backup?.auto && x.backup.describe ? ` · automatique ${x.backup.describe}` : x.backup?.key ? ' · automatique désactivée' : ''}`],
    ...(ici ? [] : [['Passerelle', `Version ${x.version || 'inconnue'} · démarrée ${ilYA(x.startedAt)}`]])];
});

// Relais d'un autre site : seulement s'il l'a permis et s'il répond
const commandable = computed(() => Boolean(!ici && s.value?.commands && s.value.state === 'ok' && droits.operer));
const conseil = computed(() => (ici ? 'Les commandes de ce site se font depuis ses propres pages (Domotique).' : !s.value.commands ? "Ce site n'accepte pas les commandes de la console : son administrateur peut les permettre (Administration, Passerelles et intégrations)."
  : s.value.state !== 'ok' ? "Site injoignable : commandes impossibles pour l'instant." : 'Chaque commande est inscrite au journal du site avec votre nom.'));
const occupes = reactive(new Set()), erreur = ref(''), retrait = ref(false);
async function commander(d, on) {
  occupes.add(d.id); erreur.value = '';
  try {
    const { device } = await post(`/sites/${enc(id)}/switch`, { deviceId: d.id, on });
    if (device && fiche.v?.report) fiche.poser({ ...fiche.v, report: { ...fiche.v.report, devices: fiche.v.report.devices.map((x) => (x.id === d.id ? { ...x, ...device } : x)) } });
    toast(`${d.name} ${device?.on ? 'allumé' : 'éteint'} sur ${s.value.name}`);
  } catch (e) { erreur.value = e.message; } finally { occupes.delete(d.id); }
}
async function retirer() {
  retrait.value = true; erreur.value = '';
  try { await api(`/sites/${enc(id)}`, { method: 'DELETE' }); fermer(); toast('Site retiré : son jeton ne vaut plus rien'); relire('/sites'); }
  catch (e) { erreur.value = e.message; } finally { retrait.value = false; }
}
</script>

<template>
  <Fenetre large :titre="s?.name || 'Site'" :texte="sousTitre">
    <Etat v-if="!s" nu :charge="fiche.charge || liste.charge" :erreur="fiche.erreur || liste.erreur" @essayer="fiche.recharger(); liste.recharger()">Ce site n'est plus suivi par la console.</Etat>
    <template v-else>
      <p class="no-margin"><Pastille :ton="etatDe(s)[0]" point>{{ etatDe(s)[1] }}</Pastille></p>
      <p v-if="!r" class="empty">{{ absent }}</p>
      <template v-else>
        <div class="meter-totals"><div v-for="[t, v, sous, alerte] in chiffres" :key="t"><span>{{ t }}</span><strong :class="{ warn: alerte }">{{ v }}</strong><span v-if="sous">{{ sous }}</span></div></div>
        <h3>À traiter</h3>
        <div class="defile"><div v-for="(a, i) in r.alerts || []" :key="i" class="event-row"><div class="cell-flex"><span class="device-logo" :class="a.level === 'info' ? 'normal' : 'attention'"><Ico :n="a.level === 'info' ? 'info' : 'warning'" :s="18" /></span><div><b>{{ a.title }}</b><span class="small">{{ a.text }}</span></div></div><Pastille v-if="a.level === 'critical'" ton="bad">Urgente</Pastille></div></div>
        <p v-if="!r.alerts?.length" class="small no-margin">Rien à traiter sur ce site.</p>
        <template v-if="r.parts?.length > 1"><h3>Sites de cette passerelle</h3>
          <Tableau nu titre="Sites de cette passerelle" :cols="['Site', 'Équipements', 'Aujourd\'hui', 'Économisé ce mois', 'À traiter']">
            <tr v-for="x in r.parts" :key="x.id"><td><b>{{ x.name }}</b></td>
              <td>{{ nf(x.running || 0) }} en marche sur {{ nf(x.devices || 0) }}<template v-if="x.offline"><br><span class="warn">{{ nf(x.offline) }} {{ plural(x.offline, 'injoignable') }}</span></template><template v-if="x.offHours"><br><span class="warn">{{ nf(x.offHours) }} hors horaires</span></template></td>
              <td>{{ enKwh(x.todayWh) }}<template v-if="x.powerW"><br><span class="small">{{ nf(x.powerW) }} W</span></template></td>
              <td>{{ x.savedCost != null ? `${nf(x.savedCost)} ${r.currency || 'FCFA'}` : enKwh(x.savedWh) }}</td><td :class="{ warn: x.alerts }">{{ nf(x.alerts || 0) }}</td></tr>
          </Tableau></template>
        <h3>Équipements</h3>
        <Tableau nu titre="Équipements du site" :cols="['Équipement', 'État', 'Puissance', 'Aujourd\'hui', { t: 'Commande', cache: true }]" :nombre="devs.length" vide="Aucun équipement sur ce site.">
          <tr v-for="d in devs" :key="d.id"><td><b>{{ d.name }}</b><br><span class="small">{{ [d.typeLabel, d.room].filter(Boolean).join(' · ') }}</span></td>
            <td><Pastille :ton="!d.online || (d.on && d.offHoursNow) ? 'warn' : d.on ? 'good' : ''" point>{{ !d.online ? 'Injoignable' : d.on ? (d.offHoursNow ? 'Actif hors horaires' : 'Actif') : 'Inactif' }}</Pastille></td>
            <td>{{ d.powerW != null ? `${nf(d.powerW)} W` : '–' }}</td><td>{{ enKwh(d.todayWh) }}</td>
            <td class="droite"><Interrupteur v-if="d.relay && commandable && d.online" :actif="Boolean(d.on)" :libelle="d.on ? `Éteindre ${d.name}` : `Allumer ${d.name}`" :occupe="occupes.has(d.id)" @basculer="commander(d, $event)" /><span v-else-if="!d.relay" class="small">mesure seule</span></td></tr>
        </Tableau>
        <p class="aide">{{ conseil }}</p>
        <h3>État du site</h3>
        <LigneReglage v-for="[t, v] in details" :key="t" :titre="t" :texte="v" />
      </template>
      <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
    </template>
    <template #actions>
      <template v-if="gere"><Bouton ico="edit" @click="ouvrir('renommer-site', { id, nom: s.name })">Renommer</Bouton><Bouton ico="key" @click="ouvrir('cle-site', { id, nom: s.name })">Nouvelle clé</Bouton><BoutonConfirme ico="trash" question="Confirmer le retrait" :occupe="retrait" @confirme="retirer">Retirer</BoutonConfirme></template>
      <Bouton v-if="lien" ico="external" :href="lien" target="_blank" rel="noopener noreferrer">Ouvrir son espace client</Bouton><Bouton @click="fermer">Fermer</Bouton>
    </template>
  </Fenetre>
</template>

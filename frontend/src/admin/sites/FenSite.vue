<!-- Fiche d'un site : chiffres, alertes, équipements (commandes si le site les permet) -->
<script setup>
import { computed, reactive, watch } from 'vue';
import Icone from '../../commun/Icone.vue';
import { nf, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { api, enc, post } from '../api.js';
import { can } from '../etat.js';
import { closeModal, fenetre, openModal, useFenetre } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { ST, loadSiteDetail, loadSites, stAgo, stAlarm, stAlerts, stAll, stBackup, stEtat, stKwh, stMoney, stPower, stWhen } from './sites.js';

const occupes = reactive(new Set());
useFenetre('site', (ctx) => {
  const id = ctx.id;
  ST.open = id; ST.detail = stAll().find((s) => s.id === id) || null; ST.msErr = '';
  if (id !== 'local') { loadSiteDetail(); setTimeout(() => { if (ST.open === id && fenetre.nom === 'site') loadSiteDetail(); }, 2000); } // état frais demandé au site
});
watch(() => fenetre.nom, (n) => { if (n !== 'site') occupes.clear(); });

const s = computed(() => ST.detail);
const r = computed(() => s.value?.report);
const admin = computed(() => can('admin') && s.value && !s.value.local && !ST.v?.restricted);
const etat = computed(() => (s.value ? stEtat(s.value) : ['', '']));
const sousTitre = computed(() => (!s.value ? '' : `${etat.value[1]}${s.value.local ? '' : ` · dernier contact ${stAgo(s.value.lastSeen)}`}${r.value?.today ? ` · ${r.value.today}` : ''}${r.value ? ` · ${r.value.offHours ? 'hors horaires' : "pendant les horaires d'ouverture"}` : ''}`));
const absent = computed(() => (!s.value ? '' : s.value.state === 'invited' ? `En attente du site : sa clé de rattachement est valable jusqu'au ${stWhen(s.value.invitedUntil)}.`
  : s.value.state === 'detached' ? 'Ce site s\'est détaché de la console depuis son propre back-office.' : "Aucun état reçu pour l'instant."));
const devs = computed(() => r.value?.devices || []);
const al = computed(() => stAlerts(r.value));
const commandable = computed(() => Boolean(s.value && !s.value.local && s.value.commands && s.value.state === 'ok' && can('operate')));
const conseil = computed(() => (!r.value ? '' : s.value.local ? 'Les commandes de ce site se font depuis ses propres pages (Domotique et énergie).'
  : !s.value.commands ? "Ce site n'accepte pas les commandes de la console : son administrateur peut les permettre dans son propre back-office (page Sites)."
    : s.value.state !== 'ok' ? 'Site injoignable : commandes impossibles pour l\'instant.' : 'Chaque commande est inscrite au journal du site avec votre nom.'));
const fiche = computed(() => {
  const x = r.value; if (!x) return [];
  const [alarme] = stAlarm(x), [bk] = stBackup(x);
  return [
    ['Alarme', x.alarms?.length ? x.alarms.map((a) => `${a.name} : ${a.online ? a.partitions.map((p) => `${p.name} ${p.alarm ? 'en alarme' : (p.label || '').toLowerCase()}`).join(', ') : 'injoignable'}`).join(' · ') : alarme],
    ["Contrôle d'accès", x.access?.terminals ? `${nf(x.access.online)} terminal(aux) en ligne sur ${nf(x.access.terminals)} · ${nf(x.access.today)} passage(s) aujourd'hui${x.access.refusedToday ? `, ${nf(x.access.refusedToday)} refusé(s)` : ''}` : 'aucun terminal'],
    ['Vidéosurveillance', x.cameras?.total ? `${nf(x.cameras.online)} caméra(s) en ligne sur ${nf(x.cameras.total)} · la vidéo se regarde sur le site` : 'aucune caméra'],
    ['Courant', stPower(x)[0]],
    ['Sauvegarde', `${bk}${x.backup?.auto && x.backup.describe ? ` · automatique ${x.backup.describe}` : x.backup?.key ? ' · automatique désactivée' : ''}`],
    ...(s.value.local ? [] : [['Passerelle', `version ${x.version || '?'} · démarrée ${stAgo(x.startedAt)}`]])
  ];
});

async function retirer() {
  try { await api(`/sites/${enc(s.value.id)}`, { method: 'DELETE' }); closeModal(); ST.open = null; toast('Site retiré : son jeton ne vaut plus rien'); await loadSites(); }
  catch (err) { toast(err.message); }
}
async function commander(d) {
  const on = !d.on;
  occupes.add(d.id); ST.msErr = '';
  try {
    const rep = await post(`/sites/${enc(ST.open)}/switch`, { deviceId: d.id, on });
    const cible = ST.detail?.report?.devices.find((x) => x.id === d.id);
    if (cible && rep.device) Object.assign(cible, rep.device);
    toast(`${cible?.name || 'Équipement'} ${rep.device?.on ? 'allumé' : 'éteint'} sur ${ST.detail.name}`);
  } catch (err) { ST.msErr = err.message; }
  finally { occupes.delete(d.id); }
}
</script>

<template>
  <div class="modal wide" id="m-site" role="dialog" aria-labelledby="ms-title" :hidden="fenetre.nom !== 'site'">
    <div class="card-h"><div class="grow"><h3 id="ms-title">{{ s?.name || 'Site' }}</h3><p class="muted small" id="ms-sub"><template v-if="s"><span class="dot" :class="etat[0]"></span> {{ sousTitre }}</template></p></div>
      <div class="tools" id="ms-tools">
        <a v-if="s?.siteUrl" class="btn-ghost sm" :href="`${s.siteUrl}/admin/`" target="_blank" rel="noopener noreferrer"><Icone n="ext" />Ouvrir son back-office</a>
        <a v-if="s?.local" class="btn-ghost sm" href="#overview" data-page-link="overview" data-close @click="closeModal">Vue d'ensemble de ce site</a>
        <template v-if="admin">
          <button type="button" class="btn-ghost sm" :data-site-ren="s.id" @click="openModal('siteren', { id: s.id })">Renommer</button>
          <button type="button" class="btn-ghost sm" :data-site-key="s.id" @click="openModal('siteinv', { siteId: s.id })">Nouvelle clé</button>
          <BoutonConfirme :key="s.id" class="btn-ghost sm btn-danger" :data-site-del="s.id" confirm="Confirmer le retrait" @ok="retirer">Retirer</BoutonConfirme>
        </template>
      </div>
      <button type="button" class="btn-ghost sm" data-close @click="closeModal">Fermer</button></div>
    <p class="muted" id="ms-none" :hidden="Boolean(r)">{{ absent }}</p>
    <div class="stack-lg" id="ms-body" :hidden="!r">
      <dl class="acc-stats num" id="ms-stats">
        <template v-if="r">
          <div><dt>Équipements en marche</dt><dd>{{ nf(devs.filter((d) => d.on).length) }}<small>sur {{ nf(devs.length) }}</small></dd></div>
          <div><dt>Aujourd'hui</dt><dd>{{ nf((r.energy?.todayWh || 0) / 1000, 1) }}<small>kWh{{ r.energy?.powerW ? ` · ${nf(r.energy.powerW, 0)} W` : '' }}</small></dd></div>
          <div><dt>Économisé ce mois</dt><dd>{{ stMoney(r) }}<small>{{ nf(r.savings?.cuts || 0) }} {{ plural(r.savings?.cuts || 0, 'coupure') }}</small></dd></div>
          <div><dt>Coupures de courant</dt><dd>{{ nf(r.power?.monthCuts || 0) }}<small>ce mois</small></dd></div>
          <div><dt>À traiter</dt><dd><span :class="{ 'warn-text': al.critical + al.warning }">{{ nf(al.critical + al.warning) }}</span><small>{{ al.critical ? `${nf(al.critical)} ${plural(al.critical, 'urgente')}` : '' }}</small></dd></div>
        </template>
      </dl>
      <div id="ms-alerts" class="stack">
        <template v-if="r">
          <div v-for="(x, i) in r.alerts || []" :key="i" class="alert" :class="x.level"><Icone :n="x.level === 'info' ? 'info' : 'warn'" /><div class="grow"><b>{{ x.title }}</b><p>{{ x.text }}</p></div></div>
          <div v-if="!r.alerts?.length" class="all-good"><Icone n="ok" />Rien à traiter sur ce site.</div>
        </template>
      </div>
      <div id="ms-parts" v-if="r?.parts?.length > 1"><h3 class="pw-h">Sites de cette passerelle</h3>
        <div class="zone-wrap"><table class="zones"><thead><tr><th scope="col">Site</th><th scope="col">Équipements</th><th scope="col">Aujourd'hui</th><th scope="col">Économisé ce mois</th><th scope="col">À traiter</th></tr></thead>
          <tbody>
            <tr v-for="x in r.parts" :key="x.id">
              <td><b>{{ x.name }}</b></td>
              <td class="num">{{ nf(x.running || 0) }} en marche sur {{ nf(x.devices || 0) }}<small v-if="x.offline" class="warn-text">{{ nf(x.offline) }} injoignable(s)</small><small v-if="x.offHours" class="warn-text">{{ nf(x.offHours) }} hors horaires</small></td>
              <td class="num">{{ stKwh(x.todayWh) }}<small v-if="x.powerW">{{ nf(x.powerW, 0) }} W</small></td>
              <td class="num">{{ x.savedCost != null ? `${nf(x.savedCost, 0)} ${r.currency || 'FCFA'}` : x.savedWh != null ? stKwh(x.savedWh) : '–' }}</td>
              <td class="num"><span :class="{ 'warn-text': x.alerts }">{{ nf(x.alerts || 0) }}</span></td>
            </tr>
          </tbody></table></div></div>
      <div><h3 class="pw-h">Équipements</h3>
        <div class="zone-wrap"><table class="zones"><thead><tr><th scope="col">Équipement</th><th scope="col">État</th><th scope="col">Puissance</th><th scope="col">Aujourd'hui</th><th scope="col"><span class="sr">Commande</span></th></tr></thead>
          <tbody id="ms-devs">
            <template v-if="r">
              <tr v-for="d in devs" :key="d.id">
                <td><b>{{ d.name }}</b><small>{{ [d.typeLabel, d.room].filter(Boolean).join(' · ') }}</small></td>
                <td><span v-if="d.online" class="tag" :class="{ on: d.on }">{{ d.on ? 'en marche' : 'éteint' }}</span><span v-else class="warn-text">injoignable</span><small v-if="d.on && d.offHoursNow" class="warn-text">hors horaires</small></td>
                <td class="num">{{ d.powerW != null ? `${nf(d.powerW, 0)} W` : '–' }}</td>
                <td class="num">{{ stKwh(d.todayWh) }}</td>
                <td class="r"><button v-if="d.relay && commandable && d.online" type="button" class="switch" role="switch" :aria-checked="String(Boolean(d.on))" :aria-label="d.on ? `Éteindre ${d.name}` : `Allumer ${d.name}`" :data-site-sw="d.id" :disabled="occupes.has(d.id)" @click="commander(d)"></button><small v-else-if="!d.relay" class="muted">mesure seule</small></td>
              </tr>
              <tr v-if="!devs.length"><td colspan="5" class="muted">Aucun équipement sur ce site.</td></tr>
            </template>
          </tbody></table></div>
        <p class="hint" id="ms-cmd-hint">{{ conseil }}</p></div>
      <dl class="kv small" id="ms-kv"><template v-for="[k, x] in fiche" :key="k"><dt>{{ k }}</dt><dd>{{ x }}</dd></template></dl>
    </div>
    <p class="form-err" id="ms-err" :hidden="!ST.msErr">{{ ST.msErr }}</p>
  </div>
</template>

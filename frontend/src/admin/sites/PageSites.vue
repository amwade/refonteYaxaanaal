<!-- Page Sites : présentation, console centrale (tableau des sites) ou liaison de ce site à une console -->
<script setup>
import { computed } from 'vue';
import { nf, plural } from '../../commun/outils.js';
import { S, can } from '../etat.js';
import { openModal } from '../ui.js';
import { ST, stAlarm, stAlerts, stAll, stBackup, stEtat, stKwh, stLinked, stMoney, stPower, stWhen, stAgo } from './sites.js';
import LiaisonConsole from './LiaisonConsole.vue';

const v = computed(() => ST.v);
const admin = computed(() => can('admin'));
const console_ = computed(() => Boolean(v.value && (v.value.mode === 'console' || v.value.restricted)));
const intro = computed(() => Boolean(v.value && v.value.mode === 'none' && !v.value.restricted));

const chiffres = computed(() => {
  if (!console_.value) return [];
  const list = stAll(), linked = list.filter(stLinked), reach = linked.filter((s) => s.local || s.state === 'ok');
  const al = linked.reduce((a, s) => { const x = stAlerts(s.report); return { c: a.c + x.critical, w: a.w + x.warning }; }, { c: 0, w: 0 });
  const cur = v.value.local?.report?.currency || linked.find((s) => s.report)?.report.currency || 'FCFA';
  const withCost = linked.filter((s) => s.report?.savings?.savedCost != null && (s.report.currency || 'FCFA') === cur);
  const saved = withCost.reduce((a, s) => a + s.report.savings.savedCost, 0);
  const cuts = linked.reduce((a, s) => a + (s.report?.savings?.cuts || 0), 0);
  const today = linked.reduce((a, s) => a + (s.report?.energy?.todayWh || 0), 0);
  const dark = linked.filter((s) => s.report?.power && s.report.power.state !== 'normal').length;
  return [
    ['Sites joignables', nf(reach.length), `sur ${nf(linked.length)}`, reach.length < linked.length],
    ['À traiter', nf(al.c + al.w), al.c ? `${nf(al.c)} ${plural(al.c, 'urgente')}` : 'sur tous les sites', al.c + al.w > 0],
    ['Économisé ce mois', withCost.length ? nf(saved, 0) : '–', withCost.length ? `${cur} · ${nf(cuts)} ${plural(cuts, 'coupure')}` : '', false],
    ["Consommation aujourd'hui", nf(today / 1000, 1), 'kWh', false],
    ['Courant anormal', nf(dark), dark ? plural(dark, 'site') : 'sur aucun site', dark > 0]
  ];
});

const lignes = computed(() => (console_.value ? stAll().map((s) => {
  const r = s.report, [cls, label] = stEtat(s);
  const quand = s.local ? 'cette passerelle' : s.state === 'invited' ? `clé valable jusqu'au ${stWhen(s.invitedUntil)}`
    : s.state === 'detached' ? `le ${stWhen(s.detachedAt)}` : s.state === 'expired' ? 'créez une nouvelle clé' : `dernier contact ${stAgo(s.lastSeen)}`;
  const a = stAlerts(r), devs = r?.devices || [];
  return { s, r, cls, label, quand, total: a.critical + a.warning, urgentes: a.critical, on: devs.filter((d) => d.on).length, devs: devs.length,
    cellules: r ? [stPower(r), stAlarm(r), stBackup(r)] : [] };
}) : []));
const ouvrir = (id) => openModal('site', { id });
const clic = (e, id) => { if (!e.target.closest('button, a')) ouvrir(id); };
</script>

<template>
  <section class="page" id="page-sites" :hidden="S.page !== 'sites'">
    <p class="form-err" id="st-err" :hidden="!ST.err">{{ ST.err }}</p>
    <section class="card narrow stack" id="st-intro" :hidden="!intro">
      <div><h2>Plusieurs sites</h2>
        <p class="muted small">Une passerelle par bâtiment, et une <b>console centrale</b> qui les regroupe : état de chaque site, alertes, consommation, économies, coupures de courant, alarme et sauvegardes, en un seul écran. La console est une passerelle Yaxaanaal comme les autres (un PC au siège ou un serveur hébergé).</p></div>
      <ul class="ntf-rules small muted">
        <li>Ce sont les sites qui appellent la console, en HTTPS : rien n'est à ouvrir sur les sites. La console doit être joignable depuis chaque site (même réseau, VPN de type Tailscale, ou port HTTPS de la box redirigé vers elle).</li>
        <li>Rattachement par une clé à usage unique, valable 24 heures, qui contient l'empreinte du certificat de la console : un site ne parle qu'à la bonne console.</li>
        <li>Les commandes à distance (allumer, éteindre) restent refusées tant que l'administrateur du site ne les permet pas.</li>
      </ul>
      <p class="warn-text small" id="st-https" :hidden="!intro || v.https">HTTPS n'est pas en service sur cette passerelle : activez-le d'abord (Paramètres du site) pour qu'elle devienne une console.</p>
      <div class="form-actions" id="st-intro-a" :hidden="!admin">
        <button type="button" class="btn-primary" id="st-intro-invite" @click="openModal('siteinv', {})"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21h18M5 21V8l5-3v16M10 21V3l9 4v14M14 9h2M14 13h2M14 17h2M7 12h1M7 16h1"/></svg>Faire de ce PC la console : ajouter un site</button>
        <button type="button" class="btn-ghost" id="st-intro-link" @click="openModal('sitelink', {})">Rattacher ce site à une console</button>
      </div>
      <p class="muted small" id="st-intro-na" :hidden="admin">Un administrateur peut ajouter des sites ou rattacher ce site à une console.</p>
    </section>
    <div id="st-console" class="stack-lg" :hidden="!console_">
      <dl class="card acc-stats num" id="st-stats">
        <div v-for="[l, val, sub, warn] in chiffres" :key="l"><dt>{{ l }}</dt><dd :class="{ warn }">{{ val }}<small>{{ sub }}</small></dd></div>
      </dl>
      <section class="card">
        <div class="card-h"><div><h2>Sites</h2><p class="muted small" id="st-sub">{{ !v ? '' : v.restricted ? 'Sites permis à votre compte.' : 'Cette passerelle est la console centrale : chaque site lui envoie son état chaque minute.' }}</p></div>
          <button type="button" class="btn-primary" id="st-invite" :hidden="!v || !admin || v.mode === 'site' || v.restricted" @click="openModal('siteinv', {})"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Ajouter un site</button></div>
        <div class="zone-wrap"><table class="zones st-table">
          <thead><tr><th scope="col">Site</th><th scope="col">État</th><th scope="col">À traiter</th><th scope="col">En marche</th><th scope="col">Aujourd'hui</th><th scope="col">Économisé ce mois</th><th scope="col">Courant</th><th scope="col">Alarme</th><th scope="col">Sauvegarde</th><th scope="col"><span class="sr">Détail</span></th></tr></thead>
          <tbody id="st-body">
            <tr v-for="l in lignes" :key="l.s.id" class="st-row" :data-site="l.s.id" tabindex="0" @click="clic($event, l.s.id)" @keydown.enter.self.prevent="ouvrir(l.s.id)" @keydown.space.self.prevent="ouvrir(l.s.id)">
              <td><b>{{ l.s.name }}</b><span v-if="l.s.local" class="tag">vous êtes ici</span><small v-if="l.r?.name && l.r.name !== l.s.name">nom sur place : {{ l.r.name }}</small></td>
              <td><span class="st-state"><span class="dot" :class="l.cls"></span>{{ l.label }}</span><small>{{ l.quand }}</small></td>
              <template v-if="l.r">
                <td class="num" :class="{ 'warn-text': l.total }"><template v-if="l.total">{{ nf(l.total) }}<small v-if="l.urgentes">{{ nf(l.urgentes) }} {{ plural(l.urgentes, 'urgente') }}</small></template><template v-else>Rien</template></td>
                <td class="num">{{ nf(l.on) }} sur {{ nf(l.devs) }}</td>
                <td class="num">{{ stKwh(l.r.energy?.todayWh) }}</td>
                <td class="num">{{ stMoney(l.r) }}</td>
                <td v-for="([t, c], i) in l.cellules" :key="i" :class="c === 'warn' ? 'warn-text' : c">{{ t }}</td>
              </template>
              <td v-else colspan="7" class="muted">Aucun état reçu pour l'instant</td>
              <td class="r"><button type="button" class="btn-ghost sm" :data-site-open="l.s.id" @click="ouvrir(l.s.id)">Détail</button></td>
            </tr>
          </tbody>
        </table></div>
        <p class="hint acc-foot" id="st-note" :hidden="!admin || v?.restricted">Chaque site envoie son état chaque minute, et tout de suite quand une alerte change ; il est dit injoignable après 3 minutes sans nouvelles. Pour recevoir les alertes des sites par Telegram ou e-mail, cochez « Alertes des autres sites » sur un destinataire (Envoi des alertes). Le bilan mensuel envoyé par cette console comprend tous les sites. Pour limiter un compte à certains sites : page Comptes.</p>
      </section>
    </div>
    <LiaisonConsole />
  </section>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { nf } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { S, majCfg, reglages } from '../etat.js';
import { useEnvoi } from '../ui.js';
import { loadPower } from '../energie/releves.js';
import CarteSitesLocaux from './CarteSitesLocaux.vue';
import CarteBoitiers from '../cameras/CarteBoitiers.vue';
import CarteCalendrier from './CarteCalendrier.vue';
import CarteHttps from './CarteHttps.vue';
import CarteEtatPasserelle from './CarteEtatPasserelle.vue';
import CarteRecharges from './CarteRecharges.vue';
import GrilleTarifaire from './GrilleTarifaire.vue';
import Semaine from './Semaine.vue';
import ChampAbonnement from './ChampAbonnement.vue';
import LogoSite from './LogoSite.vue';
import { LS, lsMulti, lsSite, lsCal } from './sites-locaux.js';
import BarreOnglets from '../BarreOnglets.vue';
import BandeauEtat from '../BandeauEtat.vue';
import { useOnglets } from '../onglets.js';

// Un seul formulaire et un seul bouton pour Site, Horaires et Énergie ; Accès et matériel est hors du formulaire
const ONGLETS = [['site', 'Site'], ['horaires', 'Horaires'], ['energie', 'Énergie'], ['acces', 'Accès et matériel']];
const { onglet, choisir } = useOnglets('yax.parametres.onglet', ONGLETS);
const dansForm = computed(() => onglet.value !== 'acces');
const cellules = computed(() => {
  const st = lsSite(LS.site), c = S.cfg, pw = c.power || { lowV: 207, highV: 253 };
  return [
    ['Site', st.name || '–', st.address || 'adresse non renseignée', ''],
    ['Tarif du kWh', st.tariffPerKwh != null ? `${nf(st.tariffPerKwh, 2)} ${c.currency}` : 'Non renseigné', st.tariffPlan ? 'abonnement Senelec' : st.tariffPerKwh != null ? 'prix unique saisi' : 'coût non affiché', st.tariffPerKwh != null ? '' : 'warn'],
    ['Objectif du mois', st.objectiveKwh ? `${nf(st.objectiveKwh)} kWh` : 'Aucun', st.objectiveKwh ? 'alertes à 80 % et au dépassement' : 'non suivi', ''],
    ['Tension', `${nf(pw.lowV)} à ${nf(pw.highV)} V`, "seuils d'alerte", '']
  ];
});
// Un champ invalide dans un onglet caché ne pourrait pas être signalé par le navigateur : on ouvre son onglet
const versChamp = (e) => { const k = e.target.closest?.('[data-onglet]')?.dataset.onglet; if (k && k !== onglet.value) choisir(k); };

const form = ref(null), semaine = ref(null), abonnement = ref(null);
const senelec = computed(() => Boolean(abonnement.value?.code)); // abonnement choisi : le prix unique ne sert plus
const saisi = reactive({ objectif: '', tarif: '' }); // pour le montant équivalent, à côté des champs
const equivalent = computed(() => {
  const o = Number(saisi.objectif), t = Number(saisi.tarif);
  return o > 0 && t > 0 ? `Soit environ ${nf(o * t)} ${S.cfg.currency} par mois au tarif actuel. ` : '';
});
const envoi = useEnvoi();
const multi = computed(() => lsMulti());
const nom = computed(() => lsSite(LS.site).name);
const techniques = computed(() => [['Lecture des modules', `toutes les ${nf(S.cfg.pollIntervalSeconds)} s`], ['Agrégation', `tranches de ${nf(S.cfg.bucketMinutes)} min`],
  ['Conservation des mesures', `${nf(S.cfg.retentionDays)} jours`]]);

// Formulaire rempli à l'affichage de la page, au choix d'un site et après un enregistrement
function remplir() {
  const f = form.value, c = S.cfg, st = lsSite(LS.site);
  if (!f) return;
  f.siteName.value = st.name || '';
  f.address.value = st.address || ''; f.phone.value = st.phone || '';
  const manuel = st.manualTariff !== undefined ? st.manualTariff : st.tariffPerKwh; // st.tariffPerKwh : le prix retenu
  f.tariffPerKwh.value = manuel ?? ''; f.currency.value = c.currency;
  abonnement.value?.set(st.tariffPlan, st.tariffInfo);
  f.objectiveKwh.value = st.objectiveKwh ?? '';
  saisi.objectif = f.objectiveKwh.value; saisi.tarif = String(st.tariffPerKwh ?? '');
  const pw = c.power || { lowV: 207, highV: 253, restartDelaySec: 180, restartStepSec: 30 };
  f.lowV.value = pw.lowV; f.highV.value = pw.highV; f.restartDelayMin.value = Math.round((pw.restartDelaySec / 60) * 100) / 100; f.restartStepSec.value = pw.restartStepSec;
  semaine.value.set(lsCal()?.week || Array.from({ length: 7 }, (_, d) => (c.occupancy.days.includes(d) ? [[c.occupancy.start, c.occupancy.end]] : [])));
  envoi.erreur = '';
}
watch(() => [reglages.n, LS.site, Boolean(lsCal())], () => nextTick(remplir), { flush: 'post' });
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const f = form.value, week = semaine.value.value();
  if (!week.some((r) => r.length)) throw new Error('Ouvrez au moins un jour de la semaine');
  const tariff = f.tariffPerKwh.value.trim(), objectif = f.objectiveKwh.value.trim();
  const change = objectif !== String(lsSite(LS.site).objectiveKwh ?? '');
  const plan = abonnement.value?.value();
  const cfg = await post('/settings', { site: LS.site, siteName: f.siteName.value.trim(), address: f.address.value.trim(), phone: f.phone.value.trim(), currency: f.currency.value.trim(),
    tariffPerKwh: tariff === '' ? null : Number(tariff), week, ...(plan !== undefined ? { tariffPlan: plan } : {}),
    ...(change ? { objectiveKwh: objectif === '' ? null : Number(objectif) } : {}),
    power: { lowV: Number(f.lowV.value), highV: Number(f.highV.value), restartDelaySec: Math.round(Number(f.restartDelayMin.value) * 60), restartStepSec: Number(f.restartStepSec.value) } });
  majCfg(cfg);
  loadPower();
  nextTick(remplir);
  toast('Paramètres du site enregistrés');
});
</script>

<template>
  <section class="page" id="page-settings" :hidden="S.page !== 'settings'">
    <BandeauEtat :cellules="cellules" etiquette="Réglages du site" />
    <BarreOnglets :onglets="ONGLETS" :actif="onglet" prefixe="par" etiquette="Paramètres du site" @choisir="choisir" />
    <CarteSitesLocaux v-show="onglet === 'site'" data-onglet="site" />
    <form v-show="dansForm" class="card narrow" id="settings-form" ref="form" @submit.prevent="enregistrer" @invalid.capture="versChamp">
      <h2 id="set-title">{{ multi ? `Paramètres du site ${nom}` : 'Paramètres du site' }}</h2>
      <p class="muted small" id="set-sub" :hidden="!multi">{{ multi ? 'Nom, horaires et tarif propres à ce site. La monnaie et les réglages du courant électrique valent pour tous les sites.' : '' }}</p>
      <label v-show="onglet === 'site'" data-onglet="site">Nom du site<input name="siteName" maxlength="60" required></label>
      <div class="site-ident" v-show="onglet === 'site'" data-onglet="site">
        <div class="form-grid">
          <label>Adresse<input name="address" maxlength="160" autocomplete="street-address" placeholder="non renseignée"></label>
          <label>Téléphone<input name="phone" type="tel" maxlength="24" autocomplete="tel" placeholder="non renseigné"></label>
        </div>
        <LogoSite />
        <p class="hint">Adresse, téléphone et logo figurent en tête des rapports PDF et Excel. Un champ vide n'est pas affiché.</p>
      </div>
      <fieldset class="days" v-show="onglet === 'horaires'" data-onglet="horaires">
        <legend>Horaires d'ouverture (semaine type)</legend>
        <Semaine id="set-week" ref="semaine" />
        <p class="hint">Jusqu'à 3 plages par jour (ex. 08:00 – 13:00 et 15:00 – 17:30 le vendredi). En dehors de ces plages, les jours fériés et pendant les périodes particulières (horaires propres), la consommation est comptée « hors horaires » et signalée en orange. Les équipements qui suivent les horaires du site s'éteignent à chaque fermeture.</p>
      </fieldset>
      <ChampAbonnement ref="abonnement" :visible="onglet === 'energie'" data-onglet="energie" />
      <div class="form-grid" v-show="onglet === 'energie'" data-onglet="energie">
        <label :hidden="senelec">Tarif du kWh<input name="tariffPerKwh" type="number" min="0" max="100000" step="0.01" inputmode="decimal" placeholder="non renseigné" @input="saisi.tarif = $event.target.value"></label>
        <label>Monnaie<input name="currency" maxlength="8" required></label>
      </div>
      <p class="hint" id="set-tariff-hint" :hidden="senelec" v-show="onglet === 'energie'" data-onglet="energie">{{ multi ? 'Sans tarif, le coût de ce site n\'est pas affiché, ni celui de l\'ensemble des sites.' : 'Sans tarif, le coût n\'est pas affiché.' }}</p>
      <div class="obj-field" v-show="onglet === 'energie'" data-onglet="energie">
        <label>Objectif du mois (kWh)<input name="objectiveKwh" type="number" min="1" max="10000000" step="0.1" inputmode="decimal" placeholder="aucun" @input="saisi.objectif = $event.target.value"></label>
        <p class="hint">{{ equivalent }}Consommation des équipements suivis, pas celle de la facture du bâtiment. Une alerte à 80 %, une autre au dépassement. Laissez vide pour ne pas suivre d'objectif.</p>
      </div>
      <fieldset class="days" v-show="onglet === 'energie'" data-onglet="energie">
        <legend>Courant électrique</legend>
        <div class="form-grid">
          <label>Sous-tension en dessous de (V)<input name="lowV" type="number" min="150" max="229" step="1" inputmode="numeric" required></label>
          <label>Surtension au-dessus de (V)<input name="highV" type="number" min="231" max="290" step="1" inputmode="numeric" required></label>
          <label>Premier redémarrage après (min)<input name="restartDelayMin" type="number" min="0" max="30" step="any" inputmode="decimal" required></label>
          <label>Puis un climatiseur toutes les (s)<input name="restartStepSec" type="number" min="5" max="600" step="1" inputmode="numeric" required></label>
        </div>
        <p class="hint">Tension nominale 230 V (± 10 % : 207 à 253 V). Une tension anormale est signalée après 3 relevés de suite. Le redémarrage échelonné ne concerne que les équipements où il est activé (Domotique et énergie).</p>
      </fieldset>
      <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
      <div class="form-actions"><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
    </form>
    <CarteRecharges :visible="onglet === 'energie'" />
    <GrilleTarifaire v-show="onglet === 'energie'" data-onglet="energie" />
    <CarteCalendrier v-show="onglet === 'horaires'" data-onglet="horaires" />
    <CarteHttps v-show="onglet === 'acces'" data-onglet="acces" />
    <CarteEtatPasserelle :visible="onglet === 'acces'" data-onglet="acces" v-show="onglet === 'acces'" />
    <div v-show="onglet === 'acces'" class="card narrow" data-onglet="acces">
      <h2>Réglages techniques</h2>
      <dl class="kv" id="settings-kv"><template v-for="[k, v] in techniques" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl>
      <p class="muted small">Ces valeurs se modifient dans <code>config.json</code> de la passerelle (redémarrage nécessaire).</p>
    </div>
    <CarteBoitiers v-show="onglet === 'acces'" data-onglet="acces" />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import { cap1 } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { S, refresh } from '../etat.js';
import { closeModal, fenetre, openModal, ouverture, useEnvoi, useFenetre } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import ChampSite from '../ChampSite.vue';
import { lsBody } from '../parametres/sites-locaux.js';
import { loadPower } from './releves.js';
import { linkState, retirerEquipement } from './commun.js';
import TypesEquipement from './TypesEquipement.vue';

const form = ref(null), avant = ref(null), neuf = ref(null), mdp = ref(null);
const envoi = useEnvoi('dev');
const trouver = (ctx) => S.devices.find((x) => x.id === ctx?.id);
const d = computed(() => (fenetre.nom === 'dev' ? trouver(ouverture.ctx) : null) || avant.value);
useFenetre('dev', (ctx) => {
  const x = trouver(ctx); if (!x) return;
  avant.value = x;
  const f = form.value; f.reset();
  f.name.value = x.name; f.type.value = x.type; f.room.value = x.room || ''; f.building.value = x.building || '';
  f.onThresholdW.value = x.onThresholdW ?? '';
  f.restartAfterCut.checked = Boolean(x.restartAfterCut);
  if (f.shed) f.shed.value = x.shed?.priority ? String(x.shed.priority) : '';
  neuf.value?.desarmer();
});
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const f = form.value, id = ouverture.ctx.id;
  const thr = f.onThresholdW.value.trim();
  // Vérifié auprès du module avant le reste : un refus laisse la fenêtre ouverte
  if (mdp.value.value) await post(`/devices/${enc(id)}/password`, { password: mdp.value.value });
  const was = S.devices.find((x) => x.id === id), rs = was?.relay ? { restartAfterCut: f.restartAfterCut.checked, ...(f.shed ? { shed: f.shed.value ? { priority: Number(f.shed.value) } : null } : {}) } : {};
  // Code de commande : seulement les champs remplis (réservés à l'administrateur, le serveur le vérifie aussi)
  const code = was?.relay && f.controlCode ? f.controlCode.value.trim() : '';
  const rc = was?.relay && f.removeCode?.checked ? { controlCode: null } : code ? { controlCode: code } : {};
  const r = await post(`/devices/${enc(id)}/settings`, { name: f.name.value.trim(), type: f.type.value, room: f.room.value.trim(), building: f.building.value.trim(), onThresholdW: thr === '' ? null : Number(thr), ...rs, ...rc, ...lsBody(f) });
  const changed = was?.relay && Boolean(was.restartAfterCut) !== Boolean(r.restartAfterCut);
  closeModal(); toast(changed ? `${r.name} : redémarrage échelonné ${r.restartAfterCut ? 'activé' : 'désactivé'}` : `${r.name} : fiche enregistrée`);
  await refresh(true); loadPower();
});
const nouvelle = ref(false);
async function nouvelleAdresse() {
  const x = d.value; if (!x) return;
  nouvelle.value = true;
  try { const r = await post(`/devices/${enc(x.id)}/link`, {}); openModal('link', { ...r, name: x.name }); await refresh(true); }
  catch (err) { toast(err.message); }
  finally { nouvelle.value = false; }
}
</script>

<template>
  <form class="modal" id="m-dev" ref="form" :hidden="fenetre.nom !== 'dev'" @submit.prevent="enregistrer">
    <h3>Modifier l'équipement</h3>
    <p class="muted small num" id="m-dev-sub">{{ d ? [d.internet ? 'Par Internet' : d.host, d.boxName && `boîtier « ${d.boxName} »`, d.modelLabel || d.model].filter(Boolean).join(' · ') : '' }}</p>
    <label>Nom<input name="name" maxlength="60" required></label>
    <div class="form-grid">
      <label>Type d'équipement<select name="type"><TypesEquipement /></select></label>
      <label>Bâtiment<input name="building" maxlength="60" placeholder="ex. Bâtiment A" list="dl-buildings" autocomplete="off"></label>
    </div>
    <div class="form-grid">
      <label>Pièce<input name="room" maxlength="60" placeholder="ex. Bureau" list="dl-rooms" autocomplete="off"></label>
      <ChampSite modale="dev" :site="trouver" />
    </div>
    <label>Seuil de marche (W)<input name="onThresholdW" type="number" min="0" max="5000" step="0.5" inputmode="decimal" placeholder="3 (par défaut)"></label>
    <p class="hint">En dessous de ce seuil, l'équipement est considéré à l'arrêt (veille) pour le temps de marche et la consommation hors horaires.</p>
    <div id="m-dev-restart" :hidden="d ? !d.relay : false">
      <label class="check"><input type="checkbox" name="restartAfterCut">Redémarrage échelonné après une coupure de courant</label>
      <p class="hint">Au retour du courant, le module reste éteint ; la passerelle le rallume quelques minutes plus tard, l'un après l'autre, s'il marchait avant la coupure et pendant les horaires d'occupation. Conseillé pour les climatiseurs. Modifie le réglage de démarrage du module (rétabli si vous décochez).</p>
    </div>
    <div id="m-dev-shed" :hidden="d ? !d.relay : true">
      <label>Délestage<select name="shed">
        <option value="">Non délestable</option>
        <option value="1">Délestable, priorité 1 (coupé d'abord)</option>
        <option value="2">Délestable, priorité 2</option>
        <option value="3">Délestable, priorité 3 (coupé en dernier)</option>
      </select></label>
      <p class="hint">Si le compteur général approche la puissance souscrite, la passerelle coupe les équipements délestables, un à la fois, puis les rallume quand la puissance redescend. Réglages dans la carte du compteur général.</p>
    </div>
    <div class="stack-sm" id="m-dev-code" data-need="admin" :hidden="d ? !d.relay : true">
      <label>Code de commande<input name="controlCode" type="password" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" autocomplete="off" :placeholder="d?.codeLock ? 'déjà posé : saisir pour le changer' : 'aucun'"></label>
      <label class="check" v-if="d?.codeLock"><input type="checkbox" name="removeCode">Retirer le code de commande</label>
      <p class="hint">4 à 8 chiffres. Une fois posé, allumer ou éteindre cet équipement à la main (back-office et supervision) demande ce code, y compris à un administrateur. Les arrêts automatiques (planning, scénario, minuterie, arrêt quotidien) ne le demandent pas. Cinq codes faux bloquent les commandes de cet équipement pendant 5 minutes.</p>
    </div>
    <div class="stack-sm" id="m-dev-pass" data-need="admin" :hidden="Boolean(d?.internet)">
      <label>Mot de passe du module<input ref="mdp" type="password" autocomplete="new-password" maxlength="64" :placeholder="d?.protected ? 'déjà enregistré' : 'aucun enregistré'"></label>
      <p class="hint">À remplir seulement si le module est protégé par un mot de passe : il est vérifié auprès du module avant d'être gardé.</p>
    </div>
    <div class="stack-sm dev-link" id="m-dev-link" data-need="admin" :hidden="!d?.internet">
      <p class="small"><b>Raccordement par Internet</b> · <span id="m-dev-link-st">{{ d?.internet ? cap1(linkState(d)) : '' }}</span></p>
      <p class="hint">Une nouvelle adresse remplace l'ancienne, qui cesse aussitôt de marcher : le module reste déconnecté jusqu'à ce qu'elle y soit écrite. À faire si l'adresse a été divulguée, ou pour mettre un autre module à la place.</p>
      <div><BoutonConfirme ref="neuf" class="btn-ghost sm" id="m-dev-link-new" :disabled="nouvelle" confirm="Confirmer : l'ancienne adresse cessera de marcher" @ok="nouvelleAdresse">Nouvelle adresse de raccordement</BoutonConfirme></div>
    </div>
    <div class="m-dev-more" id="m-dev-more" data-need="admin">
      <a class="btn-ghost sm" id="m-dev-web" data-need="admin" target="_blank" rel="noopener noreferrer" :href="d && !d.internet && !d.boxName ? `http://${d.host}` : '#'" :hidden="Boolean(d?.internet || d?.boxName)"><Icone n="ext" />Interface du module</a>
      <BoutonConfirme :key="d?.id" class="btn-ghost sm btn-danger" id="m-dev-del" :data-dev-del="d?.id || ''" confirm="Confirmer le retrait" @ok="d && retirerEquipement(d)">Retirer</BoutonConfirme>
    </div>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>

<!-- Ajout d'un capteur : ceux déjà associés aux modules, lus par la passerelle -->
<script setup>
import { nextTick, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import { nf, plural, senIcon, senValues, senWhen } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { S } from '../etat.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import ChampSite from '../ChampSite.vue';
import { lsBody } from '../parametres/sites-locaux.js';
import { SEN, senRefresh } from './releves.js';
import { senSignal } from './capteurs.js';

const form = ref(null), liste = ref(null);
const envoi = useEnvoi('sensor');
const trouve = ref(null), occupe = ref(false), choix = ref(null);
const bouton = (i) => liste.value?.querySelector(`[data-sen-pick="${i}"]`);

async function chercher() {
  const focus = document.activeElement?.dataset?.senPick;
  occupe.value = true;
  try { trouve.value = await post('/sensors/discover'); } catch (e) { trouve.value = { error: e.message }; }
  occupe.value = false;
  if (trouve.value.sensors && choix.value != null && !trouve.value.sensors[choix.value]) choix.value = null;
  if (focus !== undefined) nextTick(() => bouton(focus)?.focus());
}
useFenetre('sensor', () => { form.value.reset(); choix.value = null; trouve.value = null; chercher(); });

function choisir(i) {
  const c = trouve.value?.sensors?.[i], f = form.value;
  if (!c || c.known) return;
  const prev = trouve.value.sensors[choix.value];
  choix.value = i;
  // Nom proposé par le module ; lieu du module relais, le capteur est en général dans la même pièce
  if (!f.name.value.trim() || f.name.value === prev?.name) f.name.value = c.name;
  const relay = S.devices.find((d) => d.host === c.host);
  if (relay && !f.building.value.trim() && !f.room.value.trim()) {
    f.building.value = relay.building || ''; f.room.value = relay.room || '';
    f.building.dispatchEvent(new Event('input', { bubbles: true }));
  }
  nextTick(() => bouton(i)?.focus());
}
const faits = (c) => [c.kindLabel, senValues(c), c.values.battery != null && `pile ${nf(c.values.battery)} %`, `relayé par ${c.module}`, senSignal(c.rssi),
  c.heardAt && `dernière mesure ${senWhen(c.heardAt)}`].filter(Boolean).join(' · ');
function etat() {
  if (occupe.value) return 'Lecture des capteurs associés à chaque module…';
  const r = trouve.value;
  if (!r) return '';
  if (r.error) return r.error;
  const n = r.sensors.length, known = r.sensors.filter((c) => c.known).length;
  if (!r.modules) return "Aucun module sur la plateforme : ajoutez d'abord le module qui relaie le capteur.";
  if (!n) return `Aucun capteur associé ${r.modules > 1 ? `aux ${nf(r.modules)} modules` : 'au module'} de la plateforme.`;
  return `${nf(n)} ${plural(n, 'capteur trouvé', 'capteurs trouvés')} sur ${nf(r.modules)} ${plural(r.modules, 'module')}${known ? `, dont ${nf(known)} déjà ${plural(known, 'ajouté', 'ajoutés')}` : ''}.`;
}
const ajouter = () => envoi.envoyer('Ajout…', async () => {
  const c = trouve.value?.sensors?.[choix.value], f = form.value;
  if (!c) throw new Error('Choisissez un capteur dans la liste.');
  const s = await post('/sensors', { addr: c.addr, host: c.host, name: f.name.value, building: f.building.value, room: f.room.value, ...lsBody(f) });
  closeModal();
  toast(`${s.name} ajouté. Ses mesures sont lues toutes les ${nf(S.cfg.pollIntervalSeconds || 10)} s.`);
  await senRefresh();
});
</script>

<template>
  <form class="modal" id="m-sensor" ref="form" :hidden="fenetre.nom !== 'sensor'" @submit.prevent="ajouter">
    <h3>Ajouter un capteur</h3>
    <p class="muted small">Capteur Bluetooth (température et humidité, mouvement et luminosité) déjà associé à un module depuis l'interface web de ce module. La passerelle lit ses mesures par le module.</p>
    <section class="scan">
      <div class="scan-h"><b>Capteurs associés aux modules</b><button type="button" class="btn-ghost sm" id="sen-scan" :disabled="occupe" @click="chercher">{{ occupe ? 'Recherche…' : 'Rechercher de nouveau' }}</button></div>
      <p class="scan-st muted small" id="sen-st" role="status">{{ etat() }}</p>
      <div class="scan-list" id="sen-list" ref="liste">
        <template v-if="!occupe && trouve && !trouve.error">
          <div v-for="(c, i) in trouve.sensors" :key="c.addr" class="scan-it" :class="{ off: c.known, sel: choix === i }" :data-sen-row="i" @click="!c.known && choisir(i)">
            <span class="dev-ic"><Icone :n="senIcon(c)" /></span>
            <div class="grow">
              <div class="dev-n">{{ c.name }}</div>
              <div class="dev-m num">{{ faits(c) }}</div>
              <div v-if="c.known" class="dev-note"><Icone n="ok" /><span>Déjà ajouté : {{ c.known }}</span></div>
            </div>
            <button v-if="!c.known" type="button" class="btn-ghost sm" :data-sen-pick="i" :aria-pressed="choix === i"><template v-if="choix === i"><Icone n="ok" />Choisi</template><template v-else>Choisir</template><span class="sr"> {{ c.name }}</span></button>
          </div>
          <div v-for="e in trouve.errors" :key="e.module" class="dev-note warn"><Icone n="warn" /><span>{{ `${e.module} : ${e.error}` }}</span></div>
          <p v-if="trouve.modules && !trouve.sensors.length" class="hint">Associez le capteur au module depuis l'interface web du module (ajout d'un appareil Bluetooth, le capteur à moins de 10 m environ), puis relancez la recherche.</p>
        </template>
      </div>
    </section>
    <label>Nom<input name="name" maxlength="60" required placeholder="ex. Température salle serveur" data-nofocus></label>
    <div class="form-grid">
      <label>Bâtiment (facultatif)<input name="building" maxlength="60" placeholder="ex. Bâtiment A" list="dl-buildings" autocomplete="off" data-nofocus></label>
      <label>Pièce<input name="room" maxlength="60" placeholder="ex. Bureau" list="dl-rooms" autocomplete="off" data-nofocus></label>
    </div>
    <ChampSite modale="sensor" />
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Ajouter' }}</button></div>
  </form>
</template>

<script setup>
import { computed, ref } from 'vue';
import { dur, hhmm } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { S, can, refresh } from '../etat.js';
import { closeModal, fenetre, openModal, ouverture, useFenetre } from '../ui.js';

const form = ref(null), erreur = ref(''), nom = ref('');
const d = computed(() => (fenetre.nom === 'timer' ? S.devices.find((x) => x.id === ouverture.ctx?.id) : null));
const enPlace = ref(''), supprimable = ref(false);
useFenetre('timer', (ctx) => {
  const x = S.devices.find((y) => y.id === ctx?.id); if (!x) return;
  const f = form.value; f.reset(); erreur.value = '';
  f.at.value = x.autoOffAt || S.cfg.occupancy.end;
  nom.value = `${x.name} · ${x.status?.output ? 'en marche' : 'arrêté'}`;
  const cur = [];
  if (x.status?.timerEndsAt > Date.now()) cur.push(`arrêt prévu à ${hhmm(x.status.timerEndsAt)}`);
  if (x.autoOffAt) cur.push(`arrêt quotidien à ${x.autoOffAt}`);
  enPlace.value = cur.length ? `En place : ${cur.join(' et ')}.` : "Aucun arrêt programmé pour l'instant.";
  supprimable.value = Boolean(x.status?.timerEndsAt > Date.now() || (x.autoOffAt && can('manage')));
});
async function programmer() {
  const f = form.value, id = ouverture.ctx.id, when = f.when.value;
  try {
    if (when === 'daily') {
      await post(`/devices/${enc(id)}/settings`, { autoOffAt: f.at.value });
      toast(`Arrêt quotidien programmé à ${f.at.value}`);
    } else {
      await post(`/devices/${enc(id)}/timer`, { minutes: Number(when) });
      toast(`Arrêt programmé dans ${dur(Number(when))}`);
    }
    closeModal(); await refresh();
  } catch (err) { erreur.value = err.message === "L'équipement est déjà éteint" ? "L'équipement est éteint : allumez-le d'abord, ou choisissez un arrêt quotidien." : err.message; }
}
async function supprimer() {
  const x = d.value; if (!x) return;
  try {
    if (x.status?.timerEndsAt > Date.now() && x.status?.output) await post(`/devices/${enc(x.id)}/timer`, { minutes: 0 });
    if (x.autoOffAt && can('manage')) await post(`/devices/${enc(x.id)}/settings`, { autoOffAt: null });
    toast('Arrêts programmés supprimés'); closeModal(); await refresh();
  } catch (err) { toast(err.message); }
}
</script>

<template>
  <form class="modal" id="m-timer" ref="form" :hidden="fenetre.nom !== 'timer'" @submit.prevent="programmer">
    <h3>Programmer l'arrêt</h3>
    <p class="muted small" id="m-timer-sub">{{ nom }}</p>
    <fieldset class="radios">
      <legend class="sr">Quand éteindre</legend>
      <label><input type="radio" name="when" value="30">Dans 30 minutes</label>
      <label><input type="radio" name="when" value="60" checked>Dans 1 heure</label>
      <label><input type="radio" name="when" value="120">Dans 2 heures</label>
      <label data-need="manage"><input type="radio" name="when" value="daily">Chaque jour à <input type="time" name="at" value="18:30" aria-label="Heure de l'arrêt quotidien"></label>
    </fieldset>
    <p class="muted small" data-need="manage">Des horaires différents selon les jours, les jours fériés ou le ramadan : <button type="button" class="btn-link" data-plan-timer @click="openModal('plan', { id: ouverture.ctx.id })">planning de la semaine</button>.</p>
    <p class="muted small" id="m-timer-current">{{ enPlace }}</p>
    <p class="form-err" :hidden="!erreur">{{ erreur }}</p>
    <div class="modal-a"><button type="button" class="btn-ghost" id="m-timer-clear" :hidden="!supprimable" @click="supprimer">Supprimer les arrêts</button><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary">Programmer</button></div>
  </form>
</template>

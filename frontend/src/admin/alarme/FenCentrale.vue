<script setup>
import { ref } from 'vue';
import { plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { HOSTED, refresh } from '../etat.js';
import { boitiers, useVia } from '../cameras/boitiers.js';
import ChoixBoitier from '../cameras/ChoixBoitier.vue';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import ChampSite from '../ChampSite.vue';
import Recherche from '../Recherche.vue';

const form = ref(null);
const envoi = useEnvoi('alarm');
const via = useVia('alarm');
useFenetre('alarm', () => form.value.reset());
const ajouter = () => {
  const f = form.value;
  const data = Object.fromEntries(new FormData(f));
  if (data.code !== data.code2) { envoi.erreur = 'Les deux codes ne sont pas identiques'; return null; }
  delete data.code2;
  return envoi.envoyer('Connexion à la centrale…', async () => {
    const a = await post('/alarms', data);
    closeModal(); f.reset();
    const zn = a.zones.length;
    toast(`Centrale ${a.name} ajoutée · ${a.subsystems.length} ${plural(a.subsystems.length, 'partition')}, ${zn} ${plural(zn, 'zone')}`);
    await refresh(true);
    location.hash = 'alarm';
  });
};
</script>

<template>
  <form class="modal" id="m-alarm" ref="form" :hidden="fenetre.nom !== 'alarm'" @submit.prevent="ajouter">
    <h3>Ajouter une centrale d'alarme</h3>
    <p class="muted small">Hikvision AX PRO ou AX Hybrid PRO. La passerelle se connecte à la centrale et récupère elle-même le modèle, les partitions, les détecteurs et les périphériques.</p>
    <ChoixBoitier v-model="via" quoi="La centrale" />
    <Recherche k="alarm" :boitier="via" :actif="!HOSTED || Boolean(via)" />
    <label>Adresse IP de la centrale<input name="host" placeholder="ex. 10.10.130.30" :required="fenetre.nom === 'alarm'" autocomplete="off" spellcheck="false"></label>
    <div class="form-grid">
      <label>Identifiant<input name="username" value="admin" required autocomplete="off" spellcheck="false"></label>
      <label>Mot de passe<input name="password" type="password" :required="fenetre.nom === 'alarm'" autocomplete="new-password"></label>
    </div>
    <div class="form-grid">
      <label>Code de commande<input name="code" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" :required="fenetre.nom === 'alarm'" autocomplete="off" title="4 à 8 chiffres"></label>
      <label>Confirmer le code<input name="code2" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" :required="fenetre.nom === 'alarm'" autocomplete="off" title="4 à 8 chiffres"></label>
    </div>
    <div class="form-grid">
      <label>Nom (facultatif)<input name="name" placeholder="ex. Alarme bâtiment A"></label>
      <ChampSite modale="alarm" />
    </div>
    <p class="hint">Le code (4 à 8 chiffres) est propre à la plateforme : il sera demandé pour chaque commande. Utilisez un compte administrateur ou installateur de la centrale. Après quelques mots de passe erronés, la centrale verrouille le compte : la passerelle ne fait qu'un essai.</p>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente) || (HOSTED && !boitiers.length)">{{ envoi.attente || 'Connecter et ajouter' }}</button></div>
  </form>
</template>

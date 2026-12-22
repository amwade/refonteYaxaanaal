<!-- Ajout d'un terminal : Hikvision ou Dahua par adresse et mot de passe, ZKTeco choisi parmi ceux qui appellent -->
<script setup>
import { computed, ref, watch } from 'vue';
import Icone from '../../commun/Icone.vue';
import { nf } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { closeModal, fenetre, ouverture, useEnvoi, useFenetre } from '../ui.js';
import ChampSite from '../ChampSite.vue';
import Recherche from '../Recherche.vue';
import { ACC, accLoad, accPost, accSetTab } from './acces.js';
import { HOSTED } from '../etat.js';
import { boitiers, useVia } from '../cameras/boitiers.js';
import ChoixBoitier from '../cameras/ChoixBoitier.vue';

const form = ref(null), marque = ref('auto'), serie = ref(null);
const envoi = useEnvoi('acc-term');
const via = useVia('acc-term');
// Un ZKTeco appelle lui-même la passerelle : ni boîtier, ni serveur en ligne
watch(via, (v) => { if (v && marque.value === 'zkteco') marque.value = 'auto'; });
const zk = computed(() => marque.value === 'zkteco');
const detectes = computed(() => ACC.st?.detected || []);
const adms = computed(() => ({ hotes: ACC.st?.adms?.hosts.length ? ACC.st.adms.hosts : ['adresse IP de ce PC'], port: ACC.st?.adms ? nf(ACC.st.adms.port).replace(/\s/g, '') : '' }));
watch(detectes, (l) => { if (!l.some((d) => d.sn === serie.value)) serie.value = l[0]?.sn ?? null; });
// form.reset() vide aussi les champs liés par v-model sans que Vue le sache : ce compteur, en :key, les redessine
const vue = ref(0);
useFenetre('acc-term', (ctx) => {
  form.value.reset();
  vue.value += 1;
  marque.value = ctx?.sn ? 'zkteco' : 'auto';
  serie.value = ctx?.sn || detectes.value[0]?.sn || null;
});

async function ajouter() {
  const data = Object.fromEntries(new FormData(form.value));
  if (data.brand === 'zkteco' && !data.serial) { envoi.erreur = 'Aucun terminal ZKTeco détecté : réglez d’abord son serveur ADMS.'; return; }
  await envoi.envoyer(data.brand === 'zkteco' ? 'Ajout…' : 'Connexion au terminal…', async () => {
    const t = await accPost('/terminals', data);
    closeModal(); form.value.reset();
    toast(`Terminal ${t.name} ajouté · ${[t.brandLabel, t.model].filter(Boolean).join(' ')} · envoi des personnes autorisées en cours`);
    accSetTab('terminals'); await accLoad();
  });
}
</script>

<template>
  <form class="modal" id="m-acc-term" ref="form" :hidden="fenetre.nom !== 'acc-term'" @submit.prevent="ajouter">
    <h3>Ajouter un terminal de contrôle d'accès</h3>
    <p class="muted small">Lecteur à reconnaissance faciale, empreinte, badge ou code. La passerelle reconnaît le modèle puis y envoie les personnes autorisées et récupère ses passages.</p>
    <ChoixBoitier v-model="via" quoi="Le terminal" />
    <Recherche k="acc-term" :boitier="via" :actif="!HOSTED || Boolean(via)" :auto="!ouverture.ctx?.sn" />
    <label :key="vue">Marque<select name="brand" v-model="marque">
      <option value="auto">Détection automatique (Hikvision ou Dahua)</option>
      <option value="hikvision">Hikvision (ISAPI)</option>
      <option value="dahua">Dahua</option>
      <option v-if="!HOSTED && !via" value="zkteco">ZKTeco (le terminal appelle la passerelle)</option>
    </select></label>
    <div class="stack" id="acc-t-http" :hidden="zk">
      <label>Adresse IP du terminal<input name="host" placeholder="ex. 10.10.130.40" required autocomplete="off" spellcheck="false" :disabled="zk"></label>
      <div class="form-grid">
        <label>Identifiant<input name="username" value="admin" required autocomplete="off" spellcheck="false" :disabled="zk"></label>
        <label>Mot de passe<input name="password" type="password" required autocomplete="new-password" :disabled="zk"></label>
      </div>
      <p class="hint">Utilisez le compte administrateur du terminal. Après quelques mots de passe erronés, le terminal verrouille le compte : la passerelle ne fait qu'un essai, puis attend 5 minutes.</p>
    </div>
    <div class="stack" id="acc-t-zk" :hidden="!zk">
      <p class="hint" id="acc-t-adms">Sur le terminal ZKTeco : <b>Menu → COMM. → Serveur cloud (ADMS)</b>. Adresse du serveur : <template v-for="(h, i) in adms.hotes" :key="h"><template v-if="i"> ou </template><code>{{ h }}</code></template>, port <code>{{ adms.port }}</code>, HTTPS et nom de domaine désactivés. Le terminal apparaît ci-dessous dans la minute.</p>
      <fieldset :key="vue" class="radios" id="acc-t-det"><legend class="sr">Terminal détecté</legend>
        <label v-for="d in detectes" :key="d.sn"><input type="radio" name="serial" :value="d.sn" v-model="serie" required :disabled="!zk"><span class="grow"><b>N° {{ d.sn }}</b><span class="muted small"> · {{ d.ip }}{{ d.firmware ? ` · firmware ${d.firmware}` : '' }}</span></span></label>
        <p v-if="!detectes.length" class="hint"><Icone n="clock" /> Aucun terminal ZKTeco n'appelle encore la passerelle. Réglez le serveur ADMS sur le terminal : cette liste se met à jour toute seule.</p>
      </fieldset>
    </div>
    <div class="form-grid">
      <label>Nom (facultatif)<input name="name" maxlength="60" placeholder="ex. Entrée principale"></label>
      <label>Emplacement (facultatif)<input name="location" maxlength="60" placeholder="ex. Hall du bâtiment A"></label>
    </div>
    <ChampSite modale="acc-term" />
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" id="acc-t-ok" :disabled="Boolean(envoi.attente) || (HOSTED && !boitiers.length)">{{ envoi.attente || (zk ? 'Ajouter le terminal' : 'Connecter et ajouter') }}</button></div>
  </form>
</template>

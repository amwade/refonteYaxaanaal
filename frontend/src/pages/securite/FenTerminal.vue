<!-- Ajouter un terminal : Hikvision ou Dahua par adresse et mot de passe (un seul essai), ZKTeco choisi parmi ceux qui appellent.
     ctx : { sn? } terminal ZKTeco détecté -->
<script setup>
import { computed, reactive, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import ChampSite from '../../blocs/ChampSite.vue';
import ChoixBoitier from '../../blocs/ChoixBoitier.vue';
import RechercheReseau from '../../blocs/RechercheReseau.vue';
import { EN_LIGNE, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { plusieursSites, siteId } from '../../etat/site.js';
import { aller } from '../../coque/navigation.js';
import { toast } from '../../ui/message.js';
import { useTerminaux } from './acces.js';

const p = defineProps({ ctx: { type: Object, default: () => ({}) } });
const t = useTerminaux();
const f = reactive({ brand: p.ctx?.sn ? 'zkteco' : 'auto', host: '', username: 'admin', password: '', serial: p.ctx?.sn || '', name: '', location: '', site: siteId.value, via: '' });
const zk = computed(() => f.brand === 'zkteco'), pret = computed(() => !EN_LIGNE || Boolean(f.via));
const detectes = computed(() => t.l.v?.detected || []);
const adms = computed(() => ({ hotes: t.l.v?.adms?.hosts?.length ? t.l.v.adms.hosts.join(' ou ') : 'adresse IP du PC de la passerelle', port: t.l.v?.adms?.port || '–' }));
// Un ZKTeco appelle lui-même la passerelle : ni boîtier, ni serveur en ligne
watch(() => f.via, (v) => { if (v && zk.value) f.brand = 'auto'; });
watch(detectes, (l) => { if (!l.some((d) => d.sn === f.serial)) f.serial = l[0]?.sn || ''; });
const choisi = (c) => { if (c) f.brand = c.zk ? (f.via ? 'auto' : 'zkteco') : ['hikvision', 'dahua'].includes(c.brandId) ? c.brandId : 'auto'; };

async function ajouter() {
  const commun = { brand: f.brand, name: f.name.trim(), location: f.location.trim(), ...(plusieursSites.value && { site: f.site }) };
  if (zk.value && !f.serial) throw new Error("Aucun terminal ZKTeco détecté : réglez d'abord son serveur ADMS.");
  if (!zk.value && !f.host.trim()) throw new Error('Choisissez un terminal dans la liste, ou saisissez son adresse IP.');
  if (!zk.value && (!f.username.trim() || !f.password)) throw new Error("L'identifiant et le mot de passe du terminal sont requis.");
  const x = await post('/access/terminals', zk.value ? { ...commun, serial: f.serial } : { ...commun, host: f.host.trim(), username: f.username.trim(), password: f.password, ...(f.via && { via: f.via }) });
  toast(`Terminal ${x.name} ajouté · ${[x.brandLabel, x.model].filter(Boolean).join(' ')} · envoi des personnes autorisées en cours`);
  relire('/access'); aller('access');
}
</script>

<template>
  <FormFenetre large titre="Ajouter un terminal" texte="Lecteur à reconnaissance faciale, empreinte, badge ou code. La passerelle reconnaît le modèle, y envoie les personnes autorisées et récupère ses passages." :ok="zk ? 'Ajouter le terminal' : 'Connecter et ajouter'" :attente="zk ? 'Ajout…' : 'Connexion au terminal…'" :disabled="!pret" :envoyer="ajouter">
    <ChoixBoitier v-model="f.via" quoi="Le terminal" />
    <Champ v-slot="{ id }" libelle="Marque"><select :id="id" v-model="f.brand"><option value="auto">Détection automatique (Hikvision ou Dahua)</option><option value="hikvision">Hikvision (ISAPI)</option><option value="dahua">Dahua</option><option v-if="!EN_LIGNE && !f.via" value="zkteco">ZKTeco (le terminal appelle la passerelle)</option></select></Champ>
    <template v-if="!zk">
      <RechercheReseau v-model="f.host" genre="access" :boitier="f.via" :actif="pret" @choisir="choisi" />
      <Champ v-slot="{ id }" libelle="Adresse IP du terminal"><input :id="id" v-model="f.host" placeholder="Ex. 192.168.1.40" autocomplete="off" spellcheck="false"></Champ>
      <div class="champs"><Champ v-slot="{ id }" libelle="Identifiant"><input :id="id" v-model="f.username" autocomplete="off" spellcheck="false"></Champ><Champ v-slot="{ id }" libelle="Mot de passe"><input :id="id" v-model="f.password" type="password" autocomplete="new-password"></Champ></div>
      <p class="aide">Utilisez le compte administrateur du terminal. Après quelques mots de passe erronés, le terminal verrouille le compte : la passerelle ne fait qu'un essai, puis attend 5 minutes.</p>
    </template>
    <template v-else>
      <p class="aide">Sur le terminal : <b>Menu, COMM., Serveur cloud (ADMS)</b>. Adresse du serveur : <code>{{ adms.hotes }}</code>, port <code>{{ adms.port }}</code>, HTTPS et nom de domaine désactivés. Le terminal apparaît ci-dessous dans la minute.</p>
      <fieldset><legend>Terminal détecté</legend><label v-for="d in detectes" :key="d.sn" class="coche"><input v-model="f.serial" type="radio" name="serial" :value="d.sn"><span>N° {{ d.sn }}<small>{{ d.ip }}{{ d.firmware ? ` · version ${d.firmware}` : '' }}</small></span></label>
        <p v-if="!detectes.length" class="aide" role="status">Aucun terminal ZKTeco n'appelle encore la passerelle. Cette liste se met à jour toute seule.</p></fieldset>
    </template>
    <div class="champs"><Champ v-slot="{ id }" libelle="Nom (facultatif)"><input :id="id" v-model="f.name" maxlength="60" placeholder="Ex. entrée principale" autocomplete="off"></Champ><Champ v-slot="{ id }" libelle="Emplacement (facultatif)"><input :id="id" v-model="f.location" maxlength="60" placeholder="Ex. hall du bâtiment A" autocomplete="off"></Champ><ChampSite v-model="f.site" /></div>
  </FormFenetre>
</template>

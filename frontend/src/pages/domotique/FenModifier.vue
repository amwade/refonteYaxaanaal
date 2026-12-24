<!-- Modifier un équipement : nom, catégorie, lieu, seuil ; pour un relais, redémarrage échelonné, délestage et code de commande ;
     pour l'administrateur, mot de passe du module, nouvelle adresse de raccordement et retrait. -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import ChampSite from '../../blocs/ChampSite.vue';
import ChampsLieu from '../../blocs/ChampsLieu.vue';
import { cap1 } from '../../commun/outils.js';
import { del, enc, post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { relire } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { plusieursSites, siteDe } from '../../etat/site.js';
import { CATEGORIES, etatLien, exiger, surReseau } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const d = computed(() => S.tous.devices.find((x) => x.id === p.ctx.id));
const x = d.value || {};
const f = reactive({ name: x.name || '', type: x.type || 'other', building: x.building || '', room: x.room || '', site: siteDe(x), onThresholdW: x.onThresholdW == null ? '' : String(x.onThresholdW),
  restartAfterCut: Boolean(x.restartAfterCut), shed: x.shed?.priority ? String(x.shed.priority) : '', controlCode: '', retirerCode: false, password: '' });
const variateur = computed(() => d.value?.control === 'brightness'); // démarrage du module réglé autrement : le serveur refuse l'échelonnement

async function enregistrer() {
  const avant = d.value, id = enc(p.ctx.id), seuil = f.onThresholdW.trim().replace(',', '.');
  const name = exiger(f.name, "Donnez un nom à l'équipement.");
  if (seuil && !Number.isFinite(Number(seuil))) throw new Error('Seuil de marche invalide (0 à 5 000 W)');
  if (f.controlCode && !f.retirerCode && !/^\d{4,8}$/.test(f.controlCode)) throw new Error('Le code de commande a 4 à 8 chiffres.');
  // Vérifié auprès du module avant le reste : un refus laisse la fenêtre ouverte et rien n'est renvoyé tout seul
  if (f.password) { try { await post(`/devices/${id}/password`, { password: f.password }); } finally { f.password = ''; } }
  const r = await post(`/devices/${id}/settings`, { name, type: f.type, room: f.room.trim(), building: f.building.trim(), onThresholdW: seuil === '' ? null : Number(seuil),
    ...(avant.relay ? { ...(variateur.value ? {} : { restartAfterCut: f.restartAfterCut }), shed: f.shed ? { priority: Number(f.shed) } : null } : {}),
    ...((avant.relay || avant.control) && droits.administrer ? (f.retirerCode ? { controlCode: null } : f.controlCode ? { controlCode: f.controlCode } : {}) : {}), ...(plusieursSites.value ? { site: f.site } : {}) });
  toast(avant.relay && Boolean(avant.restartAfterCut) !== Boolean(r.restartAfterCut) ? `${r.name} : redémarrage échelonné ${r.restartAfterCut ? 'activé' : 'désactivé'}` : `${r.name} : fiche enregistrée`);
  await rafraichir(); relire('/power');
}
const occupe = ref(false);
async function nouvelleAdresse() {
  occupe.value = true;
  try { const r = await post(`/devices/${enc(p.ctx.id)}/link`, {}), nom = d.value?.name || x.name; rafraichir(); ouvrir('raccordement', { ...r, nom }); }
  catch (e) { toast(e.message); } finally { occupe.value = false; }
}
async function retirer() {
  occupe.value = true;
  const nom = d.value?.name || x.name;
  try {
    const r = await del(`/devices/${enc(p.ctx.id)}`);
    fermer();
    // Arrêts copiés dans un module injoignable : ils y restent, et il continuerait d'éteindre seul
    toast(r?.offsLeft ? `${nom} retiré. Module injoignable : ${r.offsLeft} arrêt${r.offsLeft > 1 ? 's restent' : ' reste'} dans le module, à retirer depuis l'application du fabricant.` : `${nom} retiré. L'historique reste sur le disque de la passerelle.`);
    await rafraichir();
  } catch (e) { toast(e.message); } finally { occupe.value = false; }
}
</script>

<template>
  <FormFenetre v-if="d" titre="Modifier l'équipement" :texte="[d.internet ? 'Par Internet' : d.host, d.boxName && `boîtier « ${d.boxName} »`, d.modelLabel].filter(Boolean).join(' · ')" :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Nom"><input :id="id" v-model="f.name" maxlength="60" autocomplete="off"></Champ>
    <Champ v-slot="{ id }" libelle="Catégorie"><select :id="id" v-model="f.type"><option v-for="[v, t] in CATEGORIES" :key="v" :value="v">{{ t }}</option></select></Champ>
    <ChampsLieu v-model:batiment="f.building" v-model:piece="f.room" />
    <ChampSite v-model="f.site" />
    <Champ v-slot="{ id }" libelle="Seuil de marche (W)" aide="En dessous, l'équipement est considéré à l'arrêt (veille) pour le temps de marche et la consommation hors horaires."><input :id="id" v-model="f.onThresholdW" inputmode="decimal" maxlength="7" placeholder="3 (par défaut)" autocomplete="off"></Champ>
    <template v-if="d.relay">
      <label v-if="!variateur" class="coche"><input v-model="f.restartAfterCut" type="checkbox"><span>Redémarrage échelonné après une coupure de courant<small>Au retour du courant, le module reste éteint ; la passerelle le rallume quelques minutes plus tard, l'un après l'autre, s'il marchait avant la coupure et pendant les horaires d'occupation. Conseillé pour les climatiseurs. Modifie le réglage de démarrage du module (rétabli si vous décochez).</small></span></label>
      <Champ v-slot="{ id }" libelle="Délestage" aide="Si le compteur principal approche la puissance souscrite, la passerelle coupe les équipements délestables, un à la fois, puis les rallume quand la puissance redescend. Réglages : Énergie, Délestage."><select :id="id" v-model="f.shed"><option value="">Non délestable</option><option value="1">Délestable, priorité 1 (coupé d'abord)</option><option value="2">Délestable, priorité 2</option><option value="3">Délestable, priorité 3 (coupé en dernier)</option></select></Champ>
    </template>
    <template v-if="droits.administrer">
      <template v-if="d.relay || d.control"><Champ v-slot="{ id }" libelle="Code de commande" aide="4 à 8 chiffres, demandés à tous (administrateur compris) pour commander cet équipement à la main. Les arrêts automatiques (planning, scénario, minuterie, arrêt quotidien) ne le demandent pas. Cinq codes faux bloquent ses commandes pendant 5 minutes."><input :id="id" v-model="f.controlCode" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" :disabled="f.retirerCode" :placeholder="d.codeLock ? 'Déjà posé : saisir pour le changer' : 'Aucun'"></Champ>
        <label v-if="d.codeLock" class="coche"><input v-model="f.retirerCode" type="checkbox">Retirer le code de commande</label></template>
      <Champ v-if="!d.internet" v-slot="{ id }" libelle="Mot de passe du module" aide="À remplir seulement si le module est protégé : il est vérifié auprès du module, un seul essai, avant d'être gardé."><input :id="id" v-model="f.password" type="password" maxlength="64" autocomplete="new-password" :placeholder="d.protected ? 'Déjà enregistré' : 'Aucun enregistré'"></Champ>
      <h3>Module</h3>
      <LigneReglage v-if="d.internet" :titre="`Raccordement par Internet · ${cap1(etatLien(d))}`" texte="Une nouvelle adresse remplace l'ancienne, qui cesse aussitôt de marcher : le module reste déconnecté jusqu'à ce qu'elle y soit écrite. À faire si l'adresse a été divulguée, ou pour mettre un autre module à la place."><BoutonConfirme ico="link" :danger="false" :occupe="occupe" question="Confirmer : l'ancienne adresse cessera de marcher" @confirme="nouvelleAdresse">Nouvelle adresse de raccordement</BoutonConfirme></LigneReglage>
      <LigneReglage v-if="surReseau(d)" titre="Page du module" texte="Réglages propres au module (Wi-Fi, mise à jour), sur le réseau local."><Bouton ico="external" :href="`http://${d.host}`" target="_blank" rel="noopener noreferrer">Ouvrir</Bouton></LigneReglage>
      <LigneReglage titre="Retirer de la plateforme" texte="L'équipement n'est plus mesuré ni commandé. Son historique reste sur le disque de la passerelle."><BoutonConfirme ico="trash" :occupe="occupe" question="Confirmer le retrait" @confirme="retirer">Retirer</BoutonConfirme></LigneReglage>
    </template>
  </FormFenetre>
</template>

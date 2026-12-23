<!-- Scénarios et automatisations (fonction automations) : scènes rapides, règles « SI … ALORS … » avec Tester et interrupteur.
     Sous les blocs de la maquette : réglage des scènes et modèles de règles. -->
<script setup>
import { computed, reactive } from 'vue';
import ScenesRapides from '../../blocs/ScenesRapides.vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Ico from '../../ui/Ico.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { plural } from '../../commun/outils.js';
import { enc, post } from '../../etat/api.js';
import { rafraichir } from '../../etat/donnees.js';
import { quand } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { avecSite } from '../../etat/site.js';
import { demander, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { modelesPour, siAlors } from './regles.js';

const l = useLecture('/scenarios', 30000), scenes = useLecture(() => avecSite('/scenes'), 30000);
const regles = computed(() => l.v?.scenarios || []);
const actives = computed(() => regles.value.filter((r) => r.enabled).length);
const compte = computed(() => { const n = actives.value, s = regles.value.length - n; return l.v ? `${n} ${plural(n, 'active')}${s ? ` · ${s} ${plural(s, 'suspendue')}` : ''}` : ''; });
const modeles = computed(() => (l.v ? modelesPour(l.v.options.sensors) : []));
const occupees = reactive(new Set());

function tester(r) {
  demander({ titre: `Tester « ${r.name} » ?`, texte: `La règle s'exécute une fois, maintenant, pour de vrai. ${siAlors(r.summary)[1]}.`, ok: 'Exécuter', attente: 'Exécution…' }, async () => {
    try { const v = await post(`/scenarios/${enc(r.id)}/run`); l.poser(v); toast(`${r.name} : ${v.result.result}`); } catch (e) { l.recharger(); throw e; } finally { rafraichir(); }
  });
}
async function basculer(r, enabled) {
  occupees.add(r.id);
  try { l.poser(await post(`/scenarios/${enc(r.id)}`, { enabled })); toast(`${r.name} : ${enabled ? 'activée' : 'suspendue'}`); } catch (e) { toast(e.message); } finally { occupees.delete(r.id); }
}
const texteScene = (s) => (!s.configured ? 'À régler : elle ne commande rien pour l\'instant.' : `${s.description}${s.last ? `. Appliquée ${quand(s.last.at)}${s.last.by ? ` par ${s.last.by}` : ''} : ${s.last.result}` : ''}`);
</script>

<template>
  <Entete titre="Scénarios &amp; automatisations" sous="Créez des règles et testez leur exécution locale."><Bouton primaire ico="plus" @click="ouvrir('regle')">Nouvelle règle</Bouton></Entete>
  <ScenesRapides />
  <SectionTitre titre="Mes automatisations"><span class="small">{{ compte }}</span></SectionTitre>
  <Etat v-if="!l.v" :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()" />
  <div v-else class="panel al-regles">
    <div v-for="r in regles" :key="r.id" class="rule-row">
      <div class="cell-flex"><span class="device-logo"><Ico n="activity" /></span><div><b><button type="button" class="nom-lien" @click="ouvrir('regle', { id: r.id })">{{ r.name }}</button></b><span class="small">SI {{ siAlors(r.summary)[0] }} · ALORS {{ siAlors(r.summary)[1] }}</span><span v-if="r.last && !r.last.ok" class="small warn">En partie en échec {{ quand(r.last.at) }} : {{ r.last.result }}</span></div></div>
      <div class="cell-flex"><Bouton @click="tester(r)">Tester</Bouton><Interrupteur :actif="r.enabled" :occupe="occupees.has(r.id)" :libelle="`Activer ${r.name}`" @basculer="(v) => basculer(r, v)" /></div>
    </div>
    <div v-if="!regles.length" class="empty">Aucune règle. Créez-en une, ou partez d'un modèle ci-dessous.</div>
  </div>
  <p class="notice">« Tester » exécute la règle pour de vrai, une fois, après confirmation : ses équipements sont commandés et ses images envoyées. Le nom d'une règle ouvre ses réglages.</p>
  <Panneau v-if="scenes.v" id="reglage-scenes" titre="Réglage des scènes" sous="Ce que chaque scène commande sur ce site.">
    <LigneReglage v-for="s in scenes.v.scenes" :key="s.id" :titre="s.name" :texte="texteScene(s)"><Bouton @click="ouvrir('scene', { id: s.id })">Régler</Bouton></LigneReglage>
  </Panneau>
  <Panneau v-if="modeles.length" class="espace-haut" titre="Partir d'un modèle" sous="La règle s'ouvre remplie ; tout reste modifiable avant de la créer."><div class="quick-links"><button v-for="[id, t] in modeles" :key="id" type="button" class="quick-link" @click="ouvrir('regle', { modele: id })"><Ico n="activity" :s="20" /><span>{{ t }}</span><Ico n="arrow" :s="14" /></button></div></Panneau>
</template>

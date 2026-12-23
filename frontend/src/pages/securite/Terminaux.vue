<!-- Terminaux : état, envoi des personnes, import, nouvelle adresse, retrait ; terminaux ZKTeco qui appellent sans être ajoutés -->
<script setup>
import { computed, reactive } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Ico from '../../ui/Ico.vue';
import Jauge from '../../ui/Jauge.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { accTermState, accWhen, hhmm, nf } from '../../commun/outils.js';
import { del, enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { compter, quiPasse, resultat } from './acces.js';

const p = defineProps({ t: { type: Object, required: true } });
const TON = { ok: 'good', bad: 'bad', off: '' };
const occupes = reactive(new Set());
const detectes = computed(() => (droits.administrer && p.t.l.v?.detected) || []);
const adresse = (x) => (x.brand === 'zkteco' ? `n° de série ${x.serial} · ${x.host || 'adresse inconnue'} (ADMS)` : x.host && `${x.host}${x.port ? `:${x.port}` : ''}`);
const fiche = (x) => [x.location, [x.brandLabel, x.model].filter(Boolean).join(' '), adresse(x), x.boxName && `boîtier ${x.boxName}`, x.firmware && `version ${x.firmware}`].filter(Boolean).join(' · ');
const probleme = (x) => (x.pausedUntil ? `Mot de passe refusé : la passerelle ne réessaiera qu'à ${hhmm(x.pausedUntil)} pour ne pas bloquer le compte. S'il a été changé dans le terminal, retirez celui-ci puis ajoutez-le de nouveau.` : x.online === false ? x.lastError || 'Terminal injoignable' : '');
const moyens = (x) => { const c = x.capabilities || {}; return [c.face && 'visage', c.finger && 'empreinte', c.card && 'badge', c.pin && 'code'].filter(Boolean).join(', ') || '–'; };
const avance = (s) => (s.onTerminal + s.pending ? (s.onTerminal / (s.onTerminal + s.pending)) * 100 : 0);
const envoi = (s) => [`${nf(s.onTerminal)} à jour`, s.pending && `${nf(s.pending)} en attente`, s.errorCount && compter(s.errorCount, 'erreur')].filter(Boolean).join(' · ');

async function agir(cle, faire) {
  occupes.add(cle);
  try { await faire(); await relire('/access'); } catch (e) { toast(e.message); } finally { occupes.delete(cle); }
}
const importer = (x) => agir(`import|${x.id}`, async () => {
  const r = await post(`/access/terminals/${enc(x.id)}/import`);
  toast(r.pending ? r.message : `Import de ${x.name} : ${compter(r.added, 'personne ajoutée', 'personnes ajoutées')}, ${compter(r.completed, 'fiche complétée', 'fiches complétées')}${r.skipped ? `, ${nf(r.skipped)} ${r.skipped > 1 ? 'ignorées' : 'ignorée'} (matricule non numérique)` : ''}`);
});
const relancer = (x) => agir(`sync|${x.id}`, async () => { await post(`/access/terminals/${enc(x.id)}/sync`); toast(`Nouvel envoi vers ${x.name}`); });
const adopter = (x) => agir(`adopt|${x.id}`, async () => { await post(`/access/terminals/${enc(x.id)}/address`); toast(`${x.name} : nouvelle adresse confirmée`); });
const retirer = (x) => agir(`del|${x.id}`, async () => { await del(`/access/terminals/${enc(x.id)}`); toast(`Terminal ${x.name} retiré. Les personnes déjà enregistrées dans le terminal y restent.`); });
</script>

<template>
  <template v-if="t.liste.length || detectes.length">
    <SectionTitre titre="Terminaux"><Bouton v-if="droits.administrer" ico="plus" @click="ouvrir('ajouter-terminal', {})">Ajouter un terminal</Bouton></SectionTitre>
    <div v-for="d in detectes" :key="d.sn" class="offline-banner" role="status"><Ico n="info" /><span><b>Terminal ZKTeco détecté · n° {{ d.sn }}.</b> Il appelle la passerelle depuis {{ d.ip }}{{ d.firmware ? ` (version ${d.firmware})` : '' }}. Ajoutez-le pour lui envoyer les personnes et recevoir ses passages.</span><span class="banniere-actions"><Bouton @click="ouvrir('ajouter-terminal', { sn: d.sn })">Ajouter ce terminal</Bouton></span></div>
    <div class="security-grid"><Panneau v-for="x in t.liste" :key="x.id" balise="div" :titre="x.name" :sous="fiche(x)"><template #tete><Pastille :ton="TON[accTermState(x)[0]]">{{ accTermState(x)[1] }}</Pastille></template>
      <p v-if="probleme(x)" class="small bad sec-note" role="status">{{ probleme(x) }}</p>
      <p v-if="x.restricted" class="small sec-note">Contenu non autorisé depuis Internet : seul l'état est visible.</p>
      <template v-else>
        <template v-if="x.newAddress"><p class="small warn sec-note" role="status">Ce terminal appelle maintenant depuis {{ x.newAddress }} (au lieu de {{ x.host }}). Si c'est bien lui (adresse changée par le réseau), confirmez ; sinon, un autre appareil se fait passer pour lui.</p><Bouton v-if="droits.administrer" :occupe="occupes.has(`adopt|${x.id}`)" @click="adopter(x)">Confirmer la nouvelle adresse</Bouton></template>
        <Jauge v-if="x.sync" libelle="Personnes envoyées" :valeur="envoi(x.sync)" :pct="avance(x.sync)" />
        <template v-if="x.sync?.errorCount"><p v-for="r in x.sync.errors" :key="r.id" class="small bad sec-note">{{ r.name }} : {{ r.error }}</p></template>
        <p class="small sec-note">Identification : {{ moyens(x) }}{{ x.brand === 'dahua' ? ' (empreintes à enregistrer sur le terminal)' : '' }}</p>
        <p class="small sec-note">{{ x.lastEvent ? `Dernier passage : ${accWhen(x.lastEvent.ts)} · ${quiPasse(x.lastEvent)} · ${resultat(x.lastEvent).texte}` : 'Aucun passage enregistré.' }}</p>
        <div class="rang sec-actions"><template v-if="droits.gerer"><Bouton v-if="x.sync?.errorCount" ico="refresh" :occupe="occupes.has(`sync|${x.id}`)" @click="relancer(x)">Réessayer l'envoi</Bouton><Bouton v-if="x.capabilities?.importUsers !== false" ico="download" :occupe="occupes.has(`import|${x.id}`)" @click="importer(x)">{{ occupes.has(`import|${x.id}`) ? 'Import en cours…' : 'Importer ses utilisateurs' }}</Bouton></template>
          <template v-if="droits.administrer"><Bouton v-if="x.webUrl" ico="external" :href="x.webUrl" target="_blank" rel="noopener noreferrer">Interface du terminal</Bouton><BoutonConfirme ico="trash" question="Confirmer le retrait ?" :occupe="occupes.has(`del|${x.id}`)" @confirme="retirer(x)">Retirer</BoutonConfirme></template></div>
      </template></Panneau></div>
  </template>
</template>

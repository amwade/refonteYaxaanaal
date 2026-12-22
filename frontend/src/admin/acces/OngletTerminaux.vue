<!-- Terminaux : cartes avec état, envoi des personnes, portes ; terminaux ZKTeco qui appellent sans être ajoutés -->
<script setup>
import { computed, reactive } from 'vue';
import Icone from '../../commun/Icone.vue';
import Relais from '../../commun/Relais.vue';
import { accResult, accTermState, accWhen, hhmm, nf } from '../../commun/outils.js';
import { rangeesPortes } from '../../commun/portes.js';
import { toast } from '../../commun/session.js';
import { enc } from '../api.js';
import { openModal } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { ACC, accDel, accLoad, accPlural, accPost, accWho } from './acces.js';

const terms = computed(() => ACC.st?.terminals || []);
const detectes = computed(() => ACC.st?.detected || []);
const occupes = reactive(new Set());
const adresse = (t) => (t.brand === 'zkteco' ? `n° de série ${t.serial} · ${t.host || 'adresse inconnue'} (ADMS)` : `${t.host}${t.port ? `:${t.port}` : ''}`);
const meta = (t) => [t.location, [t.brandLabel, t.model].filter(Boolean).join(' '), adresse(t), t.firmware && `firmware ${t.firmware}`].filter(Boolean).join(' · ');
const probleme = (t) => (t.pausedUntil ? `Mot de passe refusé : la passerelle ne réessaiera qu'à ${hhmm(t.pausedUntil)} pour ne pas bloquer le compte. S'il a été changé dans le terminal, retirez celui-ci puis ajoutez-le de nouveau.`
  : t.online === false ? t.lastError || 'Terminal injoignable' : null);
const identification = (t) => { const c = t.capabilities || {}; return [c.face && 'Visage', c.finger && 'Empreinte', c.card && 'Badge', c.pin && 'Code'].filter(Boolean).join(', ') || '–'; };
const avance = (s) => { const total = s.onTerminal + s.pending; return total ? Math.round((s.onTerminal / total) * 100) : 0; };
const portes = (t) => Array.from({ length: Math.max(1, t.doors || 1) }, (_, i) => i + 1);

async function action(cle, run) {
  occupes.add(cle);
  try { await run(); await accLoad(); }
  catch (err) { toast(err.message); }
  finally { occupes.delete(cle); }
}
const ouvrir = (t, door) => action(`open|${t.id}|${door}`, async () => {
  await accPost(`/terminals/${enc(t.id)}/open`, { door });
  toast(`Porte ouverte à distance : ${t.name}${t.doors > 1 ? ` (porte ${door})` : ''}`);
});
const importer = (t) => action(`import|${t.id}`, async () => {
  const r = await accPost(`/terminals/${enc(t.id)}/import`);
  toast(r.pending ? r.message : `Import de ${t.name} : ${accPlural(r.added, 'personne ajoutée', 'personnes ajoutées')}, ${accPlural(r.completed, 'fiche complétée', 'fiches complétées')}${r.skipped ? `, ${nf(r.skipped)} ignorée(s) (matricule non numérique)` : ''}`);
});
const relancer = (t) => action(`sync|${t.id}`, async () => { await accPost(`/terminals/${enc(t.id)}/sync`); toast(`Nouvel envoi vers ${t.name}`); });
const adopter = (t) => action(`adopt|${t.id}`, async () => { await accPost(`/terminals/${enc(t.id)}/address`); toast(`${t.name} : nouvelle adresse confirmée`); });
const retirer = (t) => action(`del|${t.id}`, async () => { await accDel(`/terminals/${enc(t.id)}`); toast(`Terminal ${t.name} retiré. Les personnes déjà enregistrées dans le terminal y restent.`); });
</script>

<template>
  <div class="acc-panel stack-lg" id="acc-p-terminals" role="tabpanel" aria-labelledby="acc-tab-terminals" :hidden="ACC.tab !== 'terminals'">
    <div class="stack" id="acc-detected">
      <div v-for="d in detectes" :key="d.sn" class="alert info"><Icone n="info" /><div class="grow"><b>Terminal ZKTeco détecté · n° {{ d.sn }}</b><p>Il appelle la passerelle depuis {{ d.ip }}{{ d.firmware ? ` (firmware ${d.firmware})` : '' }}. Ajoutez-le pour lui envoyer les personnes et recevoir ses passages.</p><div class="alert-a"><button type="button" class="btn-ghost sm" data-acc="add-zk" :data-sn="d.sn" @click="openModal('acc-term', { sn: d.sn })">Ajouter ce terminal</button></div></div></div>
    </div>
    <div class="dev-grid acc-terms" id="acc-term-grid">
      <template v-if="ACC.st">
        <article v-for="t in terms" :key="t.id" class="card acc-term">
          <div class="dev-h">
            <span class="dev-ic"><Icone n="reader" /></span>
            <div class="grow"><div class="dev-n">{{ t.name }}</div><div class="dev-m num">{{ meta(t) }}</div></div>
            <span class="state" :class="accTermState(t)[0]">{{ accTermState(t)[1] }}</span>
          </div>
          <div v-if="probleme(t)" class="dev-note bad"><Icone n="warn" /><span>{{ probleme(t) }}</span></div>
          <template v-if="t.newAddress">
            <div class="dev-note warn"><Icone n="warn" /><span>Ce terminal appelle maintenant depuis {{ t.newAddress }} (au lieu de {{ t.host }}). Si c'est bien lui (adresse changée par le DHCP), confirmez ; sinon, un autre appareil se fait passer pour lui.</span></div>
            <div class="tools"><button type="button" class="btn-warn" data-acc="adopt" :data-id="t.id" :disabled="occupes.has(`adopt|${t.id}`)" @click="adopter(t)">Confirmer la nouvelle adresse</button></div>
          </template>
          <div class="cam-info"><span>Identification : {{ identification(t) }}</span><span v-if="t.brand === 'dahua'">Empreintes : à enregistrer sur le terminal</span></div>
          <div class="acc-syncbox">
            <div class="acc-sync-h"><span><b class="num">{{ nf(t.sync.onTerminal) }}</b> {{ t.sync.onTerminal > 1 ? 'personnes à jour' : 'personne à jour' }}<template v-if="t.sync.pending"> · <span class="acc-sync on">{{ nf(t.sync.pending) }} en attente</span></template><template v-if="t.sync.errorCount"> · <span class="acc-sync bad">{{ accPlural(t.sync.errorCount, 'erreur') }}</span></template></span>
              <button v-if="t.sync.errorCount" type="button" class="btn-link" data-acc="resync" :data-id="t.id" :disabled="occupes.has(`sync|${t.id}`)" @click="relancer(t)">Réessayer maintenant</button></div>
            <div class="bar"><div :style="{ width: `${avance(t.sync)}%` }"></div></div>
            <div v-for="x in t.sync.errors" :key="x.name" class="dev-note bad"><Icone n="warn" /><span>{{ x.name }} : {{ x.error }}</span></div>
          </div>
          <p class="muted small">{{ t.lastEvent ? `Dernier passage : ${accWhen(t.lastEvent.ts)} · ${accWho(t.lastEvent) || '–'} · ${accResult(t.lastEvent)[1]}` : 'Aucun passage enregistré.' }}</p>
          <Relais title="Relais de porte" :rows="rangeesPortes(t)" />
          <div class="tools">
            <button v-for="d in portes(t)" :key="d" type="button" class="btn-ghost sm" data-acc="open" :data-id="t.id" :data-door="d" :disabled="occupes.has(`open|${t.id}|${d}`)" @click="ouvrir(t, d)"><Icone n="door" />{{ t.doors > 1 ? `Ouvrir porte ${d}` : 'Ouvrir la porte' }}</button>
            <button v-if="t.capabilities?.importUsers !== false" type="button" class="btn-ghost sm" data-acc="import" :data-id="t.id" :disabled="occupes.has(`import|${t.id}`)" @click="importer(t)"><Icone n="down" />{{ occupes.has(`import|${t.id}`) ? 'Import en cours…' : 'Importer ses utilisateurs' }}</button>
            <a v-if="t.webUrl" class="btn-ghost sm" data-need="admin" :href="t.webUrl" target="_blank" rel="noopener noreferrer"><Icone n="ext" />Interface du terminal</a>
            <span class="grow"></span>
            <BoutonConfirme class="btn-ghost sm btn-danger" data-acc="term-del" :data-id="t.id" confirm="Confirmer le retrait" :disabled="occupes.has(`del|${t.id}`)" @ok="retirer(t)">Retirer</BoutonConfirme>
          </div>
        </article>
        <button type="button" class="add-card" data-open="acc-term" @click="openModal('acc-term', {})">
          <span class="dev-ic"><Icone n="plus" /></span><b>Ajouter un terminal</b>
          <span class="t">Hikvision ou Dahua : adresse IP, identifiant et mot de passe. ZKTeco : le terminal appelle la passerelle (ADMS).</span>
        </button>
      </template>
    </div>
  </div>
</template>

<!-- Alarme et vidéo liées : caméras de chaque zone et images gardées à chaque intrusion -->
<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { toast } from '../../commun/session.js';
import { S } from '../etat.js';
import { api, del, enc, post } from '../api.js';

const donnees = ref(null), erreur = ref(''), brouillon = ref({}), envoi = ref('');
let timer = null;
const quand = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const url = (e, n) => `/api/intrusions/${enc(e.id)}/${n}`;

function lierBrouillon(d) {
  const b = {};
  for (const a of d.alarms) b[a.id] = Object.fromEntries(a.zones.map((z) => [z.id, [...z.cameras]]));
  brouillon.value = b;
}
async function charger(garder = false) {
  try { const d = await api('/intrusions'); donnees.value = d; erreur.value = ''; if (!garder) lierBrouillon(d); } catch (e) { erreur.value = e.message; }
}
onMounted(() => { charger(); timer = setInterval(() => { if (S.page === 'alarm') charger(true); }, 30000); });
onBeforeUnmount(() => clearInterval(timer));
watch(() => S.page, (p) => { if (p === 'alarm') charger(true); });

function bascule(alarme, zone, cam) {
  const l = brouillon.value[alarme][zone], i = l.indexOf(cam);
  if (i >= 0) l.splice(i, 1); else if (l.length < 4) l.push(cam); else toast('4 caméras au plus par zone');
}
async function enregistrer(a) {
  envoi.value = a.id;
  try { donnees.value = await post(`/intrusions/links/${enc(a.id)}`, { zones: brouillon.value[a.id] }); lierBrouillon(donnees.value); toast('Caméras liées enregistrées'); }
  catch (e) { toast(e.message); } finally { envoi.value = ''; }
}
async function retirer(e) {
  if (!confirm("Supprimer les images de cette intrusion ?")) return;
  try { donnees.value = await del(`/intrusions/${enc(e.id)}`); } catch (er) { toast(er.message); }
}
</script>

<template>
  <div class="card stack" id="intru-card">
    <div class="card-h"><div><h2>Alarme et vidéo liées</h2>
      <p class="muted small">Quand une zone liée déclenche l'alarme, la passerelle prend une image de chaque caméra liée au déclenchement puis 10 s plus tard, les envoie avec l'alerte aux destinataires de l'alarme et les garde 30 jours (50 événements au plus).</p></div></div>
    <p v-if="erreur" class="hint" role="alert">{{ erreur }}</p>
    <p v-else-if="!donnees" class="muted">Chargement…</p>
    <template v-else>
      <h3>Caméras liées aux zones</h3>
      <p v-if="!donnees.cameras.length" class="muted">Aucune caméra sur cette passerelle : ajoutez-en dans <em>Vidéosurveillance</em>.</p>
      <details v-for="a in donnees.alarms" v-else :key="a.id" class="stack">
        <summary>{{ a.name }}<span class="muted small"> · {{ a.zones.filter((z) => z.cameras.length).length }} zone{{ a.zones.filter((z) => z.cameras.length).length > 1 ? 's' : '' }} liée{{ a.zones.filter((z) => z.cameras.length).length > 1 ? 's' : '' }}</span></summary>
        <p v-if="!a.zones.length" class="muted">Zones non lues : centrale injoignable.</p>
        <div v-for="z in a.zones" :key="z.id" class="stack">
          <b>{{ z.name }}</b>
          <div class="chips-row">
            <label v-for="c in donnees.cameras" :key="c.id" class="check"><input type="checkbox" :checked="brouillon[a.id]?.[z.id]?.includes(c.id)" @change="bascule(a.id, z.id, c.id)"> {{ c.name }}{{ c.room ? ` (${c.room})` : '' }}</label>
          </div>
        </div>
        <div class="form-actions"><button type="button" class="btn-primary" :disabled="envoi === a.id" @click="enregistrer(a)">{{ envoi === a.id ? 'Enregistrement…' : 'Enregistrer les liens' }}</button></div>
      </details>
      <h3>Intrusions récentes</h3>
      <p v-if="!donnees.events.length" class="muted">Aucune intrusion enregistrée. Les images apparaissent ici dès qu'une zone liée déclenche l'alarme.</p>
      <div v-else class="zone-wrap">
        <table class="zones">
          <thead><tr><th>Date</th><th>Centrale et zone</th><th>Images</th><th>Envoi</th><th></th></tr></thead>
          <tbody>
            <tr v-for="e in donnees.events" :key="e.id">
              <td>{{ quand(e.ts) }}</td>
              <td>{{ e.alarmName }}{{ e.subsystemName ? ` · ${e.subsystemName}` : '' }}<br><span class="muted small">{{ e.zones.map((z) => z.name).join(', ') }}</span></td>
              <td>
                <span v-for="s in e.shots" :key="s.n" class="intru-shot">
                  <a v-if="s.ok" :href="url(e, s.n)" target="_blank" rel="noopener"><img :src="url(e, s.n)" :alt="`${s.camName}${s.at ? `, ${s.at} s plus tard` : ', au déclenchement'}`" loading="lazy" width="96" height="54"></a>
                  <span v-else class="muted small">{{ s.camName }} : {{ s.error || 'indisponible' }}</span>
                </span>
              </td>
              <td>{{ e.sent ? 'Envoyées' : 'Non envoyées' }}</td>
              <td class="num"><button type="button" class="btn-ghost" @click="retirer(e)">Supprimer</button></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>

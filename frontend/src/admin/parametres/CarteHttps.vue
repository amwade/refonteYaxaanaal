<script setup>
import { computed } from 'vue';
import { toast } from '../../commun/session.js';
import { HTTPS, regler } from './https.js';

const v = computed(() => HTTPS.v);
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const sous = computed(() => {
  const x = v.value;
  if (HTTPS.erreurChargement) return HTTPS.erreurChargement;
  if (!x) return 'Chargement…';
  return !x.enabled ? `HTTPS désactivé${x.error ? ` : ${x.error}` : ''}. La passerelle ne répond qu'en HTTP : à réserver au réseau local.`
    : !x.listening ? `HTTPS indisponible : ${x.error || 'port occupé'}.`
    : x.mode === 'custom' ? `HTTPS en service sur le port ${x.port}, avec le certificat fourni.`
    : `HTTPS en service sur le port ${x.port}. Chaque téléphone ou PC doit installer une fois le certificat de l'autorité locale de la passerelle, sinon le navigateur affiche une alerte de sécurité.`;
});
const faits = computed(() => {
  const x = v.value;
  return !x?.enabled ? [] : [['Certificat valable jusqu\'au', jour(x.validTo)],
    ...(x.ca ? [['Autorité locale', x.ca.name], ['Empreinte (SHA-256)', `${x.ca.fingerprint.split(':').slice(0, 8).join(':')}…`]] : []),
    ['Ce poste', x.secure ? 'connecté en HTTPS' : 'connecté en HTTP']];
});
async function copier(a) {
  try { await navigator.clipboard.writeText(a); toast('Adresse copiée'); } catch { toast(a); }
}
</script>

<template>
  <div class="card narrow stack" id="https-card" data-need="admin">
    <div><h2>Accès à distance et HTTPS</h2><p class="muted small" id="https-sub">{{ sous }}</p></div>
    <dl class="kv" id="https-kv"><template v-for="[k, x] in faits" :key="k"><dt>{{ k }}</dt><dd>{{ x }}</dd></template></dl>
    <ul class="https-addr" id="https-addr"><li v-for="a in v?.addresses || []" :key="a"><code>{{ a }}</code><button type="button" class="btn-link" :data-copy-text="a" @click="copier(a)">Copier</button></li></ul>
    <div class="tools"><a class="btn-ghost sm" href="/certificat" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/></svg>Installer le certificat sur un téléphone ou un PC</a></div>
    <div class="https-opts">
      <label class="check"><input type="checkbox" id="https-force" :checked="Boolean(v?.force)" :disabled="HTTPS.occupe.force || (v ? !v.listening : false)" @change="regler('force', $event.target)"><span><b>HTTPS obligatoire sur le réseau local</b><small>Les postes qui ouvrent une adresse en http:// sont renvoyés vers https://. Le PC de la passerelle et les terminaux ZKTeco gardent HTTP. À cocher une fois le certificat installé sur les postes.</small></span></label>
      <label class="check"><input type="checkbox" id="https-front" :checked="Boolean(v?.frontLogin)" :disabled="HTTPS.occupe.frontLogin" @change="regler('frontLogin', $event.target)"><span><b>Connexion exigée pour la supervision, même sur le réseau local</b><small>Depuis l'extérieur du réseau local, la supervision et la vidéo exigent toujours une connexion, et HTTPS.</small></span></label>
    </div>
    <p class="form-err" id="https-err" :hidden="!HTTPS.erreur">{{ HTTPS.erreur }}</p>
    <p class="hint">Accès depuis l'extérieur : sur votre box, redirigez un port vers le port HTTPS de la passerelle indiqué ci-dessus, ou passez par un VPN. N'ouvrez jamais le port HTTP de la passerelle sur Internet.</p>
  </div>
</template>

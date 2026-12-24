<script setup>
import { computed, onMounted, ref, shallowRef } from 'vue';
import Cadre from '../seules/Cadre.vue';
import Retour from '../seules/Retour.vue';

const info = shallowRef(undefined); // undefined : en cours ; null : passerelle injoignable
const https = ref(false), hote = ref('');
const actif = computed(() => Boolean(info.value?.enabled));
const coupe = computed(() => Boolean(info.value) && !info.value.enabled);
const fourni = computed(() => actif.value && info.value.mode === 'custom');
const autorite = computed(() => (actif.value && !fourni.value ? info.value.ca : null));
const sousTitre = computed(() => (info.value === undefined ? 'Chargement…' : info.value === null ? 'Passerelle injoignable.'
  : https.value ? 'Vous êtes connecté en HTTPS.' : 'Vous êtes connecté en HTTP : les échanges ne sont pas chiffrés.'));
const jusquAu = computed(() => (autorite.value ? new Date(autorite.value.validTo).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '–'));
const ouvrir = computed(() => (actif.value ? {
  href: `https://${hote.value.includes(':') ? `[${hote.value}]` : hote.value}:${info.value.port}/`,
  texte: https.value ? 'Ouvrir Yaxaanaal' : `Ouvrir Yaxaanaal en HTTPS (port ${info.value.port})`
} : null));

onMounted(async () => {
  https.value = location.protocol === 'https:'; hote.value = location.hostname;
  try { info.value = await (await fetch('/certificat/info.json', { cache: 'no-store' })).json(); } catch { info.value = null; }
});
</script>

<template>
  <Cadre sous-titre="Certificat de la passerelle" large>
    <template #droite><Retour /></template>
    <div class="panel seule-form">
      <div class="seule-titre">
        <h1>Connexion sécurisée (HTTPS)</h1>
        <p id="cert-sub">{{ sousTitre }}</p>
      </div>
      <div id="cert-ok" class="seule-form" :hidden="!autorite">
      <p>La passerelle chiffre ses échanges avec son propre certificat. Pour que ce téléphone ou ce PC lui fasse confiance (sans alerte de sécurité, et pour installer Yaxaanaal comme une application), installez <b>une seule fois</b> le certificat de son autorité locale.</p>
      <dl class="seule-kv">
        <dt>Autorité</dt><dd id="cert-name">{{ autorite?.name || '–' }}</dd>
        <dt>Valable jusqu'au</dt><dd id="cert-until">{{ jusquAu }}</dd>
        <dt>Empreinte SHA-256</dt><dd class="seule-empreinte" id="cert-fp">{{ autorite?.fingerprint || '–' }}</dd>
      </dl>
      <p class="aide">N'installez ce certificat que sur les téléphones et ordinateurs de votre site, et vérifiez que son empreinte est la même que dans l'espace client (Administration, Passerelles et intégrations).</p>
      <a class="btn primary" href="/certificat/yaxaanaal-autorite.crt" download>Télécharger le certificat</a>

      <details><summary>Android</summary>
        <ol>
          <li>Téléchargez le certificat avec le bouton ci-dessus.</li>
          <li>Ouvrez <b>Paramètres</b>, puis cherchez « certificat » (souvent <i>Sécurité → Plus de paramètres de sécurité → Chiffrement et identifiants → Installer un certificat</i>).</li>
          <li>Choisissez <b>Certificat CA</b>, confirmez <b>Installer quand même</b>, puis sélectionnez le fichier <code>yaxaanaal-autorite.crt</code>.</li>
          <li>Rouvrez Yaxaanaal avec l'adresse en <code>https://</code> ci-dessous.</li>
        </ol>
      </details>
      <details><summary>iPhone et iPad</summary>
        <ol>
          <li>Ouvrez cette page dans <b>Safari</b> et touchez <b>Télécharger le certificat</b>, puis <b>Autoriser</b>.</li>
          <li>Ouvrez <b>Réglages → Profil téléchargé → Installer</b> (le code du téléphone est demandé).</li>
          <li>Puis <b>Réglages → Général → Informations → Réglages des certificats</b> : activez « Yaxaanaal - autorité locale ».</li>
        </ol>
      </details>
      <details><summary>Windows</summary>
        <ol>
          <li>Ouvrez le fichier téléchargé, puis <b>Installer le certificat</b> → <b>Utilisateur actuel</b>.</li>
          <li>Choisissez <b>Placer tous les certificats dans le magasin suivant</b> → <b>Autorités de certification racines de confiance</b>, puis <b>Terminer</b> et confirmez.</li>
          <li>Fermez puis rouvrez le navigateur. Firefox a sa propre liste : <i>Paramètres → Vie privée et sécurité → Certificats → Afficher les certificats → Autorités → Importer</i>.</li>
        </ol>
      </details>
      <details><summary>Mac</summary>
        <ol>
          <li>Ouvrez le fichier téléchargé : il s'ajoute au trousseau <b>session</b>.</li>
          <li>Dans <b>Trousseaux d'accès</b>, ouvrez « Yaxaanaal - autorité locale », section <b>Se fier</b> : <b>Toujours approuver</b>.</li>
        </ol>
      </details>
    </div>
    <p id="cert-custom" :hidden="!fourni">La passerelle utilise un certificat fourni par votre installateur : rien à installer sur ce poste.</p>
    <p id="cert-off" :hidden="!coupe">HTTPS n'est pas en service sur cette passerelle.</p>
    <a class="btn" id="cert-open" :href="ouvrir?.href" :hidden="!ouvrir">{{ ouvrir?.texte || 'Ouvrir Yaxaanaal en HTTPS' }}</a>
    <p class="aide" id="cert-app" :hidden="!ouvrir">Pour l'avoir comme une application : sur Android (Chrome), menu <b>⋮ → Installer l'application</b> ; sur iPhone (Safari), <b>Partager → Sur l'écran d'accueil</b>.</p>
    </div>
  </Cadre>
</template>

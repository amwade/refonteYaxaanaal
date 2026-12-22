<!-- Code et adresse de raccordement d'un module par Internet : affichés une seule fois -->
<script setup>
import { ref } from 'vue';
import { copyText } from '../api.js';
import { closeModal, fenetre, useFenetre } from '../ui.js';

const lien = ref({}), details = ref(null);
const copieAdresse = ref("Copier l'adresse"), copieCode = ref('Copier le code');
useFenetre('link', (r) => { lien.value = r || {}; copieAdresse.value = "Copier l'adresse"; copieCode.value = 'Copier le code'; details.value.open = false; });
</script>

<template>
  <form class="modal" id="m-link" :hidden="fenetre.nom !== 'link'" @submit.prevent>
    <h3>Code de raccordement</h3>
    <p class="muted small" id="m-link-sub">{{ lien.name }}</p>
    <p class="link-local small" id="m-link-local" :hidden="!lien.linkLocal"><b>Adresse du réseau local.</b> Le module ne joindra la passerelle que sur ce réseau : il perdra la liaison dès que l'un des deux en changera. Pour un module raccordé par Internet, ouvrez le back-office par l'adresse publique de la plateforme, puis créez une nouvelle adresse de raccordement (<b>Modifier</b>).</p>
    <textarea id="m-link-code" readonly rows="4" class="mono" aria-label="Code de raccordement" :value="lien.linkCode || ''"></textarea>
    <ol class="ntf-steps small muted">
      <li>Sur un PC portable branché au réseau du site, lancez l'outil de raccordement (<code>node backend/tools/raccordement.js</code>), puis collez ce code dans la fenêtre <b>Raccorder</b> du module.</li>
      <li>L'outil vérifie la passerelle, écrit l'adresse dans le module et le redémarre : l'équipement passe en ligne dans la minute.</li>
    </ol>
    <details class="scan-more" ref="details">
      <summary>Réglage à la main dans le module</summary>
      <div class="stack">
        <p class="small muted" id="m-link-how">{{ lien.linkCa
          ? "Dans l'interface web du module : déposez l'autorité de la passerelle (fichier ci-dessous), puis, au réglage du WebSocket sortant, activez-le, écrivez cette adresse et choisissez la vérification par l'autorité déposée (user_ca.pem)."
          : "Dans l'interface web du module, au réglage du WebSocket sortant : activez-le, écrivez cette adresse et choisissez la vérification par les autorités intégrées au module (ca.pem)." }}</p>
        <textarea id="m-link-url" readonly rows="3" class="mono" aria-label="Adresse de raccordement" :value="lien.linkUrl || ''"></textarea>
        <div class="modal-a"><button type="button" class="btn-ghost sm" id="m-link-copy" @click="copyText(lien.linkUrl || '', 'Adresse copiée').then((t) => (copieAdresse = t))">{{ copieAdresse }}</button><a class="btn-ghost sm" id="m-link-ca" href="/certificat/yaxaanaal-autorite.crt" download :hidden="!lien.linkCa">Télécharger l'autorité</a></div>
      </div>
    </details>
    <p class="hint">Affiché une seule fois. Il permet à un module de prendre la place de cet équipement : transmettez-le par un canal sûr. En cas de perte, créez-en un nouveau avec «&nbsp;Modifier&nbsp;».</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" id="m-link-code-copy" @click="copyText(lien.linkCode || '', 'Code copié').then((t) => (copieCode = t))">{{ copieCode }}</button><button type="button" class="btn-primary" data-close @click="closeModal">Terminé</button></div>
  </form>
</template>

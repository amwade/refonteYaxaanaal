<!-- Seuils de tension et délais du redémarrage échelonné : réglages de la passerelle, valables pour tous ses sites -->
<script setup>
import { reactive, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Panneau from '../../ui/Panneau.vue';
import { post } from '../../etat/api.js';
import { majCfg } from '../../etat/donnees.js';
import { relire } from '../../etat/lecture.js';
import { plusieursSites } from '../../etat/site.js';
import { useEnvoi } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ limites: { type: Object, required: true } });
const envoi = useEnvoi(), f = reactive({ lowV: '', highV: '', delai: '', pas: '' });
const chaine = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
// Champs remplis avec les réglages en service, et de nouveau seulement s'ils changent : une saisie en cours n'est jamais effacée par un relevé
watch(() => JSON.stringify(p.limites), () => { const l = p.limites; Object.assign(f, { lowV: String(l.lowV), highV: String(l.highV), delai: chaine(l.restartDelaySec / 60), pas: String(l.restartStepSec) }); }, { immediate: true });
const nombre = (x, quoi) => { const v = Number(String(x).trim().replace(',', '.')); if (!String(x).trim() || !Number.isFinite(v)) throw new Error(`${quoi} : saisissez un nombre`); return v; };
const enregistrer = () => envoi.envoyer(async () => {
  const power = { lowV: nombre(f.lowV, 'Sous-tension'), highV: nombre(f.highV, 'Surtension'), restartDelaySec: Math.round(nombre(f.delai, 'Premier redémarrage') * 60), restartStepSec: nombre(f.pas, 'Intervalle') };
  majCfg(await post('/settings', { power }));
  await relire('/power');
  toast('Seuils du courant enregistrés');
});
</script>

<template>
  <Panneau titre="Seuils et délais" :sous="`Tension nominale 230 V (± 10 % : 207 à 253 V).${plusieursSites ? ' Valables pour tous les sites de la passerelle.' : ''}`">
    <form novalidate @submit.prevent="enregistrer">
      <div class="champs">
        <Champ v-slot="{ id }" libelle="Sous-tension en dessous de (V)"><input :id="id" v-model="f.lowV" inputmode="numeric" autocomplete="off"></Champ>
        <Champ v-slot="{ id }" libelle="Surtension au-dessus de (V)"><input :id="id" v-model="f.highV" inputmode="numeric" autocomplete="off"></Champ>
        <Champ v-slot="{ id }" libelle="Premier redémarrage après (min)"><input :id="id" v-model="f.delai" inputmode="decimal" autocomplete="off"></Champ>
        <Champ v-slot="{ id }" libelle="Puis un équipement toutes les (s)"><input :id="id" v-model="f.pas" inputmode="numeric" autocomplete="off"></Champ>
      </div>
      <p class="aide">Une tension anormale est signalée après 3 relevés de suite.</p>
      <p v-if="envoi.erreur" class="error form-erreur" role="alert">{{ envoi.erreur }}</p>
      <Bouton type="submit" primaire :occupe="envoi.occupe">{{ envoi.occupe ? 'Enregistrement…' : 'Enregistrer' }}</Bouton>
    </form>
  </Panneau>
</template>

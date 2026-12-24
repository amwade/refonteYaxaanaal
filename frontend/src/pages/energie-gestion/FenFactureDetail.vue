<!-- Comparaison d'une facture : chaque grandeur face au compteur principal, constats de la passerelle, retrait -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import Pastille from '../../ui/Pastille.vue';
import Tableau from '../../ui/Tableau.vue';
import { nf } from '../../commun/outils.js';
import { del, enc } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { fermer, useEnvoi } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { VERDICT, periode } from './factures.js';
import { signe } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const l = useLecture(`/meters/${enc(p.ctx.id)}/invoices`), envoi = useEnvoi();
const f = computed(() => l.v?.find((x) => x.id === p.ctx.facture) || null);
const q = (n, u) => (n == null ? '–' : `${nf(n, u === 'kW' ? 1 : 0)} ${u}`);
const retirer = () => envoi.envoyer(async () => { l.poser(await del(`/meters/${enc(p.ctx.id)}/invoices/${enc(p.ctx.facture)}`)); toast('Facture retirée'); fermer(); });
</script>

<template>
  <Fenetre v-if="!f" titre="Facture Senelec"><Etat nu :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()">Cette facture a été retirée.</Etat><template #actions><Bouton @click="fermer">Fermer</Bouton></template></Fenetre>
  <Fenetre v-else large titre="Facture Senelec" :texte="periode(f)">
    <p><Pastille :ton="VERDICT[f.cmp.verdict]?.[1]">{{ VERDICT[f.cmp.verdict]?.[0] }}</Pastille></p>
    <Tableau v-if="f.cmp.lines.length" nu :cols="['Grandeur', 'Facture', 'Compteur principal', 'Écart', 'Jugement']" :lignes="f.cmp.lines.map((x) => [x.label, q(x.billed, x.unit), q(x.measured, x.unit), x.diffPct == null ? '–' : `${signe(x.diffPct)} %`, x.level === 'ok' ? 'Cohérent' : x.level ? 'À vérifier' : '–'])" />
    <ul class="conseils"><li v-for="(n, i) in f.cmp.notes" :key="i">{{ n }}</li></ul>
    <p class="aide">Mesures du compteur principal sur {{ nf(f.cmp.coverage) }} % de la période.</p>
    <p v-if="envoi.erreur" class="error form-erreur" role="alert">{{ envoi.erreur }}</p>
    <template #actions><BoutonConfirme v-if="droits.gerer" ico="trash" question="Confirmer le retrait" :occupe="envoi.occupe" @confirme="retirer">Retirer cette facture</BoutonConfirme><Bouton autofocus @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>

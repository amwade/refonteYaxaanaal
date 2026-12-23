<!-- Ajouter un client (sans « id ») ou gérer son compte -->
<script setup>
import { reactive } from 'vue';
import { agir, aller, clientDe, etat, fermer } from '../etat.js';
import { decaler, montant } from '../format.js';
import Cadre from '../briques/Cadre.vue';
import Champ from '../briques/Champ.vue';
import Choix from '../briques/Choix.vue';

const p = defineProps({ id: { type: String, default: '' } });
const plans = etat.donnees.plans, pretes = plans.filter((f) => f.ready), c = p.id ? clientDe(p.id) : null;
const v = reactive(c ? { name: c.name, email: c.email, plan: c.plan, status: c.status, renew: c.renew } : { name: '', email: '', plan: pretes[0]?.id || '', status: 'Essai', renew: decaler(etat.donnees.today, 14) });
const formules = plans.map((f) => [f.id, f.ready ? `${f.name} · ${montant(f.price)}/mois` : `${f.name} · À définir`, !f.ready]);
const envoyer = () => agir('POST', p.id ? `/clients/${p.id}` : '/clients', { ...v });
function versOffres() { fermer(); aller(2); }
</script>

<template>
  <Cadre v-if="!pretes.length" titre="Ajouter un client">
    <p>Aucune formule n’est configurée. Fixez d’abord le prix et les quotas d’une formule : un client est toujours rattaché à l’une d’elles.</p>
    <button type="button" class="btn" @click="versOffres">Offres et quotas</button>
  </Cadre>
  <Cadre v-else :titre="p.id ? 'Gérer le compte' : 'Ajouter un client'" :envoyer="envoyer">
    <Champ v-model="v.name" libelle="Nom du client" nom="name" />
    <Champ v-model="v.email" libelle="E-mail de contact" nom="email" type="email" />
    <Choix v-model="v.plan" libelle="Formule" nom="plan" :options="formules" />
    <Choix v-model="v.status" libelle="Abonnement" nom="status" :options="['Actif', 'Essai', 'Suspendu'].map((x) => [x, x])" />
    <Champ v-model="v.renew" libelle="Prochaine échéance" nom="renew" type="date" />
    <p>Suspendre un abonnement n’arrête aucun équipement chez le client. Les factures déjà créées ne changent pas.</p>
  </Cadre>
</template>

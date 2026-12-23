<!-- Fiche d'un client, et ses passerelles raccordées -->
<script setup>
import { computed } from 'vue';
import { api } from '../api.js';
import { agir, charger, clientDe, etat, formuleDe, ouvrir } from '../etat.js';
import { dateFr, heure, montant, somme } from '../format.js';
import Cadre from '../briques/Cadre.vue';
import Ligne from '../briques/Ligne.vue';
import Pastille from '../briques/Pastille.vue';

const p = defineProps({ id: { type: String, required: true } });
const c = computed(() => clientDe(p.id)), formule = computed(() => formuleDe(c.value.plan));
const du = computed(() => somme(etat.donnees.invoices.filter((f) => f.client === p.id && !f.paid), (f) => f.amount));
const details = (g) => (g.lastSeen ? `Version ${g.version || 'inconnue'}, ${g.devicesOnline} équipements en ligne sur ${g.devices}, relevé du ${heure(g.lastSeen)}` : 'Aucun relevé reçu : saisissez la clé dans l’espace client de la passerelle.');

function raccorder() {
  const pris = c.value.gateways.map((g) => g.name.toLowerCase());
  let n = 1;
  while (pris.includes(`passerelle ${n}`)) n += 1;
  ouvrir('demande', { props: { titre: 'Raccorder une passerelle', bouton: 'Créer la clé', texte: 'La passerelle du client enverra toutes les 5 minutes sa version et trois nombres : sites, équipements, équipements en ligne. Rien d’autre ne quitte le site.',
    champs: [{ nom: 'name', libelle: 'Nom de la passerelle', valeur: `Passerelle ${n}`, max: 60 }],
    envoyer: async (v) => {
      const { key, gateway } = await api('POST', `/clients/${p.id}/passerelles`, v);
      await charger();
      ouvrir('secret', { props: { titre: `Clé d’usage · ${gateway.name}`, texte: 'Copiez cette clé maintenant : elle ne sera plus affichée. L’administrateur de la passerelle la saisit avec l’adresse de cette console.', valeur: key, retour: p.id } });
    } } });
}
const retirer = (g) => ouvrir('demande', { props: { titre: 'Retirer une passerelle', bouton: 'Retirer', texte: `« ${g.name} » ne sera plus comptée pour ${c.value.name} et sa clé sera refusée. Les équipements du site continuent de fonctionner.`, envoyer: () => agir('DELETE', `/clients/${p.id}/passerelles/${g.id}`) } });
</script>

<template>
  <Cadre :titre="c.name">
    <Ligne nom="Contact">{{ c.email || 'Non renseigné' }}</Ligne>
    <Ligne nom="Formule">{{ formule.name }}</Ligne>
    <Ligne nom="Abonnement"><Pastille :etat="c.status" /></Ligne>
    <Ligne nom="Prochaine échéance">{{ dateFr(c.renew) }}</Ligne>
    <Ligne nom="Sites">{{ c.sites }} / {{ formule.sites }}</Ligne>
    <Ligne nom="Appareils">{{ c.devices }} / {{ formule.devices }}</Ligne>
    <Ligne nom="Solde dû">{{ montant(du) }}</Ligne>
    <Ligne nom="Passerelles"><button type="button" class="link" @click="raccorder">Raccorder une passerelle</button></Ligne>
    <div v-for="g in c.gateways" :key="g.id" class="passerelle">
      <div class="line"><span>{{ g.name }} <Pastille :etat="g.state" /></span><button type="button" class="link" :aria-label="`Retirer ${g.name}`" @click="retirer(g)">Retirer</button></div>
      <p>{{ details(g) }}</p>
    </div>
    <div class="modal-actions"><button type="button" class="btn" @click="ouvrir('compte', { id })">Gérer le compte</button><button type="button" class="btn" @click="ouvrir('nouvelle-facture', { id })">Facturer</button></div>
  </Cadre>
</template>

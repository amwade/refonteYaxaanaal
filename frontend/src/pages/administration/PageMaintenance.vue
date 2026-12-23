<!-- Maintenance (cas « maintenance » de la maquette) : inventaire, disponibilité, diagnostic à la demande -->
<script setup>
import { computed, ref } from 'vue';
import TableEquipements from '../../blocs/TableEquipements.vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Kpi from '../../ui/Kpi.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { aller } from '../../coque/navigation.js';
import { nf } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { equipements } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { siteId, sites } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { bilan, dateHeure } from './maintenance.js';

const enLigne = computed(() => equipements.value.filter((d) => d.online).length), absents = computed(() => equipements.value.length - enLigne.value);
const dernier = useLecture('/diagnostic'), occupe = ref(false);
const nomSite = computed(() => (sites.value.length > 1 && sites.value.find((s) => s.id === dernier.v?.site)?.name) || '');
async function lancer() {
  occupe.value = true;
  try { const r = await post('/diagnostic', { site: siteId.value }); dernier.poser(r); ouvrir('diagnostic', r); } catch (e) { toast(e.message); } finally { occupe.value = false; }
}
</script>

<template>
  <Entete titre="Maintenance" sous="Inventaire et disponibilité des équipements."><Bouton ico="refresh" primaire :occupe="occupe" @click="lancer">{{ occupe ? 'Diagnostic en cours…' : 'Lancer un diagnostic' }}</Bouton></Entete>
  <div class="kpis"><Kpi ico="devices" libelle="Équipements" :valeur="nf(equipements.length)" detail="Inventaire du site" /><Kpi ico="wifi" libelle="En ligne" :valeur="nf(enLigne)" detail="Répondent à la passerelle" /><Kpi ico="warning" libelle="Hors ligne" :valeur="nf(absents)" :detail="absents ? 'À vérifier' : 'Aucun à vérifier'" /></div>
  <TableEquipements v-if="equipements.length" :liste="equipements" action="fiche" /><Etat v-else>Aucun équipement sur ce site.</Etat>
  <SectionTitre titre="Interventions" />
  <Bouton ico="settings" @click="aller('interventions')">Planifier une intervention</Bouton>
  <Panneau id="dernier-diagnostic" titre="Dernier diagnostic" class="adm-suite">
    <Etat v-if="!dernier.v" nu :charge="dernier.charge" :erreur="dernier.erreur" @essayer="dernier.recharger()" />
    <LigneReglage v-else-if="dernier.v.at" :titre="`${dateHeure(dernier.v.at)}${nomSite ? ` · ${nomSite}` : ''}`" :texte="bilan(dernier.v.counts)"><Bouton @click="ouvrir('diagnostic', dernier.v)">Voir le résultat</Bouton></LigneReglage>
    <p v-else class="small">Aucun diagnostic lancé. Il interroge les appareils du site sans rien modifier : réponse, signal, pile, sauvegarde, certificat.</p>
  </Panneau>
</template>

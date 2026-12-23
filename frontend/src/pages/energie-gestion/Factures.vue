<!-- Rapprochement Senelec (rapprochement) : la facture face au compteur principal, sur les mêmes dates. Le compteur de la Senelec fait foi. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Kpi from '../../ui/Kpi.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { nf } from '../../commun/outils.js';
import { del, enc, post } from '../../etat/api.js';
import { compteur } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { monnaie } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import ChampNombre from './ChampNombre.vue';
import { CHAMPS, VERDICT, ligneEnergie, periode } from './factures.js';
import { cleJour, nomMois, signe } from './textes.js';

const l = useLecture(() => (compteur.value ? `/meters/${enc(compteur.value.id)}/invoices` : ''));
const factures = computed(() => l.v || []), f = computed(() => factures.value[0] || null);
// Dernier mois complet : celui que le champ de la page renseigne
const n = new Date(), debut = new Date(n.getFullYear(), n.getMonth() - 1, 1), from = cleJour(debut), to = cleJour(new Date(n.getFullYear(), n.getMonth(), 0)), mois = nomMois(from.slice(0, 7));
const duMois = computed(() => factures.value.find((x) => x.from === from && x.to === to) || null);
const energie = computed(() => (f.value ? ligneEnergie(f.value) : null));
const sous = computed(() => (f.value ? `Dernière facture saisie · ${periode(f.value)}` : `Dernier mois complet · ${mois}`));
const raison = computed(() => (!compteur.value ? 'Aucun compteur principal' : !f.value ? 'Aucune facture saisie' : 'Comparaison impossible'));

// Le volume seul : les autres chiffres déjà saisis pour ce mois sont gardés. La nouvelle facture est enregistrée avant le retrait de l'ancienne.
async function noter(kwh) {
  const id = enc(compteur.value.id), avant = duMois.value, corps = { from, to, kwh };
  if (avant) for (const [k] of CHAMPS) if (k !== 'kwh' && avant[k] != null) corps[k] = avant[k];
  l.poser(await post(`/meters/${id}/invoices`, corps));
  if (avant) l.poser(await del(`/meters/${id}/invoices/${enc(avant.id)}`));
  toast(`Facture de ${mois} enregistrée`);
}
</script>

<template>
  <Entete titre="Rapprochement Senelec" :sous="sous" />
  <div class="kpis"><Kpi ico="zap" libelle="Compteur" :valeur="energie ? `${nf(energie.measured)} kWh` : '–'" :detail="energie ? 'Période facturée' : raison" /><Kpi ico="activity" libelle="Facture" :valeur="f?.kwh != null ? `${nf(f.kwh)} kWh` : '–'" :detail="f?.kwh != null ? 'Saisie du site' : f ? 'Énergie non saisie' : 'Aucune facture saisie'" />
    <Kpi ico="warning" libelle="Écart" :valeur="energie ? `${signe(energie.measured - energie.billed, 0)} kWh` : '–'" :detail="energie?.diffPct != null ? `Compteur face à la facture : ${signe(energie.diffPct)} %` : raison" /></div>
  <Panneau v-if="!compteur" titre="Vérifier la consommation"><div class="empty"><p class="no-margin">Ce site n'a pas de compteur principal : une facture n'a rien à quoi se comparer.</p><Bouton v-if="droits.administrer" class="etat-essai" ico="plus" primaire @click="ouvrir('compteur')">Ajouter le compteur</Bouton></div></Panneau>
  <template v-else>
    <Panneau titre="Vérifier la consommation"><LigneReglage titre="Consommation facturée" :texte="`Facture de ${mois} : saisissez le volume puis validez avec Entrée.`"><ChampNombre libelle="Consommation facturée" unite="kWh" requis :valeur="duMois?.kwh ?? null" :min="0" :max="10000000" :disabled="!droits.gerer || !l.v" :envoyer="noter" /></LigneReglage></Panneau>
    <SectionTitre titre="Factures saisies"><Bouton v-if="droits.gerer" ico="plus" primaire @click="ouvrir('facture', { id: compteur.id })">Saisir une facture</Bouton></SectionTitre>
    <Etat v-if="!l.v" :charge="l.charge" :erreur="l.erreur" attente="Lecture des factures…" @essayer="l.recharger()" />
    <Tableau v-else :cols="['Période', 'Énergie facturée', `Montant (${monnaie})`, 'Écart d\'énergie', 'Résultat', { t: 'Détail', cache: true }]" :nombre="factures.length" vide="Aucune facture saisie pour ce compteur.">
      <tr v-for="x in factures" :key="x.id"><td>{{ periode(x) }}</td><td>{{ x.kwh == null ? '–' : `${nf(x.kwh)} kWh` }}</td><td>{{ nf(x.total) }}</td><td>{{ ligneEnergie(x)?.diffPct == null ? '–' : `${signe(ligneEnergie(x).diffPct)} %` }}</td><td><Pastille :ton="VERDICT[x.cmp.verdict]?.[1]">{{ VERDICT[x.cmp.verdict]?.[0] }}</Pastille></td>
        <td class="droite"><Bouton @click="ouvrir('facture-detail', { id: compteur.id, facture: x.id })">Détail</Bouton></td></tr>
    </Tableau>
    <p class="notice">Quelques pour cent d'écart sont normaux : la Senelec relève son compteur à une autre date. Les factures restent sur cette passerelle, 36 par compteur.</p>
  </template>
</template>

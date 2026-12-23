<!-- Groupe électrogène (energy-generator) : contact de l'inverseur, marches, entretien, carburant estimé. Aucune commande du groupe.
     Sans session ouverte sur le back-office, la passerelle ne donne que l'état. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Jauge from '../../ui/Jauge.vue';
import Kpi from '../../ui/Kpi.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { nf } from '../../commun/outils.js';
import { aller, visible } from '../../coque/navigation.js';
import { SUPERVISION, post } from '../../etat/api.js';
import { quand } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { nomSite, plusieursSites, siteId } from '../../etat/site.js';
import { ouvrir, useEnvoi } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { ETATS, cause, duree } from './groupe.js';
import { jourAn, jourHeure } from './textes.js';

const l = useLecture('/generator', 15000), envoi = useEnvoi();
const g = computed(() => l.v), s = computed(() => g.value?.settings || null), complet = computed(() => Boolean(s.value));
const m = computed(() => g.value?.maintenance || null), c = computed(() => g.value?.fuel || null);
const h = (n) => `${nf(n, n % 1 ? 1 : 0)} h`; // heures de marche
const plein = computed(() => (c.value?.tankL ? Math.min(100, (c.value.leftL / c.value.tankL) * 100) : null));
const etat = computed(() => ETATS[g.value?.state] || ETATS.off);
const detail = computed(() => { const x = g.value; return !x?.configured ? 'Contact inverseur non suivi' : x.state === 'unknown' ? 'Contact inverseur sans lecture' : x.state === 'run' && x.since ? `Contact inverseur, depuis ${quand(x.since)}` : 'Contact inverseur'; });
const ailleurs = computed(() => (complet.value && plusieursSites.value && s.value.siteId && s.value.siteId !== siteId.value ? nomSite(s.value.siteId) : ''));
const niveauReglable = computed(() => Boolean(droits.gerer && s.value?.tankL && s.value?.lph));
const nombreMarches = computed(() => g.value?.runs?.length || 0);
const entretien = computed(() => { const x = m.value; return !x ? null : ['Entretien', x.remainingH <= 0 ? `À faire, dépassé de ${h(-x.remainingH)}` : `Dans ${h(x.remainingH)} de marche`, x.doneAt ? `Dernier le ${jourAn(x.doneAt)}` : 'Aucun entretien noté', '–']; });
const entretienFait = () => envoi.envoyer(async () => { l.poser(await post('/generator/serviced', {})); toast('Entretien noté'); });
</script>

<template>
  <Entete titre="Groupe électrogène" sous="État et entretien du groupe, d'après le contact de l'inverseur réseau/groupe." />
  <Etat v-if="!g" :charge="l.charge" :erreur="l.erreur && `Le groupe électrogène n'est pas disponible : ${l.erreur}`" attente="Lecture de l'état du groupe…" @essayer="l.recharger()" />
  <template v-else>
    <p v-if="ailleurs" class="notice">Ce groupe est celui du site {{ ailleurs }}.</p>
    <div class="kpis"><Kpi ico="server" libelle="État" :valeur="etat[0]" :detail="detail" :ton="etat[1]" />
      <template v-if="complet"><Kpi ico="clock" libelle="Heures de marche" :valeur="g.hours ? h(g.hours.total) : '–'" :detail="g.hours ? `Dont ${h(g.hours.month)} ce mois-ci` : 'Aucune marche comptée'" /><Kpi ico="activity" libelle="Carburant estimé" :valeur="plein == null ? '–' : `${nf(plein)} %`" :detail="c ? `Environ ${nf(c.leftL)} L sur ${nf(c.tankL)} L` : 'Niveau non saisi'" />
        <Kpi ico="settings" libelle="Prochain entretien" :valeur="!m ? '–' : m.remainingH <= 0 ? 'À faire' : h(m.remainingH)" :detail="!m ? 'Intervalle non réglé' : m.remainingH <= 0 ? `Dépassé de ${h(-m.remainingH)}` : 'Avant maintenance'" :ton="m && m.remainingH <= 20 ? 'warn' : ''" /></template></div>
    <p v-if="g.state === 'unknown'" class="notice" role="status">L'état est inconnu : <template v-if="complet">le module ne répond pas, ou l'entrée {{ s.inputId }} n'existe pas sur ce module.</template><template v-else>la passerelle ne reçoit plus la lecture du contact.</template> Aucune marche n'est comptée tant que la lecture manque.</p>
    <Panneau v-if="!g.configured" titre="Aucun groupe suivi"><p class="small">Le contact auxiliaire de l'inverseur réseau/groupe se câble sur une entrée d'un module. La passerelle lit seulement cette entrée : elle ne commande jamais le groupe.</p><Bouton v-if="droits.gerer && complet" class="espace-haut" ico="settings" primaire @click="ouvrir('groupe-reglages', { reglages: s })">Configurer le suivi</Bouton><p v-else-if="!SUPERVISION" class="small">Un gestionnaire du site peut le configurer.</p></Panneau>
    <template v-if="complet && (g.configured || nombreMarches)">
      <Tableau :cols="['Événement', 'Durée', 'Date', 'Réseau']" :nombre="nombreMarches + (entretien ? 1 : 0)" vide="Aucune marche enregistrée.">
        <tr v-for="(r, i) in g.runs" :key="r.start"><td>{{ i ? 'Marche' : r.open ? 'Marche en cours' : 'Dernière marche' }}</td><td>{{ duree(r) }}<template v-if="r.lost"> (fin estimée)</template></td><td>{{ jourHeure(r.start) }}{{ r.end ? ` à ${jourHeure(r.end)}` : '' }}</td><td>{{ cause(r) }}</td></tr>
        <tr v-if="entretien"><td v-for="(x, i) in entretien" :key="i">{{ x }}</td></tr>
      </Tableau>
      <p class="small">« Coupure détectée » vient du redémarrage des modules du site : la passerelle ne mesure pas le réseau elle-même.</p>
      <SectionTitre titre="Maintenance" /><Bouton v-if="visible('interventions')" ico="settings" @click="aller('interventions')">Voir les interventions</Bouton>
      <Panneau :class="{ 'espace-haut': visible('interventions') }" titre="Entretien et carburant" sous="Le niveau de carburant est une estimation d'après les heures de marche, pas une mesure.">
        <LigneReglage titre="Entretien" :texte="m ? `Tous les ${nf(m.everyH)} h de marche${m.doneAt ? ` · dernier entretien le ${jourAn(m.doneAt)}` : ''}` : 'Intervalle non réglé : aucun rappel.'"><BoutonConfirme v-if="droits.gerer && m" ico="check" question="Confirmer l'entretien" :danger="false" :occupe="envoi.occupe" @confirme="entretienFait">Entretien fait</BoutonConfirme></LigneReglage>
        <LigneReglage titre="Carburant" :texte="c ? `Environ ${h(c.leftH)} de marche · ${nf(c.usedL)} L consommés depuis le niveau saisi le ${jourHeure(c.levelAt)} (${nf(c.levelL)} L)` : 'Renseignez la capacité et la consommation, puis notez le niveau du réservoir.'"><Bouton v-if="niveauReglable" @click="ouvrir('groupe-carburant', { max: s.tankL })">Noter le niveau</Bouton></LigneReglage>
        <Jauge v-if="plein != null" :pct="plein" :couleur="c.leftH <= (s.warnH || 0) ? '#f59e0b' : '#16a6a0'" />
        <LigneReglage v-if="g.configured" titre="Contact de l'inverseur" :texte="`${s.deviceName || 'Module retiré'}, entrée ${s.inputId} · ${s.closedIsRunning ? 'contact fermé' : 'contact ouvert'} : groupe en marche · alerte sans coupure du réseau après ${s.offGridMin} min`"><Bouton v-if="droits.gerer" ico="settings" @click="ouvrir('groupe-reglages', { reglages: s })">Réglages</Bouton></LigneReglage>
        <p v-if="envoi.erreur" class="bad small" role="alert">{{ envoi.erreur }}</p>
      </Panneau>
    </template>
  </template>
</template>

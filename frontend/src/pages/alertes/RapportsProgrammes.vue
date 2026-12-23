<!-- Rapports programmés (page scheduled-reports) : le tableau de la maquette ; dessous, l'envoi de chaque programme -->
<script setup>
import { computed, reactive } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { DAYS, plural } from '../../commun/outils.js';
import { enc, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { visible } from '../../coque/navigation.js';
import { demander, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const l = useLecture('/scheduled-reports', 30000), v = computed(() => l.v);
const occupes = reactive(new Set());
const heure = (h) => `${String(h).padStart(2, '0')}:00`;
const periodicite = (p) => (p.freq === 'weekly' ? `Hebdomadaire · ${DAYS[p.weekday]} à ${heure(p.hour)}` : `Mensuel · le ${p.day} à ${heure(p.hour)}`);
const echec = (p) => Boolean(p.last && !p.last.ok);
const statut = (p) => (!p.enabled ? 'Suspendu' : !v.value.notifications ? 'Actif, envoi désactivé' : echec(p) ? 'Actif, dernier envoi en échec' : 'Actif');
const quand = (ts) => (ts ? new Date(ts).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');
const nom = (id) => v.value.recipients.find((x) => x.id === id)?.name || 'destinataire retiré';
const contenu = (p) => [p.formats.map((x) => (x === 'pdf' ? 'PDF' : 'Excel')).join(' et '), `à ${p.recipients.map(nom).join(', ')}`, p.enabled ? `prochain envoi ${quand(p.next)}` : 'suspendu'].join(' · ');
const dernier = (p) => (!p.last ? 'Aucun envoi pour l\'instant.' : p.last.ok ? `Dernier envoi ${quand(p.last.at)} : ${p.last.sent} ${plural(p.last.sent, 'destinataire')}` : `Dernier envoi en échec ${quand(p.last.at)} : ${p.last.error}`);

async function suspendre(p, enabled) {
  occupes.add(p.id);
  try { l.poser(await post(`/scheduled-reports/${enc(p.id)}`, { enabled })); toast(`${p.label} : ${enabled ? 'repris' : 'suspendu'}`); } catch (e) { toast(e.message); } finally { occupes.delete(p.id); }
}
const envoyer = (p) => demander({ titre: `Envoyer « ${p.label} » maintenant ?`, texte: `Le rapport part tout de suite à ${p.recipients.map(nom).join(', ')}. Le prochain envoi programmé ne change pas.`, ok: 'Envoyer', attente: 'Préparation et envoi…' }, async () => {
  const r = await post(`/scheduled-reports/${enc(p.id)}/run`);
  l.poser(r);
  if (!r.last.ok) throw new Error(`Non envoyé : ${r.last.error}`);
  toast(`Envoyé à ${r.last.sent} ${plural(r.last.sent, 'destinataire')}`);
});
</script>

<template>
  <Entete titre="Rapports programmés" sous="Rapports envoyés seuls, par Telegram ou par e-mail, aux destinataires des alertes." />
  <Etat v-if="!v" :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()" />
  <template v-else>
    <Tableau titre="Rapports programmés" :cols="['Rapport', 'Périodicité', 'Statut']" :nombre="v.programs.length" vide="Aucun rapport programmé."><tr v-for="p in v.programs" :key="p.id"><td class="texte"><button type="button" class="nom-lien" @click="ouvrir('rapport-programme', { id: p.id })">{{ p.label }}</button></td><td>{{ periodicite(p) }}</td><td><span :class="{ warn: echec(p) || !v.notifications }">{{ statut(p) }}</span></td></tr></Tableau>
    <SectionTitre titre="Envois"><Bouton ico="plus" :disabled="!v.recipients.length" @click="ouvrir('rapport-programme')">Programmer un rapport</Bouton></SectionTitre>
    <div class="panel al-envois">
      <p v-if="!v.notifications" class="small warn no-margin">L'envoi des alertes est désactivé : aucun rapport ne part tant qu'il l'est.</p>
      <p v-if="!v.recipients.length" class="small no-margin">Aucun destinataire. {{ visible('channels') ? 'Créez-en un' : 'Un administrateur peut en créer un' }} dans Alertes, Destinataires, pour programmer un rapport.</p>
      <p v-else-if="!v.programs.length" class="small no-margin">Rien ne part pour l'instant. Programmez un premier rapport, par exemple le bilan du mois écoulé, le 1er à 8 h.</p>
      <div class="defile"><div v-for="p in v.programs" :key="p.id" class="setting-row"><div><b>{{ p.label }}</b><p class="small no-margin">{{ contenu(p) }}</p><p class="small no-margin" :class="{ warn: echec(p) }">{{ dernier(p) }}</p></div>
        <div class="rang"><Bouton ico="send" @click="envoyer(p)">Envoyer maintenant</Bouton><Bouton ico="edit" @click="ouvrir('rapport-programme', { id: p.id })">Modifier</Bouton><Interrupteur :actif="p.enabled" :occupe="occupes.has(p.id)" :libelle="`Envoyer ${p.label}`" @basculer="(on) => suspendre(p, on)" /></div></div></div>
    </div>
    <p class="notice">Les rapports de mois couvrent le mois écoulé ; le journal du contrôle d'accès peut aussi partir chaque semaine, pour les 7 derniers jours. Une échéance manquée de plus de 24 h n'est pas rattrapée. 20 programmes au plus.</p>
  </template>
</template>

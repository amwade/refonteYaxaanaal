<!-- Équipements (fonctions devicesPage et lectureDevices) : filtres, liste ; dessous, les totaux par espace -->
<script setup>
import { computed, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Tableau from '../../ui/Tableau.vue';
import { ouvrir } from '../../ui/fenetres.js';
import { aller, parametre } from '../../coque/navigation.js';
import { SUPERVISION } from '../../etat/api.js';
import { S, capteurs, compteur, equipements } from '../../etat/donnees.js';
import { attendRaccordement, clePiece, consomme, enMarche, etatCapteur, etatLong, horsHorairesMaintenant, lieu, lieuCourt, marque, mesureCapteur, parLieu, pieces, plusieursBatiments, protocole } from '../../etat/equipements.js';
import { droits, niveau } from '../../etat/session.js';
import ListeAppareils from './ListeAppareils.vue';
import TotauxEspaces from './TotauxEspaces.vue';

const ETATS = ['Tous', 'En ligne', 'Hors ligne', 'Actifs', 'Hors horaires'];
const recherche = ref(''), espace = ref(''), etat = ref('Tous');
// #devices/<pièce> : clé d'une pièce (page Espaces), ou son seul nom
const options = computed(() => pieces.value.map((x) => ({ cle: x.cle, nom: plusieursBatiments.value ? [x.batiment, x.nom].filter(Boolean).join(' › ') : x.nom, piece: x.nom })));
watch([parametre, () => S.lu], ([par]) => { if (par) espace.value = (options.value.find((o) => o.cle === par) || options.value.find((o) => o.piece === par))?.cle || ''; }, { immediate: true });
watch(options, (l) => { if (espace.value && S.lu && !l.some((o) => o.cle === espace.value)) espace.value = ''; });

const cherche = (x, plus) => { const q = recherche.value.trim().toLowerCase(); return !q || [x.name, lieu(x), x.typeLabel, x.kindLabel, x.modelLabel, ...plus].filter(Boolean).join(' ').toLowerCase().includes(q); };
const ici = (x) => !espace.value || clePiece(x) === espace.value;
const dansEtat = { Tous: () => true, 'En ligne': (d) => d.online, 'Hors ligne': (d) => !d.online && !attendRaccordement(d), Actifs: (d) => (d.relay ? enMarche(d) : consomme(d)), 'Hors horaires': horsHorairesMaintenant };
const duLieu = computed(() => equipements.value.filter(ici));
const vus = computed(() => duLieu.value.filter((d) => dansEtat[etat.value](d) && cherche(d, [marque(d), protocole(d), SUPERVISION ? '' : d.host])).sort(parLieu));
const joignable = (s) => s.state === 'ok';
const capteursVus = computed(() => (['Actifs', 'Hors horaires'].includes(etat.value) ? [] : capteurs.value.filter((s) => ici(s) && cherche(s, ['bluetooth', s.module]) && (etat.value === 'Tous' || joignable(s) === (etat.value === 'En ligne'))).sort(parLieu)));
// Le compteur principal clôt la liste, comme dans la maquette ; il n'est jamais compté avec les équipements
const compteurVu = computed(() => { const m = compteur.value; return m && !espace.value && etat.value !== 'Hors horaires' && (etat.value === 'Tous' || Boolean(m.online) === (etat.value !== 'Hors ligne')) && cherche(m, [m.brand, m.protocol, 'compteur']) ? m : null; });
const vide = computed(() => (equipements.value.length || capteurs.value.length ? 'Aucun équipement correspondant.' : droits.administrer ? 'Aucun équipement sur ce site. « Ajouter un appareil » cherche les modules du réseau.' : 'Aucun équipement sur ce site.'));
</script>

<template>
  <Entete v-if="!niveau" titre="Équipements" sous="Lecture seule" />
  <Entete v-else titre="Équipements" sous="Contrôlez les appareils de différentes marques."><div v-if="droits.administrer" class="meter-actions"><Bouton ico="zap" @click="ouvrir('compteur', compteur ? { id: compteur.id } : null)">Compteur principal</Bouton><Bouton ico="plus" primaire @click="ouvrir('ajouter-equipement')">Ajouter un appareil</Bouton></div></Entete>
  <Etat v-if="!S.lu" :charge="S.gw !== 'down'" :erreur="S.gw === 'down' ? 'La passerelle ne répond pas. Nouvel essai automatique toutes les 5 secondes.' : ''" attente="Lecture des équipements…" />
  <template v-else>
    <Tableau v-if="!niveau" :cols="['Équipement', 'Pièce', 'État']" :nombre="vus.length + capteursVus.length + (compteurVu ? 1 : 0)" :vide="vide" titre="Équipements">
      <tr v-for="d in vus" :key="d.id"><td><button type="button" class="nom-lien" @click="ouvrir('equipement', { id: d.id })">{{ d.name }}</button></td><td>{{ lieuCourt(d) || '–' }}</td><td class="texte">{{ etatLong(d) }}</td></tr>
      <tr v-for="s in capteursVus" :key="s.id"><td><button type="button" class="nom-lien" @click="ouvrir('capteur', { id: s.id })">{{ s.name }}</button></td><td>{{ lieuCourt(s) || '–' }}</td><td class="texte">{{ joignable(s) ? mesureCapteur(s) : etatCapteur(s).texte }}</td></tr>
      <tr v-if="compteurVu"><td><button type="button" class="nom-lien" @click="aller('energy-meter')">{{ compteurVu.name }}</button></td><td>–</td><td>{{ compteurVu.online ? 'En ligne' : 'Hors ligne' }}</td></tr>
    </Tableau>
    <div v-if="niveau || equipements.length || capteurs.length" class="filterbar dom-filtres" :class="{ 'espace-haut': !niveau }"><input v-model="recherche" :placeholder="SUPERVISION ? 'Rechercher un appareil…' : 'Rechercher un appareil ou une marque…'" aria-label="Recherche"><select v-model="espace" aria-label="Espace"><option value="">Toutes</option><option v-for="o in options" :key="o.cle" :value="o.cle">{{ o.nom }}</option></select><select v-model="etat" aria-label="État"><option v-for="e in ETATS" :key="e" :value="e">{{ e }}</option></select></div>
    <ListeAppareils v-if="niveau" :equipements="vus" :capteurs="capteursVus" :compteur="compteurVu" :vide="vide" />
    <TotauxEspaces v-if="duLieu.length" :liste="duLieu" />
  </template>
</template>

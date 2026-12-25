<!-- Importer une pièce : paquet préparé (scan, rendu aménagé, photos, repères) ou scan seul. Site choisi, bilan et aperçu d'abord ; rien n'est
     écrit avant « Importer ». Le résultat est un brouillon privé, qui s'annule. Le même fichier ne s'importe qu'une fois par site. -->
<script setup>
import { computed, onBeforeUnmount, reactive, ref, shallowRef } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import Segments from '../../ui/Segments.vue';
import ChoixPieces from './ChoixPieces.vue';
import Scene3D from './Scene3D.vue';
import { nf, plural } from '../../commun/outils.js';
import { api, enc } from '../../etat/api.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { choisirSite, plusieursSites, siteId, sites } from '../../etat/site.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { MAX_PAQUET, SOUTENU, mo, octets, reference, verifierGlb } from './fichiers.js';
import { versScan } from './scene.js';
import { webgl } from './webgl.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const liste = useLecture('/twins', 0); // sites où ce compte est habilité, et leurs pièces
const permis = computed(() => sites.value.filter((s) => liste.v?.access[s.id] === null));
// Plusieurs sites : le choix est demandé, jamais supposé (sauf nouvelle version d'une pièce ouverte)
const lieu = ref(!plusieursSites.value || p.ctx.cible ? siteId.value : ''), cible = ref(p.ctx.cible || '');
const nom = ref(''), batiment = ref(''), pieces = ref([]), scan = ref(''), fichier = ref(null), controle = reactive({ occupe: false, erreur: '' }), bilan = ref(null), paquet = shallowRef(null);
const duSite = computed(() => (liste.v?.items || []).filter((x) => x.site === lieu.value && !x.archived)), nomDuSite = computed(() => sites.value.find((s) => s.id === lieu.value)?.name || '');
const estPaquet = (f) => /\.json$/i.test(f.name);
let essai = 0;
onBeforeUnmount(() => { essai++; paquet.value = null; });

const entetes = (f) => ({ 'Content-Type': estPaquet(f) ? 'application/json' : 'model/gltf-binary' });
async function controler() {
  const f = fichier.value, moi = ++essai;
  bilan.value = null; paquet.value = null; controle.erreur = '';
  if (!f || !lieu.value) return;
  controle.occupe = true;
  try {
    if (estPaquet(f)) { if (f.size > MAX_PAQUET) throw new Error(`Fichier trop volumineux : ${mo(f.size)}, 64 Mo au plus`); } else await verifierGlb(f);
    const r = await api(`/twins${estPaquet(f) ? '/package' : ''}?site=${enc(lieu.value)}&check=1`, { method: 'POST', body: f, headers: entetes(f) });
    if (moi !== essai) return;
    if (!estPaquet(f)) paquet.value = { scan: { fichier: f } };
    else { const x = JSON.parse(await f.text()); if (moi !== essai) return; paquet.value = x; }
    bilan.value = r; nom.value ||= r.name; scan.value = r.scan || reference(f.name); rendu.value = r.furnished ? 'amenage' : 'scan'; vue.value = '';
  } catch (e) { if (moi === essai) controle.erreur = e.message; } finally { if (moi === essai) controle.occupe = false; }
}
function choisir(e) { fichier.value = e.target.files?.[0] || null; nom.value = ''; controler(); }
function changerSite() { cible.value = ''; pieces.value = []; batiment.value = ''; controler(); }

// ---------- Aperçu : dessiné sur ce poste avec le fichier choisi, avant tout envoi définitif ----------
const montrer = ref(webgl()), rendu = ref('amenage'), vue = ref(''), apercu = ref(null);
const vues = computed(() => apercu.value?.moteur?.scene()?.views || []);
const maquette = computed(() => { const { marks: _m, ...scene } = paquet.value?.scene || {}; return { id: 'apercu', name: nom.value || 'Aperçu', scene: paquet.value?.scene ? scene : null, model: { ...bilan.value.model, v: essai, furnished: bilan.value.furnished } }; });
const reperes = computed(() => (paquet.value?.scene?.marks || []).map((m, i) => ({ id: m.id, num: i + 1, nom: m.label, xyz: versScan(paquet.value.scene.frame, m.at), ton: '', etat: 'à associer', court: 'à associer', on: null, choisi: false })));
const lire = async (quoi) => (quoi === 'amenage' ? octets(paquet.value.furnished) : paquet.value.scan.fichier ? paquet.value.scan.fichier.arrayBuffer() : octets(paquet.value.scan.glb));
const photos = computed(() => (paquet.value?.photos || []).map((x) => ({ titre: x.title, src: `data:image/jpeg;base64,${x.thumb}` })));
function choisirVue(v) { vue.value = v; const x = vues.value.find((y) => y.id === v); if (x) apercu.value.moteur.vue(x); }

const contenu = computed(() => { const b = bilan.value; return [['Scan', scan.value || 'sans référence'], ['Dimensions', `${b.size.map((v) => nf(v, 2)).join(' × ')} m`], ['Taille', `${mo(b.bytes)}, ${nf(b.triangles)} ${plural(b.triangles, 'triangle')}`], ['Rendu aménagé', b.furnished ? 'oui' : 'non, scan seul'], ['Vues', b.views.length ? b.views.join(', ') : 'ensemble et dessus'], ['Photos', b.photos ? nf(b.photos) : 'aucune'], ['Repères à associer', b.marks.length ? b.marks.map((m) => m.label).join(', ') : 'aucun']]; });
// Pièce déjà là. lost : fichiers absents de cette passerelle (configuration restaurée ailleurs), que ce même fichier remet en place
const deja = computed(() => bilan.value?.existing || null), manque = computed(() => deja.value?.lost || 0);
function voirPiece() { p.ctx.ouvrirPiece?.(deja.value.id); choisirSite(lieu.value); fermer(); }
async function importer() {
  const f = fichier.value;
  if (!deja.value && !cible.value && !nom.value.trim()) throw new Error('Donnez un nom à la pièce, par exemple « Cuisine »');
  const q = new URLSearchParams({ site: lieu.value, scan: scan.value.trim(), ...(deja.value ? {} : cible.value ? { twin: cible.value } : { name: nom.value.trim(), building: batiment.value.trim(), rooms: JSON.stringify(pieces.value) }) });
  const chemin = estPaquet(f) ? '/twins/package' : cible.value && !deja.value ? `/twins/${enc(cible.value)}/model` : '/twins';
  const r = await api(`${chemin}?${q}`, { method: 'POST', body: f, headers: entetes(f) }), t = r.twin || r;
  choisirSite(t.site); p.ctx.ouvrirPiece?.(t.id); await relire('/twins');
  if (r.restored) p.ctx.relireVue?.();
  toast(r.restored ? `« ${t.name} » : ${r.restored} ${plural(r.restored, 'fichier')} remis en place` : r.already ? `« ${t.name} » était déjà importée` : `« ${t.name} » importée en brouillon`);
}
</script>

<template>
  <FormFenetre titre="Importer une pièce" :texte="SOUTENU" :ok="manque ? 'Remettre les fichiers' : 'Importer en brouillon'" attente="Import et contrôle…" large :disabled="!bilan || (Boolean(deja) && !manque)" :envoyer="importer">
    <Champ v-if="plusieursSites" v-slot="{ id }" libelle="Site de la pièce"><select :id="id" v-model="lieu" @change="changerSite"><option value="" disabled>Choisir…</option><option v-for="s in permis" :key="s.id" :value="s.id">{{ s.name }}</option></select></Champ>
    <p v-else class="no-margin">Site : <b>{{ nomDuSite }}</b></p>
    <Champ v-slot="{ id }" libelle="Fichier de la pièce" :erreur="controle.erreur" :aide="controle.occupe ? 'Contrôle du fichier par la passerelle…' : fichier && bilan ? `${fichier.name}, contrôlé : rien n'est encore enregistré.` : 'Le fichier est d’abord contrôlé, sans rien enregistrer.'"><input :id="id" type="file" accept=".glb,.json,model/gltf-binary,application/json" :disabled="!lieu || controle.occupe" @change="choisir"></Champ>
    <template v-if="bilan">
      <div v-if="deja" class="jumeau-deja"><p class="no-margin"><b>Déjà importé sur ce site</b> : « {{ deja.name }} »{{ deja.archived ? ', archivée' : '' }}. {{ manque ? `${manque} ${plural(manque, 'fichier')} de cette pièce ${manque > 1 ? 'manquent' : 'manque'} sur cette passerelle, par exemple après une restauration. L’import les remet en place ; repères, associations et versions ne changent pas.` : 'Rien ne sera ajouté.' }}</p><Bouton @click="voirPiece">Ouvrir cette pièce</Bouton></div>
      <h3>Aperçu</h3>
      <div v-if="montrer && paquet" class="jumeau-apercu"><Scene3D :key="maquette.model.v" ref="apercu" :fiche="maquette" :reperes="reperes" :rendu="rendu" :lire="lire" @pret="vue ||= vues[0]?.id || ''" @recadrer="choisirVue(vue)" @secours="montrer = false" /></div>
      <p v-else class="aide">Ce poste n'affiche pas la 3D : l'aperçu n'est pas montré, l'import reste possible.</p>
      <div v-if="montrer && paquet" class="rang"><Segments v-if="vues.length" :model-value="vue" :options="vues.map((v) => [v.id, v.label])" libelle="Point de vue" @update:model-value="choisirVue" /><Segments v-if="bilan.furnished" v-model="rendu" class="pousse" :options="[['amenage', 'Intérieur 3D'], ['scan', 'Scan d’origine']]" libelle="Rendu" /></div>
      <div v-if="photos.length" class="jumeau-photos petites"><img v-for="(x, i) in photos" :key="i" :src="x.src" :alt="x.titre || `Photo ${i + 1}`"></div>
      <dl class="jumeau-bilan"><div v-for="[t, v] in contenu" :key="t"><dt>{{ t }}</dt><dd>{{ v }}</dd></div></dl>
      <template v-if="!deja"><h3>Où la ranger</h3>
        <Champ v-if="duSite.length" v-slot="{ id }" libelle="Pièce"><select :id="id" v-model="cible"><option value="">Nouvelle pièce</option><option v-for="x in duSite" :key="x.id" :value="x.id">Nouvelle version de « {{ x.name }} »</option></select></Champ>
        <p v-if="cible" class="aide">La version publiée reste en place tant que celle-ci n'est pas publiée. Les associations sont gardées, les positions sont à contrôler.</p>
        <template v-else><Champ v-slot="{ id }" libelle="Nom de la pièce"><input :id="id" v-model="nom" name="name" maxlength="60" autocomplete="off" placeholder="Ex. Cuisine"></Champ>
          <ChoixPieces v-model:batiment="batiment" v-model:pieces="pieces" :site="lieu" /></template>
        <Champ v-if="!estPaquet(fichier)" v-slot="{ id }" libelle="Référence du scan" aide="Elle relie un fichier de repères exporté à ce scan."><input :id="id" v-model="scan" name="scan" maxlength="60" autocomplete="off" placeholder="Ex. 260114-0930"></Champ></template></template>
    <p class="aide">Ces images montrent l'intérieur des lieux : seuls les comptes autorisés les voient. Les fichiers restent sur cette passerelle et ne font pas partie de sa sauvegarde : gardez le fichier d'origine.</p>
  </FormFenetre>
</template>

<!-- Ajouter une centrale : adresse, compte de la centrale (un seul essai), puis le code de commande propre à la plateforme -->
<script setup>
import { computed, reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import ChampSite from '../../blocs/ChampSite.vue';
import ChoixBoitier from '../../blocs/ChoixBoitier.vue';
import RechercheReseau from '../../blocs/RechercheReseau.vue';
import { plural } from '../../commun/outils.js';
import { EN_LIGNE, post } from '../../etat/api.js';
import { rafraichir } from '../../etat/donnees.js';
import { plusieursSites, siteId } from '../../etat/site.js';
import { aller } from '../../coque/navigation.js';
import { toast } from '../../ui/message.js';

const f = reactive({ host: '', username: 'admin', password: '', code: '', code2: '', name: '', site: siteId.value, via: '' });
const pret = computed(() => !EN_LIGNE || Boolean(f.via));
async function ajouter() {
  if (!f.host.trim()) throw new Error("Choisissez une centrale dans la liste, ou saisissez son adresse IP.");
  if (!f.username.trim() || !f.password) throw new Error("L'identifiant et le mot de passe de la centrale sont requis.");
  if (!/^\d{4,8}$/.test(f.code)) throw new Error('Code de commande : 4 à 8 chiffres');
  if (f.code !== f.code2) throw new Error('Les deux codes ne sont pas identiques');
  const a = await post('/alarms', { host: f.host.trim(), username: f.username.trim(), password: f.password, code: f.code, name: f.name.trim(), ...(f.via && { via: f.via }), ...(plusieursSites.value && { site: f.site }) });
  toast(`Centrale ${a.name} ajoutée · ${a.subsystems.length} ${plural(a.subsystems.length, 'partition')}, ${a.zones.length} ${plural(a.zones.length, 'zone')}`);
  rafraichir(); aller('intrusion');
}
</script>

<template>
  <FormFenetre large titre="Ajouter une centrale d'alarme" texte="Hikvision AX PRO ou AX Hybrid PRO. Le modèle, les partitions, les détecteurs et les périphériques sont lus sur la centrale." ok="Connecter et ajouter" attente="Connexion à la centrale…" :disabled="!pret" :envoyer="ajouter">
    <ChoixBoitier v-model="f.via" quoi="La centrale" />
    <RechercheReseau v-model="f.host" genre="alarm" :boitier="f.via" :actif="pret" />
    <Champ v-slot="{ id }" libelle="Adresse IP de la centrale"><input :id="id" v-model="f.host" placeholder="Ex. 192.168.1.30" autocomplete="off" spellcheck="false" autofocus></Champ>
    <div class="champs"><Champ v-slot="{ id }" libelle="Identifiant"><input :id="id" v-model="f.username" autocomplete="off" spellcheck="false"></Champ><Champ v-slot="{ id }" libelle="Mot de passe"><input :id="id" v-model="f.password" type="password" autocomplete="new-password"></Champ>
      <Champ v-slot="{ id }" libelle="Code de commande"><input :id="id" v-model="f.code" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></Champ><Champ v-slot="{ id }" libelle="Confirmer le code"><input :id="id" v-model="f.code2" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></Champ>
      <Champ v-slot="{ id }" libelle="Nom (facultatif)"><input :id="id" v-model="f.name" maxlength="60" placeholder="Ex. alarme bâtiment A" autocomplete="off"></Champ><ChampSite v-model="f.site" /></div>
    <p class="aide">Le code (4 à 8 chiffres) est propre à la plateforme : il est demandé pour chaque commande. Utilisez un compte administrateur ou installateur de la centrale. Après quelques mots de passe erronés, la centrale verrouille le compte : la passerelle ne fait qu'un essai.</p>
  </FormFenetre>
</template>

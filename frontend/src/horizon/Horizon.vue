<!-- Cadre des deux pages de connexion (référence : Login_Horizon) : barre du haut, panneau illustré, formulaire. espace : client ou console. -->
<script setup>
import { nextTick, ref } from 'vue';
import { CONTENUS } from './contenus.js';
import { useTheme } from './theme.js';
import Trait from './Trait.vue';

const p = defineProps({ espace: { type: String, required: true } });
const c = CONTENUS[p.espace], { theme, choisir } = useTheme(p.espace);
const THEMES = [['clair', 'Clair', 'sun'], ['sombre', 'Sombre', 'moon']];
const fenetre = ref(null), fiche = ref(c.fiches[0]);
// Fenêtre native : Échap la ferme et le navigateur rend le focus au bouton qui l'a ouverte
async function ouvrir(f) { fiche.value = f; await nextTick(); fenetre.value.showModal(); }
</script>

<template>
  <div class="hz" :class="[espace, theme]">
    <header class="barre">
      <div class="profil"><Trait :n="c.icone" :s="17" /> {{ c.profil }}</div>
      <div class="switcher" role="group" aria-label="Thème"><button v-for="[id, nom, icone] in THEMES" :key="id" type="button" :data-theme-choix="id" :aria-pressed="theme === id" @click="choisir(id)"><Trait :n="icone" :s="16" />{{ nom }}</button></div>
    </header>
    <div class="scene">
      <section class="story" aria-label="Présentation">
        <div class="brand"><img :src="c.logo" alt="" width="42" height="42">Yaxaanaal</div>
        <div class="message">
          <div class="kicker">{{ c.surtitre }}</div>
          <h1>{{ c.titre[0] }}<br><span>{{ c.titre[1] }}</span></h1>
          <p>{{ c.intro }}</p>
          <div class="topics"><button v-for="f in c.fiches" :key="f[1]" type="button" aria-haspopup="dialog" @click="ouvrir(f)"><Trait :n="f[0]" :s="17" />{{ f[1] }}</button></div>
        </div>
        <div class="art" />
      </section>
      <main class="login"><div class="panel">
        <div class="chip"><Trait :n="c.icone" :s="16" />{{ c.pastille }}</div>
        <slot />
        <div v-if="$slots.pied" class="hint"><Trait n="info" :s="16" /><div><slot name="pied" /></div></div>
      </div></main>
    </div>
    <dialog ref="fenetre" aria-labelledby="fiche-titre">
      <div class="dialoghead"><Trait :n="fiche[0]" :s="26" /><button type="button" aria-label="Fermer" @click="fenetre.close()"><Trait n="close" /></button></div>
      <h2 id="fiche-titre">{{ fiche[1] }}</h2><p>{{ fiche[2] }}</p><p>{{ fiche[3] }}</p>
    </dialog>
  </div>
</template>

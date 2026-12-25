<!-- Pièces en 3D du site : raccourcis vers leur jumeau numérique ; rien n'est montré à un compte sans habilitation -->
<script setup>
import Ico from '../ui/Ico.vue';
import Panneau from '../ui/Panneau.vue';
import { aller } from '../coque/navigation.js';
import { lieuDe, useRaccourcis } from '../pages/jumeau/jumeau.js';

const liste = useRaccourcis();
</script>

<template>
  <Panneau v-if="liste.length" titre="Pièces en 3D"><div class="quick-links"><button v-for="x in liste" :key="x.id" type="button" class="quick-link" @click="aller('twins', x.id)"><Ico n="cube" :s="18" /><span>{{ x.name }}<small v-if="lieuDe(x) && lieuDe(x) !== x.name" class="small piece-lieu">{{ lieuDe(x) }}</small></span><Ico n="arrow" :s="15" /></button></div></Panneau>
</template>

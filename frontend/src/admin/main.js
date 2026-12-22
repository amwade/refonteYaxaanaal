import { createApp } from 'vue';
import { appliquer } from '../commun/habillage.js';
import './refonte-v8.css';
import Admin from './Admin.vue';

appliquer();
createApp(Admin).mount('#app');

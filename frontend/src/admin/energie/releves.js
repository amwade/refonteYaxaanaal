// Capteurs Bluetooth et courant électrique, relus à chaque relevé des appareils.
import { reactive, shallowReactive } from 'vue';
import { api } from '../api.js';

export const SEN = reactive({ list: [], err: null });
export const PW = shallowReactive({ v: null });

export async function senRefresh() {
  try { SEN.list = await api('/sensors'); SEN.err = null; } catch (e) { if (e.status !== 401) SEN.err = e.message; }
}
export async function loadPower() {
  try { PW.v = await api('/power'); } catch { /* passerelle momentanément injoignable */ }
}

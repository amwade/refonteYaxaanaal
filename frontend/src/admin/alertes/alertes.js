// Envoi des alertes hors de l'écran (Telegram, e-mail)
import { reactive } from 'vue';
import { toast } from '../../commun/session.js';
import { api } from '../api.js';

export const NTF = reactive({ v: null, chats: null, chatsBusy: false, chatsErr: '', remplir: 0 });
export const NTF_LEVEL = { critical: 'urgentes seulement', warning: 'urgentes et avertissements', info: 'toutes les alertes' };
export const PORTS = { tls: '465', starttls: '587', none: '25' };
export async function loadNotif(fillForms = false) {
  try { NTF.v = await api('/notifications'); } catch (err) { if (fillForms) toast(err.message); return; }
  if (fillForms) NTF.remplir += 1;
}

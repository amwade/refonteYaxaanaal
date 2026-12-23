// Liaison de cette passerelle avec une console centrale (« Cloud » de la maquette) : '' si elle n'est rattachée à aucune.
import { computed } from 'vue';
import { useLecture } from '../etat/lecture.js';
import { SUPERVISION } from '../etat/api.js';
import { compteLimite, droits } from '../etat/session.js';

let lecture = null;
export const liaison = computed(() => {
  const l = lecture?.v?.link;
  if (!l?.linked) return '';
  return l.revoked || l.lastError ? 'coupee' : 'ok';
});
// À appeler une fois, dans la coque
export function suivreLiaison() { lecture = useLecture(() => (!SUPERVISION && droits.operer && !compteLimite.value ? '/sites' : ''), 30000); }

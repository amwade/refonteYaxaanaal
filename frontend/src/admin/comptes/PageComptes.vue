<!-- Comptes : sécurité (double authentification exigée, accès support) et liste -->
<script setup>
import { computed, ref } from 'vue';
import { nf, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { del, post } from '../api.js';
import { S } from '../etat.js';
import { openModal } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import CarteAccesInternet from './CarteAccesInternet.vue';
import { CPT, cptUntil, loadAccounts, openMe } from './comptes.js';
import { lsMulti, lsSite } from '../parametres/sites-locaux.js';

const moi = computed(() => S.me?.user);
const erreur = ref(''), occupe = ref(false), ferme = ref(false);
const politique = computed(() => CPT.policy || { require2faAdmins: false, adminsWithout: 0 });
const monTotp = computed(() => CPT.accounts.find((a) => a.username === moi.value?.username)?.totp);
const consigne = computed(() => {
  const p = politique.value;
  return p.require2faAdmins
    ? `Un administrateur sans double authentification doit l'activer à sa prochaine connexion.${p.adminsWithout ? ` ${nf(p.adminsWithout)} ${plural(p.adminsWithout, "administrateur ne l'a", "administrateurs ne l'ont")} pas encore.` : ''}`
    : monTotp.value ? "Chaque administrateur qui ne l'a pas devra l'activer à sa prochaine connexion." : "Activez-la d'abord sur votre propre compte (Mon compte).";
});
const support = computed(() => CPT.accounts.find((a) => a.support));
const etatSupport = computed(() => {
  const s = support.value;
  return s ? `Ouvert jusqu'au ${cptUntil(s.expiresAt)} · ${s.roleLabel.toLowerCase()} · ${s.lastLogin ? `dernière connexion le ${new Date(s.lastLogin).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'aucune connexion pour l\'instant'}${s.sessions ? ` · ${nf(s.sessions)} ${plural(s.sessions, 'session ouverte', 'sessions ouvertes')}` : ''}`
    : 'Aucun accès support ouvert. Ouvrez-en un pour quelques jours quand le fournisseur doit intervenir sur la passerelle.';
});
// L'accès support a sa propre ligne dans la carte « Sécurité des comptes »
const comptes = computed(() => CPT.accounts.filter((a) => !a.support));
const jour = (ts) => (ts ? new Date(ts).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais');
function sitesDe(a) {
  if (!CPT.siteNames.length && !lsMulti()) return '';
  if (!a.sites) return 'tous les sites';
  return a.sites.map((id) => (id === 'local' ? (lsMulti() ? 'tous les sites de cette passerelle' : 'ce site') : id.startsWith('local:') ? lsSite(id.slice(6)).name : (CPT.siteNames.find((s) => s.id === id) || {}).name || '?')).join(', ');
}

async function exiger(e) {
  const box = e.target;
  erreur.value = ''; occupe.value = true;
  try {
    CPT.policy = await post('/auth/policy', { require2faAdmins: box.checked });
    toast(CPT.policy.require2faAdmins ? 'Double authentification exigée des administrateurs' : "Double authentification n'est plus exigée des administrateurs");
  } catch (err) { box.checked = !box.checked; erreur.value = err.message; }
  finally { occupe.value = false; }
}
async function fermerSupport() {
  ferme.value = true;
  try { await del('/auth/support'); toast('Accès support fermé'); await loadAccounts(); } catch (err) { toast(err.message); } finally { ferme.value = false; }
}
</script>

<template>
  <section class="page" id="page-accounts" :hidden="S.page !== 'accounts'">
    <div class="card stack cpt-sec" id="cpt-sec">
      <div><h2>Sécurité des comptes</h2><p class="muted small" id="cpt-mail">{{ CPT.mailReady
        ? "Mot de passe oublié : un code de réinitialisation part à l'adresse e-mail du compte, par la messagerie réglée dans Envoi des alertes."
        : "Mot de passe oublié : la réinitialisation par e-mail sera en service une fois la messagerie réglée dans Envoi des alertes. D'ici là, un administrateur réinitialise le mot de passe." }}</p></div>
      <label class="check cpt-opt"><input type="checkbox" id="cpt-req2fa" :checked="politique.require2faAdmins" :disabled="occupe || Boolean(moi?.support)" @change="exiger"><span>Exiger la double authentification des administrateurs<small class="muted" id="cpt-req2fa-sub">{{ consigne }}</small></span></label>
      <p class="form-err" id="cpt-err" :hidden="!erreur">{{ erreur }}</p>
      <div class="cpt-sup">
        <div><h3>Accès support</h3><p class="muted small" id="cpt-sup-state">{{ etatSupport }}</p></div>
        <div class="tools"><button type="button" class="btn-ghost sm" id="cpt-sup-open" :hidden="Boolean(support)" :disabled="Boolean(moi?.support)" @click="openModal('support', {})">Ouvrir un accès support</button><BoutonConfirme class="btn-ghost sm btn-danger" id="cpt-sup-close" confirm="Confirmer la fermeture" :hidden="!support" :disabled="ferme || Boolean(moi?.support)" @ok="fermerSupport">Fermer l'accès maintenant</BoutonConfirme></div>
      </div>
    </div>
    <CarteAccesInternet />
    <div class="card">
      <div class="zone-wrap"><table class="zones acc-table">
        <thead><tr><th scope="col">Nom</th><th scope="col">Identifiant</th><th scope="col">Rôle</th><th scope="col">Double authentification</th><th scope="col">Créé</th><th scope="col">Dernière connexion</th><th scope="col">Sessions ouvertes</th><th scope="col"><span class="sr">Actions</span></th></tr></thead>
        <tbody id="accounts-body">
          <tr v-for="a in comptes" :key="a.username">
            <td><b>{{ a.name }}</b><span v-if="a.username === moi?.username" class="tag">vous</span><small v-if="a.email">{{ a.email }}</small></td>
            <td class="num">{{ a.username }}</td>
            <td><span class="role-tag" :class="{ admin: a.role === 'admin' }">{{ a.roleLabel }}</span><small v-if="sitesDe(a)">{{ sitesDe(a) }}</small></td>
            <td><template v-if="a.totp">Activée<small v-if="a.backupLeft <= 3">{{ nf(a.backupLeft) }} {{ plural(a.backupLeft, 'code de secours restant', 'codes de secours restants') }}</small></template><span v-else class="muted">Non activée</span></td>
            <td class="num">{{ jour(a.createdAt) }}<small v-if="a.createdBy">par {{ a.createdBy }}</small></td>
            <td class="num">{{ jour(a.lastLogin) }}</td>
            <td class="num">{{ nf(a.sessions) }}</td>
            <td class="r"><div class="tools tools-r">
              <button v-if="a.username === moi?.username" type="button" class="btn-ghost sm" data-adm="me" @click="openMe">Mon compte</button>
              <button v-else type="button" class="btn-ghost sm" :data-acc-edit="a.username" @click="openModal('accedit', { username: a.username })">Modifier</button>
            </div></td>
          </tr>
        </tbody>
      </table></div>
      <dl class="kv acc-foot" id="roles-kv"><template v-for="r in CPT.roles" :key="r.id"><dt>{{ r.label }}</dt><dd class="muted">{{ r.text }}</dd></template></dl>
      <p class="hint acc-foot">Changer le rôle d'une personne ferme ses sessions ouvertes. Il reste toujours au moins un administrateur, et personne ne peut changer son propre rôle. Une session se ferme après 30 minutes sans activité, et au plus tard 12 heures après la connexion. Après 5 essais erronés (mot de passe ou code), le poste est bloqué 5 minutes.</p>
    </div>
  </section>
</template>

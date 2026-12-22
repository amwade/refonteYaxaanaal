<!-- Envoi des alertes : interrupteur général, destinataires, bot Telegram et serveur d'e-mail -->
<script setup>
import BarreOnglets from '../BarreOnglets.vue';
import BandeauEtat from '../BandeauEtat.vue';
import { useOnglets } from '../onglets.js';
import { computed, reactive, ref, watch } from 'vue';
import Icone from '../../commun/Icone.vue';
import { plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { del, enc, post } from '../api.js';
import { S } from '../etat.js';
import { openModal, useEnvoi } from '../ui.js';
import { lsSite } from '../parametres/sites-locaux.js';
import { quand } from '../quand.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { NTF, NTF_LEVEL, PORTS, loadNotif } from './alertes.js';

const v = computed(() => NTF.v);
const occupes = reactive(new Map());
const bascule = ref(false), securite = ref('starttls'), mail = ref(null);
const tg = useEnvoi(), sm = useEnvoi();

function remplir() {
  const f = mail.value, m = NTF.v?.email; if (!f || !m) return;
  f.host.value = m.host; f.secure.value = m.secure; securite.value = m.secure; f.port.value = m.port || ''; f.username.value = m.username;
  f.password.value = ''; f.fromAddress.value = m.fromAddress; f.fromName.value = m.fromName === 'Yaxaanaal' ? '' : m.fromName;
}
watch(() => NTF.remplir, remplir, { flush: 'post' });

const mods = (r) => (r.modules.length ? r.modules.map((m) => NTF.v.modules[m]).join(', ') : 'tous les modules');
const details = (r) => `${r.channel === 'telegram' ? 'Telegram' : `E-mail · ${r.to}`} · ${NTF_LEVEL[r.level]} · ${mods(r)}${r.report ? ' · bilan mensuel' : ''}${r.backup ? ' · sauvegardes' : ''}${r.sites ? ' · autres sites' : ''}${r.localSites?.length ? ` · ${r.localSites.map((x) => lsSite(x).name).join(', ')}` : ''}`;
const etat = (r) => (r.lastError && (!r.lastOk || r.lastErrorAt > r.lastOk)
  ? ['warn', `Échec ${quand(r.lastErrorAt)} : ${r.lastError}${r.queued ? ` · ${r.queued} ${plural(r.queued, 'message')} en attente, nouvel essai automatique` : ''}`]
  : r.lastOk ? ['ok', `Dernier envoi réussi ${quand(r.lastOk)}`] : ['info', "Aucun envoi pour l'instant : faites un essai."]);

async function activer() {
  const on = !NTF.v?.enabled;
  bascule.value = true;
  try { NTF.v = await post('/notifications', { enabled: on }); toast(on ? 'Envoi des alertes activé' : 'Envoi des alertes désactivé : aucune alerte ne part plus'); }
  catch (err) { toast(err.message); } finally { bascule.value = false; }
}
async function essai(r) {
  occupes.set(r.id, 'test');
  try { NTF.v = await post(`/notifications/recipients/${enc(r.id)}/test`); toast('Message d\'essai envoyé : vérifiez sa réception.'); }
  catch (err) { toast(err.message); await loadNotif(); }
  finally { occupes.delete(r.id); }
}
const PORTEES = [['off', 'Aucune'], ['security', "Critiques d'alarme et de contrôle d'accès"], ['critical', 'Toutes les critiques']];
async function portee(scope) {
  try { NTF.v = await post('/notifications/escalation', { scope }); toast('Escalade des alertes réglée'); } catch (err) { toast(err.message); await loadNotif(); }
}
async function suspendre(r) {
  occupes.set(r.id, 'toggle');
  try { NTF.v = await post(`/notifications/recipients/${enc(r.id)}`, { enabled: !r.enabled }); toast(r.enabled ? `${r.name} : envoi suspendu` : `${r.name} : envoi repris`); }
  catch (err) { toast(err.message); }
  finally { occupes.delete(r.id); }
}
async function retirer(r) {
  try { NTF.v = await del(`/notifications/recipients/${enc(r.id)}`); toast(`${r.name} ne recevra plus les alertes`); } catch (err) { toast(err.message); }
}
async function retirerCanal(canal) {
  try {
    NTF.v = canal === 'telegram' ? await post('/notifications/telegram', { token: '' }) : await post('/notifications/email', { host: '' });
    remplir(); toast(canal === 'telegram' ? 'Bot Telegram retiré' : "Serveur d'envoi retiré");
  } catch (err) { toast(err.message); }
}
const connecter = (e) => {
  const f = e.target;
  tg.envoyer('Connexion à Telegram…', async () => {
    const token = f.token.value.trim();
    if (!token) throw new Error('Collez le jeton donné par @BotFather');
    NTF.v = await post('/notifications/telegram', { token });
    f.reset(); NTF.chats = null;
    toast(`Bot connecté : ${NTF.v.telegram.bot || NTF.v.telegram.botName}`);
  });
};
const enregistrerMail = (e) => {
  const f = e.target;
  sm.envoyer('Enregistrement…', async () => {
    const body = { host: f.host.value.trim(), secure: f.secure.value, port: f.port.value.trim(), username: f.username.value.trim(),
      fromAddress: f.fromAddress.value.trim(), fromName: f.fromName.value.trim() };
    if (!body.host) throw new Error("Nom du serveur d'envoi requis (ex. smtp.gmail.com)");
    if (f.password.value) body.password = f.password.value;
    NTF.v = await post('/notifications/email', body);
    remplir();
    toast("Serveur d'envoi enregistré : ajoutez un destinataire e-mail et envoyez-lui un essai.");
  });
};

// L'interrupteur général reste au-dessus des onglets ; le dernier onglet ouvert est gardé sur le poste
const ONGLETS = [['dest', 'Destinataires'], ['telegram', 'Telegram'], ['email', 'E-mail']];
const { onglet, choisir } = useOnglets('yax.alertes.onglet', ONGLETS);
const cellules = computed(() => {
  const x = v.value;
  if (!x) return [['Envoi', '–', ''], ['Destinataires', '–', ''], ['Telegram', '–', ''], ['E-mail', '–', '']];
  const actifs = x.recipients.filter((r) => r.enabled).length, susp = x.recipients.length - actifs;
  const canaux = [x.telegram.configured && 'Telegram', x.email.configured && 'e-mail'].filter(Boolean);
  return [
    ['Envoi', x.enabled ? 'Activé' : 'Désactivé', x.enabled ? (canaux.length ? canaux.join(' et ') : 'aucun canal réglé') : 'aucune alerte ne part', x.enabled ? '' : 'warn'],
    ['Destinataires', String(x.recipients.length), `${actifs} ${plural(actifs, 'actif')}${susp ? ` · ${susp} ${plural(susp, 'suspendu')}` : ''}`, ''],
    ['Telegram', x.telegram.configured ? 'Connecté' : 'Non connecté', x.telegram.configured ? (x.telegram.botName || 'bot connecté') : 'aucun bot', ''],
    ['E-mail', x.email.configured ? 'Réglé' : 'Non réglé', x.email.configured ? x.email.host : "aucun serveur d'envoi", '']
  ];
});
</script>

<template>
  <section class="page" id="page-notifications" :hidden="S.page !== 'notifications'">
    <BandeauEtat :cellules="cellules" etiquette="État de l'envoi des alertes" />
    <div class="card narrow">
      <div class="ntf-head">
        <div class="grow">
          <h2>Alertes envoyées hors de l'écran</h2>
          <p class="muted small">Les alertes « À traiter » partent par Telegram ou par e-mail vers les destinataires ci-dessous, même quand personne ne regarde l'écran. La passerelle doit avoir accès à Internet ; si la connexion coupe, l'envoi est réessayé pendant une heure.</p>
        </div>
        <div class="ntf-on"><span id="ntf-on-l">Envoi</span><button type="button" class="switch" role="switch" id="ntf-enabled" aria-labelledby="ntf-on-l" :aria-checked="String(Boolean(v?.enabled))" :disabled="bascule" @click="activer"></button></div>
      </div>
      <ul class="ntf-rules small muted">
        <li><b>Aussitôt</b> : intrusion, porte forcée.</li>
        <li><b>Après 2 minutes</b> : module, caméra, centrale ou terminal injoignable (les coupures de quelques secondes ne sont pas signalées).</li>
        <li><b>Après 5 minutes</b> : équipement en marche hors horaires. <b>Après 15 s à 1 min</b> : le reste.</li>
        <li>Chaque alerte n'est envoyée qu'une fois ; son retour à la normale est signalé. Aucun nom de personne ni adresse IP dans les messages.</li>
      </ul>
    </div>
    <BarreOnglets :onglets="ONGLETS" :actif="onglet" prefixe="ntf" etiquette="Envoi des alertes" @choisir="choisir" />
    <div v-show="onglet === 'dest'" id="ntf-p-dest" role="tabpanel" aria-labelledby="ntf-tab-dest">
    <fieldset v-if="v" class="card narrow" id="ntf-esc" aria-label="Escalade des alertes sans réponse">
      <h2>Escalade des alertes sans réponse</h2>
      <p class="muted small">Une alerte reste « sans réponse » tant que personne ne l'a prise en charge depuis la liste À traiter. Après le délai de chaque destinataire de second niveau, il reçoit l'alerte, une seule fois. Prendre en charge ne résout pas l'alerte. Les messages n'indiquent pas s'ils ont été lus : l'escalade se fonde uniquement sur l'absence de prise en charge.</p>
      <div class="ntf-mods" role="radiogroup" aria-label="Alertes concernées">
        <label v-for="[k, nom] in PORTEES" :key="k"><input type="radio" name="portee" :value="k" :checked="v.escalation?.scope === k" @change="portee(k)"> {{ nom }}</label>
      </div>
    </fieldset>
    <div class="card narrow">
      <h2>Destinataires</h2>
      <div class="ntf-list" id="ntf-list">
        <template v-if="v">
          <div v-for="r in v.recipients" :key="r.id" class="ntf-it" :class="{ off: !r.enabled }">
            <span class="dev-ic"><Icone :n="r.channel === 'telegram' ? 'send' : 'mail'" /></span>
            <div class="grow">
              <div class="dev-n">{{ r.name }}<span v-if="!r.enabled" class="tag">suspendu</span></div>
              <div class="dev-m">{{ details(r) }}<span v-if="r.escalateAfter" class="ntf-niveau"> · Second niveau, {{ r.escalateAfter }} min</span></div>
              <div class="dev-note" :class="etat(r)[0] === 'info' ? '' : etat(r)[0]"><Icone :n="etat(r)[0]" /><span>{{ etat(r)[1] }}</span></div>
            </div>
            <div class="ntf-a">
              <button type="button" class="btn-ghost sm" :data-ntf-test="r.id" :disabled="occupes.get(r.id) === 'test'" @click="essai(r)">{{ occupes.get(r.id) === 'test' ? 'Envoi…' : 'Essai' }}</button>
              <button type="button" class="btn-ghost sm" :data-ntf-edit="r.id" @click="openModal('notif', { id: r.id })"><Icone n="edit" />Modifier</button>
              <button type="button" class="btn-ghost sm" :data-ntf-toggle="r.id" :disabled="occupes.get(r.id) === 'toggle'" @click="suspendre(r)">{{ r.enabled ? 'Suspendre' : 'Reprendre' }}</button>
              <BoutonConfirme class="btn-ghost sm btn-danger" :data-ntf-del="r.id" confirm="Confirmer le retrait" @ok="retirer(r)">Retirer</BoutonConfirme>
            </div>
          </div>
          <p v-if="!v.recipients.length" class="muted small">Aucun destinataire. {{ v.telegram.configured || v.email.configured ? 'Ajoutez-en un avec « Ajouter un destinataire ».' : 'Connectez d\'abord un bot Telegram ou un serveur d\'e-mail ci-dessous, puis ajoutez un destinataire.' }}</p>
        </template>
      </div>
    </div>
    </div>
    <div v-show="onglet === 'telegram'" id="ntf-p-telegram" role="tabpanel" aria-labelledby="ntf-tab-telegram">
    <form class="card narrow" id="ntf-telegram" @submit.prevent="connecter">
      <h2>Telegram</h2>
      <p class="small" id="ntf-tg-state"><span v-if="v?.telegram.configured" class="ok-t"><Icone n="ok" />Bot connecté : <b>{{ v.telegram.botName || '' }}</b> {{ v.telegram.bot || '' }}</span><template v-else-if="v">Aucun bot connecté.</template></p>
      <ol class="ntf-steps small muted">
        <li>Dans Telegram, écrivez à <b>@BotFather</b> : <code>/newbot</code>, puis choisissez un nom (ex. « Alertes école ») et un identifiant finissant par « bot ».</li>
        <li>Collez ci-dessous le jeton qu'il donne, puis <b>Connecter le bot</b>.</li>
        <li>Chaque personne écrit <code>/start</code> au bot ; pour un groupe (ex. « Sécurité »), ajoutez-y le bot. Puis <b>Ajouter un destinataire</b>.</li>
      </ol>
      <label>Jeton du bot<input name="token" type="password" autocomplete="off" spellcheck="false" placeholder="123456789:ABC…"></label>
      <p class="hint">Le jeton reste sur la passerelle et n'est jamais réaffiché. Quiconque le possède peut écrire au nom du bot : ne le partagez pas.</p>
      <p class="form-err" :hidden="!tg.erreur">{{ tg.erreur }}</p>
      <div class="form-actions"><button class="btn-primary" :disabled="Boolean(tg.attente)">{{ tg.attente || (v?.telegram.configured ? 'Changer de bot' : 'Connecter le bot') }}</button><BoutonConfirme class="btn-ghost btn-danger" id="ntf-tg-remove" confirm="Confirmer le retrait" :hidden="!v?.telegram.configured" @ok="retirerCanal('telegram')">Retirer le bot</BoutonConfirme></div>
    </form>
    </div>
    <div v-show="onglet === 'email'" id="ntf-p-email" role="tabpanel" aria-labelledby="ntf-tab-email">
    <form class="card narrow" id="ntf-email" ref="mail" @submit.prevent="enregistrerMail">
      <h2>E-mail</h2>
      <p class="small" id="ntf-mail-state"><span v-if="v?.email.configured" class="ok-t"><Icone n="ok" />Envoi par <b>{{ v.email.host }}</b>, expéditeur {{ v.email.fromAddress }}</span><template v-else-if="v">Aucun serveur d'envoi renseigné.</template></p>
      <div class="form-grid">
        <label>Serveur d'envoi (SMTP)<input name="host" placeholder="ex. smtp.gmail.com" autocomplete="off" spellcheck="false"></label>
        <label>Sécurité<select name="secure" @change="securite = $event.target.value"><option value="starttls">STARTTLS (port 587)</option><option value="tls">SSL/TLS (port 465)</option><option value="none">Aucune (port 25, sans mot de passe)</option></select></label>
      </div>
      <div class="form-grid">
        <label>Port<input name="port" type="number" min="1" max="65535" inputmode="numeric" :placeholder="PORTS[securite]"></label>
        <label>Identifiant<input name="username" autocomplete="off" spellcheck="false" placeholder="ex. alertes@monecole.sn"></label>
      </div>
      <label>Mot de passe<input name="password" type="password" autocomplete="new-password" :placeholder="v?.email.hasPassword ? '•••••••• (inchangé si vide)' : ''"></label>
      <div class="form-grid">
        <label>Adresse de l'expéditeur<input name="fromAddress" type="email" placeholder="ex. alertes@monecole.sn" spellcheck="false"></label>
        <label>Nom affiché<input name="fromName" maxlength="60" placeholder="Yaxaanaal"></label>
      </div>
      <p class="hint">Gmail : activez la validation en deux étapes du compte, puis créez un « mot de passe d'application » et saisissez-le ici. Le mot de passe reste sur la passerelle, n'est jamais réaffiché et ne part que chiffré (SSL/TLS ou STARTTLS).</p>
      <p class="form-err" :hidden="!sm.erreur">{{ sm.erreur }}</p>
      <div class="form-actions"><button class="btn-primary" :disabled="Boolean(sm.attente)">{{ sm.attente || 'Enregistrer' }}</button><BoutonConfirme class="btn-ghost btn-danger" id="ntf-mail-remove" confirm="Confirmer le retrait" :hidden="!v?.email.configured" @ok="retirerCanal('email')">Retirer</BoutonConfirme></div>
    </form>
    </div>
  </section>
</template>

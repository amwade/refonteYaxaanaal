// Lecteur vidéo en direct <yax-video src="/api/cameras/<id>/live?stream=main|sub" [controls]>.
// S'appuie sur le lecteur de go2rtc (VideoRTC, servi par la passerelle sous /go2rtc/video-rtc.js),
// adapté au tableau de bord : textes en français, aucun serveur STUN public (réseau local),
// vidéo coupée quand elle sort de l'écran ou que l'onglet est caché.
// Émet l'événement « yax-live » (bulles) : detail = { state: 'connecting'|'playing'|'error', mode: 'WebRTC'|'MSE' }.

// Messages d'erreur de go2rtc (en anglais) → texte affiché
function explain(raw) {
  const s = String(raw || '');
  if (/\b401\b|unauthori[sz]ed|wrong user|user\/pass|password|authenticat/i.test(s)) return 'mot de passe refusé par la caméra';
  if (/codecs? not match|unsupported codec|codec/i.test(s)) return 'codec vidéo non lu par ce navigateur (souvent H.265) : réglez le flux de la caméra en H.264';
  if (/timeout|refused|no route|unreachable|EOF|reset/i.test(s)) return 'la caméra ne répond pas';
  if (/\b404\b|not found/i.test(s)) return 'flux introuvable sur la caméra';
  return s.replace(/rtsp:\/\/[^@\s]*@/gi, 'rtsp://').slice(0, 160);
}

export function defineYaxVideo(VideoRTC) {
  if (customElements.get('yax-video')) return;

  class YaxVideo extends VideoRTC {
    constructor() {
      super();
      this.mode = 'webrtc,mse';
      this.pcConfig = { bundlePolicy: 'max-bundle', iceServers: [], sdpSemantics: 'unified-plan' };
      this.visibilityThreshold = 0.05;
    }

    connectedCallback() {
      super.connectedCallback();
      const src = this.getAttribute('src');
      if (src && !this.wsURL) this.src = src;
    }

    oninit() {
      super.oninit();
      this.video.controls = this.hasAttribute('controls');
      this.video.muted = true; // lecture automatique autorisée par les navigateurs seulement sans le son
      this.msg = document.createElement('span');
      this.msg.className = 'live-msg';
      this.appendChild(this.msg);
      this.video.addEventListener('playing', () => this.setState('playing'));
    }

    setState(state, text = '') {
      if (state === 'error' && this.dataset.state === 'playing') return; // l'autre mode de lecture a pris le relais
      this.dataset.state = state;
      if (this.msg) { this.msg.textContent = text; this.msg.hidden = state === 'playing'; }
      const mode = this.pcState === WebSocket.OPEN ? 'WebRTC' : 'MSE';
      this.dispatchEvent(new CustomEvent('yax-live', { bubbles: true, detail: { state, mode } }));
    }

    onconnect() {
      const started = super.onconnect();
      if (started && this.dataset.state !== 'playing') this.setState('connecting', 'Connexion au flux vidéo…');
      return started;
    }

    onopen() {
      const modes = super.onopen();
      this.onmessage.yax = (msg) => { if (msg.type === 'error') this.setState('error', `Flux indisponible : ${explain(msg.value)}`); };
      return modes;
    }

    onclose() {
      const again = super.onclose();
      if (again && this.pcState !== WebSocket.OPEN) this.setState('connecting', 'Connexion interrompue, nouvelle tentative…');
      return again;
    }
  }

  customElements.define('yax-video', YaxVideo);
}

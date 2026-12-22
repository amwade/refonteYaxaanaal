'use strict';
// Commandes d'une caméra : orientation et zoom (PTZ), positions enregistrées, réglages d'image.
// Deux pilotes : ONVIF (service PTZ, toutes marques) et ISAPI (Hikvision, HiLook, Ezviz), qui reste possible quand la caméra
// n'a été ajoutée que par son flux RTSP (ONVIF désactivé, réglage d'usine des Hikvision).

const PRESET_MAX = 32; // au-delà, les Hikvision réservent des numéros à des fonctions (33 : retournement, etc.)
const TPTZ = 'xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl"';

const isapiCapable = (cfg) => /hikvision|hilook|ezviz/i.test(`${cfg.brandHint || ''} ${cfg.manufacturer || ''}`);
const vitesse = (v) => Math.max(-1, Math.min(1, Number(v) || 0));
const nonPris = () => Object.assign(new Error("Cette caméra n'est pas orientable"), { status: 409 });

module.exports = ({ elements, text, attr, xesc }) => {
  const pathOf = (x) => { try { const u = new URL(x); return u.pathname + u.search; } catch { return null; } };

  // ---------- ISAPI ----------
  const BASE = '/ISAPI/PTZCtrl/channels/1';
  const isapi = {
    // null : la caméra répond mais n'a ni moteur ni zoom commandable
    async detect(cam) {
      const r = await cam.isapi('GET', `${BASE}/capabilities`, null, { tolerer: true });
      if (r.status !== 200) return null;
      const pan = /<ContinuousPanTiltSpace\b/.test(r.body), zoom = /<ContinuousZoomSpace\b/.test(r.body);
      return pan || zoom ? { pan, zoom } : null;
    },
    move(cam, { pan, tilt, zoom }) {
      const v = (x) => Math.round(vitesse(x) * 100);
      return cam.isapi('PUT', `${BASE}/continuous`, `<PTZData><pan>${v(pan)}</pan><tilt>${v(tilt)}</tilt><zoom>${v(zoom)}</zoom></PTZData>`);
    },
    stop(cam) { return this.move(cam, { pan: 0, tilt: 0, zoom: 0 }); },
    async presets(cam) {
      const r = await cam.isapi('GET', `${BASE}/presets`);
      return elements(r.body, 'PTZPreset').map((p) => ({ id: text(p.body, 'id'), name: text(p.body, 'presetName'), enabled: text(p.body, 'enabled') !== 'false' }))
        .filter((p) => p.enabled && Number(p.id) >= 1 && Number(p.id) <= PRESET_MAX).map(({ id, name }) => ({ id, name: name || `Position ${id}` }));
    },
    goto(cam, id) { return cam.isapi('PUT', `${BASE}/presets/${Number(id)}/goto`); },
    async save(cam, name) {
      const pris = new Set((await this.presets(cam)).map((p) => Number(p.id)));
      let id = 1;
      while (pris.has(id)) id++;
      if (id > PRESET_MAX) throw Object.assign(new Error(`${PRESET_MAX} positions au plus : effacez-en une`), { status: 409 });
      await cam.isapi('PUT', `${BASE}/presets/${id}`, `<PTZPreset><enabled>true</enabled><id>${id}</id><presetName>${xesc(name)}</presetName></PTZPreset>`);
      return String(id);
    },
    remove(cam, id) { return cam.isapi('DELETE', `${BASE}/presets/${Number(id)}`); }
  };

  // ---------- ONVIF ----------
  async function serviceOnvif(c) {
    const xml = await c.call('/onvif/device_service', '<tds:GetCapabilities><tds:Category>All</tds:Category></tds:GetCapabilities>');
    const e = elements(xml, 'PTZ')[0];
    const path = e && pathOf(text(e.body, 'XAddr'));
    if (!path) return null;
    const media = await c.mediaPath();
    const profils = await c.call(media, '<trt:GetProfiles/>');
    for (const p of elements(profils, 'Profiles')) {
      const conf = elements(p.body, 'PTZConfiguration')[0];
      if (!conf) continue;
      const zoom = /DefaultContinuousZoomVelocitySpace|ZoomLimits/.test(conf.body), pan = /DefaultContinuousPanTiltVelocitySpace|PanTiltLimits/.test(conf.body);
      return { path, token: attr(p.attrs, 'token'), pan: pan || !zoom, zoom };
    }
    return null;
  }
  const onvif = {
    async service(cam) {
      if (cam.ptzService === undefined) cam.ptzService = await cam.onvifCall(serviceOnvif, "l'orientation n'est pas accessible");
      return cam.ptzService;
    },
    async detect(cam) { const s = await this.service(cam); return s && { pan: s.pan, zoom: s.zoom }; },
    async call(cam, corps) {
      const s = await this.service(cam);
      if (!s) throw nonPris();
      return cam.onvifCall((c) => c.call(s.path, corps(`<tptz:ProfileToken>${xesc(s.token)}</tptz:ProfileToken>`)), "l'orientation n'est pas accessible");
    },
    // Timeout : la caméra s'arrête d'elle-même si la passerelle disparaît avant d'avoir envoyé l'arrêt
    move(cam, { pan, tilt, zoom }) {
      return this.call(cam, (p) => `<tptz:ContinuousMove ${TPTZ}>${p}<tptz:Velocity><tt:PanTilt x="${vitesse(pan)}" y="${vitesse(tilt)}"/>` +
        `<tt:Zoom x="${vitesse(zoom)}"/></tptz:Velocity><tptz:Timeout>PT3S</tptz:Timeout></tptz:ContinuousMove>`);
    },
    stop(cam) { return this.call(cam, (p) => `<tptz:Stop ${TPTZ}>${p}<tptz:PanTilt>true</tptz:PanTilt><tptz:Zoom>true</tptz:Zoom></tptz:Stop>`); },
    async presets(cam) {
      const xml = await this.call(cam, (p) => `<tptz:GetPresets ${TPTZ}>${p}</tptz:GetPresets>`);
      return elements(xml, 'Preset').map((e, i) => ({ id: attr(e.attrs, 'token'), name: text(e.body, 'Name') || `Position ${i + 1}` })).filter((p) => p.id).slice(0, PRESET_MAX);
    },
    goto(cam, id) { return this.call(cam, (p) => `<tptz:GotoPreset ${TPTZ}>${p}<tptz:PresetToken>${xesc(id)}</tptz:PresetToken></tptz:GotoPreset>`); },
    async save(cam, name) {
      const xml = await this.call(cam, (p) => `<tptz:SetPreset ${TPTZ}>${p}<tptz:PresetName>${xesc(name)}</tptz:PresetName></tptz:SetPreset>`);
      return text(xml, 'PresetToken');
    },
    remove(cam, id) { return this.call(cam, (p) => `<tptz:RemovePreset ${TPTZ}>${p}<tptz:PresetToken>${xesc(id)}</tptz:PresetToken></tptz:RemovePreset>`); }
  };

  return { isapi, onvif };
};

module.exports.isapiCapable = isapiCapable;
module.exports.PRESET_MAX = PRESET_MAX;

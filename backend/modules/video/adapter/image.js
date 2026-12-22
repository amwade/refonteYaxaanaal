'use strict';
// Réglages d'image d'une caméra (service Imaging d'ONVIF) : luminosité, contraste, saturation, netteté, filtre infrarouge.
const NOMS = { brightness: 'Brightness', saturation: 'ColorSaturation', contrast: 'Contrast', irCut: 'IrCutFilter', sharpness: 'Sharpness' };
const NIVEAUX = ['brightness', 'contrast', 'saturation', 'sharpness'];
const TIMG = 'xmlns:timg="http://www.onvif.org/ver20/imaging/wsdl"';

// outils : lecture XML de l'adaptateur caméra
module.exports = ({ elements, text, attr, xesc }) => {
  const pathOf = (x) => { try { const u = new URL(x); return u.pathname + u.search; } catch { return null; } };

  async function imagingPath(c, devicePath) {
    try {
      const xml = await c.call(devicePath, '<tds:GetCapabilities><tds:Category>All</tds:Category></tds:GetCapabilities>');
      const e = elements(xml, 'Imaging')[0];
      const p = e && pathOf(text(e.body, 'XAddr'));
      if (p) return p;
    } catch (e) { if (e.notAuthorized) throw e; }
    try {
      const xml = await c.call(devicePath, '<tds:GetServices><tds:IncludeCapability>false</tds:IncludeCapability></tds:GetServices>');
      for (const s of elements(xml, 'Service')) {
        if (/ver20\/imaging\/wsdl/.test(text(s.body, 'Namespace') || '')) { const p = pathOf(text(s.body, 'XAddr')); if (p) return p; }
      }
    } catch (e) { if (e.notAuthorized) throw e; }
    return '/onvif/Imaging';
  }

  // Source vidéo du premier profil : c'est elle que les réglages d'image visent
  async function videoSource(c) {
    const media = await c.mediaPath();
    const xml = await c.call(media, '<trt:GetProfiles/>');
    for (const p of elements(xml, 'Profiles')) {
      const conf = elements(p.body, 'VideoSourceConfiguration')[0];
      const token = conf && text(conf.body, 'SourceToken');
      if (token) return token;
    }
    throw new Error("La caméra n'indique pas sa source vidéo : réglages d'image indisponibles");
  }

  const source = (token) => `<timg:VideoSourceToken>${xesc(token)}</timg:VideoSourceToken>`;

  // Valeurs actuelles et bornes annoncées par la caméra : seuls les réglages qu'elle déclare sont proposés
  async function lire(c, path, token) {
    const actuel = await c.call(path, `<timg:GetImagingSettings ${TIMG}>${source(token)}</timg:GetImagingSettings>`);
    const options = await c.call(path, `<timg:GetOptions ${TIMG}>${source(token)}</timg:GetOptions>`);
    const s = (elements(actuel, 'ImagingSettings')[0] || { body: '' }).body;
    const o = (elements(options, 'ImagingOptions')[0] || { body: '' }).body;
    const niveaux = [];
    for (const key of NIVEAUX) {
      const bornes = elements(o, NOMS[key])[0];
      const valeur = text(s, NOMS[key]);
      if (!bornes || valeur === null) continue;
      const min = Number(text(bornes.body, 'Min')), max = Number(text(bornes.body, 'Max'));
      if (![min, max, Number(valeur)].every(Number.isFinite) || max <= min) continue;
      niveaux.push({ key, value: Number(valeur), min, max });
    }
    const modes = elements(o, 'IrCutFilterModes').map((e) => e.body.trim()).filter((m) => ['ON', 'OFF', 'AUTO'].includes(m));
    const irCut = text(s, NOMS.irCut);
    return { niveaux, irCut: modes.length && irCut ? { value: irCut, modes } : null };
  }

  // Seuls les réglages donnés sont envoyés, dans l'ordre du schéma ONVIF ; gardés après un redémarrage de la caméra
  function ecrire(c, path, token, valeurs) {
    const corps = Object.keys(NOMS).filter((k) => valeurs[k] !== undefined)
      .map((k) => `<tt:${NOMS[k]}>${xesc(String(valeurs[k]))}</tt:${NOMS[k]}>`).join('');
    return c.call(path, `<timg:SetImagingSettings ${TIMG}>${source(token)}<timg:ImagingSettings>${corps}</timg:ImagingSettings>` +
      '<timg:ForcePersistence>true</timg:ForcePersistence></timg:SetImagingSettings>');
  }

  // ---------- Hikvision sans ONVIF (ISAPI) : niveaux de 0 à 100, filtre infrarouge jour, nuit ou automatique ----------
  const CANAL = '/ISAPI/Image/channels/1';
  const PIECES = { color: { brightness: 'brightnessLevel', contrast: 'contrastLevel', saturation: 'saturationLevel' },
    sharpness: { sharpness: 'SharpnessLevel' }, IrcutFilter: { irCut: 'IrcutFilterType' } };
  const IR = { day: 'ON', night: 'OFF', auto: 'AUTO' };
  const balise = (xml, nom) => new RegExp(`(<(?:[\\w.-]+:)?${nom}\\b[^>]*>)([^<]*)(</)`);

  async function isapiLire(cam) {
    const niveaux = [];
    let irCut = null;
    for (const [piece, champs] of Object.entries(PIECES)) {
      const r = await cam.isapi('GET', `${CANAL}/${piece}`, null, { tolerer: true });
      if (r.status !== 200) continue;
      for (const [key, nom] of Object.entries(champs)) {
        const v = text(r.body, nom);
        if (v === null) continue;
        if (key === 'irCut') { if (IR[v]) irCut = { value: IR[v], modes: ['ON', 'OFF', 'AUTO'] }; }
        else if (Number.isFinite(Number(v))) niveaux.push({ key, value: Number(v), min: 0, max: 100 });
      }
    }
    return { niveaux: ['brightness', 'contrast', 'saturation', 'sharpness'].flatMap((k) => niveaux.filter((n) => n.key === k)), irCut };
  }

  // Le document lu est renvoyé avec les seules valeurs changées : les autres réglages de la caméra restent
  async function isapiEcrire(cam, valeurs) {
    for (const [piece, champs] of Object.entries(PIECES)) {
      const voulus = Object.entries(champs).filter(([key]) => valeurs[key] !== undefined);
      if (!voulus.length) continue;
      let { body } = await cam.isapi('GET', `${CANAL}/${piece}`);
      for (const [key, nom] of voulus) {
        const v = key === 'irCut' ? Object.keys(IR).find((k) => IR[k] === valeurs[key]) : String(Math.round(valeurs[key]));
        body = body.replace(balise(body, nom), (m, a, b, c) => `${a}${v}${c}`);
      }
      await cam.isapi('PUT', `${CANAL}/${piece}`, body);
    }
  }

  return { imagingPath, videoSource, lire, ecrire, isapiLire, isapiEcrire };
};

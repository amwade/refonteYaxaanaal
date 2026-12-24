// Photo choisie sur le poste : recadrée si besoin, réduite et réencodée en JPEG ≤ 200 ko (limite des terminaux)
export async function photoDepuisFichier(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Choisissez une image (JPEG, PNG…)');
  const img = await new Promise((ok, ko) => {
    const url = URL.createObjectURL(file), i = new Image();
    i.onload = () => { URL.revokeObjectURL(url); ok(i); };
    i.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Image illisible')); };
    i.src = url;
  });
  if (img.naturalWidth < 120 || img.naturalHeight < 120) throw new Error('Photo trop petite : 120 × 120 pixels au moins, visage bien visible');
  // Portrait plus haut que 4/3 : on garde le haut de l'image, là où se trouve le visage
  const w = img.naturalWidth, h = Math.min(img.naturalHeight, Math.round(w * 4 / 3));
  for (const max of [640, 480, 360]) {
    const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, w, h, 0, 0, c.width, c.height);
    for (const q of [0.88, 0.8, 0.7, 0.6]) {
      const data = c.toDataURL('image/jpeg', q);
      if ((data.length - 23) * 0.75 <= 195 * 1024) return data;
    }
  }
  throw new Error('Photo impossible à réduire sous 200 ko');
}

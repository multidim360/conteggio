// Configurazione (planimetrie con immagine e settori) da e verso file JSON.
const APP = 'conta-presenze';
const isId = k => /^[A-Za-z0-9]{1,40}$/.test(k);
const isNum = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;

export const buildConfig = (plans, images, sectors) =>
  JSON.stringify({ app: APP, version: 1, plans, images, sectors });

// Il nome scelto, senza i caratteri che i file non ammettono.
export function jsonName(v) {
  const base = String(v ?? '').replace(/\.json$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim().slice(0, 100);
  return base ? `${base}.json` : null;
}

// Accetta solo ciò che l'app sa disegnare: il file potrebbe essere stato modificato a mano.
export function parseConfig(text) {
  const bad = why => { throw new Error(why); };
  let d;
  try { d = JSON.parse(text); } catch { bad('non è un file JSON valido'); }
  if (d?.app !== APP || d.version !== 1 || !d.plans) bad('non è una configurazione di Gestore Presenze');
  const plans = {}, images = {}, sectors = {};
  for (const [id, p] of Object.entries(d.plans)) {
    const name = String(p?.name ?? '').trim().slice(0, 80);
    const img = d.images?.[id];
    if (!isId(id) || !name || !isNum(p.w, 1, 10000) || !isNum(p.h, 1, 10000)) bad('planimetria non valida');
    if (typeof img !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img) || img.length > 3_000_000)
      bad(`immagine mancante o non valida in "${name}"`);
    plans[id] = { name, w: p.w, h: p.h, rot: [90, 180, 270].includes(p.rot) ? p.rot : 0 };
    if (isNum(p.order, 0, 1000)) plans[id].order = p.order;
    if (/^#[0-9a-f]{6}$/i.test(p.color)) plans[id].color = p.color;
    images[id] = img;
  }
  if (!Object.keys(plans).length) bad('il file non contiene planimetrie');
  for (const [id, s] of Object.entries(d.sectors || {})) {
    const name = String(s?.name ?? '').trim().slice(0, 80);
    const points = s?.points;
    if (!isId(id) || !name || !Object.hasOwn(plans, s.planId) || !Array.isArray(points) || points.length < 3 || points.length > 500
      || !points.every(p => Array.isArray(p) && p.length === 2 && p.every(v => isNum(v, 0, 1)))) bad('settore non valido');
    sectors[id] = { planId: s.planId, name, points,
      capacity: isNum(s.capacity, 0, 100000) ? Math.round(s.capacity) : 0,
      color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#1f6feb' };
    if (Array.isArray(s.label) && s.label.length === 2 && s.label.every(v => isNum(v, 0, 1))) sectors[id].label = s.label;
  }
  return { plans, images, sectors };
}

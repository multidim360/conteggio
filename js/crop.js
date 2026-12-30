// Ritaglio della planimetria: si sceglie il riquadro sull'immagine come la si vede (ruotata),
// poi settori ed etichette vengono ricalcolati sulla nuova immagine.
import { h, toast } from './ui.js?v=3.1';

// Riquadro sullo schermo -> riquadro sull'immagine non ruotata (valori da 0 a 1).
export function unrotate(r, rot) {
  if (rot === 90) return { x: r.y, y: 1 - r.x - r.w, w: r.h, h: r.w };
  if (rot === 180) return { x: 1 - r.x - r.w, y: 1 - r.y - r.h, w: r.w, h: r.h };
  if (rot === 270) return { x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w };
  return { ...r };
}

// Nuovi punti dei settori dopo il ritaglio; `outside` elenca quelli che resterebbero tagliati.
export function cropSectors(sectors, box) {
  const clamp = v => Math.min(1, Math.max(0, v));
  const move = ([x, y]) => [clamp((x - box.x) / box.w), clamp((y - box.y) / box.h)];
  const e = 0.005;
  const outside = sectors.filter(s => s.points.some(([x, y]) =>
    x < box.x - e || y < box.y - e || x > box.x + box.w + e || y > box.y + box.h + e)).map(s => s.name);
  return { outside, moved: sectors.map(s => ({ id: s.id, points: s.points.map(move), label: s.label ? move(s.label) : null })) };
}

async function loadImg(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

export async function cutImage(src, box) {
  const img = await loadImg(src);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * box.w));
  c.height = Math.max(1, Math.round(img.naturalHeight * box.h));
  c.getContext('2d').drawImage(img, img.naturalWidth * box.x, img.naturalHeight * box.y,
    img.naturalWidth * box.w, img.naturalHeight * box.h, 0, 0, c.width, c.height);
  for (let q = 0.92; ; q -= 0.1) {
    const data = c.toDataURL('image/jpeg', q);
    if (data.length < 900_000 || q < 0.5) return { data, w: c.width, h: c.height };
  }
}

// Finestra di ritaglio. `done` riceve il riquadro scelto, riferito all'immagine non ruotata.
export async function cropDialog(src, rot, done) {
  const img = await loadImg(src);
  const turned = rot % 180 !== 0;
  const canvas = h('canvas');
  canvas.width = turned ? img.naturalHeight : img.naturalWidth;
  canvas.height = turned ? img.naturalWidth : img.naturalHeight;
  const g = canvas.getContext('2d');
  g.translate(canvas.width / 2, canvas.height / 2);
  g.rotate(rot * Math.PI / 180);
  g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

  let r = { x: 0, y: 0, w: 1, h: 1 }, drag = null;
  const MIN = 0.05;
  const frame = h('div', { class: 'cropframe' }, ['nw', 'ne', 'sw', 'se'].map(k => h('i', { 'data-k': k, class: k })));
  const stage = h('div', { class: 'cropstage' }, canvas, frame);
  const draw = () => Object.assign(frame.style, { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });
  const at = e => {
    const b = stage.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
  };
  frame.addEventListener('pointerdown', e => {
    e.preventDefault();
    frame.setPointerCapture(e.pointerId);
    drag = { k: e.target.dataset.k, p: at(e), r: { ...r } };
  });
  frame.addEventListener('pointermove', e => {
    if (!drag) return;
    const [px, py] = at(e), dx = px - drag.p[0], dy = py - drag.p[1], s = drag.r;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    if (!drag.k) r = { ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) };
    else {
      let [left, top, right, bottom] = [s.x, s.y, s.x + s.w, s.y + s.h];
      if (drag.k.includes('w')) left = clamp(left + dx, 0, right - MIN); else right = clamp(right + dx, left + MIN, 1);
      if (drag.k.includes('n')) top = clamp(top + dy, 0, bottom - MIN); else bottom = clamp(bottom + dy, top + MIN, 1);
      r = { x: left, y: top, w: right - left, h: bottom - top };
    }
    draw();
  });
  for (const type of ['pointerup', 'pointercancel']) frame.addEventListener(type, () => { drag = null; });

  const close = () => dialog.remove();
  const dialog = h('div', { class: 'cropdialog', role: 'dialog', 'aria-label': 'Ritaglia planimetria' },
    h('div', { class: 'card' },
      h('h3', {}, 'Ritaglia planimetria'),
      h('p', { class: 'muted' }, 'Trascina gli angoli o sposta il riquadro sulla parte da tenere.'),
      stage,
      h('div', { class: 'row wrap' },
        h('button', { type: 'button', class: 'primary', onclick: async () => {
          if (r.w > 0.999 && r.h > 0.999) return toast('Riduci il riquadro per ritagliare');
          if (await done(unrotate(r, rot))) close();
        } }, 'Ritaglia'),
        h('button', { type: 'button', onclick: close }, 'Annulla'))));
  draw();
  document.body.append(dialog);
  return close;
}

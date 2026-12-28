// Piccole funzioni condivise. I testi passano sempre da textContent (niente HTML iniettato).
export function h(tag, props = {}, ...children) {
  const svg = ['svg', 'polygon', 'polyline', 'circle', 'text', 'image', 'g'].includes(tag);
  const el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter(c => c != null && c !== false));
  return el;
}

let toastTimer;
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidden = true, 3500);
}

export const sorted = obj => Object.entries(obj || {})
  .map(([id, v]) => ({ id, ...v }))
  .sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }));

export function totals(state) {
  const sectors = sorted(state.sectors);
  const sum = list => list.reduce((t, s) => t + (state.counts?.[s.id]?.n || 0), 0);
  const cap = list => list.reduce((t, s) => t + (s.capacity || 0), 0);
  return {
    sectors,
    all: sum(sectors),
    capacity: cap(sectors),
    counted: sectors.filter(s => state.counts?.[s.id]).length,
    plans: sorted(state.plans).map(p => {
      const list = sectors.filter(s => s.planId === p.id);
      return { ...p, sectors: list, total: sum(list), capacity: cap(list) };
    })
  };
}

export function ago(ts) {
  if (!ts) return 'non ancora contato';
  const d = new Date(ts);
  const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? `alle ${time}` : `il ${d.toLocaleDateString('it-IT')} alle ${time}`;
}

// ---- Colori dei settori
export const PALETTE = ['#1f6feb', '#1a7f4b', '#d97706', '#c0362c', '#7c3aed', '#0891b2', '#db2777', '#65a30d'];
export const colorOf = s => /^#[0-9a-f]{6}$/i.test(s?.color || '') ? s.color : PALETTE[0];

// ---- Timer del conteggio: finestra [start, end) in millisecondi, entrambi facoltativi
function dur(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(t / 86400), hh = Math.floor(t % 86400 / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
  return d ? `${d} g ${hh} h` : hh ? `${hh} h ${String(m).padStart(2, '0')} min`
    : m ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`;
}
function whenText(ms) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `alle ${time}`
    : `${d.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })} alle ${time}`;
}
export function windowText(set, now) {
  const start = set?.start ?? null, end = set?.end ?? null;
  if (start != null && now < start)
    return { open: false, cls: 'wait', text: `Il conteggio inizia ${whenText(start)} (tra ${dur(start - now)})` };
  if (end != null && now >= end)
    return { open: false, cls: 'closed', text: `Conteggio chiuso ${whenText(end)}: i numeri sono bloccati` };
  return { open: true, cls: 'open',
    text: end != null ? `Conteggio aperto: si chiude ${whenText(end)} (tra ${dur(end - now)})` : 'Conteggio aperto' };
}

// ---- Rotazione: i punti dei settori restano sempre nel riferimento dell'immagine originale.
// La rotazione (0/90/180/270 gradi, in senso orario) è solo un modo di vederla.
const fwd = (rot, [x, y]) => rot === 90 ? [1 - y, x] : rot === 180 ? [1 - x, 1 - y] : rot === 270 ? [y, 1 - x] : [x, y];
const inv = (rot, [x, y]) => rot === 90 ? [y, 1 - x] : rot === 180 ? [1 - x, 1 - y] : rot === 270 ? [1 - y, x] : [x, y];

// Planimetria con i settori sovrapposti. Le coordinate dei punti sono relative (0..1).
export function planMap({ plan, image, sectors, counts, selected, draft, onSector, onPoint, onDrag }) {
  const rot = [90, 180, 270].includes(plan.rot) ? plan.rot : 0;
  const sw = rot % 180 ? plan.h : plan.w, sh = rot % 180 ? plan.w : plan.h;
  const unit = Math.max(sw, sh) / 100;
  const at = p => { const [x, y] = fwd(rot, p); return [x * sw, y * sh]; };
  const px = pts => pts.map(p => at(p).join(',')).join(' ');
  const svg = h('svg', { viewBox: `0 0 ${sw} ${sh}`, class: 'map' + (draft ? ' drawing' : '') });
  if (image) {
    const t = rot === 90 ? `translate(${plan.h},0) rotate(90)` : rot === 180 ? `translate(${plan.w},${plan.h}) rotate(180)`
      : rot === 270 ? `translate(0,${plan.w}) rotate(270)` : null;
    svg.append(h('image', { href: image, width: plan.w, height: plan.h, transform: t }));
  }
  const toPoint = e => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return inv(rot, [Math.min(1, Math.max(0, p.x / sw)), Math.min(1, Math.max(0, p.y / sh))]);
  };
  for (const s of sectors) {
    const c = counts?.[s.id];
    const full = s.capacity && (c?.n || 0) >= s.capacity;
    const col = colorOf(s);
    const [cx, cy] = [0, 1].map(i => s.points.reduce((t, p) => t + at(p)[i], 0) / s.points.length);
    svg.append(h('g', {
      class: ['sector', s.id === selected && 'selected', c && 'counted', full && 'full'].filter(Boolean).join(' '),
      onclick: onSector && !draft ? () => onSector(s.id) : null
    },
      h('polygon', { points: px(s.points), fill: col, stroke: col }),
      h('text', { x: cx, y: cy - unit * 0.6, 'font-size': unit * 2.6 }, s.name),
      h('text', { x: cx, y: cy + unit * 3.2, 'font-size': unit * 4, class: 'n' }, c ? String(c.n) : '–')
    ));
  }
  if (draft) {
    svg.append(h('polyline', { points: px(draft), class: 'draft' }));
    draft.forEach(p => { const [x, y] = at(p); svg.append(h('circle', { cx: x, cy: y, r: unit * 0.8, class: 'vertex' })); });
    svg.addEventListener('click', e => onPoint(toPoint(e)));
  }
  const sel = sectors.find(s => s.id === selected);
  if (sel && onDrag && !draft) {
    sel.points.forEach((p, i) => {
      const [x, y] = at(p);
      const dot = h('circle', { cx: x, cy: y, r: unit * 1.2, class: 'vertex handle' });
      let last = null;
      dot.addEventListener('pointerdown', e => { e.preventDefault(); dot.setPointerCapture(e.pointerId); last = p; });
      dot.addEventListener('pointermove', e => {
        if (!last) return;
        last = toPoint(e);
        const [nx, ny] = at(last);
        dot.setAttribute('cx', nx);
        dot.setAttribute('cy', ny);
      });
      dot.addEventListener('pointerup', e => {
        if (!last) return;
        const end = toPoint(e);
        last = null;
        onDrag(sel.id, sel.points.map((q, j) => j === i ? end : q));
      });
      svg.append(dot);
    });
  }
  return svg;
}

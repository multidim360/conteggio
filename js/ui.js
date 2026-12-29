// Piccole funzioni condivise. I testi passano sempre da textContent (niente HTML iniettato).
export function h(tag, props = {}, ...children) {
  const svg = ['svg', 'polygon', 'polyline', 'circle', 'text', 'image', 'g', 'rect'].includes(tag);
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
    plans: sorted(state.plans).sort((a, b) => (a.order ?? 1e6) - (b.order ?? 1e6)).map(p => {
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

// ---- Tab dei piani
const hex = c => /^#[0-9a-f]{6}$/i.test(c || '');
const inkOn = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * 299 + (n >> 8 & 255) * 587 + (n & 255) * 114 > 150000 ? '#111' : '#fff'; };

export const planTab = (p, active, onclick) => h('button', {
  type: 'button', 'data-plan': p.id, onclick,
  class: [active && 'active', hex(p.color) && 'colored'].filter(Boolean).join(' ') || null,
  style: hex(p.color) ? `--tab:${p.color};--tabink:${inkOn(p.color)}` : null
}, p.name);

// Riordino dei tab trascinandoli (mouse e dito). Un semplice tocco resta un clic.
// Durante il trascinamento nav.dataset.dragging dice di non ridisegnare i tab.
export function sortableTabs(nav, onDrop) {
  nav.classList.add('sortable');
  nav.addEventListener('pointerdown', e => {
    const tab = e.target.closest('[data-plan]');
    if (!tab || e.button) return;
    const { clientX: x0, clientY: y0, pointerId } = e;
    const ids = () => [...nav.querySelectorAll('[data-plan]')].map(b => b.dataset.plan);
    const before = ids().join();
    let dragging = false;
    const move = ev => {
      if (ev.pointerId !== pointerId) return;
      if (!dragging) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
        dragging = true;
        nav.dataset.dragging = '1';
        tab.classList.add('dragged');
      }
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-plan]');
      if (!over || over === tab || over.parentNode !== nav) return;
      const forward = tab.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING;
      nav.insertBefore(tab, forward ? over.nextSibling : over);
    };
    const end = ev => {
      if (ev.pointerId !== pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      if (!dragging) return;
      // Il rilascio non deve valere anche come clic sul tab.
      const swallow = c => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', swallow, true);
      setTimeout(() => removeEventListener('click', swallow, true));
      delete nav.dataset.dragging;
      tab.classList.remove('dragged');
      const after = ids();
      onDrop(after.join() === before ? null : after);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  });
}

// ---- Rotazione: i punti dei settori restano sempre nel riferimento dell'immagine originale.
// La rotazione (0/90/180/270 gradi, in senso orario) è solo un modo di vederla.
const fwd = (rot, [x, y]) => rot === 90 ? [1 - y, x] : rot === 180 ? [1 - x, 1 - y] : rot === 270 ? [y, 1 - x] : [x, y];
const inv = (rot, [x, y]) => rot === 90 ? [y, 1 - x] : rot === 180 ? [1 - x, 1 - y] : rot === 270 ? [1 - y, x] : [x, y];

// Planimetria con i settori sovrapposti. Le coordinate dei punti sono relative (0..1).
export function planMap({ plan, image, sectors, counts, selected, draft, onSector, onPoint, onDrag, onLabel }) {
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
    // L'etichetta sta al centro, oppure dove l'ha trascinata l'amministratore.
    const [lx, ly] = s.label ? at(s.label) : [cx, cy];
    const movable = onLabel && !draft && s.id === selected;
    const label = h('g', { class: movable ? 'label movable' : 'label' },
      movable && h('rect', { x: lx - unit * 6, y: ly - unit * 3.6, width: unit * 12, height: unit * 8, rx: unit }),
      h('text', { x: lx, y: ly - unit * 0.6, 'font-size': unit * 2.6 }, s.name),
      h('text', { x: lx, y: ly + unit * 3.2, 'font-size': unit * 4, class: 'n' }, c ? String(c.n) : '–'));
    if (movable) {
      const svgPoint = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      let from = null;
      label.addEventListener('pointerdown', e => { e.preventDefault(); label.setPointerCapture(e.pointerId); from = svgPoint(e); });
      label.addEventListener('pointermove', e => {
        if (!from) return;
        const p = svgPoint(e);
        label.setAttribute('transform', `translate(${p.x - from.x},${p.y - from.y})`);
      });
      label.addEventListener('pointerup', e => {
        if (!from) return;
        const p = svgPoint(e), dx = p.x - from.x, dy = p.y - from.y;
        from = null;
        if (Math.hypot(dx, dy) < unit / 2) return;
        const clamp = v => Math.min(1, Math.max(0, v));
        onLabel(s.id, inv(rot, [clamp((lx + dx) / sw), clamp((ly + dy) / sh)]));
      });
      label.addEventListener('click', e => e.stopPropagation());
    }
    const group = h('g', {
      class: ['sector', s.id === selected && 'selected', c && 'counted', full && 'full'].filter(Boolean).join(' '),
      onclick: onSector && !draft ? () => onSector(s.id) : null
    },
      h('polygon', { points: px(s.points), fill: col, stroke: col }),
      label
    );
    svg.append(group);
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

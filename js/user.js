import { h, toast, totals, ago, planMap } from './ui.js';
import { phase } from './schedule.js';

export async function userView(root, store, sectorId, onLost) {
  const state = { plans: {}, sectors: {}, counts: {}, schedules: {} };
  const images = {};
  let planId = null, selected = sectorId || null, ready = 0;
  const last = 'conta-presenze-settore';
  try { selected ||= localStorage.getItem(last); } catch {}

  const win = h('div', { class: 'window', role: 'status' });
  const tabs = h('nav', { class: 'tabs' });
  const map = h('div', { class: 'mapbox' });

  // Il pannello di inserimento è costruito una volta sola: gli aggiornamenti
  // in tempo reale non cancellano quello che si sta digitando.
  const name = h('h2');
  const big = h('output', { class: 'big' });
  const when = h('p', { class: 'muted' });
  const input = h('input', { type: 'number', min: 0, max: 100000, step: 1, inputmode: 'numeric', placeholder: 'Numero', 'aria-label': 'Numero di presenti' });
  const status = () => phase(state.schedules, store.now());
  let shown = null; // conteggio di cui si vedono i numeri
  const counts = () => state.counts[shown] || {};
  const guard = () => { if (status().open) return true; toast('Il conteggio non è aperto'); return false; };
  const save = fn => fn.catch(e => toast('Non salvato: ' + e.message));
  const stepBtns = [-10, -1, 1, 10].map(d => h('button', { type: 'button', onclick: () => {
    if (!guard()) return;
    const n = counts()[selected]?.n || 0;
    const delta = Math.max(d, -n);
    if (delta) save(store.addCount(status().cid, selected, delta));
  } }, d > 0 ? `+${d}` : `−${-d}`));
  const setBtn = h('button', { class: 'primary' }, 'Imposta');
  const controls = [input, setBtn, ...stepBtns];
  const panel = h('section', { class: 'card panel', hidden: true },
    name, big, when,
    h('div', { class: 'steps' }, stepBtns),
    h('form', { class: 'row', onsubmit: e => {
      e.preventDefault();
      if (!guard()) return;
      const n = Number(input.value);
      if (input.value === '' || !Number.isInteger(n) || n < 0 || n > 100000) return toast('Inserisci un numero intero');
      save(store.setCount(status().cid, selected, n));
      input.value = '';
      input.blur();
    } }, input, setBtn));

  root.replaceChildren(win, tabs, h('div', { class: 'columns' }, h('div', {}, map), panel));

  // Messaggio in alto e blocco dei comandi.
  function applyLock() {
    const o = status();
    if (o.cid !== shown) { shown = o.cid; input.value = ''; render(); }
    win.hidden = o.kind === 'none';
    if (win.textContent !== o.text) win.textContent = o.text;
    win.className = 'window ' + o.kind;
    controls.forEach(c => { c.disabled = !o.open; });
  }

  function select(id) {
    selected = id;
    planId = state.sectors[id]?.planId || planId;
    input.value = '';
    try { localStorage.setItem(last, id); } catch {}
    render();
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function render() {
    if (ready < 4) return;
    shown = status().cid;
    const t = totals({ ...state, counts: counts() });
    if (!state.sectors[selected]) selected = null;
    planId = state.plans[planId] ? planId : (state.sectors[selected]?.planId || t.plans[0]?.id);

    tabs.replaceChildren(...t.plans.map(p => h('button', {
      class: p.id === planId ? 'active' : null,
      onclick: () => { planId = p.id; if (state.sectors[selected]?.planId !== p.id) selected = null; render(); }
    }, p.name)));

    const plan = t.plans.find(p => p.id === planId);
    if (!plan) {
      map.replaceChildren(h('p', { class: 'muted' }, 'L\'amministratore non ha ancora caricato la planimetria.'));
      panel.hidden = true;
      applyLock();
      return;
    }
    if (!(planId in images)) {
      const id = planId;
      images[id] = null;
      store.get(`images/${id}`).then(src => { images[id] = src; render(); }).catch(() => delete images[id]);
    }
    map.replaceChildren(planMap({ plan, image: images[planId], sectors: plan.sectors, counts: counts(), selected, onSector: select }));
    const s = state.sectors[selected];
    panel.hidden = !s;
    if (s) {
      const c = counts()[selected];
      name.textContent = s.name;
      big.textContent = c?.n ?? 0;
      when.textContent = (c ? `Aggiornato ${ago(c.ts)}` : 'Non ancora contato') + (s.capacity ? ` · capienza ${s.capacity}` : '');
    }
    applyLock();
  }

  applyLock();
  const tick = setInterval(applyLock, 250);
  const stops = ['plans', 'sectors', 'counts', 'schedules'].map(key => {
    let first = true;
    return store.on(key, v => {
      state[key] = v || {};
      if (first) { first = false; ready++; }
      render();
    }, onLost);
  });
  return () => { clearInterval(tick); stops.forEach(s => s()); };
}

import { h, toast, totals, ago, planMap, planTab } from './ui.js?v=1.7';
import { phase } from './schedule.js?v=1.7';

export async function userView(root, store, { code, name: who, sectorId, onLost, change }) {
  const state = { plans: {}, sectors: {}, counts: {}, schedules: {} };
  const images = {}, imageV = {};
  let planId = null, selected = sectorId || null, ready = 0;
  const last = `conta-presenze-settore-${code}`;
  try { selected ||= localStorage.getItem(last); } catch {}

  const title = h('h2');
  const head = h('div', { class: 'eventhead' }, title,
    h('div', {}, h('span', { class: 'muted' }, who), h('button', { type: 'button', onclick: change }, 'Cambia')));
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
  const limit = () => state.sectors[selected]?.capacity || 100000; // senza capienza non c'è un tetto reale
  const save = fn => fn.catch(e => toast('Non salvato: ' + e.message));
  const stepBtns = [-10, -1, 1, 10].map(d => h('button', { type: 'button', onclick: () => {
    if (!guard()) return;
    const n = counts()[selected]?.n || 0;
    const max = limit();
    const delta = Math.min(max, Math.max(0, n + d)) - n;
    if (d > 0 && delta <= 0) return toast(`Capienza massima raggiunta: ${max}`);
    if (delta) save(store.addCount(status().cid, selected, delta, who));
  } }, d > 0 ? `+${d}` : `−${-d}`));
  const setBtn = h('button', { class: 'primary' }, 'Imposta');
  const controls = [input, setBtn, ...stepBtns];
  const panel = h('section', { class: 'card panel', hidden: true },
    name, big, when,
    h('div', { class: 'steps' }, stepBtns),
    h('form', { class: 'row', novalidate: true, onsubmit: e => {
      e.preventDefault();
      if (!guard()) return;
      const n = Number(input.value);
      if (input.value === '' || !Number.isInteger(n) || n < 0) return toast('Inserisci un numero intero');
      if (n > limit()) return toast(`Il massimo per questo settore è ${limit()}`);
      save(store.setCount(status().cid, selected, n, who));
      input.value = '';
      input.blur();
    } }, input, setBtn));

  root.replaceChildren(head, win, tabs, h('div', { class: 'columns' }, h('div', {}, map), panel));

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

    tabs.replaceChildren(...t.plans.map(p => planTab(p, p.id === planId,
      () => { planId = p.id; if (state.sectors[selected]?.planId !== p.id) selected = null; render(); })));

    const plan = t.plans.find(p => p.id === planId);
    if (!plan) {
      map.replaceChildren(h('p', { class: 'muted' }, 'L\'amministratore non ha ancora caricato la planimetria.'));
      panel.hidden = true;
      applyLock();
      return;
    }
    const id = planId, v = plan.v || 0;
    if (imageV[id] !== v) {
      imageV[id] = v;
      store.get(`images/${id}`).then(src => { images[id] = src; render(); }).catch(() => delete imageV[id]);
    }
    map.replaceChildren(planMap({ plan, image: images[planId], sectors: plan.sectors, counts: counts(), selected, onSector: select }));
    const s = state.sectors[selected];
    panel.hidden = !s;
    if (s) {
      const c = counts()[selected];
      name.textContent = s.name;
      input.max = limit();
      input.placeholder = s.capacity ? `Numero (max ${s.capacity})` : 'Numero';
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
  // Senza più "info" l'assemblea è stata eliminata o ha cambiato codice.
  stops.push(store.on('info', v => { if (v) title.textContent = v.name; else onLost(); }, onLost));
  return () => { clearInterval(tick); stops.forEach(s => s()); };
}

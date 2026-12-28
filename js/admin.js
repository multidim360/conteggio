import { h, toast, totals, ago, planMap, windowText, colorOf, PALETTE } from './ui.js';
import { isDemo, randomId } from './store.js';

// Ridimensiona e comprime la planimetria per tenerla leggera nel database.
async function prepareImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const natural = [img.naturalWidth || 1600, img.naturalHeight || 1000];
    let max = isDemo ? 1200 : 1800;
    for (let q = 0.85; ; q -= 0.1, max *= 0.85) {
      const k = Math.min(1, max / Math.max(...natural));
      const c = document.createElement('canvas');
      c.width = Math.round(natural[0] * k);
      c.height = Math.round(natural[1] * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', q);
      if (data.length < 900_000 || q < 0.5) return { data, w: c.width, h: c.height };
    }
  } finally { URL.revokeObjectURL(url); }
}

function loginView(root, store, done) {
  const email = h('input', { type: 'email', placeholder: 'Email', required: true, autocomplete: 'username' });
  const pass = h('input', { type: 'password', placeholder: 'Password', required: true, autocomplete: 'current-password' });
  root.replaceChildren(h('form', { class: 'card login', onsubmit: async e => {
    e.preventDefault();
    try { await store.login(email.value, pass.value); done(); }
    catch { toast('Email o password non corretti'); }
  } }, h('h2', {}, 'Accesso amministratore'), email, pass, h('button', { class: 'primary' }, 'Entra')));
}

export async function adminView(root, store, reload) {
  if (!store.currentAdmin()) { loginView(root, store, reload); return () => {}; }
  if (!await store.isAdmin()) {
    root.replaceChildren(h('div', { class: 'card' },
      h('h2', {}, 'Utente non abilitato'),
      h('p', {}, 'Aggiungi questo UID nel nodo admins del database, con valore true (README, passo 3):'),
      h('code', {}, store.currentAdmin().uid),
      h('p', {}, h('button', { onclick: async () => { await store.logout(); reload(); } }, 'Esci'))));
    return () => {};
  }
  let code = await store.getCode();
  if (!code) { code = randomId(); await store.setCode(code); }

  const state = { plans: {}, sectors: {}, counts: {}, settings: {} };
  const images = {};
  let planId = null, selected = null, draft = null, created = null;
  const run = p => p.catch(e => toast('Errore: ' + e.message));
  const link = sid => `${location.origin}${location.pathname}#/u/${code}` + (sid ? `/${sid}` : '');
  const copy = text => navigator.clipboard.writeText(text).then(() => toast('Link copiato'), () => prompt('Copia il link:', text));

  const header = h('header', { class: 'totals' });
  const tabs = h('nav', { class: 'tabs' });
  const tools = h('div', { class: 'row wrap' });
  const map = h('div', { class: 'mapbox' });
  const side = h('aside');
  const share = h('section', { class: 'card' });

  // ---- Timer del conteggio (costruito una volta sola, così non si perde quello che si digita)
  const tStart = h('input', { type: 'datetime-local' });
  const tEnd = h('input', { type: 'datetime-local' });
  const tStatus = h('p', { class: 'window' });
  const local = ms => ms == null ? '' : new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const parse = v => v ? new Date(v).getTime() : null;
  const saveWindow = (start, end) => {
    if (start != null && end != null && end <= start) return toast('La fine deve essere dopo l\'inizio');
    const v = {};
    if (start != null) v.start = start;
    if (end != null) v.end = end;
    return run(store.set('settings', Object.keys(v).length ? v : null).then(() => toast('Timer salvato')));
  };
  const timer = h('section', {}, tStatus, h('details', { class: 'card' },
    h('summary', {}, 'Timer del conteggio: imposta inizio e fine'),
    h('div', { class: 'grid2' }, h('label', {}, 'Inizio', tStart), h('label', {}, 'Fine', tEnd)),
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary', onclick: () => saveWindow(parse(tStart.value), parse(tEnd.value)) }, 'Salva'),
      h('button', { onclick: () => { const n = store.now(), e = state.settings.end; saveWindow(n, e > n ? e : null); } }, 'Avvia ora'),
      h('button', { onclick: () => { const n = store.now(), s = state.settings.start; saveWindow(s < n ? s : null, n); } }, 'Chiudi ora'),
      h('button', { onclick: () => saveWindow(null, null) }, 'Nessun limite')),
    h('p', { class: 'muted' }, 'Fuori orario chi conta non può inserire né modificare i numeri. Senza date il conteggio è sempre aperto.')));
  const syncTimer = () => {
    if (timer.contains(document.activeElement)) return;
    tStart.value = local(state.settings.start);
    tEnd.value = local(state.settings.end);
  };
  const tick = () => {
    const o = windowText(state.settings, store.now());
    tStatus.textContent = o.text;
    tStatus.className = 'window ' + o.cls;
  };

  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', hidden: true, onchange: async () => {
    const f = file.files[0];
    const replace = file.dataset.replace;
    file.value = '';
    if (!f) return;
    try {
      const { data, w, h: height } = await prepareImage(f);
      const id = replace || randomId();
      const planName = replace ? state.plans[id].name
        : prompt('Nome dell\'auditorium / piano:', f.name.replace(/\.\w+$/, ''));
      if (!planName?.trim()) return;
      images[id] = data;
      planId = id;
      await store.update({
        [`plans/${id}`]: { name: planName.trim().slice(0, 80), w, h: height, rot: state.plans[id]?.rot || 0 },
        [`images/${id}`]: data
      });
    } catch (e) { toast('Immagine non caricata: ' + (e.message || 'formato non valido')); }
  } });
  const upload = replace => { file.dataset.replace = replace || ''; file.click(); };

  root.replaceChildren(header, timer, tabs, tools, h('div', { class: 'columns' }, h('div', {}, map), side), share, file);

  function finishDraft() {
    if (draft.length < 3) return toast('Servono almeno 3 punti');
    const n = Object.values(state.sectors).filter(s => s.planId === planId).length + 1;
    const sectorName = prompt('Nome del settore:', `Settore ${n}`);
    if (!sectorName?.trim()) return;
    const id = randomId();
    const points = draft;
    draft = null;
    selected = created = id;
    run(store.set(`sectors/${id}`, { planId, name: sectorName.trim().slice(0, 80), capacity: 0, points, color: PALETTE[(n - 1) % PALETTE.length] }));
    render();
  }

  function sectorForm(s) {
    const nameI = h('input', { value: s.name, maxlength: 80, required: true });
    const capI = h('input', { type: 'number', min: 0, max: 100000, step: 1, value: s.capacity || '' });
    const colI = h('input', { type: 'color', value: colorOf(s), 'aria-label': 'Colore del settore' });
    const swatches = h('div', { class: 'swatches' }, PALETTE.map(c =>
      h('button', { type: 'button', class: 'swatch', style: `background:${c}`, 'aria-label': `Colore ${c}`, onclick: () => { colI.value = c; } })));
    return h('form', { class: 'card', onsubmit: e => {
      e.preventDefault();
      run(store.update({
        [`sectors/${s.id}/name`]: nameI.value.trim() || s.name,
        [`sectors/${s.id}/capacity`]: Math.max(0, Math.round(Number(capI.value) || 0)),
        [`sectors/${s.id}/color`]: colI.value
      }).then(() => toast('Salvato')));
    } },
      h('h3', {}, 'Settore selezionato'),
      h('label', {}, 'Nome', nameI),
      h('label', {}, 'Capienza (facoltativa)', capI),
      h('label', {}, 'Colore', swatches, colI),
      h('p', { class: 'muted' }, 'Trascina i punti sulla mappa per correggere i confini.'),
      h('div', { class: 'row wrap' },
        h('button', { class: 'primary' }, 'Salva'),
        h('button', { type: 'button', onclick: () => copy(link(s.id)) }, 'Copia link del settore'),
        h('button', { type: 'button', class: 'danger', onclick: () => {
          if (!confirm(`Eliminare il settore "${s.name}"?`)) return;
          selected = null;
          run(store.update({ [`sectors/${s.id}`]: null, [`counts/${s.id}`]: null }));
        } }, 'Elimina')));
  }

  function removePlan(plan) {
    if (!confirm(`Eliminare "${plan.name}" con tutti i suoi settori?`)) return;
    const changes = { [`plans/${plan.id}`]: null, [`images/${plan.id}`]: null };
    plan.sectors.forEach(s => { changes[`sectors/${s.id}`] = null; changes[`counts/${s.id}`] = null; });
    planId = selected = draft = null;
    run(store.update(changes));
  }

  function exportCsv() {
    const t = totals(state);
    const q = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [['Auditorium', 'Settore', 'Presenti', 'Capienza', 'Aggiornato']];
    t.plans.forEach(p => p.sectors.forEach(s => rows.push([p.name, s.name, state.counts[s.id]?.n ?? '', s.capacity || '', ago(state.counts[s.id]?.ts)])));
    rows.push(['TOTALE', '', t.all, t.capacity || '', '']);
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `presenze-${new Date().toLocaleDateString('sv')}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function renderShare() {
    if (isDemo) {
      share.replaceChildren(h('h3', {}, 'Prova su un solo dispositivo'),
        h('p', { class: 'muted' }, 'Usa la scheda "Utente" in alto per inserire i conteggi come farebbe chi conta. I dati restano in questo browser.'));
      return;
    }
    const qr = window.qrcode(0, 'M');
    qr.addData(link());
    qr.make();
    share.replaceChildren(
      h('h3', {}, 'Link per chi conta'),
      h('img', { class: 'qr', src: qr.createDataURL(5, 8), alt: 'Codice QR del link' }),
      h('p', {}, h('a', { href: link() }, link())),
      h('div', { class: 'row wrap' },
        h('button', { onclick: () => copy(link()) }, 'Copia link'),
        !isDemo && h('button', { onclick: async () => {
          if (!confirm('Il link e il QR attuali smetteranno di funzionare. Continuare?')) return;
          code = randomId();
          await run(store.setCode(code));
          renderShare();
        } }, 'Genera un nuovo link'),
        !isDemo && h('button', { onclick: async () => { await store.logout(); reload(); } }, 'Esci')));
  }

  function render() {
    const t = totals(state);
    planId = state.plans[planId] ? planId : t.plans[0]?.id;
    if (created && state.sectors[created]) created = null;   // il settore appena creato sta arrivando
    if (!state.sectors[selected] && selected !== created) selected = null;
    const plan = t.plans.find(p => p.id === planId);

    header.replaceChildren(
      h('div', {}, h('span', { class: 'muted' }, 'Totale presenti'), h('strong', { id: 'grand' }, String(t.all))),
      h('p', { class: 'muted' }, `Amministratore · ${t.counted} di ${t.sectors.length} settori contati`));

    tabs.replaceChildren(
      ...t.plans.map(p => h('button', { class: p.id === planId ? 'active' : null,
        onclick: () => { planId = p.id; selected = draft = null; render(); } }, `${p.name} · ${p.total}`)),
      h('button', { onclick: () => upload() }, '+ Carica planimetria'));

    tools.replaceChildren(...(!plan ? [] : draft ? [
      h('span', {}, 'Tocca la mappa per segnare gli angoli del settore.'),
      h('button', { class: 'primary', onclick: finishDraft }, `Chiudi settore (${draft.length} punti)`),
      h('button', { onclick: () => { draft.pop(); render(); } }, 'Togli ultimo punto'),
      h('button', { onclick: () => { draft = null; render(); } }, 'Annulla')
    ] : [
      h('button', { class: 'primary', onclick: () => { draft = []; selected = null; render(); } }, '+ Disegna settore'),
      h('button', { id: 'rotate', onclick: () => run(store.set(`plans/${plan.id}/rot`, ((plan.rot || 0) + 90) % 360)) }, 'Ruota ↻'),
      h('button', { onclick: () => {
        const v = prompt('Nuovo nome:', plan.name)?.trim();
        if (v) run(store.set(`plans/${plan.id}/name`, v.slice(0, 80)));
      } }, 'Rinomina'),
      h('button', { onclick: () => upload(plan.id) }, 'Sostituisci immagine'),
      h('button', { class: 'danger', onclick: () => removePlan(plan) }, 'Elimina piano'),
      h('button', { onclick: exportCsv }, 'Esporta CSV'),
      h('button', { class: 'danger', onclick: () => {
        if (confirm('Azzerare tutti i conteggi per un nuovo evento? (Puoi prima esportare il CSV)')) run(store.set('counts', null));
      } }, 'Azzera conteggi')
    ]));

    if (!plan) {
      map.replaceChildren(h('p', { class: 'muted' }, 'Carica un\'immagine della planimetria (PNG, JPG, WEBP o SVG) per iniziare.'));
      side.replaceChildren();
      return;
    }
    if (!(planId in images)) {
      const id = planId;
      images[id] = null;
      store.get(`images/${id}`).then(src => { images[id] = src; render(); }).catch(() => delete images[id]);
    }
    map.replaceChildren(planMap({
      plan, image: images[planId], sectors: plan.sectors, counts: state.counts, selected, draft,
      onSector: id => { selected = id; render(); },
      onPoint: p => { draft.push(p); render(); },
      onDrag: (id, points) => run(store.set(`sectors/${id}/points`, points))
    }));
    // Non ricostruire il modulo mentre lo si sta compilando.
    if (side.contains(document.activeElement) && side.dataset.sector === selected) return;
    side.dataset.sector = selected || '';
    side.replaceChildren(selected ? sectorForm({ id: selected, ...state.sectors[selected] })
      : h('p', { class: 'muted card' }, 'Seleziona un settore sulla mappa per modificarlo.'));
  }

  renderShare();
  const stops = ['plans', 'sectors', 'counts', 'settings'].map(key =>
    store.on(key, v => {
      state[key] = v || {};
      if (key === 'settings') syncTimer();
      render();
      tick();
    }, e => toast(e.message)));
  tick();
  const iv = setInterval(tick, 1000);
  return () => { clearInterval(iv); stops.forEach(s => s()); };
}

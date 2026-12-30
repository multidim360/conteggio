import { h, toast, totals, ago, planMap, colorOf, PALETTE, planTab, sortableTabs } from './ui.js?v=2.8';
import { phase, listSchedules, whenShort, defaultNote, noteOf } from './schedule.js?v=2.8';
import { isDemo, randomId } from './store.js?v=2.8';
import { reportPdf } from './pdf.js?v=2.8';
import { buildConfig, parseConfig, jsonName } from './backup.js?v=2.8';
import { cropDialog, cropSectors, cutImage } from './crop.js?v=2.8';
import { shareBox } from './share.js?v=2.8';
import { specialPanel } from './special.js?v=2.8';
import { codeFields, CODE_HELP, NAME_MAX } from './home.js?v=2.8';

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

export async function adminView(root, store, event) {
  // event.guest = utenza speciale: vede solo le sue schede ('r') e modifica solo dove ha 'w'.
  const guest = event.guest;
  const sees = key => guest ? !!guest[key] : true;
  const can = key => guest ? guest[key] === 'w' : true;
  const who = guest ? guest.name : 'Admin';
  const state = { plans: {}, sectors: {}, counts: {}, schedules: {} };
  const images = {}, imageV = {};
  let closeCrop = null;
  let planId = null, selected = null, draft = null, created = null;
  const run = p => p.catch(e => toast('Errore: ' + e.message));
  const link = sid => `${location.origin}${location.pathname}#${event.code}` + (sid ? `/${sid}` : '');
  const copy = (text, done = 'Link copiato') => navigator.clipboard.writeText(text).then(() => toast(done), () => prompt('Copia il testo:', text));

  const tabs = h('nav', { class: 'tabs' });
  const tools = h('div', { class: 'row wrap' });
  if (can('plans')) sortableTabs(tabs, ids => {
    if (ids) run(store.update(Object.fromEntries(ids.map((id, i) => [`plans/${id}/order`, i]))));
    render();
  });
  const map = h('div', { class: 'mapbox' });
  const side = h('aside');
  const share = h('section', { class: 'card' });
  let editing = null, phaseKey = '';
  // ---- Orari dei conteggi (il pannello è costruito una volta sola, così non si perde quello che si digita)
  const fDate = h('input', { type: 'date', required: true });
  const fTime = h('input', { type: 'time', required: true });
  const fMin = h('input', { type: 'number', min: 1, max: 1440, step: 1, inputmode: 'numeric', required: true });
  const fShow = h('input', { type: 'datetime-local', required: true });
  const fTitle = h('h3');
  // La nota segue l'ora di inizio (anche senza data) finché non viene scritta a mano; svuotandola torna automatica.
  const fNote = h('input', { maxlength: 60, oninput: () => { fNote.dataset.edited = fNote.value ? '1' : ''; } });
  const qNote = h('input', { maxlength: 60, oninput: () => { qNote.dataset.edited = '1'; } });
  const suggest = () => {
    if (!fNote.dataset.edited) fNote.value = fTime.value ? defaultNote(new Date(`2000-01-01T${fTime.value}`).getTime()) : '';
  };
  fTime.addEventListener('input', suggest);
  fTime.addEventListener('change', suggest);
  const local = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const closeForm = () => { form.hidden = true; editing = null; };
  const overlap = (start, end, skip) => listSchedules(state.schedules).find(c => c.id !== skip && start < c.end && end > c.start);

  // Conteggio immediato: parte subito e dura i minuti scelti.
  const qMin = h('input', { type: 'number', min: 1, max: 1440, step: 1, inputmode: 'numeric', required: true, value: 10 });
  const quick = h('form', { class: 'card', hidden: true, onsubmit: e => {
    e.preventDefault();
    const min = Number(qMin.value), start = store.now(), end = start + min * 60000;
    if (!Number.isInteger(min) || min < 1 || min > 1440) return toast('La durata va da 1 a 1440 minuti');
    const c = overlap(start, end);
    if (c) return toast(c.start <= start ? 'C\'è già un conteggio in corso'
      : `Si sovrappone al conteggio delle ${whenShort(c.start, start).replace('ore ', '')}: riduci la durata`);
    quick.hidden = true;
    const note = qNote.dataset.edited ? qNote.value.trim() : defaultNote(start);
    run(store.set(`schedules/${randomId()}`, { start, end, show: start, note }).then(() => toast('Conteggio avviato')));
  } },
    h('h3', {}, 'Conteggio immediato'),
    h('label', {}, 'Fine conteggio tra (minuti)', qMin),
    h('label', {}, 'Nota', qNote),
    h('div', { class: 'row wrap' }, [5, 10, 15, 30].map(m => h('button', { type: 'button', onclick: () => { qMin.value = m; } }, `${m} min`))),
    h('div', { class: 'row wrap actions' },
      h('button', { class: 'primary' }, 'Avvia ora'),
      h('button', { type: 'button', onclick: () => { quick.hidden = true; } }, 'Annulla')));
  function openForm(c) {
    const now = store.now();
    editing = c?.id ?? null;
    fTitle.textContent = c ? 'Modifica orario conteggio' : 'Nuovo orario conteggio';
    [fDate.value, fTime.value] = c ? local(c.start).split('T') : ['', ''];
    fMin.value = c ? Math.max(1, Math.round((c.end - c.start) / 60000)) : 15;
    fShow.value = local(c?.show ?? now);
    // Una nota diversa da quella proposta resta anche se si cambia l'orario.
    fNote.value = c ? noteOf(c) : '';
    fNote.dataset.edited = c && noteOf(c) !== defaultNote(c.start) ? '1' : '';
    quick.hidden = true;
    form.hidden = false;
    fDate.focus();
  }
  const form = h('form', { class: 'card', hidden: true, onsubmit: e => {
    e.preventDefault();
    const start = new Date(`${fDate.value}T${fTime.value}`).getTime(), show = new Date(fShow.value).getTime();
    const min = Number(fMin.value), end = start + min * 60000;
    if (!Number.isFinite(start) || !Number.isFinite(show)) return toast('Inserisci data e ora');
    if (!Number.isInteger(min) || min < 1 || min > 1440) return toast('La durata va da 1 a 1440 minuti');
    if (show > start) return toast('Il messaggio deve comparire prima dell\'inizio');
    if (!editing && end <= store.now()) return toast('Questo orario è già passato');
    if (overlap(start, end, editing))
      return toast('Si sovrappone a un altro conteggio');
    const id = editing || randomId();
    closeForm();
    run(store.set(`schedules/${id}`, { start, end, show, note: fNote.value.trim() }).then(() => toast('Orario salvato')));
  } },
    fTitle,
    h('div', { class: 'grid2' },
      h('label', {}, 'Data di inizio', fDate),
      h('label', {}, 'Ora di inizio', fTime),
      h('label', {}, 'Durata (minuti)', fMin),
      h('label', {}, 'Mostra il messaggio agli utenti dal', fShow),
      h('label', {}, 'Nota', fNote)),
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary' }, 'Salva'),
      h('button', { type: 'button', onclick: closeForm }, 'Annulla')));

  const preview = h('div', { class: 'window' });
  const schedList = h('ul', { class: 'schedules' });
  const timer = h('section', {}, preview,
    can('count') && h('div', { class: 'row wrap actions' },
      h('button', { class: 'primary', onclick: () => { closeForm(); qNote.value = defaultNote(store.now()); qNote.dataset.edited = ''; quick.hidden = false; qMin.focus(); } }, 'Richiedi conteggio immediato'),
      h('button', { onclick: () => openForm() }, '+ Orario conteggio')),
    quick, form, schedList);

  // Tutti i conteggi già iniziati: stessi dati per PDF, condivisione e appunti.
  function reportData(now) {
    const list = listSchedules(state.schedules).filter(c => c.start <= now);
    if (!list.length) toast('Non ci sono ancora conteggi da riepilogare');
    return list.map(c => {
      const t = totals({ ...state, counts: state.counts[c.id] || {} });
      return { note: noteOf(c), start: c.start, end: c.end, running: now < c.end, total: t.all, counted: t.counted, sectors: t.sectors.length,
        zones: t.plans.map(p => ({ name: p.name, total: p.total,
          counted: p.sectors.filter(s => state.counts[c.id]?.[s.id]).length, sectors: p.sectors.length,
          values: p.sectors.map(s => ({ name: s.name, n: state.counts[c.id]?.[s.id]?.n ?? null })) })) };
    });
  }

  const pdfName = now => `riepilogo-conteggi-${new Date(now).toLocaleDateString('sv')}.pdf`;

  function exportPdf() {
    const now = store.now(), data = reportData(now);
    if (data.length) { download(reportPdf(data, now, event.name), pdfName(now)); store.log('Scaricato il PDF riepilogo'); }
  }

  const shareTitle = () => `Allego i risultati del conteggio "${event.name}"`;
  // Sotto il titolo, una riga per ogni conteggio incluso nel PDF, con la sua nota.
  function shareMessage() {
    const now = store.now();
    const rows = listSchedules(state.schedules).filter(c => c.start <= now).map(c => {
      const when = new Date(c.start).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
      return `\n- ${when}${noteOf(c) ? ` (${noteOf(c)})` : ''}`;
    });
    return shareTitle() + rows.join('');
  }

  async function shareResults() {
    const now = store.now(), data = reportData(now);
    if (!data.length) return;
    const blob = reportPdf(data, now, event.name), name = pdfName(now);
    const file = new File([blob], name, { type: 'application/pdf' });
    const text = shareText.value;
    store.log('Condivisione dei risultati');
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ title: shareTitle(), text, files: [file] }); }
      catch (e) { if (e.name !== 'AbortError') toast('Condivisione non riuscita: scarica il PDF e allegalo a mano'); }
      return;
    }
    // Il dispositivo non condivide file: si scarica il PDF e si copia il messaggio.
    download(blob, name);
    copy(text, 'PDF scaricato e messaggio copiato: allega il file a mano');
  }

  function copyResults() {
    const data = reportData(store.now());
    if (!data.length) return;
    const when = ms => new Date(ms).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
    const rows = [`Risultati conteggio "${event.name}"`];
    for (const c of data) {
      rows.push('', `${when(c.start)}${c.note ? ` (${c.note})` : ''}${c.running ? ' (in corso)' : ''}`);
      for (const z of c.zones) {
        rows.push(`${z.name}: ${z.total} (${z.counted} di ${z.sectors} settori)`);
        for (const v of z.values) rows.push(`  - ${v.name}: ${v.n ?? '-'}`);
      }
      rows.push(`TOTALE: ${c.total} (${c.counted} di ${c.sectors} settori)`);
    }
    copy(rows.join('\n'), 'Risultati copiati');
    store.log('Copiati i risultati negli appunti');
  }

  function renderSchedules() {
    const now = store.now();
    schedList.replaceChildren(...listSchedules(state.schedules).map(c => {
      const running = c.start <= now && now < c.end, past = c.end <= now;
      return h('li', {},
        h('div', {},
          h('strong', {}, `${whenShort(c.start, now)} · ${Math.max(1, Math.round((c.end - c.start) / 60000))} min`),
          noteOf(c) && h('small', {}, noteOf(c)),
          h('small', {}, running ? 'In corso' : past ? 'Scaduto' : `In programma · messaggio dal ${whenShort(c.show ?? c.start, now)}`)),
        h('div', { class: 'row wrap' },
          (running || past) && sees('report') && h('button', { onclick: () => { section = 'report'; reportId = c.id; render(); } }, 'Vedi risultati'),
          running && can('count') && h('button', { onclick: () => {
            if (confirm('Chiudere ora il conteggio?')) run(store.set(`schedules/${c.id}/end`, store.now()));
          } }, 'Chiudi ora'),
          !past && can('count') && h('button', { onclick: () => openForm(c) }, 'Modifica'),
          can('count') && h('button', { class: 'danger', onclick: () => {
            if (!confirm('Eliminare questo conteggio e i numeri inseriti?')) return;
            if (editing === c.id) closeForm();
            run(store.update({ [`schedules/${c.id}`]: null, [`counts/${c.id}`]: null }));
          } }, 'Elimina')));
    }));
  }

  function tick() {
    const o = phase(state.schedules, store.now());
    preview.textContent = o.kind === 'none' ? 'Gli utenti non vedono nessun messaggio' : o.text;
    preview.className = 'window ' + o.kind;
    const key = `${o.kind}|${o.cid}`;
    if (key !== phaseKey) { phaseKey = key; render(); }
  }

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
      const v = store.now();
      images[id] = data;
      imageV[id] = v;
      planId = id;
      await store.update({
        [`plans/${id}`]: { ...state.plans[id], name: planName.trim().slice(0, 80), w, h: height, rot: state.plans[id]?.rot || 0, v },
        [`images/${id}`]: data
      });
    } catch (e) { toast('Immagine non caricata: ' + (e.message || 'formato non valido')); }
  } });
  const upload = replace => { file.dataset.replace = replace || ''; file.click(); };

  // ---- Configurazione da e verso file JSON
  async function exportConfig() {
    if (!Object.keys(state.plans).length) return toast('Non ci sono planimetrie da esportare');
    const answer = prompt('Nome del file:', `planimetrie ${event.name}`);
    if (answer === null) return;
    const fileName = jsonName(answer);
    if (!fileName) return toast('Scrivi un nome per il file');
    try {
      const imgs = {};
      for (const id of Object.keys(state.plans)) imgs[id] = await store.get(`images/${id}`);
      const sectors = Object.fromEntries(Object.entries(state.sectors).filter(([, s]) => state.plans[s.planId]));
      download(new Blob([buildConfig(state.plans, imgs, sectors)], { type: 'application/json' }), fileName);
      store.log('Esportata la configurazione');
    } catch (e) { toast('Esportazione non riuscita: ' + e.message); }
  }
  const jsonFile = h('input', { type: 'file', accept: '.json,application/json', id: 'jsonfile', hidden: true, onchange: async () => {
    const f = jsonFile.files[0];
    jsonFile.value = '';
    if (!f) return;
    try {
      const cfg = parseConfig(await f.text());
      if (Object.keys(state.plans).length
        && !confirm(`Importare "${f.name}"? Le planimetrie e i settori attuali verranno sostituiti.`)) return;
      const changes = {};
      for (const id of Object.keys(state.plans)) if (!cfg.plans[id]) changes[`plans/${id}`] = changes[`images/${id}`] = null;
      for (const id of Object.keys(state.sectors)) if (!cfg.sectors[id]) changes[`sectors/${id}`] = null;
      for (const key of ['plans', 'images', 'sectors'])
        for (const [id, v] of Object.entries(cfg[key])) changes[`${key}/${id}`] = v;
      const v = store.now();
      for (const [id, p] of Object.entries(cfg.plans)) { p.v = v; imageV[id] = v; images[id] = cfg.images[id]; }
      planId = selected = draft = null;
      await store.update(changes);
      render();
      toast('Configurazione importata');
    } catch (e) { toast('File non importato: ' + e.message); }
  } });

  // ---- Schede: planimetrie (disegno e file), timer, risultati (numeri ed esportazione), accesso uscieri, accessi speciali (solo admin)
  let section = ['plans', 'count', 'report', 'access'].find(sees) || 'special';
  const countBox = h('div', { hidden: true }, timer);
  const planBox = h('div', {},
    h('section', { class: 'card' }, h('h3', {}, 'File di configurazione'),
      h('p', { class: 'muted' }, 'Planimetrie e settori in un file .json, da conservare o ricaricare.'),
      h('div', { class: 'row wrap' },
        h('button', { onclick: exportConfig }, 'Esporta configurazione'),
        can('plans') && h('button', { onclick: () => jsonFile.click() }, 'Importa configurazione'))),
    tabs, tools,
    h('div', { class: 'columns' }, h('div', {}, map), side));
  const accessBox = h('div', { hidden: true }, share);
  const draftMessage = {};

  // Risultati: tutte le planimetrie con mappa, parziali e valori dei settori, correggibili anche dopo la chiusura.
  let reportId = null, built = null;
  const reportSelect = h('select', { id: 'reportcount', onchange: () => { reportId = reportSelect.value; render(); } });
  const reportHead = h('header', { class: 'totals' });
  const reportBody = h('div');
  // Messaggio modificabile: segue il nome dell'assemblea finché non viene cambiato a mano.
  const shareText = h('textarea', { class: 'message', rows: 5, 'aria-label': 'Messaggio da condividere con il PDF',
    oninput: () => { shareText.dataset.edited = shareText.value === shareMessage() ? '' : '1'; } });
  const reset = h('button', { class: 'danger', onclick: () => {
    if (reportId && confirm('Azzerare i numeri del conteggio visualizzato? (Puoi prima scaricare il PDF)')) run(store.set(`counts/${reportId}`, null));
  } }, 'Azzera conteggio');
  reset.hidden = !can('report');
  const reportBox = h('div', { hidden: true },
    h('section', { class: 'card' }, h('h3', {}, 'Esportazione'),
      h('p', { class: 'muted' }, 'Il PDF riporta tutti i conteggi già iniziati, con totale, parziali e settori.'),
      h('label', {}, 'Messaggio (modificabile)', shareText),
      h('div', { class: 'row wrap actions' },
        h('button', { type: 'button', class: 'primary', onclick: exportPdf }, 'Scarica PDF riepilogo'),
        h('button', { type: 'button', onclick: shareResults }, 'Condividi risultati'),
        h('button', { type: 'button', onclick: copyResults }, 'Copia risultati negli appunti'))),
    h('label', {}, 'Conteggio', reportSelect), reportHead,
    can('report') && h('p', { class: 'muted' }, 'Tocca un settore sulla mappa o il suo numero per correggerlo: si salva con Invio o passando a un altro campo.'),
    reportBody,
    h('p', {}, reset));

  function valueInput(cid, s) {
    const i = h('input', { disabled: !can('report'), type: 'number', min: 0, max: 100000, step: 1, inputmode: 'numeric', placeholder: '–', 'aria-label': `Presenti in ${s.name}`,
      onkeydown: e => { if (e.key === 'Enter') i.blur(); },
      onchange: () => {
        const v = i.value, n = Number(v);
        if (i.validity.badInput || (v !== '' && (!Number.isInteger(n) || n < 0 || n > 100000))) { i.value = i.dataset.old; return toast('Inserisci un numero intero'); }
        // Si salva subito dopo, quando il cursore è già passato al campo successivo.
        setTimeout(() => run((v === '' ? store.set(`counts/${cid}/${s.id}`, null) : store.setCount(cid, s.id, n, who)).then(() => toast('Valore salvato'))));
      } });
    return i;
  }

  // La struttura si costruisce solo quando cambiano conteggio o planimetrie; poi si aggiornano i valori,
  // senza togliere il cursore dal campo in cui si sta scrivendo.
  function buildReport(t) {
    const parts = t.plans.map(p => {
      const inputs = {}, times = {};
      const total = h('b'), mapEl = h('div', { class: 'mapbox' });
      const items = p.sectors.map(s => {
        inputs[s.id] = valueInput(reportId, s);
        times[s.id] = h('small');
        return h('li', {},
          h('span', {}, h('span', {}, h('i', { class: 'dot', style: `background:${colorOf(s)}` }), s.name), times[s.id]),
          inputs[s.id]);
      });
      return { id: p.id, inputs, times, total, mapEl,
        el: h('section', { class: 'card', style: /^#[0-9a-f]{6}$/i.test(p.color || '') ? `border-top:6px solid ${p.color}` : null }, h('h3', { class: 'subtotal' }, h('span', {}, p.name), total), mapEl,
          h('ul', { class: 'sectors report' }, items)) };
    });
    reportBody.replaceChildren(...parts.map(x => x.el));
    return parts;
  }

  function renderReport() {
    const now = store.now();
    if (!shareText.dataset.edited) shareText.value = shareMessage();
    const started = listSchedules(state.schedules).filter(c => c.start <= now).reverse();
    if (!started.some(c => c.id === reportId)) reportId = (started.find(c => now < c.end) || started[0])?.id ?? null;
    reportSelect.replaceChildren(...started.map(c => h('option', { value: c.id }, `${whenShort(c.start, now)}${now < c.end ? ' (in corso)' : ''}`)));
    reportSelect.value = reportId ?? '';
    reportSelect.disabled = reset.disabled = !reportId;
    const values = state.counts[reportId] || {};
    const t = totals({ ...state, counts: values });
    if (!reportId || !t.plans.length) {
      built = null;
      reportHead.replaceChildren();
      reportBody.replaceChildren(h('p', { class: 'muted card' }, !t.plans.length ? 'Non ci sono ancora planimetrie.' : 'Non ci sono ancora conteggi avviati.'));
      return;
    }
    reportHead.replaceChildren(
      h('div', {}, h('span', { class: 'muted' }, 'Totale complessivo'), h('strong', { id: 'reporttotal' }, String(t.all))),
      h('p', { class: 'muted' }, `${t.counted} di ${t.sectors.length} settori contati`));
    const key = JSON.stringify([reportId, t.plans.map(p => [p.id, p.name, p.color, p.sectors.map(s => [s.id, s.name, s.color])])]);
    if (!built || built.key !== key) built = { key, parts: buildReport(t) };
    for (const part of built.parts) {
      const plan = t.plans.find(p => p.id === part.id);
      part.total.textContent = plan.total;
      for (const s of plan.sectors) {
        const i = part.inputs[s.id], v = String(values[s.id]?.n ?? '');
        if (document.activeElement !== i) i.value = v;
        i.dataset.old = v;
        part.times[s.id].textContent = ago(values[s.id]?.ts) + (values[s.id]?.by ? ` · ${values[s.id].by}` : '');
      }
      loadImage(plan.id);
      part.mapEl.replaceChildren(planMap({ plan, image: images[plan.id], sectors: plan.sectors, counts: values,
        onSector: can('report') && (id => { const i = part.inputs[id]; i.focus(); i.select(); i.scrollIntoView({ block: 'center' }); }) }));
    }
  }

  function loadImage(id) {
    const v = state.plans[id]?.v || 0;
    if (imageV[id] === v) return;
    imageV[id] = v;
    store.get(`images/${id}`).then(src => { images[id] = src; render(); }).catch(() => delete imageV[id]);
  }

  const sectionBtns = [['plans', ['Planimetrie/', h('wbr'), 'Settori']], ['count', ['Timer/', h('wbr'), 'Conteggi']],
    ['report', ['Risultati/', h('wbr'), 'Esportazione']],
    ['access', ['Accesso ', h('wbr'), 'Uscieri']],
    ['special', ['Accesso ', h('wbr'), 'Responsabili']]].filter(([key]) => sees(key === 'special' ? 'manage' : key)).map(([key, label]) =>
    h('button', { type: 'button', 'data-section': key, onclick: () => { section = key; reportId = selected = draft = null; render(); } }, label));
  // ---- Nome dell'assemblea
  const title = h('h2', {}, event.name);
  const nameI = h('textarea', { maxlength: NAME_MAX, rows: 3, required: true, 'aria-label': 'Nome dell\'assemblea',
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); renameForm.requestSubmit(); } } });
  const renameForm = h('form', { class: 'card', hidden: true, onsubmit: e => {
    e.preventDefault();
    const name = nameI.value.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
    if (!name) return toast('Scrivi il nome dell\'assemblea');
    renameForm.hidden = true;
    run(event.rename(name).then(() => toast('Nome modificato')));
  } },
    h('label', {}, `Nome dell'assemblea (massimo ${NAME_MAX} caratteri)`, nameI),
    h('div', { class: 'row wrap' },
      h('button', { class: 'primary' }, 'Salva nome'),
      h('button', { type: 'button', onclick: () => { renameForm.hidden = true; } }, 'Annulla')));
  const head = h('div', { class: 'eventhead' },
    h('div', {}, title, h('span', { class: 'muted' }, `Codice ${event.code}` + (guest ? ` · ${guest.name}` : ''))),
    !guest && h('button', { type: 'button', onclick: () => {
      nameI.value = event.name;
      renameForm.hidden = false;
      nameI.focus();
    } }, 'Modifica nome'),
    !guest && h('button', { type: 'button', onclick: () => { location.hash = '#admin'; } }, 'Cambia assemblea'));
  const special = sees('manage') && specialPanel({ grants: event.grants, eventName: () => event.name, copy,
    code: event.code, base: location.origin + location.pathname });
  const specialBox = h('div', { hidden: true }, special && special.el);
  root.replaceChildren(jsonFile, head, renameForm, h('nav', { class: 'sections' }, sectionBtns), planBox, countBox, reportBox, accessBox, specialBox, file);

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
      h('label', {}, 'Capienza (facoltativa: è il massimo che può inserire chi conta)', capI),
      h('label', {}, 'Colore', swatches, colI),
      h('p', { class: 'muted' }, 'Sulla mappa trascina i punti per correggere i confini e il riquadro tratteggiato per spostare l\'etichetta.'),
      h('div', { class: 'row wrap' },
        h('button', { class: 'primary' }, 'Salva'),
        h('button', { type: 'button', onclick: () => run(store.set(`sectors/${s.id}/label`, null)) }, 'Etichetta al centro'),
        h('button', { type: 'button', onclick: () => copy(link(s.id)) }, 'Copia link del settore'),
        h('button', { type: 'button', class: 'danger', onclick: () => {
          if (!confirm(`Eliminare il settore "${s.name}"?`)) return;
          selected = null;
          const changes = { [`sectors/${s.id}`]: null };
          Object.keys(state.counts).forEach(cid => { changes[`counts/${cid}/${s.id}`] = null; });
          run(store.update(changes));
        } }, 'Elimina')));
  }

  async function cropPlan(plan) {
    const src = images[plan.id];
    if (!src) return toast('Attendi il caricamento dell\'immagine');
    try {
      closeCrop = await cropDialog(src, plan.rot || 0, async box => {
        const sectors = Object.entries(state.sectors).filter(([, s]) => s.planId === plan.id).map(([id, s]) => ({ id, ...s }));
        const { outside, moved } = cropSectors(sectors, box);
        if (outside.length) { toast(`Il ritaglio taglia fuori: ${outside.join(', ')}. Allarga il riquadro.`); return false; }
        if (!confirm('Ritagliare l\'immagine? La parte esclusa non si potrà recuperare.')) return false;
        try {
          const { data, w, h: height } = await cutImage(src, box);
          const v = store.now();
          const changes = { [`plans/${plan.id}/w`]: w, [`plans/${plan.id}/h`]: height, [`plans/${plan.id}/v`]: v, [`images/${plan.id}`]: data };
          for (const m of moved) {
            changes[`sectors/${m.id}/points`] = m.points;
            if (m.label) changes[`sectors/${m.id}/label`] = m.label;
          }
          images[plan.id] = data;
          imageV[plan.id] = v;
          await store.update(changes);
          render();
          toast('Planimetria ritagliata');
          return true;
        } catch (e) { toast('Ritaglio non salvato: ' + e.message); delete imageV[plan.id]; return false; }
      });
    } catch (e) { toast('Immagine non leggibile: ' + e.message); }
  }

  function colorBar(plan) {
    const set = c => run(store.set(`plans/${plan.id}/color`, c));
    return h('div', { class: 'tabcolor' },
      h('span', {}, 'Colore del tab:'),
      PALETTE.map(c => h('button', { type: 'button', class: 'swatch' + (plan.color === c ? ' chosen' : ''), style: `background:${c}`,
        'aria-label': `Colore ${c}`, onclick: () => set(c) })),
      h('input', { type: 'color', value: plan.color || PALETTE[0], 'aria-label': 'Altro colore', onchange: e => set(e.target.value) }),
      h('button', { type: 'button', onclick: () => set(null) }, 'Nessuno'),
      h('small', {}, 'Per cambiare l\'ordine dei piani trascina i tab.'));
  }

  function removePlan(plan) {
    if (!confirm(`Eliminare "${plan.name}" con tutti i suoi settori?`)) return;
    const changes = { [`plans/${plan.id}`]: null, [`images/${plan.id}`]: null };
    plan.sectors.forEach(s => {
      changes[`sectors/${s.id}`] = null;
      Object.keys(state.counts).forEach(cid => { changes[`counts/${cid}/${s.id}`] = null; });
    });
    planId = selected = draft = null;
    run(store.update(changes));
  }

  function download(blob, fileName) {
    const a = h('a', { href: URL.createObjectURL(blob), download: fileName });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function codeForm() {
    const fields = codeFields(event.code);
    const button = h('button', { class: 'primary' }, 'Cambia e rigenera');
    const form = h('form', { hidden: true, class: 'codeform', onsubmit: async e => {
      e.preventDefault();
      const to = fields.value(), now = store.now();
      if (!to) return toast(CODE_HELP);
      if (to === event.code) return toast('È già il codice attuale');
      if (listSchedules(state.schedules).some(c => c.start <= now && now < c.end))
        return toast('C\'è un conteggio in corso: cambia il codice quando è chiuso');
      if (!confirm(`Cambiare il codice da ${event.code} a ${to}? Vecchio codice, link e QR non funzioneranno più.`)) return;
      button.disabled = true;
      try { await event.changeCode(to); toast('Codice cambiato: condividi il nuovo link'); }
      catch (err) { button.disabled = false; toast('Codice non cambiato: ' + err.message); }
    } },
      fields.el,
      h('div', { class: 'row wrap' }, button,
        h('button', { type: 'button', onclick: () => { form.hidden = true; } }, 'Annulla')));
    const open = h('button', { type: 'button', onclick: () => { form.hidden = false; } }, 'Cambia codice');
    return h('div', { class: 'actions' }, open, form);
  }

  function renderShare() {
    const info = h('p', {}, 'Codice Assemblea: ', h('strong', { class: 'code' }, event.code));
    const change = () => !guest && codeForm();
    if (isDemo) {
      share.replaceChildren(h('h3', {}, 'Accesso per chi conta'), info, change(),
        h('p', { class: 'muted' }, 'Prova: premi "Esci da Admin" in alto a destra, poi inserisci il codice e un nome. I dati restano in questo browser.'));
      return;
    }
    share.replaceChildren(h('h3', {}, 'Accesso per chi conta'), info, change(),
      ...shareBox({ name: event.name, code: event.code, url: link(), copy, draft: draftMessage }));
  }

  function render() {
    countBox.hidden = section !== 'count';
    planBox.hidden = section !== 'plans';
    reportBox.hidden = section !== 'report';
    accessBox.hidden = section !== 'access';
    specialBox.hidden = section !== 'special';
    sectionBtns.forEach(b => b.classList.toggle('active', b.dataset.section === section));
    renderSchedules();
    const t = totals(state);
    planId = state.plans[planId] ? planId : t.plans[0]?.id;
    if (created && state.sectors[created]) created = null;   // il settore appena creato sta arrivando
    if (!state.sectors[selected] && selected !== created) selected = null;
    const plan = t.plans.find(p => p.id === planId);

    if (!tabs.dataset.dragging) tabs.replaceChildren(
      ...t.plans.map(p => planTab(p, p.id === planId, () => { planId = p.id; selected = draft = null; render(); })),
      ...(can('plans') ? [h('button', { onclick: () => upload() }, '+ Carica planimetria')] : []));
    if (section === 'report') renderReport();

    tools.replaceChildren(...(!plan || !can('plans') ? [] : draft ? [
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
      } }, 'Rinomina piano'),
      h('button', { onclick: () => cropPlan(plan) }, 'Ritaglia'),
      h('button', { onclick: () => upload(plan.id) }, 'Sostituisci immagine'),
      h('button', { class: 'danger', onclick: () => removePlan(plan) }, 'Elimina piano'),
      colorBar(plan)
    ]));

    if (!plan) {
      map.replaceChildren(h('p', { class: 'muted' }, 'Carica un\'immagine della planimetria (PNG, JPG, WEBP o SVG) per iniziare.'));
      side.replaceChildren();
      return;
    }
    loadImage(planId);
    if (section !== 'plans') return;
    map.replaceChildren(planMap({
      plan, image: images[planId], sectors: plan.sectors, counts: {}, selected, draft,
      onSector: can('plans') && (id => { selected = id; render(); }),
      onPoint: p => { draft.push(p); render(); },
      onDrag: can('plans') && ((id, points) => run(store.set(`sectors/${id}/points`, points))),
      onLabel: can('plans') && ((id, pos) => run(store.set(`sectors/${id}/label`, pos)))
    }));
    // Non ricostruire il modulo mentre lo si sta compilando.
    if (side.contains(document.activeElement) && side.dataset.sector === selected) return;
    side.dataset.sector = selected || '';
    side.replaceChildren(selected ? sectorForm({ id: selected, ...state.sectors[selected] })
      : h('p', { class: 'muted card' }, can('plans') ? 'Seleziona un settore sulla mappa per modificarlo.' : 'Accesso in sola visualizzazione.'));
  }

  renderShare();
  const stops = ['plans', 'sectors', 'counts', 'schedules'].map(key =>
    store.on(key, v => {
      state[key] = v || {};
      render();
      tick();
    }, e => toast(e.message)));
  // Il nome può cambiare anche da un altro amministratore.
  stops.push(store.on('info', v => {
    if (!v || v.name === event.name) return;
    event.name = title.textContent = v.name;
    renderShare();
  }, e => toast(e.message)));
  tick();
  const iv = setInterval(tick, 250);
  return () => { clearInterval(iv); closeCrop?.(); special && special.stop(); stops.forEach(s => s()); };
}

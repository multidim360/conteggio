// Schermate di ingresso: codice e nome per chi conta, password e scelta dell'assemblea per l'admin.
import { h, toast } from './ui.js?v=3.1';
import { addLog, logView } from './log.js?v=3.1';
import { parseConfig } from './backup.js?v=3.1';

const NAME = 'conta-presenze-nome';
// Codice: AAMMGG-CIRCOSCRIZIONE-PROVINCIA (es. 270115-MAR02-BO). Restano validi i vecchi codici numerici.
export const NAME_MAX = 200; // caratteri del nome dell'assemblea
export const isCode = v => /^([0-9]{4,8}|[0-9]{6}-[A-Z0-9]{5}-[A-Z]{2})$/.test(v);
// Accetta il codice scritto in minuscolo, con spazi o senza trattini.
export function normalizeCode(v) {
  const c = String(v).toUpperCase().replace(/\s/g, '').replace(/[–—_]/g, '-');
  const m = /^([0-9]{6})-?([A-Z0-9]{5})-?([A-Z]{2})$/.exec(c);
  return m ? m.slice(1).join('-') : c;
}
export const upperName = v => String(v).trim().toLocaleUpperCase('it').slice(0, 60);
export function savedName() { try { return upperName(localStorage.getItem(NAME) || ''); } catch { return ''; } }
export function saveName(v) { try { localStorage.setItem(NAME, v); } catch {} }

// Due passaggi: "Sei sicuro?" e poi la parola ELIMINA scritta a mano.
function confirmDelete(name) {
  return new Promise(resolve => {
    const dialog = h('dialog', { class: 'confirm' });
    const end = ok => { dialog.close(); dialog.remove(); resolve(ok); };
    const no = h('button', { type: 'button', onclick: () => end(false) }, 'No, annulla');
    dialog.addEventListener('cancel', e => { e.preventDefault(); end(false); });
    function askWord() {
      const word = h('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Digita ELIMINA' });
      const go = h('button', { class: 'danger', disabled: true }, 'Elimina definitivamente');
      const ok = () => word.value.trim().toUpperCase() === 'ELIMINA';
      word.addEventListener('input', () => { go.disabled = !ok(); });
      dialog.replaceChildren(h('form', { onsubmit: e => { e.preventDefault(); if (ok()) end(true); } },
        h('p', {}, 'Digita ELIMINA per conferma'), word, h('div', { class: 'row wrap actions' }, no, go)));
      word.focus();
    }
    dialog.replaceChildren(h('h3', {}, `Sei sicuro di eliminare "${name}"?`),
      h('p', {}, 'L\'operazione non è reversibile: si perdono planimetrie, orari e numeri.'),
      h('div', { class: 'row wrap actions' }, no, h('button', { type: 'button', class: 'danger', onclick: askWord }, 'Sì, elimina')));
    document.body.append(dialog);
    dialog.showModal();
    no.focus();
  });
}

let carried = {}; // codice e nome scritti nella prima schermata, da riportare ai responsabili
export function homeView(root, code, error, enter) {
  const boxes = codeBoxes(isCode(code) ? code.split('-') : []);
  const nameI = h('input', { value: savedName(), maxlength: 60, autocomplete: 'name', autocapitalize: 'characters', class: 'upper', required: true });
  nameI.addEventListener('change', () => { nameI.value = upperName(nameI.value); });
  root.replaceChildren(h('form', { class: 'card login', onsubmit: e => {
    e.preventDefault();
    const c = boxes.value(), n = upperName(nameI.value);
    if (!isCode(c)) return toast('Codice non valido: controlla, per esempio 270115-MAR02-BO');
    if (!n) return toast('Scrivi il tuo nome');
    saveName(n);
    enter(c);
  } },
    h('h2', {}, 'Gestore Presenze'),
    error && h('p', { class: 'error', role: 'alert' }, error),
    h('div', { class: 'codegroup' }, h('b', {}, 'Codice Assemblea:'), boxes.el),
    h('label', {}, 'Nome Uomo chiave / Capitano:', nameI),
    h('button', { class: 'primary' }, 'Entra')),
    h('div', { class: 'responsabile' }, h('button', { type: 'button', onclick: () => { carried = { code: boxes.parts(), name: nameI.value }; location.hash = '#manager'; } }, 'SONO UN RESPONSABILE')));
  (isCode(code) ? nameI : boxes.boxes[0]).focus();
}

// Ingresso responsabili: codice assemblea, nome e password di 6 cifre.
export function managerView(root, store, enter, cancel) {
  const boxes = codeBoxes(carried.code);
  const nameI = h('input', { maxlength: 60, autocomplete: 'name', required: true, value: carried.name || '' });
  carried = {};
  const pass = h('input', { type: 'password', inputmode: 'numeric', maxlength: 6, autocomplete: 'current-password', required: true });
  root.replaceChildren(h('form', { class: 'card login', onsubmit: async e => {
    e.preventDefault();
    const code = boxes.value(), pin = pass.value.trim();
    const plain = v => String(v).trim().replace(/\s+/g, ' ').toLocaleUpperCase('it');
    try {
      if (!isCode(code) || !/^[0-9]{6}$/.test(pin)) throw new Error('formato');
      await store.joinGuest(code, pin);
      const grant = await store.get(`grants/${code}/${pin}`);
      if (plain(grant?.name) !== plain(nameI.value)) throw new Error('nome');
      enter(code, pin);
    } catch { pass.value = ''; toast('Codice, nome o password non corretti'); }
  } }, h('h2', {}, 'Accesso Responsabili'),
    h('div', { class: 'codegroup' }, h('b', {}, 'Codice Assemblea'), boxes.el),
    h('label', {}, 'Nome Responsabile', nameI),
    h('label', {}, 'Password', pass),
    h('button', { class: 'primary' }, 'Entra'),
    h('button', { type: 'button', onclick: cancel }, 'Annulla')));
  [...boxes.boxes, nameI, pass].find(i => !i.value).focus();
}

export function loginView(root, store, done, cancel) {
  const pass = h('input', { type: 'password', placeholder: 'Password', 'aria-label': 'Password', required: true, autocomplete: 'current-password' });
  root.replaceChildren(h('form', { class: 'card login', onsubmit: async e => {
    e.preventDefault();
    try { await store.login(pass.value); addLog(store, 'generale', 'Admin', 'Admin', 'Accesso all\'area Admin'); done(); }
    catch { pass.value = ''; toast('Password non corretta'); }
  } }, h('h2', {}, 'Accesso ADMIN'), pass,
    h('button', { class: 'primary' }, 'Entra'),
    h('button', { type: 'button', onclick: cancel }, 'Annulla')));
  pass.focus();
}

// Codice in tre caselle: 6 numeri, 5 lettere o numeri, 2 lettere. Incollando il codice intero si riempiono tutte.
function codeBoxes(initial = []) {
  const spec = [[6, /[^0-9]/g, '270115', 'data, 6 numeri'], [5, /[^A-Z0-9]/g, 'MAR02', 'circoscrizione, 5 lettere o numeri'],
    [2, /[^A-Z]/g, 'BO', 'provincia, 2 lettere']];
  const boxes = spec.map(([size, , placeholder, what], i) => h('input', { placeholder, class: 'upper', style: `flex:${size + 1}`,
    autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', inputmode: i ? 'text' : 'numeric',
    'aria-label': `Codice Assemblea: ${what}` }));
  const clean = (v, i) => v.toUpperCase().replace(spec[i][1], '').slice(0, spec[i][0]);
  // Codice intero, con o senza trattini e spazi, anche dentro un messaggio o un link.
  function fill(text) {
    const m = /([0-9]{6})[\s\-–—_]*([A-Z0-9]{5})[\s\-–—_]*([A-Z]{2})/.exec(text.toUpperCase());
    if (!m) return false;
    boxes.forEach((x, i) => { x.value = m[i + 1]; });
    boxes[2].focus();
    return true;
  }
  boxes.forEach((x, i) => {
    x.value = clean(initial[i] || '', i);
    x.addEventListener('paste', e => {
      const text = e.clipboardData.getData('text');
      if (fill(text)) return e.preventDefault();
      // Un pezzo di codice resta nella casella, ripulito dai caratteri non ammessi.
      e.preventDefault();
      x.value = clean(text, i);
      if (x.value.length === spec[i][0]) boxes[i + 1]?.focus();
    });
    x.addEventListener('input', e => {
      // Alcune tastiere dei telefoni inseriscono il testo copiato senza l'evento "incolla".
      if (x.value.length > spec[i][0] && fill(x.value)) return;
      const at = x.selectionStart, v = clean(x.value, i);
      if (v !== x.value) {
        const pos = clean(x.value.slice(0, at), i).length;
        x.value = v;
        x.setSelectionRange(pos, pos);
      }
      if (e.inputType?.startsWith('insert') && v.length === spec[i][0] && x.selectionStart === v.length) boxes[i + 1]?.focus();
    });
    x.addEventListener('keydown', e => { if (e.key === 'Backspace' && !x.value && i) { e.preventDefault(); boxes[i - 1].focus(); } });
  });
  const el = h('div', { class: 'codeboxes' }, boxes[0], h('span', {}, '-'), boxes[1], h('span', {}, '-'), boxes[2]);
  // Con la sola prima casella restano utilizzabili i vecchi codici numerici.
  const value = () => boxes.map(x => x.value).filter(Boolean).join('-');
  return { el, boxes, value, parts: () => boxes.map(x => x.value) };
}

// I tre campi da cui nasce il codice, con l'anteprima. "current" li precompila.
export function codeFields(current = '') {
  const m = /^(\d\d)(\d\d)(\d\d)-([A-Z0-9]{5})-([A-Z]{2})$/.exec(current);
  const text = (value, len, placeholder) => h('input', { value, maxlength: len, placeholder, autocomplete: 'off',
    autocapitalize: 'characters', spellcheck: 'false', class: 'upper', required: true });
  const circ = text(m?.[4] || '', 5, 'Es. MAR02');
  const date = h('input', { type: 'date', min: '2000-01-01', max: '2099-12-31', required: true, value: m ? `20${m[1]}-${m[2]}-${m[3]}` : '' });
  const prov = text(m?.[5] || '', 2, 'Es. BO');
  const preview = h('strong', { class: 'code' });
  // Il codice completo, oppure null se manca qualcosa.
  const value = () => {
    const code = `${date.value.slice(2).replaceAll('-', '')}-${circ.value.trim().toUpperCase()}-${prov.value.trim().toUpperCase()}`;
    return isCode(code) ? code : null;
  };
  const update = () => { preview.textContent = value() || '—'; };
  [circ, date, prov].forEach(i => i.addEventListener('input', update));
  update();
  const el = h('div', {},
    h('label', {}, 'Abbreviativo circoscrizione (5 caratteri)', circ),
    h('label', {}, 'Data assemblea', date),
    h('label', {}, 'Provincia del luogo dell\'assemblea (2 lettere)', prov),
    h('p', {}, 'Codice Assemblea: ', preview));
  return { el, value };
}
export const CODE_HELP = 'Completa i campi: 5 lettere o numeri per la circoscrizione, la data e 2 lettere per la provincia';

// Sposta l'assemblea (planimetrie, orari e numeri) su un nuovo codice: quello vecchio smette di funzionare.
export async function changeCode(store, from, to) {
  await moveEvent(store, from, to);
  try { // il registro segue il nuovo codice
    const logs = await store.get(`logs/${from}`);
    if (logs) { await store.set(`logs/${to}`, logs); await store.set(`logs/${from}`, null); }
  } catch (e) { console.error(e); }
}
async function moveEvent(store, from, to) {
  if (!isCode(to)) throw new Error('codice non valido');
  if (await store.get(`index/${to}`)) throw new Error('codice già usato: scegline un altro');
  const info = await store.get(`index/${from}`);
  const data = await store.get(`events/${from}`);
  if (!info || !data) throw new Error('assemblea non trovata');
  const { counts, ...rest } = data;
  let grants = null; // gli accessi speciali seguono il nuovo codice (i loro link vanno ricondivisi)
  try { grants = await store.get(`grants/${from}`); } catch (e) { console.error(e); }
  for (const g of Object.values(grants || {})) if (g.message) g.message = g.message.replaceAll(from, to);
  // Prima tutto il resto: le regole accettano i numeri solo se i settori esistono già.
  await store.update({ [`index/${to}`]: info,
    ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [`events/${to}/${k}`, v])),
    ...(grants && { [`grants/${to}`]: grants }) });
  try {
    if (counts) {
      try { await store.set(`events/${to}/counts`, counts); }
      catch { // regole non ancora ripubblicate: i numeri passano, l'ora di inserimento diventa quella attuale
        for (const sectors of Object.values(counts)) for (const c of Object.values(sectors)) c.ts = store.stamp();
        await store.set(`events/${to}/counts`, counts);
      }
    }
  } catch (e) {
    await store.update({ [`index/${to}`]: null, [`events/${to}`]: null });
    if (grants) await store.set(`grants/${to}`, null);
    throw e;
  }
  await store.update({ [`index/${from}`]: null, [`events/${from}`]: null });
  if (grants) await store.set(`grants/${from}`, null);
}

// Crea una nuova assemblea oppure ne apre una esistente.
export async function chooserView(root, store) {
  const box = h('div');
  const open = code => { location.hash = `#admin/${code}`; };
  let list = [], old = null;
  const load = async () => {
    list = Object.entries(await store.get('index') || {}).map(([code, v]) => ({ code, ...v })).sort((a, b) => b.ts - a.ts);
    old = await store.get('plans'); // planimetrie caricate con la versione precedente
  };

  function createForm() {
    const nameI = h('input', { maxlength: NAME_MAX, required: true, placeholder: 'Es. Assemblea di primavera' });
    const fields = codeFields();
    const from = h('select', {},
      h('option', { value: '' }, 'Nessuna: le carico dopo'),
      h('option', { value: 'file' }, 'Un file di configurazione .json…'),
      old && h('option', { value: 'old' }, 'Quelle già caricate (versione precedente)'),
      list.map(a => h('option', { value: a.code }, `${a.name} (${a.code})`)));
    const fileI = h('input', { type: 'file', accept: '.json,application/json' });
    const fileInfo = h('small');
    const fileBox = h('div', { hidden: true }, h('label', {}, 'File .json esportato con "Esporta configurazione"', fileI), h('p', {}, fileInfo));
    const readFile = async () => parseConfig(await fileI.files[0].text());
    from.addEventListener('change', () => { fileBox.hidden = from.value !== 'file'; });
    // Il file si controlla subito, così un file sbagliato si vede prima di premere Crea.
    fileI.addEventListener('change', async () => {
      fileInfo.textContent = '';
      if (!fileI.files[0]) return;
      try {
        const cfg = await readFile();
        fileInfo.textContent = `Planimetrie: ${Object.keys(cfg.plans).length} · Settori: ${Object.keys(cfg.sectors).length}`;
      } catch (e) { fileI.value = ''; toast('File non valido: ' + e.message); }
    });
    const button = h('button', { class: 'primary' }, 'Crea');
    const form = h('form', { class: 'card', onsubmit: async e => {
      e.preventDefault();
      const code = fields.value(), name = nameI.value.trim().slice(0, NAME_MAX);
      if (!code) return toast(CODE_HELP);
      if (!name) return toast('Scrivi il nome dell\'assemblea');
      if (from.value === 'file' && !fileI.files[0]) return toast('Scegli il file .json');
      button.disabled = true;
      try {
        if (await store.get(`index/${code}`)) { button.disabled = false; return toast(`Esiste già un\'assemblea con il codice ${code}`); }
        const changes = { [`index/${code}`]: { name, ts: store.now() }, [`events/${code}/info`]: { name } };
        if (from.value === 'file') {
          const cfg = await readFile(), v = store.now();
          for (const p of Object.values(cfg.plans)) p.v = v;
          for (const key of ['plans', 'images', 'sectors']) changes[`events/${code}/${key}`] = cfg[key];
        } else if (from.value) {
          const base = from.value === 'old' ? '' : `events/${from.value}/`;
          for (const key of ['plans', 'images', 'sectors']) changes[`events/${code}/${key}`] = await store.get(base + key);
        }
        await store.update(changes);
        addLog(store, code, 'Admin', 'Admin', `Creata l'assemblea "${name}"`);
        open(code);
      } catch (e) { button.disabled = false; toast('Assemblea non creata: ' + e.message); }
    } },
      h('h3', {}, 'Nuova Assemblea'),
      h('label', {}, 'Nome dell\'assemblea', nameI),
      fields.el,
      h('label', {}, 'Copia planimetrie e settori da', from),
      fileBox,
      button);
    box.replaceChildren(form);
    nameI.focus();
  }

  // Dal codice AAMMGG-CIRCOSCRIZIONE-PROVINCIA; i vecchi codici numerici restano senza filtri.
  function parts(code) {
    const m = /^(\d\d)(\d\d)(\d\d)-([A-Z0-9]{5})-([A-Z]{2})$/.exec(code);
    return m ? { day: `${m[1]}${m[2]}${m[3]}`, date: `${m[3]}/${m[2]}/20${m[1]}`, circ: m[4], place: m[5] } : {};
  }
  const picked = { circ: '', place: '', day: '' };
  const listBox = h('div'), filterBox = h('div', { class: 'filters' });

  function filters() {
    const all = list.map(a => parts(a.code));
    const select = (key, label, text = x => x[key]) => {
      const values = new Map(all.filter(x => x[key]).map(x => [x[key], text(x)]));
      if (!values.has(picked[key])) picked[key] = '';
      const el = h('select', { onchange: () => { picked[key] = el.value; existing(); } },
        h('option', { value: '' }, 'Tutte'), [...values].sort().map(([v, t]) => h('option', { value: v }, t)));
      el.value = picked[key];
      return h('label', {}, label, el);
    };
    filterBox.replaceChildren(select('circ', 'Circoscrizione'), select('place', 'Luogo (provincia)'), select('day', 'Data', x => x.date));
  }

  function existing() {
    const shown = list.filter(a => { const x = parts(a.code); return Object.entries(picked).every(([k, v]) => !v || x[k] === v); });
    if (!shown.length) return listBox.replaceChildren(h('p', { class: 'muted card' },
      list.length ? 'Nessuna assemblea con questi filtri.' : 'Non ci sono ancora assemblee.'));
    listBox.replaceChildren(h('ul', { class: 'schedules' }, shown.map(a => h('li', {},
      h('div', {}, h('strong', {}, a.name), h('small', {}, `Codice ${a.code}`)),
      h('div', { class: 'row wrap' },
        h('button', { class: 'primary', onclick: () => open(a.code) }, 'Apri'),
        h('button', { class: 'danger', onclick: async () => {
          if (!await confirmDelete(a.name)) return;
          try {
            await store.update({ [`index/${a.code}`]: null, [`events/${a.code}`]: null });
            await store.set(`grants/${a.code}`, null).catch(console.error);
            // Il registro resta: deve comparire anche l'eliminazione.
            await addLog(store, a.code, 'Admin', 'Admin', `Eliminata l'assemblea "${a.name}"`);
            await load();
            filters();
            existing();
          } catch (e) { toast('Non eliminata: ' + e.message); }
        } }, 'Elimina'))))));
  }

  await load();
  filters();
  existing();
  const create = h('button', { type: 'button', onclick: () => { createForm(); box.scrollIntoView(); } }, 'Crea nuova Assemblea');
  const logBox = h('div', { class: 'allog', hidden: true });
  let stopLog = null;
  const toggle = h('button', { type: 'button', class: 'logtoggle', onclick: () => {
    if (stopLog) { stopLog(); stopLog = null; } else stopLog = logView(logBox, store);
    logBox.hidden = !stopLog;
    toggle.textContent = stopLog ? 'Nascondi Log' : 'Mostra Log';
  } }, 'Mostra Log');
  root.replaceChildren(filterBox, listBox, h('div', { class: 'newevent' }, toggle, create), box, logBox);
  return () => stopLog?.();
}

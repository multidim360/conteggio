// Schermate di ingresso: codice e nome per chi conta, password e scelta dell'assemblea per l'admin.
import { h, toast } from './ui.js';

const NAME = 'conta-presenze-nome';
export const isCode = v => /^[0-9]{4,8}$/.test(v);
export function savedName() { try { return localStorage.getItem(NAME) || ''; } catch { return ''; } }
export function saveName(v) { try { localStorage.setItem(NAME, v); } catch {} }

export function homeView(root, code, error, enter) {
  const codeI = h('input', { value: isCode(code) ? code : '', inputmode: 'numeric', autocomplete: 'off', maxlength: 8, required: true });
  const nameI = h('input', { value: savedName(), maxlength: 60, autocomplete: 'name', required: true });
  root.replaceChildren(h('form', { class: 'card login', onsubmit: e => {
    e.preventDefault();
    const c = codeI.value.trim(), n = nameI.value.trim();
    if (!isCode(c)) return toast('Il codice è fatto di soli numeri (da 4 a 8 cifre)');
    if (!n) return toast('Scrivi il tuo nome');
    saveName(n);
    enter(c);
  } },
    h('h2', {}, 'Conta presenze'),
    error && h('p', { class: 'error', role: 'alert' }, error),
    h('label', {}, 'Codice Assemblea:', codeI),
    h('label', {}, 'Nome Uomo chiave / Capitano:', nameI),
    h('button', { class: 'primary' }, 'Entra')));
  (codeI.value ? nameI : codeI).focus();
}

export function loginView(root, store, done, cancel) {
  const pass = h('input', { type: 'password', placeholder: 'Password', 'aria-label': 'Password', required: true, autocomplete: 'current-password' });
  root.replaceChildren(h('form', { class: 'card login', onsubmit: async e => {
    e.preventDefault();
    try { await store.login(pass.value); done(); }
    catch { pass.value = ''; toast('Password non corretta'); }
  } }, h('h2', {}, 'Accesso ADMIN'), pass,
    h('button', { class: 'primary' }, 'Entra'),
    h('button', { type: 'button', onclick: cancel }, 'Annulla')));
  pass.focus();
}

const newCode = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);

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
    const nameI = h('input', { maxlength: 80, required: true, placeholder: 'Es. Assemblea di primavera' });
    const codeI = h('input', { value: newCode(), inputmode: 'numeric', maxlength: 8, required: true });
    const from = h('select', {},
      h('option', { value: '' }, 'Nessuna: le carico dopo'),
      old && h('option', { value: 'old' }, 'Quelle già caricate (versione precedente)'),
      list.map(a => h('option', { value: a.code }, `${a.name} (${a.code})`)));
    const button = h('button', { class: 'primary' }, 'Crea');
    const form = h('form', { class: 'card', onsubmit: async e => {
      e.preventDefault();
      const code = codeI.value.trim(), name = nameI.value.trim().slice(0, 80);
      if (!isCode(code)) return toast('Il codice è fatto di soli numeri (da 4 a 8 cifre)');
      if (!name) return toast('Scrivi il nome dell\'assemblea');
      button.disabled = true;
      try {
        if (await store.get(`index/${code}`)) { button.disabled = false; return toast('Codice già usato: scegline un altro'); }
        const changes = { [`index/${code}`]: { name, ts: store.now() }, [`events/${code}/info`]: { name } };
        if (from.value) {
          const base = from.value === 'old' ? '' : `events/${from.value}/`;
          for (const key of ['plans', 'images', 'sectors']) changes[`events/${code}/${key}`] = await store.get(base + key);
        }
        await store.update(changes);
        open(code);
      } catch (e) { button.disabled = false; toast('Assemblea non creata: ' + e.message); }
    } },
      h('h3', {}, 'Nuova Assemblea'),
      h('label', {}, 'Nome dell\'assemblea', nameI),
      h('label', {}, 'Codice numerico per chi conta', codeI),
      h('label', {}, 'Copia planimetrie e settori da', from),
      button);
    box.replaceChildren(form);
    nameI.focus();
  }

  function existing() {
    if (!list.length) return box.replaceChildren(h('p', { class: 'muted card' }, 'Non ci sono ancora assemblee.'));
    box.replaceChildren(h('ul', { class: 'schedules' }, list.map(a => h('li', {},
      h('div', {}, h('strong', {}, a.name), h('small', {}, `Codice ${a.code}`)),
      h('div', { class: 'row wrap' },
        h('button', { class: 'primary', onclick: () => open(a.code) }, 'Apri'),
        h('button', { class: 'danger', onclick: async () => {
          if (!confirm(`Eliminare "${a.name}" con planimetrie, orari e numeri? Non si può annullare.`)) return;
          try {
            await store.update({ [`index/${a.code}`]: null, [`events/${a.code}`]: null });
            await load();
            existing();
          } catch (e) { toast('Non eliminata: ' + e.message); }
        } }, 'Elimina'))))));
  }

  await load();
  const choices = [['Crea nuova Assemblea', createForm], ['Accedi a una esistente', existing]].map(([label, show]) =>
    h('button', { type: 'button', onclick: e => { choices.forEach(b => b.classList.toggle('active', b === e.target)); show(); } }, label));
  root.replaceChildren(h('div', { class: 'choices' }, choices), box);
}

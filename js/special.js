// Accesso Responsabili: ogni responsabile ha nome, codice di 6 cifre (la sua password) e le funzioni scelte.
import { h, toast } from './ui.js?v=3.0';
import { shareBox } from './share.js?v=3.0';

// [chiave nel database, etichetta, valore se abilitata]
export const PERMS = [['plans', 'Planimetrie', 'w'], ['count', 'Richiesta Conteggi', 'w'], ['report', 'Risultati', 'w'],
  ['access', 'Accesso Uscieri', 'r'], ['manage', 'Gestione Accessi', 'w']];
const isPin = v => /^[0-9]{6}$/.test(v);
const enabled = g => PERMS.filter(([k]) => g[k]).map(([, label]) => `[${label}]`).join(' ');
const newPin = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');

export function specialPanel({ grants, eventName, code, base, copy }) {
  let list = {}, openId = null, editing = null;
  const box = h('div'), formBox = h('div');
  const run = p => p.catch(e => toast('Errore: ' + e.message));

  function openForm(id) {
    const g = id ? list[id] : {};
    editing = id;
    const nameI = h('input', { value: g.name || '', maxlength: 60, required: true });
    const pinI = h('input', { value: isPin(id) ? id : newPin(), maxlength: 6, inputmode: 'numeric', autocomplete: 'off', required: true });
    const checks = PERMS.map(([key, label, value]) => {
      const c = h('input', { type: 'checkbox' });
      c.checked = !!g[key];
      return [key, label, value, c];
    });
    formBox.replaceChildren(h('form', { class: 'card', onsubmit: e => {
      e.preventDefault();
      const name = nameI.value.trim().slice(0, 60), pin = pinI.value.trim();
      if (!name) return toast('Scrivi il nome del responsabile');
      if (!isPin(pin)) return toast('Il codice di accesso deve avere 6 cifre');
      if (pin !== id && list[pin]) return toast('Codice già assegnato a un altro responsabile');
      const data = { name, ts: g.ts || Date.now() };
      for (const [key, , value, c] of checks) if (c.checked) data[key] = value;
      if (!PERMS.some(([k]) => data[k])) return toast('Scegli almeno una funzione');
      formBox.replaceChildren();
      openId = pin;
      run(grants.set(pin, data).then(() => id && id !== pin ? grants.remove(id) : null).then(() => toast('Accesso salvato')));
    } },
      h('h3', {}, id ? 'Modifica responsabile' : 'Nuovo responsabile'),
      h('label', {}, 'Nome Responsabile', nameI),
      h('label', {}, 'Codice di accesso / Password (6 cifre)', pinI),
      checks.map(([, label, , c]) => h('label', { class: 'check' }, c, ' ' + label)),
      h('div', { class: 'row wrap' }, h('button', { class: 'primary' }, 'Salva'),
        h('button', { type: 'button', onclick: () => formBox.replaceChildren() }, 'Annulla'))));
    nameI.focus();
  }

  function share(id, g) {
    const url = `${base}#${code}/${id}`;
    const subject = `Accesso responsabili uscieri "${eventName()}"`;
    const full = `${subject}\n\n${base}#manager\nCodice Assemblea: ${code}\nNome Responsabile: ${g.name}\nPassword: ${id}\n\n`
      + `Link diretto senza password\n${url}\n\nFunzioni abilitate: ${enabled(g)}`;
    const draft = { text: g.message };
    // Il messaggio personalizzato si salva quando si lascia la casella (o con "Ripristina testo").
    const save = () => {
      if (draft.text === list[id]?.message) return;
      const { message, ...rest } = list[id];
      const data = draft.text ? { ...rest, message: draft.text.slice(0, 2000) } : rest;
      list[id] = data;
      run(grants.set(id, data).then(() => toast('Messaggio salvato')));
    };
    return shareBox({ url, copy, draft, save, msg: { subject, full }, fileName: `qr-responsabile-${g.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.png` });
  }

  function render() {
    const items = Object.entries(list).sort((a, b) => a[1].ts - b[1].ts);
    box.replaceChildren(...(!items.length ? [h('p', { class: 'muted card' }, 'Non ci sono ancora responsabili.')] : items.map(([id, g]) =>
      h('section', { class: 'card' },
        h('h3', {}, g.name), h('p', { class: 'muted' }, enabled(g)),
        !isPin(id) && h('p', { class: 'muted' }, 'Vecchio accesso speciale: premi "Modifica" e salva per assegnare il codice di 6 cifre.'),
        h('div', { class: 'row wrap actions' },
          isPin(id) && h('button', { type: 'button', class: openId === id ? null : 'primary', onclick: () => { openId = openId === id ? null : id; render(); } },
            openId === id ? 'Chiudi' : 'Invia messaggio e QR'),
          h('button', { type: 'button', onclick: () => openForm(id) }, 'Modifica'),
          h('button', { type: 'button', class: 'danger', onclick: () => {
            if (!confirm(`Revocare l'accesso di "${g.name}"? Password, link e QR non funzioneranno più.`)) return;
            if (editing === id) formBox.replaceChildren();
            run(grants.remove(id).then(() => toast('Accesso revocato')));
          } }, 'Revoca')),
        openId === id && isPin(id) && share(id, g)))));
  }

  const el = h('div', {},
    h('section', { class: 'card' }, h('h3', {}, 'Accesso Responsabili'),
      h('p', { class: 'muted' }, 'Ogni responsabile entra da "Sono un responsabile" con la sua password, o con il link diretto, e usa solo le funzioni scelte.'),
      h('button', { type: 'button', class: 'primary', onclick: () => openForm(null) }, '+ Aggiungi responsabile')),
    formBox, box);
  const stop = grants.on(v => {
    const next = v || {};
    if (JSON.stringify(next) === JSON.stringify(list) && box.childElementCount) return;
    list = next;
    render();
  }, () => box.replaceChildren(h('p', { class: 'error card' }, 'Responsabili non disponibili: pubblica il nuovo database.rules.json in Firebase.')));
  return { el, stop };
}

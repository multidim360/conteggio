// Accessi speciali: l'admin crea utenze che vedono o modificano solo alcune schede, ognuna con link, QR e messaggio.
import { h, toast } from './ui.js?v=1.9';
import { randomId } from './store.js?v=1.9';
import { shareBox } from './share.js?v=1.9';

export const TABS = [['plans', 'Planimetrie/Settori'], ['count', 'Timer/Conteggi'],
  ['report', 'Risultati/Esportazione'], ['access', 'Accesso Uscieri']];
const LEVELS = { r: 'solo visualizza', w: 'visualizza e modifica' };
const summary = g => TABS.filter(([k]) => g[k]).map(([k, label]) => k === 'access' ? label : `${label} (${LEVELS[g[k]]})`).join(', ');

export function specialPanel({ grants, eventName, link, copy }) {
  let list = {}, openId = null, editing = null;
  const box = h('div'), formBox = h('div');
  const run = p => p.catch(e => toast('Errore: ' + e.message));

  function openForm(id) {
    const g = id ? list[id] : {};
    editing = id;
    const nameI = h('input', { value: g.name || '', maxlength: 60, required: true, placeholder: 'Es. Responsabile conteggi' });
    const selects = TABS.map(([key, label]) => {
      const options = key === 'access' ? [['', 'Non visibile'], ['r', 'Visibile (può condividere)']]
        : [['', 'Non visibile'], ['r', 'Solo visualizza'], ['w', 'Visualizza e modifica']];
      const s = h('select', {}, options.map(([v, t]) => h('option', { value: v }, t)));
      s.value = g[key] || '';
      return [key, label, s];
    });
    formBox.replaceChildren(h('form', { class: 'card', onsubmit: e => {
      e.preventDefault();
      const name = nameI.value.trim().slice(0, 60);
      if (!name) return toast('Scrivi il nome dell\'utenza');
      const data = { name, ts: g.ts || Date.now() };
      for (const [key, , s] of selects) if (s.value) data[key] = s.value;
      if (!TABS.some(([k]) => data[k])) return toast('Scegli almeno una scheda');
      if (g.message) data.message = g.message;
      const key = id || randomId(24);
      formBox.replaceChildren();
      openId = key;
      run(grants.set(key, data).then(() => toast('Accesso salvato')));
    } },
      h('h3', {}, id ? 'Modifica accesso' : 'Nuovo accesso speciale'),
      h('label', {}, 'Nome dell\'utenza', nameI),
      selects.map(([, label, s]) => h('label', {}, label, s)),
      h('div', { class: 'row wrap' }, h('button', { class: 'primary' }, 'Salva'),
        h('button', { type: 'button', onclick: () => formBox.replaceChildren() }, 'Annulla'))));
    nameI.focus();
  }

  function share(id, g) {
    const url = link(id);
    const subject = `Accesso riservato "${eventName()}"`;
    const full = `${subject}\n\nPer: ${g.name}\nSezioni: ${summary(g)}\n\n${url}\n\nNota: link personale, non inoltrarlo.`;
    const draft = { text: g.message };
    // Il messaggio personalizzato si salva quando si lascia la casella (o con "Ripristina testo").
    const save = () => {
      if (draft.text === list[id]?.message) return;
      const { message, ...rest } = list[id];
      const data = draft.text ? { ...rest, message: draft.text.slice(0, 2000) } : rest;
      list[id] = data;
      run(grants.set(id, data).then(() => toast('Messaggio salvato')));
    };
    return shareBox({ url, copy, draft, save, msg: { subject, full }, fileName: `qr-accesso-${g.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.png` });
  }

  function render() {
    const items = Object.entries(list).sort((a, b) => a[1].ts - b[1].ts);
    box.replaceChildren(...(!items.length ? [h('p', { class: 'muted card' }, 'Non ci sono ancora accessi speciali.')] : items.map(([id, g]) =>
      h('section', { class: 'card' },
        h('h3', {}, g.name), h('p', { class: 'muted' }, summary(g)),
        h('div', { class: 'row wrap actions' },
          h('button', { type: 'button', class: openId === id ? null : 'primary', onclick: () => { openId = openId === id ? null : id; render(); } },
            openId === id ? 'Chiudi' : 'Link, QR e messaggio'),
          h('button', { type: 'button', onclick: () => openForm(id) }, 'Modifica'),
          h('button', { type: 'button', class: 'danger', onclick: () => {
            if (!confirm(`Revocare l'accesso "${g.name}"? Link e QR non funzioneranno più.`)) return;
            if (editing === id) formBox.replaceChildren();
            run(grants.remove(id).then(() => toast('Accesso revocato')));
          } }, 'Revoca')),
        openId === id && share(id, g)))));
  }

  const el = h('div', {},
    h('section', { class: 'card' }, h('h3', {}, 'Accessi speciali'),
      h('p', { class: 'muted' }, 'Ogni utenza ha un link personale: chi lo possiede entra senza password e solo nelle schede scelte.'),
      h('button', { type: 'button', class: 'primary', onclick: () => openForm(null) }, '+ Nuovo accesso')),
    formBox, box);
  const stop = grants.on(v => {
    const next = v || {};
    if (JSON.stringify(next) === JSON.stringify(list) && box.childElementCount) return;
    list = next;
    render();
  }, () => box.replaceChildren(h('p', { class: 'error card' }, 'Accessi speciali non disponibili: pubblica il nuovo database.rules.json in Firebase.')));
  return { el, stop };
}

// Messaggio di accesso per chi conta: condivisione dal dispositivo, copia e QR.
import { h, toast } from './ui.js?v=2.7';

export function accessMessage(name, code, url) {
  const subject = `Accesso conteggio uscieri "${name}"`;
  const body = `Codice Assemblea: ${code}\n\n${url}\n\n`
    + 'Nota: All\'accesso inserisci il nome dell\'Uomo Chiave/Capitano (verrà notificato in automatico durante l\'invio del conteggio).';
  return { subject, body, full: `${subject}\n\n${body}` };
}

// PNG (non GIF): così le app di messaggistica lo mostrano come una normale foto.
function qrPng(text) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), cell = 10, margin = 4 * cell;
  const c = document.createElement('canvas');
  c.width = c.height = n * cell + 2 * margin;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000';
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (qr.isDark(y, x)) g.fillRect(margin + x * cell, margin + y * cell, cell, cell);
  return c.toDataURL('image/png');
}

// draft conserva il testo modificato a mano anche quando il riquadro viene ridisegnato.
export function shareBox({ name, code, url, copy, draft = {}, save, msg, fileName = `qr-assemblea-${code}.png` }) {
  const m = msg || accessMessage(name, code, url);
  const src = qrPng(url);
  // Il file è pronto prima del tocco: la condivisione deve partire subito dal clic.
  const bytes = Uint8Array.from(atob(src.split(',')[1]), c => c.charCodeAt(0));
  const file = new File([bytes], fileName, { type: 'image/png' });

  const text = h('textarea', { class: 'message', rows: 12, 'aria-label': 'Messaggio da condividere',
    onchange: save, oninput: () => { draft.text = text.value === m.full ? undefined : text.value; } });
  text.value = draft.text ?? m.full;

  async function send() {
    const data = { title: m.subject, text: text.value };
    if (navigator.canShare?.({ files: [file] })) data.files = [file];
    try { await navigator.share(data); }
    catch (e) { if (e.name !== 'AbortError') toast('Condivisione non riuscita: usa uno dei pulsanti sotto'); }
  }
  return [
    h('img', { class: 'qr', src, alt: 'Codice QR del link' }),
    h('p', {}, h('a', { href: url }, url)),
    h('h4', {}, 'Messaggio (modificabile)'),
    text,
    h('div', { class: 'row wrap actions' },
      navigator.share && h('button', { type: 'button', class: 'primary', onclick: send }, 'Condividi'),
      h('button', { type: 'button', onclick: () => copy(url) }, 'Copia link'),
      h('button', { type: 'button', onclick: () => copy(text.value, 'Messaggio copiato') }, 'Copia messaggio'),
      h('a', { class: 'button', href: src, download: fileName }, 'Scarica QR'),
      h('button', { type: 'button', onclick: () => { draft.text = undefined; text.value = m.full; save?.(); } }, 'Ripristina testo'))
  ].filter(Boolean);
}

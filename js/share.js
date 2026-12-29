// Messaggio di accesso per chi conta: condivisione dal dispositivo, mail, WhatsApp, SMS e QR.
import { h, toast } from './ui.js?v=1.6';

export function message(name, code, url) {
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

export function shareBox({ name, code, url, copy }) {
  const m = message(name, code, url);
  const src = qrPng(url);
  const fileName = `qr-assemblea-${code}.png`;
  // Il file è pronto prima del tocco: la condivisione deve partire subito dal clic.
  const bytes = Uint8Array.from(atob(src.split(',')[1]), c => c.charCodeAt(0));
  const file = new File([bytes], fileName, { type: 'image/png' });

  async function send() {
    const data = { title: m.subject, text: m.full };
    if (navigator.canShare?.({ files: [file] })) data.files = [file];
    try { await navigator.share(data); }
    catch (e) { if (e.name !== 'AbortError') toast('Condivisione non riuscita: usa uno dei pulsanti sotto'); }
  }
  const enc = encodeURIComponent;
  const linkBtn = (label, href, extra = {}) => h('a', { class: 'button', href, ...extra }, label);

  return [
    h('img', { class: 'qr', src, alt: 'Codice QR del link' }),
    h('p', {}, h('a', { href: url }, url)),
    navigator.share && h('p', {}, h('button', { type: 'button', class: 'primary', onclick: send }, 'Condividi')),
    h('div', { class: 'row wrap actions' },
      linkBtn('Email', `mailto:?subject=${enc(m.subject)}&body=${enc(m.body.replace(/\n/g, '\r\n'))}`),
      linkBtn('WhatsApp', `https://wa.me/?text=${enc(m.full)}`, { target: '_blank', rel: 'noopener' }),
      linkBtn('Messaggi', `sms:?&body=${enc(m.full)}`),
      h('button', { type: 'button', onclick: () => copy(m.full, 'Messaggio copiato') }, 'Copia messaggio'),
      h('button', { type: 'button', onclick: () => copy(url) }, 'Copia link'),
      linkBtn('Scarica QR', src, { download: fileName })),
    h('details', {}, h('summary', {}, 'Anteprima messaggio'), h('pre', { class: 'preview' }, m.full))
  ].filter(Boolean);
}

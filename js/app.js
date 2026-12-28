import { createStore, isDemo, persistent } from './store.js';
import { h } from './ui.js';
import { userView } from './user.js';
import { adminView } from './admin.js';

const root = document.getElementById('app');
const banner = document.getElementById('banner');
let stop = () => {}, turn = 0, store;

function message(title, text, ...extra) {
  root.replaceChildren(h('div', { class: 'card' }, h('h2', {}, title), h('p', {}, text), ...extra));
}

async function route() {
  const mine = ++turn;
  stop();
  stop = () => {};
  const [page, code, sector] = location.hash.replace(/^#\/?/, '').split('/');
  const lost = () => message('Link non più valido', 'Chiedi all\'amministratore il link aggiornato.');
  const view = h('div');
  root.replaceChildren(view);
  try {
    let cleanup;
    if (page === 'u' && code) {
      try { await store.joinUser(code); } catch (e) { console.error(e); return lost(); }
      if (mine !== turn) return;
      cleanup = await userView(view, store, sector, lost);
    } else if (page === 'admin') {
      cleanup = await adminView(view, store, route);
    } else {
      return message('Conta presenze', 'Per contare i presenti apri il link ricevuto dall\'amministratore.',
        h('p', {}, h('a', { href: '#/admin' }, 'Area amministratore')),
        isDemo && h('p', {}, h('a', { href: '#/u/demo' }, 'Prova la vista utente')));
    }
    if (mine !== turn) cleanup(); else stop = cleanup;
  } catch (e) {
    console.error(e);
    message('Qualcosa non ha funzionato', e.message);
  }
}

function showBanner(online) {
  banner.hidden = online && !isDemo;
  banner.textContent = !online ? 'Connessione assente: non chiudere la pagina, i dati non sono ancora sincronizzati.'
    : persistent ? 'MODALITÀ DEMO: i dati restano in questo browser. Configura Firebase per condividerli.'
      : 'MODALITÀ DEMO: questo browser non salva i dati, si perdono chiudendo la pagina.';
}

function setupDemoNav() {
  const nav = h('nav', { class: 'demo-nav' },
    h('a', { href: '#/admin', 'data-v': 'admin' }, 'Admin'),
    h('a', { href: '#/u/demo', 'data-v': 'u' }, 'Utente'));
  banner.after(nav);
  const mark = () => nav.querySelectorAll('a').forEach(a =>
    a.classList.toggle('active', location.hash.startsWith(a.dataset.v === 'u' ? '#/u' : '#/admin')));
  addEventListener('hashchange', mark);
  mark();
}

try {
  store = await createStore();
  if (isDemo) {
    showBanner(true);
    if (!location.hash) { try { history.replaceState(null, '', '#/admin'); } catch { location.hash = '#/admin'; } }
    setupDemoNav();
  } else {
    let timer; // evita il lampeggio del banner all'avvio
    store.onConnection(on => {
      clearTimeout(timer);
      if (on) showBanner(true); else timer = setTimeout(() => showBanner(false), 3000);
    });
  }
  addEventListener('hashchange', route);
  route();
} catch (e) {
  console.error(e);
  message('Impossibile avviare', 'Controlla la connessione e il file js/config.js.');
}

import { createStore, isDemo, persistent } from './store.js';
import { h } from './ui.js';
import { userView } from './user.js';
import { adminView } from './admin.js';

const root = document.getElementById('app');
const banner = document.getElementById('banner');
let stop = () => {}, turn = 0, store;
let userHash = isDemo ? '#/u/demo' : ''; // dove si torna uscendo da Admin
const adminBtn = document.getElementById('adminbtn');
adminBtn.addEventListener('click', async () => {
  if (!location.hash.startsWith('#/admin')) { location.hash = '#/admin'; return; }
  stop(); stop = () => {}; // prima si chiudono le letture da amministratore
  try { await store.logout(); } catch (e) { console.error(e); }
  if (location.hash === userHash) route(); else location.hash = userHash;
});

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
  if (page === 'u') userHash = location.hash;
  adminBtn.textContent = page !== 'admin' ? 'ADMIN' : 'Esci da Admin';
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
        );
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

try {
  store = await createStore();
  if (isDemo) {
    showBanner(true);
    if (!location.hash) { try { history.replaceState(null, '', '#/u/demo'); } catch { location.hash = '#/u/demo'; } }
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

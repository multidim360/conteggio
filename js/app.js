import { createStore, scope, isDemo, persistent } from './store.js?v=1.7';
import { h } from './ui.js?v=1.7';
import { userView } from './user.js?v=1.7';
import { adminView } from './admin.js?v=1.7';
import { homeView, loginView, chooserView, savedName, isCode, changeCode } from './home.js?v=1.7';

const root = document.getElementById('app');
const banner = document.getElementById('banner');
let stop = () => {}, turn = 0, store, homeError = '';
let userHash = ''; // dove si torna uscendo da Admin
const adminBtn = document.getElementById('adminbtn');
const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };
async function leaveAdmin() {
  stop(); stop = () => {}; // prima si chiudono le letture da amministratore
  try { await store.logout(); } catch (e) { console.error(e); }
  go(userHash);
}
adminBtn.addEventListener('click', () => { if (location.hash.startsWith('#admin')) leaveAdmin(); else go('#admin'); });

function message(title, text) {
  root.replaceChildren(h('div', { class: 'card' }, h('h2', {}, title), h('p', {}, text)));
}

// Indirizzi: #123456 (chi conta), #123456/settore, #admin, #admin/123456
async function route() {
  const mine = ++turn;
  stop();
  stop = () => {};
  const [page, extra] = location.hash.replace(/^#\/?/, '').split('/');
  const admin = page === 'admin';
  const view = h('div');
  if (!admin) userHash = location.hash;
  adminBtn.textContent = admin ? 'Esci da Admin' : 'ADMIN';
  root.replaceChildren(view);
  const home = (code, error) => homeView(view, code, error, c => go(`#${c}`));
  try {
    let cleanup = () => {};
    if (admin) {
      if (!await store.isAdmin()) {
        adminBtn.textContent = 'ADMIN';
        return loginView(view, store, route, leaveAdmin);
      }
      const info = isCode(extra || '') && await store.get(`index/${extra}`);
      if (mine !== turn) return;
      if (info) cleanup = await adminView(view, scope(store, extra), { code: extra, name: info.name,
        rename: name => store.update({ [`index/${extra}/name`]: name, [`events/${extra}/info/name`]: name }),
        changeCode: async to => { await changeCode(store, extra, to); location.hash = `#admin/${to}`; } });
      else await chooserView(view, store);
    } else if (isCode(page)) {
      const name = savedName();
      const error = homeError;
      homeError = '';
      if (!name || error) return home(page, error);
      try { await store.joinUser(page, name); }
      catch (e) { console.error(e); if (mine === turn) home(page, 'Codice non trovato. Controllalo e riprova.'); return; }
      if (mine !== turn) return;
      cleanup = await userView(view, scope(store, page), {
        code: page, name, sectorId: extra,
        onLost: () => { homeError = 'Accesso non più valido: inserisci di nuovo il codice.'; route(); },
        change: () => { stop(); stop = () => {}; home(page); }
      });
    } else {
      return home('');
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
  if (isDemo) showBanner(true);
  else {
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

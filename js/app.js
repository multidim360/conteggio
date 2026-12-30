import { createStore, scope, isDemo, persistent } from './store.js?v=3.0';
import { h } from './ui.js?v=3.0';
import { userView } from './user.js?v=3.0';
import { adminView } from './admin.js?v=3.0';
import { homeView, loginView, managerView, chooserView, savedName, isCode, changeCode } from './home.js?v=3.0';

import { activityLogger, addLog, logView } from './log.js?v=3.0';

const root = document.getElementById('app');
// Se il browser ha ancora in memoria una pagina vecchia senza il tasto, lo si crea: altrimenti resta "Caricamento…".
const logBtn = document.getElementById('logbtn') || document.getElementById('adminbtn').parentNode
  .insertBefore(Object.assign(document.createElement('button'), { type: 'button', id: 'logbtn', hidden: true }), document.getElementById('adminbtn'));
const banner = document.getElementById('banner');
let stop = () => {}, turn = 0, store, homeError = '';
let userHash = ''; // dove si torna uscendo da Admin
const adminBtn = document.getElementById('adminbtn');
const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };
async function leaveAdmin() {
  stop(); stop = () => {}; // prima si chiudono le letture da amministratore
  try { if (await store.isAdmin()) await addLog(store, 'generale', 'Admin', 'Admin', 'Uscita dall\'area Admin'); await store.logout(); } catch (e) { console.error(e); }
  go(userHash);
}
adminBtn.addEventListener('click', () => { if (location.hash.startsWith('#admin')) leaveAdmin(); else go('#admin'); });


function message(title, text) {
  root.replaceChildren(h('div', { class: 'card' }, h('h2', {}, title), h('p', {}, text)));
}

const grantsApi = (code, log) => ({
  on: (cb, onError) => store.on(`grants/${code}`, cb, onError),
  set: async (id, v) => { await store.set(`grants/${code}/${id}`, v); log(`Salvato l'accesso del responsabile "${v.name}"`); },
  remove: async id => {
    const old = await store.get(`grants/${code}/${id}`);
    await store.set(`grants/${code}/${id}`, null);
    log(`Rimosso un codice di accesso di "${old?.name || '?'}"`);
  }
});

// Accesso speciale: il link contiene codice e chiave; i permessi arrivano dal database.
async function specialRoute(view, code = '', key = '', mine) {
  const denied = () => message('Accesso non valido', 'Il link è stato revocato o non è corretto. Chiedine uno nuovo all\'amministratore.');
  if (!isCode(code) || !/^([0-9]{6}|[a-z0-9]{20,40})$/.test(key)) return denied();
  try { await store.joinGuest(code, key); } catch (e) { console.error(e); if (mine === turn) denied(); return; }
  const info = await store.get(`events/${code}/info`);
  if (mine !== turn) return;
  let cleanup = () => {}, seen = null, run = 0;
  // Se l'admin cambia i permessi la pagina si ricostruisce; se revoca, si chiude.
  const unwatch = store.on(`grants/${code}/${key}`, async grant => {
    const sig = grant && JSON.stringify([grant.name, grant.plans, grant.count, grant.report, grant.access, grant.manage]);
    if (sig === seen) return;
    seen = sig;
    const current = ++run;
    cleanup(); cleanup = () => {};
    if (!grant) return denied();
    const box = h('div');
    root.replaceChildren(box);
    const logged = activityLogger(store, scope(store, code), code, grant.name, 'Manager');
    logged.enter();
    const stopView = await adminView(box, logged, { code, name: info?.name || code, guest: grant,
      grants: grant.manage && grantsApi(code, logged.log) });
    const close = () => { stopView(); logged.close(); };
    if (current !== run || mine !== turn) close(); else cleanup = close;
  }, denied);
  stop = () => { run++; unwatch(); cleanup(); };
}

// Indirizzi: #123456 (chi conta), #123456/settore, #admin, #admin/123456, #speciale/123456/chiave
async function route() {
  const mine = ++turn;
  stop();
  stop = () => {};
  const [page, extra, key] = location.hash.replace(/^#\/?/, '').split('/');
  const admin = page === 'admin';
  const view = h('div');
  if (!admin) userHash = location.hash;
  adminBtn.textContent = admin ? 'Esci da Admin' : 'ADMIN';
  logBtn.hidden = true;
  logBtn.textContent = 'Mostra Log';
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
      if (info) {
        const logged = activityLogger(store, scope(store, extra), extra, 'Admin', 'Admin');
        logged.enter();
        const stopView = await adminView(view, logged, { code: extra, name: info.name,
          grants: grantsApi(extra, logged.log),
          rename: async name => {
            await store.update({ [`index/${extra}/name`]: name, [`events/${extra}/info/name`]: name });
            logged.log(`Rinominata l'assemblea in "${name}"`);
          },
          changeCode: async to => {
            await changeCode(store, extra, to);
            await activityLogger(store, scope(store, to), to, 'Admin', 'Admin').log(`Cambiato il codice da ${extra} a ${to}`);
            location.hash = `#admin/${to}`;
          } });
        let stopLog = null;
        const logBox = h('div');
        if (mine === turn) {
          logBtn.hidden = false;
          logBtn.onclick = () => {
            if (stopLog) { stopLog(); stopLog = null; logBox.remove(); }
            else { root.append(logBox); stopLog = logView(logBox, store, extra); }
            view.hidden = !!stopLog;
            logBtn.textContent = stopLog ? 'Chiudi Log' : 'Mostra Log';
          };
        }
        cleanup = () => { stopLog?.(); stopView(); logged.close(); };
      } else cleanup = await chooserView(view, store);
    } else if (page === 'speciale') {
      return await specialRoute(view, extra, key, mine);
    } else if (page === 'manager') {
      return managerView(view, store, (code, pin) => go(`#${code}/${pin}`), () => go(''));
    } else if (isCode(page) && /^[0-9]{6}$/.test(extra || '')) {
      return await specialRoute(view, page, extra, mine);
    } else if (isCode(page)) {
      const name = savedName();
      const error = homeError;
      homeError = '';
      if (!name || error) return home(page, error);
      try { await store.joinUser(page, name); }
      catch (e) { console.error(e); if (mine === turn) home(page, 'Codice non trovato. Controllalo e riprova.'); return; }
      if (mine !== turn) return;
      const logged = activityLogger(store, scope(store, page), page, name, 'User');
      logged.enter();
      const stopUser = await userView(view, logged, {
        code: page, name, sectorId: extra,
        onLost: () => { homeError = 'Accesso non più valido: inserisci di nuovo il codice.'; route(); },
        change: () => { stop(); stop = () => {}; home(page); }
      });
      cleanup = () => { stopUser(); logged.close(); };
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

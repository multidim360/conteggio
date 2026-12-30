// Due implementazioni con la stessa interfaccia: Firebase (reale) e demo (localStorage).
import { firebaseConfig } from './config.js?v=2.6';

export const isDemo = !firebaseConfig.apiKey;
export const persistent = (() => {
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return true; } catch { return false; }
})();
const SDK = 'https://www.gstatic.com/firebasejs/13.5.0';

export function randomId(n = 12) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), b => abc[b % abc.length]).join('');
}

// Lo stesso archivio, limitato a una assemblea: le schermate usano percorsi come "plans" o "counts".
export function scope(store, code) {
  const p = x => `events/${code}/${x}`;
  return {
    now: store.now,
    get: x => store.get(p(x)),
    on: (x, cb, onError) => store.on(p(x), cb, onError),
    set: (x, v) => store.set(p(x), v),
    update: changes => store.update(Object.fromEntries(Object.entries(changes).map(([k, v]) => [p(k), v]))),
    setCount: (cid, sid, n, by) => store.set(p(`counts/${cid}/${sid}`), { n, ts: store.stamp(), by }),
    addCount: (cid, sid, delta, by) => store.add(p(`counts/${cid}/${sid}`), delta, by)
  };
}

async function firebaseStore() {
  const [{ initializeApp }, A, D] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-database.js`)
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = D.getDatabase(app);
  const r = p => D.ref(db, p);
  const get = async p => (await D.get(r(p))).val();
  await auth.authStateReady();
  let offset = 0;
  D.onValue(r('.info/serverTimeOffset'), s => { offset = s.val() || 0; });

  return {
    now: () => Date.now() + offset,
    async joinUser(code, name) {
      if (!auth.currentUser) await A.signInAnonymously(auth);
      // Le regole accettano la scrittura solo se il codice esiste.
      await D.set(r(`members/${auth.currentUser.uid}`), { code, name });
    },
    async joinGuest(code, key) {
      if (!auth.currentUser) await A.signInAnonymously(auth);
      // Le regole accettano la scrittura solo se la chiave esiste.
      await D.set(r(`guests/${auth.currentUser.uid}`), { code, key });
    },
    // La password è controllata dalle regole del database: la scrittura riesce solo se è quella giusta.
    async login(password) {
      if (!auth.currentUser) await A.signInAnonymously(auth);
      await D.set(r(`adminKeys/${auth.currentUser.uid}`), password);
    },
    async logout() { if (auth.currentUser) await D.set(r(`adminKeys/${auth.currentUser.uid}`), null); },
    async isAdmin() {
      if (!auth.currentUser) return false;
      try { await get('index'); return true; } catch { return false; }
    },
    on(path, cb, onError) {
      return D.onValue(r(path), s => cb(s.val()), onError);
    },
    onConnection(cb) { return D.onValue(r('.info/connected'), s => cb(!!s.val())); },
    get,
    set: (p, v) => D.set(r(p), v),
    update: (changes) => D.update(D.ref(db), changes),
    stamp: () => D.serverTimestamp(),
    add: (p, delta, by) => D.update(r(p), { n: D.increment(delta), ts: D.serverTimestamp(), by })
  };
}

function demoStore() {
  const KEY = 'conta-presenze-demo';
  const listeners = new Set();
  let memory = {};
  const ADMIN = 'conta-presenze-admin';
  let admin = false;
  try { admin = sessionStorage.getItem(ADMIN) === '1'; } catch {}
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return memory; }
  };
  const read = (obj, path) => path.split('/').reduce((o, k) => o?.[k], obj) ?? null;
  const write = (changes) => {
    const data = load();
    for (const [path, value] of Object.entries(changes)) {
      const keys = path.split('/');
      const last = keys.pop();
      const parent = keys.reduce((o, k) => (o[k] ??= {}), data);
      if (value === null) delete parent[last]; else parent[last] = value;
    }
    memory = data;
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { if (e?.name !== 'QuotaExceededError') return emit(); throw new Error('Memoria del browser piena: usa un\'immagine più piccola o configura Firebase.'); }
    emit();
  };
  const emit = () => { const d = load(); listeners.forEach(l => l.cb(read(d, l.path))); };
  addEventListener('storage', e => { if (e.key === KEY) emit(); });

  return {
    now: () => Date.now(),
    async joinUser(code) {
      if (!read(load(), `index/${code}`)) throw new Error('codice errato');
    },
    async joinGuest(code, key) {
      if (!read(load(), `grants/${code}/${key}`)) throw new Error('chiave errata');
    },
    async login(password) {
      if (password !== '2027') throw new Error('password errata'); // solo per la modalità prova
      admin = true;
      try { sessionStorage.setItem(ADMIN, '1'); } catch {}
    },
    async logout() {
      admin = false;
      try { sessionStorage.removeItem(ADMIN); } catch {}
    },
    async isAdmin() { return admin; },
    on(path, cb) {
      const l = { path, cb };
      listeners.add(l);
      queueMicrotask(() => listeners.has(l) && cb(read(load(), path)));
      return () => listeners.delete(l);
    },
    onConnection(cb) { cb(true); return () => {}; },
    async get(p) { return read(load(), p); },
    async set(p, v) { write({ [p]: v }); },
    async update(changes) { write(changes); },
    stamp: () => Date.now(),
    async add(p, delta, by) {
      const n = Math.max(0, (read(load(), p)?.n || 0) + delta);
      write({ [p]: { n, ts: Date.now(), by } });
    }
  };
}

export const createStore = () => isDemo ? Promise.resolve(demoStore()) : firebaseStore();

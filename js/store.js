// Due implementazioni con la stessa interfaccia: Firebase (reale) e demo (localStorage).
import { firebaseConfig } from './config.js';

export const isDemo = !firebaseConfig.apiKey;
export const persistent = (() => {
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return true; } catch { return false; }
})();
const SDK = 'https://www.gstatic.com/firebasejs/13.5.0';

export function randomId(n = 12) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), b => abc[b % abc.length]).join('');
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
    async joinUser(code) {
      if (!auth.currentUser) await A.signInAnonymously(auth);
      // Le regole accettano la scrittura solo se il codice è quello giusto.
      await D.set(r(`members/${auth.currentUser.uid}`), code);
    },
    currentAdmin() {
      const u = auth.currentUser;
      return u && !u.isAnonymous ? u : null;
    },
    async login(email, password) { await A.signInWithEmailAndPassword(auth, email, password); },
    async logout() { await A.signOut(auth); },
    async isAdmin() { return (await get(`admins/${auth.currentUser.uid}`)) === true; },
    async getCode() { return get('secret/code'); },
    async setCode(code) { await D.set(r('secret/code'), code); },
    on(path, cb, onError) {
      return D.onValue(r(path), s => cb(s.val()), onError);
    },
    onConnection(cb) { return D.onValue(r('.info/connected'), s => cb(!!s.val())); },
    get,
    set: (p, v) => D.set(r(p), v),
    update: (changes) => D.update(D.ref(db), changes),
    setCount: (sid, n) => D.set(r(`counts/${sid}`), { n, ts: D.serverTimestamp() }),
    addCount: (sid, delta) => D.update(r(`counts/${sid}`), { n: D.increment(delta), ts: D.serverTimestamp() })
  };
}

function demoStore() {
  const KEY = 'conta-presenze-demo';
  const listeners = new Set();
  let memory = {};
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
      if (code !== 'demo') throw new Error('codice errato');
    },
    currentAdmin: () => ({ uid: 'demo', email: 'demo' }),
    async login() {}, async logout() {},
    async isAdmin() { return true; },
    async getCode() { return 'demo'; },
    async setCode() {},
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
    async setCount(sid, n) { write({ [`counts/${sid}`]: { n, ts: Date.now() } }); },
    async addCount(sid, delta) {
      const n = Math.max(0, (load().counts?.[sid]?.n || 0) + delta);
      write({ [`counts/${sid}`]: { n, ts: Date.now() } });
    }
  };
}

export const createStore = () => isDemo ? Promise.resolve(demoStore()) : firebaseStore();

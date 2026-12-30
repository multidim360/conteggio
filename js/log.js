// Registro attività: ogni voce è { ts, who, role, action } in logs/<codice>. Lo legge solo l'admin.
import { h, toast } from './ui.js?v=3.0';
import { randomId } from './store.js?v=3.0';
import { whenShort } from './schedule.js?v=3.0';

export const addLog = (store, code, who, role, action) => store.set(`logs/${code}/${randomId(20)}`,
  { ts: store.stamp(), who: String(who).slice(0, 60), role, action: action.slice(0, 200) }).catch(console.error);

// Avvolge l'archivio dell'assemblea: ogni modifica riuscita lascia una riga nel registro.
export function activityLogger(store, scoped, code, who, role) {
  const data = { sectors: {}, plans: {}, schedules: {} };
  const stops = Object.keys(data).map(k => scoped.on(k, v => { data[k] = v || {}; }, console.error));
  const log = action => addLog(store, code, who, role, action);
  const sector = id => `settore "${data.sectors[id]?.name || '?'}"`;
  const plan = id => `piano "${data.plans[id]?.name || '?'}"`;
  const count = (id, v) => { const c = v || data.schedules[id]; return c?.start ? `conteggio del ${whenShort(c.start, 0)}` : 'conteggio'; };

  function describe(path, v) {
    const [kind, id, field] = path.split('/');
    if (kind === 'counts') {
      if (!field) return `Azzerato il ${count(id)}`;
      return v === null ? `Cancellato il numero del ${sector(field)}` : `Impostato ${sector(field)} a ${v.n}`;
    }
    if (kind === 'schedules') {
      if (field === 'end') return `Chiuso il ${count(id)}`;
      if (v === null) return `Eliminato il ${count(id)}`;
      return `${data.schedules[id] ? 'Modificato' : 'Creato'} il ${count(id, v)}`;
    }
    if (kind === 'sectors') {
      if (v === null) return `Eliminato il ${sector(id)}`;
      if (!field) return data.sectors[id] ? `Modificato il ${sector(id)}` : `Creato il settore "${v.name}"`;
      return `Modificato il ${sector(id)}`;
    }
    if (kind === 'plans' && field === 'name') return `Rinominato il ${plan(id)} in "${v}"`;
    if (kind === 'plans' && field === 'rot') return `Ruotato il ${plan(id)}`;
    if (kind === 'plans' && field === 'order') return 'Riordinati i piani';
    return 'Aggiornate planimetrie e settori';
  }
  function describeAll(changes) {
    const all = Object.entries(changes);
    const sched = all.find(([k]) => k.startsWith('schedules/'));
    if (all.length === 1 || sched) return describe(...(sched || all[0]));
    if (all.every(([k]) => k.endsWith('/order'))) return 'Riordinati i piani';
    const gone = all.filter(([k, v]) => v === null && /^plans\/[^/]+$/.test(k));
    if (gone.length === 1 && !all.some(([k, v]) => v !== null && k.startsWith('plans/'))) return `Eliminato il ${plan(gone[0][0].split('/')[1])}`;
    return 'Aggiornate planimetrie e settori';
  }
  // La descrizione si prepara prima della scrittura, quando i nomi ci sono ancora.
  const after = (action, done) => done.then(r => { log(action); return r; });

  return {
    ...scoped, log,
    // "Accesso" una volta sola per sessione del browser, anche se la pagina si ridisegna.
    enter() {
      const key = `gp-log-${code}-${role}-${who}`;
      try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch {}
      log('Accesso');
    },
    set: (x, v) => { const a = describe(x, v); return after(a, scoped.set(x, v)); },
    update: changes => { const a = describeAll(changes); return after(a, scoped.update(changes)); },
    setCount: (cid, sid, n, by) => { const a = `Impostato ${sector(sid)} a ${n}`; return after(a, scoped.setCount(cid, sid, n, by)); },
    addCount: (cid, sid, d, by) => { const a = `${d > 0 ? '+' : ''}${d} nel ${sector(sid)}`; return after(a, scoped.addCount(cid, sid, d, by)); },
    close: () => stops.forEach(s => s())
  };
}

// Senza codice mostra le attività di tutte le assemblee insieme.
export function logView(box, store, code) {
  const list = h('ul', { class: 'loglist' });
  const when = ms => new Date(ms).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'medium' });
  let codes = []; // registri presenti, da cancellare uno per uno
  const clear = h('button', { type: 'button', class: 'danger', disabled: true, onclick: async () => {
    if (!confirm(code ? 'Svuotare il log di questa assemblea? Non si può annullare.'
      : 'Svuotare il log di TUTTE le assemblee? Non si può annullare.')) return;
    try {
      for (const c of codes) await store.set(`logs/${c}`, null);
      await addLog(store, code || 'generale', 'Admin', 'Admin', 'Log svuotato');
    } catch (e) { toast('Log non svuotato: ' + e.message); }
  } }, 'Svuota Log');
  box.replaceChildren(h('section', { class: 'card' }, h('h3', {}, 'Log attività'), list, h('div', { class: 'row actions' }, clear)));
  return store.on(code ? `logs/${code}` : 'logs', v => {
    const all = code ? Object.values(v || {})
      : Object.entries(v || {}).flatMap(([c, items]) => Object.values(items).map(r => ({ ...r, code: c === 'generale' ? '' : c })));
    codes = code ? [code] : Object.keys(v || {});
    clear.disabled = !all.length;
    const rows = all.sort((a, b) => b.ts - a.ts).slice(0, 500);
    list.replaceChildren(...(rows.length ? rows.map(r => h('li', {}, `${when(r.ts)} - ${r.who} (${r.role}) - ${r.action}${r.code ? ` · ${r.code}` : ''}`))
      : [h('li', { class: 'muted' }, 'Nessuna attività registrata.')]));
  }, () => toast('Log non disponibile: pubblica il nuovo database.rules.json in Firebase.'));
}

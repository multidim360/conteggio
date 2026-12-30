// Conteggi programmati: { id: { start, end, show } } in millisecondi.
// Qui si decide cosa leggere in alto e di quale conteggio mostrare i numeri.
const SOON = 10 * 60000;   // da qui parte il conto alla rovescia prima dell'inizio
const CLOSED = 30 * 60000; // per quanto resta "Conteggio chiuso"

export const listSchedules = obj => Object.entries(obj || {})
  .map(([id, v]) => ({ id, ...v }))
  .filter(c => Number.isFinite(c.start) && Number.isFinite(c.end))
  .sort((a, b) => a.start - b.start);

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

// Nota proposta in base all'ora di inizio; dalle 13:00 è pomeridiana.
export const defaultNote = ms => new Date(ms).getHours() < 13 ? 'Sessione mattutina' : 'Sessione pomeridiana';
export const noteOf = c => c.note ?? defaultNote(c.start);

export function whenShort(ms, now) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  return sameDay(ms, now) ? `ore ${time}`
    : `${d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' })} ore ${time}`;
}

export function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function phase(schedules, now) {
  const list = listSchedules(schedules);
  const run = list.find(c => c.start <= now && now < c.end);
  const next = list.find(c => c.start > now);
  const last = list.filter(c => c.end <= now).sort((a, b) => a.end - b.end).pop();
  const out = (kind, text, c) => ({ kind, text, cid: c?.id ?? null, open: kind === 'run' });

  if (run) return out('run', `Conteggio in corso...\n[Fine conteggio: ${countdown(run.end - now)}]`, run);
  if (next && next.start - now <= SOON) return out('soon', `Inizio conteggio fra ${countdown(next.start - now)}`, next);
  if (last && now - last.end < CLOSED)
    return out('closed', 'Conteggio chiuso' + (next ? ` · Prossimo conteggio ${whenShort(next.start, now)}` : ''), last);
  // Dopo un conteggio di oggi il successivo si annuncia subito; altrimenti si aspetta la data di visualizzazione.
  const today = last && sameDay(last.end, now);
  if (next && (today || now >= (next.show ?? 0)))
    return out('wait', `${today ? 'Prossimo' : 'Inizio prossimo'} conteggio ${whenShort(next.start, now)}`);
  if (last) return out('closed', 'Conteggio scaduto');
  return out('none', '');
}

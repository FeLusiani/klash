// A shared game: when the app is served by server.py, the party lives on the server and
// every phone sees the same sheets. Otherwise (the public app) nothing here runs.
const PLAYER_KEY = 'klash.player';
const HOME_KEY = 'klash.home';

export const session = {
  on: false,
  pcs: [],      // the whole party, shared
  rolls: [],    // the table feed: [{ id, t, who, title, text }]
  player: '',   // who plays on this phone; characters carry their player as `owner`
  home: '',     // the installed app's address, to carry characters back
};

const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

// Characters travel between the installed app and the game inside a link.
export function pack(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function unpack(text) {
  try {
    const s = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))));
  } catch { return null; }
}

const pending = new Map(); // pc id -> writes on their way; the server's copy waits for them
let queue = Promise.resolve();
function send(method, path, body, id) {
  if (id) pending.set(id, (pending.get(id) || 0) + 1);
  queue = queue.then(() => fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }))
    .catch(() => {})
    .then(() => { if (id) pending.set(id, pending.get(id) - 1); });
}

export function put(pc) {
  const i = session.pcs.findIndex((p) => p.id === pc.id);
  if (i >= 0) session.pcs[i] = pc; else session.pcs.push(pc);
  send('PUT', `api/pc/${pc.id}`, pc, pc.id);
}
// Characters the game master sent off the table. Seating one brings it back.
export async function bench() {
  try { const res = await fetch('api/bench'); return res.ok ? Object.values(await res.json()) : []; } catch { return []; }
}
export function seat(id) { send('POST', `api/seat/${id}`, null, null); }
export const mine = (pc) => !!session.player && pc.owner === session.player;
export function setPlayer(name) { session.player = name; write(PLAYER_KEY, name); }
export function setHome(url) { session.home = url; write(HOME_KEY, url); }

const sent = new Set();
export function postRoll(who, title, text) {
  const id = crypto.randomUUID();
  sent.add(id);
  send('POST', 'api/roll', { id, who, title, text });
}

// Take the server's state, keeping our own copy of sheets with writes still on their way.
// Returns the rolls we had not seen (from other phones).
function take(state, prepare) {
  const before = JSON.stringify(session.pcs);
  session.pcs = Object.values(state.pcs).map((pc) =>
    (pending.get(pc.id) ? session.pcs.find((p) => p.id === pc.id) : null) || prepare(pc));
  const known = new Set(session.rolls.map((r) => r.id));
  const fresh = state.rolls.filter((r) => !known.has(r.id) && !sent.has(r.id));
  const changed = before !== JSON.stringify(session.pcs) || state.rolls.at(-1)?.id !== session.rolls.at(-1)?.id;
  session.rolls = state.rolls;
  return { changed, fresh };
}

// Resolves to true when a game is being served here. `onChange(freshRolls)` fires on every change after that.
export async function connect(prepare, onChange) {
  if (location.hostname.endsWith('github.io')) return false; // the public app: no game there
  try {
    let res = await fetch('api/state', { signal: AbortSignal.timeout(5000) });
    for (let ask = 'This game has a password:'; res.status === 401; ask = 'Wrong password. Try again:') {
      const key = prompt(ask);
      if (!key) return false;
      res = await fetch(`api/state?key=${encodeURIComponent(key)}`); // the server remembers it in a cookie
    }
    if (!res.ok) return false;
    session.on = true;
    session.player = read(PLAYER_KEY, '');
    session.home = read(HOME_KEY, '');
    take(await res.json(), prepare);
  } catch { return false; }
  const es = new EventSource('api/events');
  let first = true; // the first message repeats what we just fetched: nothing to announce
  const update = (state) => {
    const { changed, fresh } = take(state, prepare);
    if (changed) onChange(first ? [] : fresh);
    first = false;
  };
  es.onmessage = (e) => update(JSON.parse(e.data));
  // A public quick tunnel holds the live stream back: if it says nothing, ask every few seconds instead.
  setTimeout(() => {
    if (!first) return;
    es.close();
    setInterval(() => fetch('api/state').then((res) => res.ok && res.json()).then((s) => s && update(s)).catch(() => {}), 2000);
  }, 5000);
  return true;
}

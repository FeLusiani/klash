import { BACKGROUNDS, NAMES } from './rules.js';
import { rollCharacter } from './gen.js';
import { SKILL_DEFS, DTYPES, buildSkill } from './skills.js';
import { SECTIONS, WEAPONS, DAMAGE, ARMOR, KINDS, SPELL_NAMES,
  slotsOf, newItem, describe, wornDR, fits, findPlace, defaultName, isDefaultName, spellText } from './items.js';
import { session, connect, put, bench, seat, mine, setPlayer, setHome, postRoll, pack, unpack } from './session.js';

// crypto.randomUUID needs https, and a game on the home network is plain http
crypto.randomUUID ??= () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
  (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));

const VERSION = 'v32';
const KEY = 'klash.characters';
const THEME_KEY = 'klash.theme';
const ADDR_KEY = 'klash.address';
const THEMES = ['auto', 'light', 'dark'];
function theme() { try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; } }
function applyTheme() {
  const t = theme();
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1E1B17' : '#F6E4C7');
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', dark ? 'dark' : 'only light');
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
const app = document.getElementById('app');

let draft = null;     // creation in progress: { roll, name, title, personality, answer, gear }
let editing = false;  // sheet edit mode (abilities, HP max, skills)
let editor = null;    // open item editor: { item, isNew, target: 'pc' | 'draft', place? }
let info = null;      // open spell card: { title, text }
let picker = null;    // open skill picker: { ab, key, dtype, armor, spell, name, text }
let roll = null;      // open roll card (see rollView)
let join = null;      // open "Join game" card, in the installed app: { addr }
let pick = null;      // open "Who plays" card, in a game: { name, carried, benched, ids }

// --- storage (each browser keeps its own roster; in a game on the home network, the server keeps the party) ---
function load() {
  if (session.on) return session.pcs;
  let list;
  try { list = JSON.parse(localStorage.getItem(KEY)) || []; } catch { list = []; }
  return list.map(migrate);
}
function save(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode: keep going */ }
}
function upsert(pc) {
  if (session.on) { put(pc); return; }
  const list = load();
  const i = list.findIndex((p) => p.id === pc.id);
  if (i >= 0) list[i] = pc; else list.push(pc);
  save(list);
}

// Older saves kept inventory per section (v1: slot strings with '^'; v2: {name, slots}).
function migrate(pc) {
  if (!pc.items) {
    pc.items = [];
    for (const sec of Object.keys(SECTIONS)) {
      const raw = pc.inventory?.[sec] || [];
      const list = [];
      for (const x of raw) {
        if (x === '^' && list.length) list.at(-1).slots++;
        else if (typeof x === 'string' && x) list.push({ name: x, slots: 1 });
        else if (x && typeof x === 'object') list.push({ name: x.name, slots: x.slots || 1 });
      }
      for (const x of list) {
        const it = { ...newItem('item'), name: x.name, slots: Math.min(3, x.slots) };
        const place = findPlace(pc.items, it, [sec, ...Object.keys(SECTIONS)]);
        if (place) pc.items.push({ ...it, ...place });
      }
    }
    delete pc.inventory;
  }
  pc.small ??= [];
  return pc;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const woundLimit = (pc) => 4 + pc.abilities.STR;
const NAME_POOL = [...NAMES.male, ...NAMES.female];
const pickName = () => NAME_POOL[Math.floor(Math.random() * NAME_POOL.length)];
const stepper = (act, val, extra = '') =>
  `<span class="stepper"><button data-act="${act}" data-d="-1" ${extra} aria-label="Decrease">−</button>${val === null ? '' : `<span class="val num">${val}</span>`}<button data-act="${act}" data-d="1" ${extra} aria-label="Increase">+</button></span>`;
const ability = (k, v, tap = false) => `<div class="ability${tap ? ' tap' : ''}"${tap ? ` data-act="roll-ab" data-k="${k}"` : ''}><div class="label">${k}</div><div class="value num">${signed(v)}</div><div class="def num">def ${6 + v}</div></div>`;
const logTable = (log) => log.map((l) => `<tr><td>${esc(l.step)}</td><td class="num">${esc(l.roll)}</td><td>${esc(l.result)}</td></tr>`).join('');

// --- roster ---
function roster() {
  const list = load();
  const rows = list.map((pc) => `
    <li><a href="#/pc/${pc.id}">
      <span><span class="who">${esc(pc.name)}</span><br><span class="what">${esc(pc.title)} · ${esc(BACKGROUNDS[pc.background].name)}</span></span>
      <span class="stats num">STR ${pc.abilities.STR} · DEX ${pc.abilities.DEX} · INT ${pc.abilities.INT}<br>HP ${pc.hp}/${pc.hpMax} · Wounds ${pc.wounds}/${woundLimit(pc)}</span>
    </a></li>`).join('');
  const feed = session.rolls.slice(-8).reverse().map((r) => ({ step: r.who, roll: r.text, result: r.title }));
  const side = !session.on ? `<button class="btn quiet" data-act="join-open">Join game</button>`
    : session.home && list.some(mine) ? `<button class="btn quiet" data-act="go-home">Save to my app</button>` : '';
  return `
    <header class="masthead"><h1>KLASH</h1><button class="theme" data-act="theme" aria-label="Color theme">${{ auto: 'Auto', light: 'Light', dark: 'Dark' }[theme()]}</button></header>
    ${session.on ? `<p class="small muted">A shared game: everyone at the table sees and changes the same party.${session.player ? ` Playing as ${esc(session.player)}.` : ''} <button class="linkish" data-act="pick-open">Who plays</button></p>` : ''}
    ${list.length ? `<ul class="roster">${rows}</ul>` : `<p class="empty">${session.on ? 'No one is at the table yet.' : 'No one has set out yet.'}</p>`}
    ${feed.length ? `<section class="section"><h2>At the table</h2><table class="log">${logTable(feed)}</table></section>` : ''}
    <div class="ornament">· · ·</div>
    <p class="version">KLASH ${VERSION}</p>
    <nav class="bar"><div class="bar-inner">${side}<a class="btn primary" href="#/new">New character</a></div></nav>
    ${join ? joinView() : ''}${pick ? pickView() : ''}`;
}

// --- joining a game, from the installed app ---
function joinView() {
  return `
    <div class="scrim" data-act="join-close"></div>
    <div class="sheet-modal" role="dialog" aria-label="Join game">
      <div class="modal-head"><h3 class="serif">Join game</h3></div>
      <p class="small muted">Type or paste the address the host gives you.</p>
      <label class="lbl">Address</label>
      <input class="field" data-join="addr" value="${esc(join.addr)}" placeholder="192.168.1.20 or my-mac.local" inputmode="url" autocapitalize="off" autocomplete="off">
      <p class="small muted">Your characters come along: in the game you pick who plays.</p>
      <div class="modal-actions"><button class="btn quiet" data-act="join-close">Cancel</button><button class="btn accent" data-act="join-go"${join.addr.trim() ? '' : ' disabled'}>Join</button></div>
    </div>`;
}

// --- in a game: who plays on this phone (from the installed app, or already in the game) ---
function openPick(carried) {
  pick = { name: session.player, carried, benched: [], ids: [...carried, ...load().filter(mine)].map((p) => p.id) };
  bench().then((list) => {
    if (!pick) return;
    pick.benched = list;
    pick.ids.push(...list.filter(mine).map((p) => p.id));
    rerender();
  });
}
function pickView() {
  const here = [...load(), ...pick.benched];
  const fresh = pick.carried.filter((pc) => !here.some((p) => p.id === pc.id)); // in the game already: the game's copy is the newer one
  const row = (pc) => {
    const note = [pc.owner, pick.benched.includes(pc) ? 'on the bench' : ''].filter(Boolean).join(' · ');
    return `<label class="check"><input type="checkbox" data-pick-id="${pc.id}" ${pick.ids.includes(pc.id) ? 'checked' : ''}> ${esc(pc.name)} ${esc(pc.title)}${note ? ` <span class="small muted">${esc(note)}</span>` : ''}</label>`;
  };
  return `
    <div class="scrim" data-act="pick-close"></div>
    <div class="sheet-modal" role="dialog" aria-label="Who plays">
      <div class="modal-head"><h3 class="serif">Who plays</h3></div>
      <label class="lbl">Your name</label>
      <input class="field" data-pick="name" value="${esc(pick.name)}" autocomplete="off">
      ${fresh.length ? `<label class="lbl">From your app</label>${fresh.map(row).join('')}` : ''}
      ${here.length ? `<label class="lbl">In the game</label>${here.map(row).join('')}` : ''}
      <div class="modal-actions"><button class="btn quiet" data-act="pick-close">Cancel</button><button class="btn accent" data-act="pick-go"${pick.name.trim() ? '' : ' disabled'}>Play</button></div>
    </div>`;
}

// Characters arrive in a link: into a game (#/join/…), or back from one (#/import/…).
function handoff() {
  const m = location.hash.match(/^#\/(join|import)\/(.+)$/);
  if (!m) return;
  history.replaceState(null, '', '#/');
  const data = unpack(m[2]);
  const pcs = (data?.pcs || []).filter((p) => p?.id && p.abilities).map(migrate);
  if (m[1] === 'join' && session.on) {
    if (data?.home) setHome(data.home);
    openPick(pcs);
  } else if (m[1] === 'import' && !session.on && pcs.length
    && confirm(`Save ${pcs.map((p) => p.name).join(', ')} from the game to this app?`)) pcs.forEach(upsert);
}

// --- item tiles ---
function tile(it, pc, extra = '') {
  const d = describe(it, pc);
  return `<span class="tile-title">${esc(d.title)}</span><span class="tile-meta">${esc(d.meta)}${d.text && it.id ? ` <button class="info" data-act="spell-info" data-id="${it.id}" aria-label="What the spell does">ⓘ</button>` : ''}</span>${d.warn ? `<span class="tile-warn">${esc(d.warn)}</span>` : ''}${extra}`;
}

// One section: one full-width row per slot. An item covers as many rows as it takes slots.
function grid(pc, sec) {
  const cap = SECTIONS[sec];
  const covered = new Set();
  const tiles = pc.items.filter((x) => x.sec === sec).map((it) => {
    const n = slotsOf(it);
    for (let i = 0; i < n; i++) covered.add(it.pos + i);
    return `<div class="tile" style="grid-row:${it.pos + 1} / span ${n}" data-act="item-open" data-id="${it.id}">
      <span class="handle" data-drag="${it.id}" aria-label="Drag">⠿</span>
      <span class="tile-body">${tile(it, pc)}</span>
      ${it.kind === 'weapon' ? `<button class="die" data-act="roll-dmg" data-id="${it.id}" aria-label="Roll damage">⚂ ${describe(it, pc).die}</button>`
        : it.kind === 'spell' ? `<button class="die" data-act="cast" data-id="${it.id}" aria-label="Cast">✦ Cast</button>`
        : `<span class="tile-slots num">${n}</span>`}</div>`;
  });
  const free = [];
  for (let p = 0; p < cap; p++)
    if (!covered.has(p)) free.push(`<button class="slot" style="grid-row:${p + 1}" data-act="slot-add" data-sec="${sec}" data-pos="${p}" aria-label="Add to ${sec}">+</button>`);
  // drop targets sit under every row
  const targets = Array.from({ length: cap }, (_, p) => `<div class="target" style="grid-row:${p + 1}" data-cell="${sec}:${p}"></div>`).join('');
  const used = [...covered].length;
  return `
    <div class="inv-sec"><span class="where">${sec}</span><span class="cap num">${used} / ${cap} slots</span></div>
    <div class="grid" style="grid-template-rows:repeat(${cap}, minmax(52px, auto))">${targets}${tiles.join('')}${free.join('')}</div>`;
}

// --- item editor (bottom sheet) ---
function editorView() {
  const it = editor.item;
  const pc = editor.target === 'pc' ? current() : null;
  const seg = (name, opts, value) => `<div class="seg">${Object.entries(opts).map(([k, label]) =>
    `<button class="${value === k ? 'on' : ''}" data-act="ed-set" data-k="${name}" data-v="${k}">${esc(label)}</button>`).join('')}</div>`;
  let fields = '';
  if (it.kind === 'weapon') {
    fields = `<label class="lbl">Type</label>${seg('wtype', Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [k, w.label])), it.wtype)}
      ${it.wtype === 'bow' || it.wtype === 'thrown' ? '' : `<label class="lbl">Damage</label>${seg('dtype', Object.fromEntries(DAMAGE.map((d) => [d, d])), it.dtype)}`}
      <label class="check"><input type="checkbox" data-ed="mastered" ${it.mastered ? 'checked' : ''}> Mastered (weapon mastery)</label>`;
  } else if (it.kind === 'armor') {
    fields = `<label class="lbl">Weight</label>${seg('level', Object.fromEntries(Object.entries(ARMOR).map(([k, a]) => [k, `${a.label} · DR ${a.dr}`])), it.level)}
      <label class="check"><input type="checkbox" data-ed="worn" ${it.worn ? 'checked' : ''}> Worn</label>`;
  } else if (it.kind === 'spell') {
    fields = `<label class="lbl">Spell</label>
      <select class="field" data-ed="spellPick">${SPELL_NAMES.map((n) => `<option${!it.custom && n === it.spell ? ' selected' : ''}>${esc(n)}</option>`).join('')}
        <option value="__custom"${it.custom ? ' selected' : ''}>Custom spell…</option></select>
      ${it.custom
        ? `<label class="lbl">Spell name</label><input class="field" data-ed="spell" value="${esc(it.spell)}" placeholder="e.g. Speak with Birds">
           <label class="lbl">What it does</label><textarea class="field" data-ed="spellText" placeholder="Effect, using [dice] and [sum]">${esc(it.spellText)}</textarea>`
        : `<p class="tile-text">${esc(spellText(it))}</p>`}`;
  } else if (it.kind === 'item') {
    fields = `<label class="lbl">Size</label>${seg('slots', { 1: '1 slot', 2: '2 slots', 3: '3 slots' }, String(it.slots))}
      <label class="lbl">Notes</label><input class="field" data-ed="note" value="${esc(it.note)}" placeholder="e.g. 3 uses">`;
  }
  return `
    <div class="scrim" data-act="ed-cancel"></div>
    <div class="sheet-modal" role="dialog" aria-label="Item">
      <div class="modal-head"><h3 class="serif">${editor.isNew ? 'New item' : 'Item'}</h3><span class="tile-slots num">${slotsOf(it)} slot${slotsOf(it) > 1 ? 's' : ''}</span></div>
      <label class="lbl">Kind</label>${seg('kind', KINDS, it.kind)}
      <label class="lbl">Description</label>
      <input class="field" data-ed="name" value="${esc(it.name)}" placeholder="${it.kind === 'weapon' ? 'e.g. Spear' : it.kind === 'armor' ? 'e.g. Boiled leather' : it.kind === 'spell' ? 'e.g. A bone flute' : 'What is it?'}">
      ${fields}
      <p class="tile-meta preview">${esc(describe(it, pc).meta)}</p>
      <div class="modal-actions">
        ${editor.isNew ? '' : '<button class="btn quiet danger" data-act="ed-delete">Delete</button>'}
        <button class="btn quiet" data-act="ed-cancel">Cancel</button>
        <button class="btn accent" data-act="ed-save">Save</button>
      </div>
    </div>`;
}

function infoView() {
  return `
    <div class="scrim" data-act="info-close"></div>
    <div class="sheet-modal" role="dialog" aria-label="Spell">
      <div class="modal-head"><h3 class="serif">${esc(info.title)}</h3></div>
      <p class="spell-text">${esc(info.text)}</p>
      <p class="small muted">[dice] is the number of Magic Dice rolled, [sum] their total. MD that roll 4+ are expended.</p>
      <div class="modal-actions"><button class="btn primary" data-act="info-close">Close</button></div>
    </div>`;
}

function pickerView() {
  const p = picker;
  const seg = (k, opts, v) => `<div class="seg">${opts.map(([val, label]) =>
    `<button class="${v === val ? 'on' : ''}" data-act="pk-set" data-k="${k}" data-v="${esc(val)}">${esc(label)}</button>`).join('')}</div>`;
  let body = '';
  if (p.ab === 'Custom') {
    body = `<label class="lbl">Name</label><input class="field" data-pk="name" value="${esc(p.name)}" placeholder="e.g. Sailor">
      <label class="lbl">What it does</label><textarea class="field" data-pk="text" placeholder="e.g. Advantage on checks at sea">${esc(p.text)}</textarea>`;
  } else {
    const defs = SKILL_DEFS[p.ab];
    const def = defs.find((d) => d.key === p.key) || defs[0];
    body = `<label class="lbl">Skill</label><select class="field" data-pk="key">${defs.map((d) => `<option value="${d.key}"${d.key === def.key ? ' selected' : ''}>${esc(d.label)}</option>`).join('')}</select>`;
    if (def.param === 'dtype') body += `<label class="lbl">Damage type</label>${seg('dtype', DTYPES.map((d) => [d, d]), p.dtype)}`;
    if (def.param === 'armor') body += `<label class="lbl">Level</label>${seg('armor', ['Light', 'Medium', 'Heavy'].map((a) => [a, a]), p.armor)}`;
    if (def.param === 'spell') body += `<label class="lbl">Spell</label><select class="field" data-pk="spell">${SPELL_NAMES.map((n) => `<option${n === p.spell ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    const sk = buildSkill({ ...p, key: def.key });
    body += `<div class="skill"><span class="sname">${esc(sk.name)}</span><span class="tag">${p.ab}</span>${sk.text ? `<div class="stext">${esc(sk.text)}</div>` : ''}</div>`;
  }
  const ready = p.ab !== 'Custom' || p.name.trim();
  return `
    <div class="scrim" data-act="pk-cancel"></div>
    <div class="sheet-modal" role="dialog" aria-label="Add a skill">
      <div class="modal-head"><h3 class="serif">Add a skill</h3></div>
      <label class="lbl">Ability</label>${seg('ab', [['STR', 'STR'], ['DEX', 'DEX'], ['INT', 'INT'], ['Custom', 'Custom']], p.ab)}
      ${body}
      <div class="modal-actions"><button class="btn quiet" data-act="pk-cancel">Cancel</button><button class="btn accent" data-act="pk-add"${ready ? '' : ' disabled'}>Add</button></div>
    </div>`;
}

// --- rolling ---
const d = (n) => 1 + Math.floor(Math.random() * n);
const MISHAPS = [
  'Spell backfires (as if cast against the caster instead of the target).',
  'Spell backfires (as if cast against both the caster and the target).',
  'All MD roll maximum.',
  'Spell cannot be used for 3 hours.',
  'Spell cannot be used until a Long Rest.',
  'Spell attunes to a random person or creature nearby.',
];
const hasSkill = (pc, name) => pc.skills.some((s) => s.name.toLowerCase() === name.toLowerCase());

function abilityRoll(pc, k, mode = '') {
  const rolls = mode ? [d(12), d(12)] : [d(12)];
  const kept = mode === 'adv' ? Math.max(...rolls) : mode === 'dis' ? Math.min(...rolls) : rolls[0];
  const bonus = pc.abilities[k];
  return { type: 'check', k, mode, title: `${k} check${mode ? (mode === 'adv' ? ' · advantage' : ' · disadvantage') : ''}`,
    total: kept + bonus, ...terms(12, rolls, bonus, mode === 'adv' ? 'max' : mode === 'dis' ? 'min' : ''),
    note: `Beat the target number (e.g. 7), or an opponent's defense (6 + their ability).` };
}

function damageRoll(pc, it) {
  const die = describe(it, pc).die;
  const sides = Number(die.split('d')[1]);
  const r = d(sides);
  const notes = [];
  if (r >= 8) notes.push('8+: a strong gambit (automatic, or a bigger effect) instead of damage.');
  else if (r >= 4) notes.push('4+: you may give up this damage for a gambit.');
  notes.push('Evade or Push can use a die of any value. In a clash, only the higher die deals damage, and the loser gets no gambit.');
  return { type: 'damage', title: `${describe(it, pc).title} · damage`, total: r, ...terms(sides, [r]), note: notes.join(' ') };
}

function castRoll(pc, it, n) {
  let rolls = Array.from({ length: n }, () => d(6));
  const doubles = new Set(rolls).size < rolls.length;
  let mishap = '';
  if (doubles) {
    const m = d(6);
    mishap = `Doubles! Mishap d6 [${m}]: ${MISHAPS[m - 1]}`;
    if (m === 3) rolls = rolls.map(() => 6);
  }
  const focus = hasSkill(pc, `Spell focus: ${it.spell}`);
  const spent = rolls.filter((r) => r >= (focus ? 5 : 4)).length;
  pc.mdSpent = Math.min(pc.abilities.INT, pc.mdSpent + spent);
  const sum = rolls.reduce((a, b) => a + b, 0);
  // thresholds like "At 3 [dice]" stay words; the rest gets the rolled numbers
  const text = spellText(it).replace(/(\d+) \[dice\]/g, '$1 dice').replaceAll('[dice]', String(n)).replaceAll('[sum]', String(sum));
  return { type: 'cast', title: `${it.spell || 'Spell'}`, total: sum, ...terms(6, rolls),
    note: `${text}`, extra: `${spent} MD expended${focus ? ' (spell focus: only 5+)' : ''}. ${pc.abilities.INT - pc.mdSpent} of ${pc.abilities.INT} left.`, mishap };
}

function criticalRoll(pc) {
  const w = pc.wounds;
  const limit = woundLimit(pc);
  if (w > limit) return { type: 'crit', title: 'Wound', total: '†', note: `${w} Wounds, more than ${limit}: past the limit, the character dies.` };
  const adv = hasSkill(pc, 'Unyielding');
  const rolls = adv ? [d(12), d(12)] : [d(12)];
  const kept = Math.max(...rolls);
  const total = kept + pc.abilities.STR;
  const ok = total > 6 + w;
  return { type: 'crit', title: `Critical check${adv ? ' · Unyielding' : ''}`, total, ok, target: 6 + w, ...terms(12, rolls, pc.abilities.STR, adv ? 'max' : ''),
    note: ok ? 'Success: still standing.' : 'Failure: dying. You can only crawl weakly, grasping for life, and die within an hour unless stabilized (time and bandages). Outside combat, the check succeeds automatically.' };
}

// The dice of a roll: with advantage or disadvantage, `keep` picks one die and the other is dropped.
function terms(sides, rolls, bonus = 0, keep = '') {
  const kept = keep === 'max' ? Math.max(...rolls) : keep === 'min' ? Math.min(...rolls) : null;
  let taken = false;
  const dice = rolls.map((v) => {
    const drop = kept !== null && !(v === kept && !taken && (taken = true));
    return { sides, v, drop };
  });
  return { dice, bonus, keep };
}

// The roll as an equation, e.g. 4 + 2 + 1 = 7; the dice tumble, and the result shows once they land.
function equation(r) {
  if (!r.dice) return `<span class="roll-n total">${esc(String(r.total))}</span>`;
  const op = (c) => `<span class="op">${c}</span>`;
  const dice = r.dice.map((x, i) => `<span class="roll-n${x.drop ? ' drop' : ''}${r.dice.length === 1 && !r.bonus ? ' total' : ''}" data-i="${i}">${x.v}</span>`);
  let out = dice.join(op(r.keep ? '/' : '+'));
  if (r.bonus) out += op('+') + `<span class="bonus">${r.bonus}</span>`;
  if (r.dice.length > 1 || r.bonus) out += `<span class="eq-result">${op('=')}<span class="total">${r.total}</span></span>`;
  return out;
}

// What the rest of the table sees of a roll, e.g. "9/4 + 2 = 11".
function rollText(r) {
  if (!r.dice) return String(r.total);
  let out = r.dice.map((x) => x.v).join(r.keep ? '/' : ' + ');
  if (r.bonus) out += ` + ${r.bonus}`;
  if (r.dice.length > 1 || r.bonus) out += ` = ${r.total}`;
  if (r.type === 'crit') out += r.ok ? ' · standing' : ' · dying';
  if (r.mishap) out += ' · mishap';
  return out;
}
function share(pc, r) { if (session.on) postRoll(pc.name, r.title, rollText(r)); }

function rollView() {
  const r = roll;
  if (r.type === 'pick-md') {
    const pc = current();
    const left = pc.abilities.INT - pc.mdSpent;
    const it = pc.items.find((x) => x.id === r.id);
    return `
      <div class="scrim" data-act="roll-close"></div>
      <div class="sheet-modal" role="dialog" aria-label="Cast">
        <div class="modal-head"><h3 class="serif">Cast ${esc(it.spell || 'spell')}</h3><span class="tile-slots num">${left} of ${pc.abilities.INT} MD left</span></div>
        <p class="spell-text small">${esc(spellText(it))}</p>
        ${left ? `<label class="lbl">How many Magic Dice?</label><div class="seg">${Array.from({ length: left }, (_, i) =>
          `<button data-act="cast-n" data-n="${i + 1}">${i + 1}</button>`).join('')}</div>
          <p class="small muted">MD that roll 4+ are expended. Doubles roll on the mishap table.</p>`
        : '<p class="tile-warn">No Magic Dice left: they all come back on a Long Rest.</p>'}
        <div class="modal-actions"><button class="btn quiet" data-act="roll-close">Cancel</button></div>
      </div>`;
  }
  const verdict = r.type === 'crit' && r.total !== '†' ? `<div class="roll-verdict"><span class="verdict ${r.ok ? 'good' : 'bad'}">vs ${r.target} · ${r.ok ? 'Standing' : 'Dying'}</span></div>` : '';
  return `
    <div class="scrim" data-act="roll-close"></div>
    <div class="sheet-modal roll${r.fresh ? ' rolling' : ''}" role="dialog" aria-label="Roll">
      <div class="modal-head"><h3 class="serif">${esc(r.title)}</h3></div>
      <div class="roll-total num">${equation(r)}</div>
      ${verdict}
      ${r.extra ? `<div class="roll-detail">${esc(r.extra)}</div>` : ''}
      ${r.mishap ? `<p class="tile-warn roll-mishap">${esc(r.mishap)}</p>` : ''}
      ${r.note ? `<p class="${r.type === 'cast' ? 'spell-text' : 'small muted'}">${esc(r.note)}</p>` : ''}
      <div class="modal-actions">
        ${r.type === 'check' ? `<button class="btn quiet" data-act="roll-adv">Advantage</button><button class="btn quiet" data-act="roll-dis">Disadvantage</button>` : ''}
        <button class="btn primary" data-act="roll-close">Close</button>
      </div>
    </div>`;
}

// The dice tumble for a moment before they land, like real ones.
function animateRoll() {
  if (!roll?.fresh) return;
  const r = roll;
  r.fresh = false;
  const card = app.querySelector('.sheet-modal.roll');
  if (!card || !r.dice) { card?.classList.remove('rolling'); return; }
  const spans = r.dice.map((_, i) => card.querySelector(`.roll-n[data-i="${i}"]`));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const end = performance.now() + (reduced ? 250 : 800);
  const tick = () => {
    if (roll !== r) return; // closed or replaced meanwhile
    if (performance.now() >= end) {
      r.dice.forEach((x, i) => { spans[i].textContent = String(x.v); });
      card.classList.remove('rolling');
      return;
    }
    if (!reduced) r.dice.forEach((x, i) => { spans[i].textContent = String(d(x.sides)); });
    setTimeout(tick, 70);
  };
  tick();
}

// --- creation: the dice roll what the rules roll, the player chooses the rest ---
function newDraft() {
  const roll = rollCharacter();
  return { roll, name: '', title: '', personality: '', answer: '', gear: roll.gear.map((g) => ({ ...g })) };
}

function creation() {
  const r = draft.roll;
  const bg = BACKGROUNDS[r.background];
  const { STR, DEX, INT } = r.abilities;
  const skills = r.skills.map((s) => `<div class="skill"><span class="sname">${esc(s.name)}</span><span class="tag">${s.ab || ''}${s.focus ? ' · FOCUS' : ''}</span></div>`).join('') || '<p class="muted">No skills.</p>';
  const chips = bg.titles.map((t) => `<button class="chip${draft.title === 'the ' + t ? ' on' : ''}" data-act="title-chip" data-v="the ${esc(t)}">${esc(t)}</button>`).join('');
  const fakePc = { skills: r.skills };
  const gear = draft.gear.map((g, i) => `
    <div class="tile listed" data-act="gear-open" data-i="${i}"><span class="tile-body">${tile(g, fakePc)}</span><span class="tile-slots num">${slotsOf(g)}</span></div>`).join('');

  return `
    <a class="back" href="#/">‹ Characters</a>
    <header class="name-block"><h1 class="serif" style="font-size:30px">A new character</h1>
      <div class="byline">${esc(bg.name)}</div></header>

    <section class="section"><div class="abilities">${ability('STR', STR)}${ability('DEX', DEX)}${ability('INT', INT)}</div></section>

    <section class="section"><h2>Rolled</h2>${skills}
      <div class="skill"><span class="sname">Background: ${esc(bg.name)}</span><div class="stext">${esc(bg.blurb)} ${esc(bg.perk)}</div></div></section>

    <section class="section"><h2>Your choices</h2>
      <label class="lbl">Name</label>
      <div class="item-row"><input class="field" data-draft="name" value="${esc(draft.name)}" placeholder="Name"><button class="tiny" data-act="name-roll" aria-label="Suggest a name">Suggest</button></div>
      <label class="lbl">Title</label>
      <input class="field" data-draft="title" value="${esc(draft.title)}" placeholder="the …">
      <div class="chips">${chips}</div>
      <label class="lbl">Personality</label>
      <input class="field" data-draft="personality" value="${esc(draft.personality)}" placeholder="e.g. Stubborn">
      <p class="small muted">Rolled virtue / vice, for inspiration: ${esc(r.virtueVice.join(' / '))}</p>
      <p class="q">${esc(bg.question)}</p>
      <textarea class="field" data-draft="answer" placeholder="Answer…">${esc(draft.answer)}</textarea>
      <label class="lbl">Starting gear</label>
      <p class="small muted">3 items, including weapons and armor matching your skills and any spell objects. Tap one to describe or change it.</p>
      ${gear}
      <p class="small muted">No starting money, and a debt of 1000 cp.</p></section>

    <nav class="bar"><div class="bar-inner"><button class="btn quiet" data-act="reroll">Reroll</button><button class="btn accent" data-act="create"${draft.name.trim() ? '' : ' disabled'}>Create</button></div></nav>
    ${editor ? editorView() : ''}${info ? infoView() : ''}${picker ? pickerView() : ''}${roll ? rollView() : ''}`;
}

function createFromDraft() {
  const r = draft.roll;
  const pc = {
    id: crypto.randomUUID(), created: Date.now(),
    name: draft.name.trim(), title: draft.title.trim(), background: r.background,
    abilities: { ...r.abilities }, virtueVice: r.virtueVice,
    personality: draft.personality.trim(), answer: draft.answer.trim(), notes: '',
    skills: r.skills.map((s) => ({ name: s.name, ab: s.ab, text: s.text + (s.focus ? ' Spell focus: only MD that roll 5+ are expended.' : '') })),
    hpMax: r.hpMax, hp: r.hpMax, wounds: 0, mdSpent: 0,
    items: [], small: [], cp: 0, debt: 1000, log: r.log,
  };
  for (const g of draft.gear) {
    const pref = g.kind === 'weapon' || g.kind === 'shield' ? 'hands' : g.kind === 'spell' ? 'quick' : 'pack';
    const place = findPlace(pc.items, g, [pref, 'hands', 'quick', 'pack']);
    if (place) pc.items.push({ ...g, ...place });
  }
  return pc;
}

// --- sheet ---
function sheet(pc) {
  const bg = BACKGROUNDS[pc.background];
  const { STR, DEX, INT } = pc.abilities;
  const limit = woundLimit(pc);
  const mdPips = Array.from({ length: INT }, (_, i) =>
    `<button class="box md${i < pc.mdSpent ? ' on' : ''}" data-act="md" data-i="${i}" aria-label="Magic Die ${i + 1}"></button>`).join('');
  const worn = pc.items.filter((it) => it.kind === 'armor' && it.worn);
  const shield = pc.items.some((it) => it.kind === 'shield');

  const abilities = editing
    ? `<div class="abilities">${['STR', 'DEX', 'INT'].map((k) => `<div class="ability"><div class="label">${k}</div><div class="value num">${signed(pc.abilities[k])}</div>${stepper('ab', null, `data-k="${k}"`)}</div>`).join('')}</div>`
    : `<div class="abilities">${ability('STR', STR, true)}${ability('DEX', DEX, true)}${ability('INT', INT, true)}</div>`;

  const skills = editing
    ? pc.skills.map((s, i) => `
        <div class="skill">
          <div class="item-row"><input class="field" data-skill="${i}" data-k="name" value="${esc(s.name)}" placeholder="Skill"><button class="tiny danger" data-act="skill-del" data-i="${i}" aria-label="Delete skill">×</button></div>
          <textarea class="field small" data-skill="${i}" data-k="text" placeholder="What it does">${esc(s.text)}</textarea>
        </div>`).join('') + `<button class="add" data-act="skill-add">+ Add skill</button>`
    : (pc.skills.map((s) => `<div class="skill"><span class="sname">${esc(s.name)}</span><span class="tag">${s.ab || ''}</span>${s.text ? `<div class="stext">${esc(s.text)}</div>` : ''}</div>`).join('') || '<p class="muted">No skills.</p>');

  const small = pc.small.map((x, i) => `
    <div class="item-row"><input class="field item-name" data-small="${i}" value="${esc(x)}" placeholder="Small item"><button class="tiny danger" data-act="small-del" data-i="${i}" aria-label="Delete">×</button></div>`).join('');

  return `
    <a class="back" href="#/">‹ Characters</a>
    <div class="name-block">
      <input class="name-input" data-field="name" value="${esc(pc.name)}" aria-label="Name">
      <input class="title-input" data-field="title" value="${esc(pc.title)}" placeholder="the …" aria-label="Title">
      <div class="byline">${esc(bg.name)}</div>
    </div>

    <section class="section">${abilities}</section>

    <section class="section">
      <h2>Condition</h2>
      <div class="resource"><span><span class="label">Hit Points</span><br><span class="hint">${editing ? 'set the maximum' : 'all back on catching your breath'}</span></span>
        ${editing ? stepper('hpmax', `max ${pc.hpMax}`) : stepper('hp', `${pc.hp} / ${pc.hpMax}`)}</div>
      <div class="resource${pc.wounds > limit ? ' dead' : ''}"><span><span class="label">Wounds</span><br><span class="hint">${pc.wounds > limit ? '† dead' : 'one more than max is death'}</span></span>
        ${stepper('wound', `${pc.wounds} / ${limit}`)}</div>
      <div class="resource"><span class="grow"><span class="label">Armor</span><br><span class="hint">${worn.length ? esc(worn.map((a) => describe(a, pc).title).join(', ')) : 'none worn'}${shield ? ' · shield: +1 DR when not attacking' : ''}</span></span>
        <span class="val num serif big">DR ${wornDR(pc)}</span></div>
      ${INT ? `<div class="resource"><span><span class="label">Magic Dice</span><br><span class="hint">${INT - pc.mdSpent} of ${INT} left · all back on a Long Rest</span></span>
        <span class="track">${mdPips}</span></div>` : ''}
    </section>

    <section class="section"><h2>Skills</h2>${skills}
      <div class="skill"><span class="sname">Background: ${esc(bg.name)}</span><div class="stext">${esc(bg.perk)}</div></div></section>

    <section class="section"><h2>Inventory</h2>
      <p class="small muted">Tap a slot to add, an item to edit. Hold ⠿ to drag an item to another slot.</p>
      ${Object.keys(SECTIONS).map((sec) => grid(pc, sec)).join('')}
      <div class="inv-sec"><span class="where">small</span><span class="cap">no slots</span></div>
      ${small}<button class="add" data-act="small-add">+ Add small item</button></section>

    <section class="section"><h2>Purse</h2>
      <div class="resource"><span class="label">Coin</span><span class="num-in"><input class="field num" type="number" inputmode="numeric" min="0" data-num="cp" value="${pc.cp}"> cp</span></div>
      <div class="resource"><span class="label">Debt</span><span class="num-in"><input class="field num" type="number" inputmode="numeric" min="0" data-num="debt" value="${pc.debt}"> cp</span></div></section>

    <section class="section"><h2>Character</h2>
      <label class="lbl">Personality</label>
      <input class="field" data-field="personality" value="${esc(pc.personality)}" placeholder="Personality">
      <p class="small muted">Virtue / vice rolled at creation: ${esc((pc.virtueVice || []).join(' / '))}</p>
      <p class="q">${esc(bg.question)}</p>
      <textarea class="field" data-field="answer" placeholder="Answer…">${esc(pc.answer)}</textarea>
      <label class="lbl">Notes</label>
      <textarea class="field" data-field="notes" placeholder="Notes…">${esc(pc.notes)}</textarea></section>

    ${pc.log?.length ? `<section class="section"><h2>How they were rolled</h2><table class="log">${logTable(pc.log)}</table></section>` : ''}
    ${editing && !session.on ? '<section class="section"><button class="btn quiet danger" data-act="delete">Delete character</button></section>' : ''}
    <div class="ornament">· · ·</div>
    <nav class="bar"><div class="bar-inner"><a class="btn" href="#/">Characters</a><button class="btn ${editing ? 'accent' : 'quiet wide'}" data-act="edit">${editing ? 'Done' : 'Edit'}</button></div></nav>
    ${editor ? editorView() : ''}${info ? infoView() : ''}${picker ? pickerView() : ''}${roll ? rollView() : ''}`;
}

// --- routing ---
function current() {
  const m = location.hash.match(/^#\/pc\/(.+)$/);
  return m ? load().find((p) => p.id === m[1]) || null : null;
}

function render() {
  handoff();
  if (location.hash === '#/new') {
    draft ??= newDraft();
    app.innerHTML = creation();
    return;
  }
  const pc = current();
  app.innerHTML = pc ? sheet(pc) : roster();
  if (!pc && !['', '#/'].includes(location.hash)) history.replaceState(null, '', '#/');
}

function rerender() { const y = scrollY; render(); scrollTo(0, y); }

// --- typing: update data without redrawing, so focus stays put ---
app.addEventListener('input', (e) => {
  const t = e.target;
  if (join) {
    if (t.dataset.join) { join.addr = t.value; const go = app.querySelector('[data-act="join-go"]'); if (go) go.disabled = !join.addr.trim(); }
    return;
  }
  if (pick) {
    if (t.dataset.pick) { pick.name = t.value; const go = app.querySelector('[data-act="pick-go"]'); if (go) go.disabled = !pick.name.trim(); }
    if (t.dataset.pickId) pick.ids = t.checked ? [...pick.ids, t.dataset.pickId] : pick.ids.filter((x) => x !== t.dataset.pickId);
    return;
  }
  if (picker && t.dataset.pk) {
    picker[t.dataset.pk] = t.value;
    if (t.tagName === 'SELECT') rerender();
    else { const add = app.querySelector('[data-act="pk-add"]'); if (add) add.disabled = picker.ab === 'Custom' && !picker.name.trim(); }
    return;
  }
  if (editor && t.dataset.ed) {
    const it = editor.item;
    const before = it.name;
    if (t.dataset.ed === 'spellPick') {
      it.custom = t.value === '__custom';
      it.spell = it.custom ? '' : t.value;
      it.spellText ??= '';
    } else {
      it[t.dataset.ed] = t.type === 'checkbox' ? t.checked : t.value;
    }
    if (t.tagName === 'SELECT' && isDefaultName(before)) it.name = defaultName(it);
    if (t.type === 'checkbox' || t.tagName === 'SELECT') rerender();
    return;
  }
  if (location.hash === '#/new' && draft) {
    if (t.dataset.draft) draft[t.dataset.draft] = t.value;
    const create = app.querySelector('[data-act="create"]');
    if (create) create.disabled = !draft.name.trim();
    return;
  }
  const pc = current();
  if (!pc) return;
  if (t.dataset.field) pc[t.dataset.field] = t.value;
  if (t.dataset.small) pc.small[t.dataset.small] = t.value;
  if (t.dataset.skill) pc.skills[t.dataset.skill][t.dataset.k] = t.value;
  if (t.dataset.num) pc[t.dataset.num] = Math.max(0, parseInt(t.value, 10) || 0);
  upsert(pc);
});

// --- item editor actions ---
function editorAction(act, b) {
  const it = editor.item;
  if (act === 'ed-set') {
    const { k, v } = b.dataset;
    if (k === 'kind') {
      const fresh = newItem(v);
      editor.item = { ...fresh, id: it.id, name: isDefaultName(it.name) ? fresh.name : it.name, sec: it.sec, pos: it.pos };
    } else {
      it[k] = k === 'slots' ? Number(v) : v;
      if (isDefaultName(it.name)) it.name = defaultName(it); // the default follows the choices until the player writes their own
    }
    return true;
  }
  if (act === 'ed-cancel') { editor = null; return true; }
  const pc = editor.target === 'pc' ? current() : null;
  if (act === 'ed-delete') {
    if (!confirm(`Delete ${it.name ? `"${it.name}"` : 'this item'}?`)) return false;
    if (editor.target === 'pc') { pc.items = pc.items.filter((x) => x.id !== it.id); upsert(pc); }
    else draft.gear = draft.gear.filter((x) => x.id !== it.id);
    editor = null;
    return true;
  }
  if (act === 'ed-save') {
    if (editor.target === 'draft') {
      const i = draft.gear.findIndex((x) => x.id === it.id);
      if (i >= 0) draft.gear[i] = it; else draft.gear.push(it);
      editor = null;
      return true;
    }
    const others = pc.items.filter((x) => x.id !== it.id);
    let place = editor.place || { sec: it.sec, pos: it.pos };
    if (!fits(others, it, place.sec, place.pos)) place = findPlace(others, it, [place.sec, ...Object.keys(SECTIONS)]);
    if (!place) { alert('There is no room for that in the inventory.'); return false; }
    pc.items = [...others, { ...it, ...place }];
    upsert(pc);
    editor = null;
    return true;
  }
  return false;
}

app.addEventListener('click', (e) => {
  if (dragJustEnded) return;
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  const i = Number(b.dataset.i);
  const dlt = Number(b.dataset.d);

  if (act === 'theme') {
    const next = THEMES[(THEMES.indexOf(theme()) + 1) % THEMES.length];
    try { localStorage.setItem(THEME_KEY, next); } catch { /* not stored: applies to this visit */ }
    applyTheme();
    if (next !== theme()) document.documentElement.dataset.theme = next === 'auto' ? '' : next;
    rerender();
    return;
  }
  if (act === 'join-open') {
    let addr = '';
    try { addr = localStorage.getItem(ADDR_KEY) || ''; } catch { /* asked again next time */ }
    join = { addr };
    rerender();
    return;
  }
  if (act === 'join-close') { join = null; rerender(); return; }
  if (act === 'join-go') {
    const addr = join.addr.trim().replace(/\/+$/, '');
    try { localStorage.setItem(ADDR_KEY, addr); } catch { /* asked again next time */ }
    const pcs = load();
    let url;
    try { url = new URL(/^https?:\/\//.test(addr) ? addr : `http://${addr}`); } catch { return; }
    if (!url.port && url.protocol === 'http:') url.port = '8000'; // server.py's default (a public link has none)
    location.href = `${url.origin}/${url.search}#/join/${pack({ home: location.origin + location.pathname, pcs })}`;
    return;
  }
  if (act === 'go-home') {
    bench().then((benched) => { location.href = `${session.home}#/import/${pack({ pcs: [...load(), ...benched].filter(mine) })}`; });
    return;
  }
  if (act === 'pick-open') { openPick([]); rerender(); return; }
  if (act === 'pick-close') { pick = null; rerender(); return; }
  if (act === 'pick-go') {
    const name = pick.name.trim();
    if (!name) return;
    setPlayer(name);
    const known = new Set([...load(), ...pick.benched].map((p) => p.id));
    for (const pc of [...load()]) { // at the table: take up the picked ones, let go of the rest
      const on = pick.ids.includes(pc.id);
      if (on !== (pc.owner === name)) { pc.owner = on ? name : ''; upsert(pc); }
    }
    for (const pc of pick.benched.filter((p) => pick.ids.includes(p.id))) { seat(pc.id); pc.owner = name; upsert(pc); }
    for (const pc of pick.carried.filter((p) => pick.ids.includes(p.id) && !known.has(p.id))) { pc.owner = name; upsert(pc); }
    pick = null;
    rerender();
    return;
  }
  if (act.startsWith('roll-') || act === 'cast' || act === 'cast-n') {
    const pc = current();
    if (!pc) return;
    if (act === 'roll-close') roll = null;
    else if (act === 'roll-ab') roll = abilityRoll(pc, b.dataset.k);
    else if (act === 'roll-adv' || act === 'roll-dis') roll = abilityRoll(pc, roll.k, act === 'roll-adv' ? 'adv' : 'dis');
    else if (act === 'roll-dmg') roll = damageRoll(pc, pc.items.find((x) => x.id === b.dataset.id));
    else if (act === 'cast') roll = { type: 'pick-md', id: b.dataset.id };
    else if (act === 'cast-n') { roll = castRoll(pc, pc.items.find((x) => x.id === roll.id), Number(b.dataset.n)); upsert(pc); }
    if (roll && roll.type !== 'pick-md' && act !== 'roll-close') { roll.fresh = true; share(pc, roll); }
    rerender();
    animateRoll();
    return;
  }
  if (act === 'pk-cancel') { picker = null; rerender(); return; }
  if (act === 'pk-set') {
    picker[b.dataset.k] = b.dataset.v;
    if (b.dataset.k === 'ab' && b.dataset.v !== 'Custom') picker.key = SKILL_DEFS[b.dataset.v][0].key;
    rerender();
    return;
  }
  if (act === 'pk-add') {
    const pc = current();
    if (!pc || (picker.ab === 'Custom' && !picker.name.trim())) return;
    pc.skills.push(buildSkill(picker));
    upsert(pc);
    picker = null;
    rerender();
    return;
  }
  if (act === 'info-close') { info = null; rerender(); return; }
  if (act === 'spell-info') {
    const it = (location.hash === '#/new' ? draft.gear : current()?.items || []).find((x) => x.id === b.dataset.id);
    if (it) info = { title: `Spell: ${it.spell || 'unnamed'}`, text: spellText(it) || 'No effect written yet.' };
    rerender();
    return;
  }
  if (editor && act.startsWith('ed-')) { if (editorAction(act, b)) rerender(); return; }

  if (location.hash === '#/new') {
    if (act === 'reroll') { draft = newDraft(); render(); scrollTo(0, 0); return; }
    if (act === 'name-roll') draft.name = pickName();
    if (act === 'title-chip') draft.title = b.dataset.v;
    if (act === 'gear-open') editor = { item: structuredClone(draft.gear[i]), isNew: false, target: 'draft' };
    if (act === 'create') {
      if (!draft.name.trim()) return;
      const pc = createFromDraft();
      if (session.on) pc.owner = session.player;
      upsert(pc); draft = null; location.hash = `#/pc/${pc.id}`;
      return;
    }
    rerender();
    return;
  }

  const pc = current();
  if (!pc) return;
  switch (act) {
    case 'edit': editing = !editing; break;
    case 'hp': pc.hp = Math.max(0, Math.min(pc.hpMax, pc.hp + dlt)); break;
    case 'hpmax': pc.hpMax = Math.max(1, pc.hpMax + dlt); pc.hp = Math.min(pc.hp, pc.hpMax); break;
    case 'ab': {
      const k = b.dataset.k;
      pc.abilities[k] = Math.max(0, Math.min(4, pc.abilities[k] + dlt));
      pc.wounds = Math.min(pc.wounds, woundLimit(pc));
      pc.mdSpent = Math.min(pc.mdSpent, pc.abilities.INT);
      break;
    }
    case 'wound': {
      const before = pc.wounds;
      pc.wounds = Math.max(0, Math.min(woundLimit(pc) + 1, pc.wounds + dlt));
      if (pc.wounds > before) { roll = criticalRoll(pc); roll.fresh = true; share(pc, roll); }
      break;
    }
    case 'md': pc.mdSpent = pc.mdSpent === i + 1 ? i : i + 1; break;
    case 'skill-add': picker = { ab: 'STR', key: SKILL_DEFS.STR[0].key, dtype: 'slashing', armor: 'Light', spell: SPELL_NAMES[0], name: '', text: '' }; rerender(); return;
    case 'skill-del': if (!confirm(`Delete "${pc.skills[i].name || 'this skill'}"?`)) return; pc.skills.splice(i, 1); break;
    case 'slot-add': editor = { item: newItem('item'), isNew: true, target: 'pc', place: { sec: b.dataset.sec, pos: Number(b.dataset.pos) } }; rerender(); return;
    case 'item-open': { const it = pc.items.find((x) => x.id === b.dataset.id); if (it) editor = { item: structuredClone(it), isNew: false, target: 'pc' }; rerender(); return; }
    case 'small-add': pc.small.push(''); break;
    case 'small-del': if (pc.small[i] && !confirm(`Delete "${pc.small[i]}"?`)) return; pc.small.splice(i, 1); break;
    case 'delete':
      if (!confirm(`Delete ${pc.name} for good?`)) return;
      save(load().filter((p) => p.id !== pc.id)); editing = false; location.hash = '#/';
      return;
    default: return;
  }
  upsert(pc);
  rerender();
  animateRoll();
  if (act === 'small-add') [...app.querySelectorAll('[data-small]')].at(-1)?.focus();
});

// --- drag and drop with pointer events (touch has no native drag) ---
let drag = null;
let dragJustEnded = false;

app.addEventListener('pointerdown', (e) => {
  const h = e.target.closest('[data-drag]');
  if (!h) return;
  const pc = current();
  const it = pc?.items.find((x) => x.id === h.dataset.drag);
  if (!it) return;
  e.preventDefault();
  const tileEl = h.closest('.tile');
  const r = tileEl.getBoundingClientRect();
  const ghost = tileEl.cloneNode(true);
  ghost.classList.add('ghost');
  Object.assign(ghost.style, { width: `${r.width}px`, left: `${r.left}px`, top: `${r.top}px`, gridRow: '', gridColumn: '' });
  document.body.appendChild(ghost);
  tileEl.classList.add('lifted');
  drag = { pc, it, ghost, dx: e.clientX - r.left, dy: e.clientY - r.top, target: null, pointer: e.pointerId };
  try { h.setPointerCapture(e.pointerId); } catch { /* simulated pointer */ }
});

app.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  drag.ghost.style.left = `${e.clientX - drag.dx}px`;
  drag.ghost.style.top = `${e.clientY - drag.dy}px`;
  if (e.clientY < 70) scrollBy(0, -12);
  else if (e.clientY > innerHeight - 110) scrollBy(0, 12);
  // the item's first slot goes where the ghost's leading edge is
  const x = e.clientX - drag.dx + 24;
  const y = e.clientY - drag.dy + 24;
  const cell = [...document.querySelectorAll('.target')].find((t) => {
    const r = t.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
  document.querySelectorAll('.target.ok, .target.no').forEach((t) => t.classList.remove('ok', 'no'));
  drag.target = null;
  if (!cell) return;
  const [sec, p] = cell.dataset.cell.split(':');
  const pos = Number(p);
  const ok = fits(drag.pc.items, drag.it, sec, pos);
  for (let i = 0; i < slotsOf(drag.it); i++) {
    const t = document.querySelector(`.target[data-cell="${sec}:${pos + i}"]`);
    t?.classList.add(ok ? 'ok' : 'no');
  }
  if (ok) drag.target = { sec, pos };
});

function endDrag(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  drag.ghost.remove();
  if (drag.target) {
    Object.assign(drag.it, drag.target);
    upsert(drag.pc);
  }
  drag = null;
  dragJustEnded = true;
  setTimeout(() => { dragJustEnded = false; }, 50);
  rerender();
}
app.addEventListener('pointerup', endDrag);
app.addEventListener('pointercancel', endDrag);

addEventListener('hashchange', () => { if (location.hash !== '#/new') draft = null; editing = false; editor = null; info = null; picker = null; roll = null; join = null; pick = null; render(); scrollTo(0, 0); });

// --- a game on the home network: changes from the other phones and the game master ---
let stale = false; // a change came in while the player was typing or dragging: redraw once they stop
function refresh() {
  const el = document.activeElement;
  if (drag || (app.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'checkbox')) { stale = true; return; }
  stale = false;
  rerender();
}
function toast(text) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}
// wait a moment after the field loses focus, so the tap that took it still lands
app.addEventListener('focusout', () => setTimeout(() => { if (stale) refresh(); }, 300));

await connect(migrate, (rolls) => { rolls.forEach((r) => toast(`${r.who}: ${r.title} ${r.text}`)); refresh(); });
if (session.on && !session.player && !location.hash.startsWith('#/join/')) openPick([]);
render();

if ('serviceWorker' in navigator) {
  // when a new version takes over, reload once so it shows right away
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => reg.update()).catch(() => {});
}

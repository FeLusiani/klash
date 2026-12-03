import { BACKGROUNDS, NAMES } from './rules.js';
import { rollCharacter } from './gen.js';

const KEY = 'klash.characters';
const SECTIONS = { hands: 2, quick: 2, pack: 6 };
const app = document.getElementById('app');

let draft = null;     // creation in progress: { roll, name, title, personality, answer, gear }
let editing = false;  // sheet edit mode (abilities, HP max, armor, skills)

// --- storage (each browser keeps its own roster) ---
function load() {
  let list;
  try { list = JSON.parse(localStorage.getItem(KEY)) || []; } catch { list = []; }
  return list.map(migrate);
}
function save(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode: keep going */ }
}
function upsert(pc) {
  const list = load();
  const i = list.findIndex((p) => p.id === pc.id);
  if (i >= 0) list[i] = pc; else list.push(pc);
  save(list);
}
// v1 stored inventory as slot strings, with '^' for the continuation of a bulky item.
function migrate(pc) {
  pc.inventory ??= { hands: [], quick: [], pack: [] };
  for (const sec of Object.keys(SECTIONS)) {
    const slots = pc.inventory[sec] || [];
    if (slots.some((x) => typeof x === 'string')) {
      const items = [];
      for (const x of slots) {
        if (x === '^' && items.length) items.at(-1).slots++;
        else if (x) items.push({ name: x, slots: 1 });
      }
      pc.inventory[sec] = items;
    } else {
      pc.inventory[sec] = slots.filter(Boolean);
    }
  }
  pc.small ??= [];
  pc.armor ??= { name: '', dr: 0 };
  return pc;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const woundLimit = (pc) => 4 + pc.abilities.STR;
const used = (pc, sec) => pc.inventory[sec].reduce((n, it) => n + it.slots, 0);
const pickName = (gender) => NAMES[gender][Math.floor(Math.random() * NAMES[gender].length)];
const stepper = (act, val, extra = '') =>
  `<span class="stepper"><button data-act="${act}" data-d="-1" ${extra} aria-label="Decrease">−</button>${val === null ? '' : `<span class="val num">${val}</span>`}<button data-act="${act}" data-d="1" ${extra} aria-label="Increase">+</button></span>`;
const ability = (k, v) => `<div class="ability"><div class="label">${k}</div><div class="value num">${signed(v)}</div><div class="def num">def ${6 + v}</div></div>`;
const logTable = (log) => log.map((l) => `<tr><td>${esc(l.step)}</td><td class="num">${esc(l.roll)}</td><td>${esc(l.result)}</td></tr>`).join('');

// --- roster ---
function roster() {
  const list = load();
  const rows = list.map((pc) => `
    <li><a href="#/pc/${pc.id}">
      <span><span class="who">${esc(pc.name)}</span><br><span class="what">${esc(pc.title)} · ${esc(BACKGROUNDS[pc.background].name)}</span></span>
      <span class="stats num">STR ${pc.abilities.STR} · DEX ${pc.abilities.DEX} · INT ${pc.abilities.INT}<br>HP ${pc.hp}/${pc.hpMax} · Wounds ${pc.wounds}/${woundLimit(pc)}</span>
    </a></li>`).join('');
  return `
    <header class="masthead"><h1>KLASH</h1><span class="sub">Characters</span></header>
    ${list.length ? `<ul class="roster">${rows}</ul>` : `<p class="empty">No one has set out yet.</p>`}
    <div class="ornament">· · ·</div>
    <nav class="bar"><div class="bar-inner"><a class="btn primary" href="#/new">New character</a></div></nav>`;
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
  const gear = draft.gear.map((g, i) => `
    <div class="item-row">
      <input class="field item-name" data-gear="${i}" value="${esc(g.name)}" placeholder="Item ${i + 1}">
      <button class="tiny" data-act="gear-slots" data-i="${i}" aria-label="Slots used">${g.slots} slot${g.slots > 1 ? 's' : ''}</button>
      <button class="tiny sec" data-act="gear-section" data-i="${i}" aria-label="Where it's carried">${g.section}</button>
    </div>`).join('');

  return `
    <a class="back" href="#/">‹ Characters</a>
    <header class="name-block"><h1 class="serif" style="font-size:30px">A new character</h1>
      <div class="byline">${esc(bg.name)} · ${esc(r.gender)}</div></header>

    <section class="section"><div class="abilities">${ability('STR', STR)}${ability('DEX', DEX)}${ability('INT', INT)}</div></section>

    <section class="section"><h2>Rolled</h2>${skills}
      <div class="skill"><span class="sname">${esc(bg.name)}</span><div class="stext">${esc(bg.blurb)} ${esc(bg.perk)}</div></div>
      <table class="log">${logTable(r.log)}</table></section>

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
      <p class="small muted">3 items, including weapons and armor matching your skills and any spell objects. Suggestions below; change them freely.</p>
      ${gear}
      <p class="small muted">No starting money, and a debt of 1000 cp.</p></section>

    <nav class="bar"><div class="bar-inner"><button class="btn quiet" data-act="reroll">Reroll</button><button class="btn accent" data-act="create"${draft.name.trim() ? '' : ' disabled'}>Create</button></div></nav>`;
}

function createFromDraft() {
  const r = draft.roll;
  const inventory = { hands: [], quick: [], pack: [] };
  for (const g of draft.gear) {
    if (!g.name.trim()) continue;
    const order = [g.section, 'hands', 'quick', 'pack'];
    const sec = order.find((s) => used({ inventory }, s) + g.slots <= SECTIONS[s]) || g.section;
    inventory[sec].push({ name: g.name.trim(), slots: g.slots });
  }
  return {
    id: crypto.randomUUID(), created: Date.now(),
    name: draft.name.trim(), title: draft.title.trim(), gender: r.gender, background: r.background,
    abilities: { ...r.abilities }, virtueVice: r.virtueVice,
    personality: draft.personality.trim(), answer: draft.answer.trim(), notes: '',
    skills: r.skills.map((s) => ({ name: s.name, ab: s.ab, text: s.text + (s.focus ? ' Spell focus: only MD that roll 5+ are expended.' : '') })),
    hpMax: r.hpMax, hp: r.hpMax, wounds: 0, mdSpent: 0,
    armor: { ...r.armor }, inventory, small: [], cp: 0, debt: 1000, log: r.log,
  };
}

// --- sheet ---
function sheet(pc) {
  const bg = BACKGROUNDS[pc.background];
  const { STR, DEX, INT } = pc.abilities;
  const limit = woundLimit(pc);
  const woundBoxes = Array.from({ length: limit }, (_, i) =>
    `<button class="box${i < pc.wounds ? ' on' : ''}" data-act="wound" data-i="${i}" aria-label="Wound ${i + 1}"></button>`).join('');
  const mdPips = Array.from({ length: INT }, (_, i) =>
    `<button class="box md${i < pc.mdSpent ? ' on' : ''}" data-act="md" data-i="${i}" aria-label="Magic Die ${i + 1}"></button>`).join('');

  const abilities = editing
    ? `<div class="abilities">${['STR', 'DEX', 'INT'].map((k) => `<div class="ability"><div class="label">${k}</div><div class="value num">${signed(pc.abilities[k])}</div>${stepper('ab', null, `data-k="${k}"`)}</div>`).join('')}</div>`
    : `<div class="abilities">${ability('STR', STR)}${ability('DEX', DEX)}${ability('INT', INT)}</div>`;

  const skills = editing
    ? pc.skills.map((s, i) => `
        <div class="skill">
          <div class="item-row"><input class="field" data-skill="${i}" data-k="name" value="${esc(s.name)}" placeholder="Skill"><button class="tiny danger" data-act="skill-del" data-i="${i}" aria-label="Remove skill">×</button></div>
          <textarea class="field small" data-skill="${i}" data-k="text" placeholder="What it does">${esc(s.text)}</textarea>
        </div>`).join('') + `<button class="add" data-act="skill-add">+ Add skill</button>`
    : (pc.skills.map((s) => `<div class="skill"><span class="sname">${esc(s.name)}</span><span class="tag">${s.ab || ''}</span>${s.text ? `<div class="stext">${esc(s.text)}</div>` : ''}</div>`).join('') || '<p class="muted">No skills.</p>');

  const inv = Object.entries(SECTIONS).map(([sec, cap]) => {
    const u = used(pc, sec);
    const rows = pc.inventory[sec].map((it, i) => `
      <div class="item-row">
        <input class="field item-name" data-item="${sec}" data-i="${i}" value="${esc(it.name)}" placeholder="Item">
        <button class="tiny" data-act="item-slots" data-sec="${sec}" data-i="${i}" aria-label="Slots used">${it.slots}</button>
        <button class="tiny" data-act="item-move" data-sec="${sec}" data-i="${i}" aria-label="Move to another section">⇄</button>
        <button class="tiny danger" data-act="item-del" data-sec="${sec}" data-i="${i}" aria-label="Remove">×</button>
      </div>`).join('');
    return `
      <div class="inv-sec"><span class="where">${sec}</span><span class="cap num${u > cap ? ' over' : ''}">${u} / ${cap} slots</span></div>
      ${rows}
      ${u < cap ? `<button class="add" data-act="item-add" data-sec="${sec}">+ Add to ${sec}</button>` : ''}`;
  }).join('');

  const small = pc.small.map((x, i) => `
    <div class="item-row"><input class="field item-name" data-small="${i}" value="${esc(x)}" placeholder="Small item"><button class="tiny danger" data-act="small-del" data-i="${i}" aria-label="Remove">×</button></div>`).join('');

  return `
    <a class="back" href="#/">‹ Characters</a>
    <div class="name-block">
      <input class="name-input" data-field="name" value="${esc(pc.name)}" aria-label="Name">
      <input class="title-input" data-field="title" value="${esc(pc.title)}" placeholder="the …" aria-label="Title">
      <div class="byline">${esc(bg.name)} · ${esc(pc.gender)}</div>
    </div>

    <section class="section">${abilities}</section>

    <section class="section">
      <h2>Condition</h2>
      <div class="resource"><span><span class="label">Hit Points</span><br><span class="hint">${editing ? 'set the maximum' : `max ${pc.hpMax}`}</span></span>
        ${editing ? stepper('hpmax', `max ${pc.hpMax}`) : stepper('hp', pc.hp)}</div>
      <div class="resource"><span><span class="label">Wounds</span><br><span class="hint">up to ${limit}, then death</span></span>
        <span class="track">${woundBoxes}<span class="death">†</span></span></div>
      <div class="resource"><span class="grow"><span class="label">Armor</span><br>${editing
        ? `<input class="field small" data-armor="name" value="${esc(pc.armor.name)}" placeholder="none">`
        : `<span class="hint">${esc(pc.armor.name || 'none')}</span>`}</span>
        ${editing ? stepper('dr', `DR ${pc.armor.dr}`) : `<span class="val num serif big">DR ${pc.armor.dr}</span>`}</div>
      ${INT ? `<div class="resource"><span><span class="label">Magic Dice</span><br><span class="hint">${INT - pc.mdSpent} of ${INT} left · all back on a Long Rest</span></span>
        <span class="track">${mdPips}</span></div>` : ''}
    </section>

    <section class="section"><h2>Skills</h2>${skills}
      <div class="skill"><span class="sname">${esc(bg.name)}</span><div class="stext">${esc(bg.perk)}</div></div></section>

    <section class="section"><h2>Inventory</h2>${inv}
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
    ${editing ? '<section class="section"><button class="btn quiet danger" data-act="delete">Delete character</button></section>' : ''}
    <div class="ornament">· · ·</div>
    <nav class="bar"><div class="bar-inner"><a class="btn" href="#/">Characters</a><button class="btn ${editing ? 'accent' : 'quiet wide'}" data-act="edit">${editing ? 'Done' : 'Edit'}</button></div></nav>`;
}

// --- routing ---
function current() {
  const m = location.hash.match(/^#\/pc\/(.+)$/);
  return m ? load().find((p) => p.id === m[1]) || null : null;
}

function render() {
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

// --- interactions: typing updates data without redrawing (keeps focus); buttons redraw ---
app.addEventListener('input', (e) => {
  const t = e.target;
  if (location.hash === '#/new' && draft) {
    if (t.dataset.draft) draft[t.dataset.draft] = t.value;
    if (t.dataset.gear) draft.gear[t.dataset.gear].name = t.value;
    const create = app.querySelector('[data-act="create"]');
    if (create) create.disabled = !draft.name.trim();
    return;
  }
  const pc = current();
  if (!pc) return;
  if (t.dataset.field) pc[t.dataset.field] = t.value;
  if (t.dataset.item) pc.inventory[t.dataset.item][t.dataset.i].name = t.value;
  if (t.dataset.small) pc.small[t.dataset.small] = t.value;
  if (t.dataset.skill) pc.skills[t.dataset.skill][t.dataset.k] = t.value;
  if (t.dataset.armor) pc.armor.name = t.value;
  if (t.dataset.num) pc[t.dataset.num] = Math.max(0, parseInt(t.value, 10) || 0);
  upsert(pc);
});

app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  const i = Number(b.dataset.i);
  const dlt = Number(b.dataset.d);

  if (location.hash === '#/new') {
    if (act === 'reroll') { draft = newDraft(); render(); scrollTo(0, 0); return; }
    if (act === 'name-roll') draft.name = pickName(draft.roll.gender);
    if (act === 'title-chip') draft.title = b.dataset.v;
    if (act === 'gear-slots') draft.gear[i].slots = draft.gear[i].slots % 3 + 1;
    if (act === 'gear-section') { const order = Object.keys(SECTIONS); draft.gear[i].section = order[(order.indexOf(draft.gear[i].section) + 1) % order.length]; }
    if (act === 'create') {
      if (!draft.name.trim()) return;
      const pc = createFromDraft();
      upsert(pc); draft = null; location.hash = `#/pc/${pc.id}`;
      return;
    }
    rerender();
    return;
  }

  const pc = current();
  if (!pc) return;
  const sec = b.dataset.sec;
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
    case 'dr': pc.armor.dr = Math.max(0, Math.min(3, pc.armor.dr + dlt)); break;
    case 'wound': pc.wounds = pc.wounds === i + 1 ? i : i + 1; break;
    case 'md': pc.mdSpent = pc.mdSpent === i + 1 ? i : i + 1; break;
    case 'skill-add': pc.skills.push({ name: '', ab: '', text: '' }); break;
    case 'skill-del': if (!confirm(`Remove "${pc.skills[i].name || 'this skill'}"?`)) return; pc.skills.splice(i, 1); break;
    case 'item-add': pc.inventory[sec].push({ name: '', slots: 1 }); break;
    case 'item-del': if (pc.inventory[sec][i].name && !confirm(`Remove "${pc.inventory[sec][i].name}"?`)) return; pc.inventory[sec].splice(i, 1); break;
    case 'item-slots': { const it = pc.inventory[sec][i]; it.slots = it.slots % 3 + 1; break; }
    case 'item-move': {
      const order = Object.keys(SECTIONS);
      const [it] = pc.inventory[sec].splice(i, 1);
      pc.inventory[order[(order.indexOf(sec) + 1) % order.length]].push(it);
      break;
    }
    case 'small-add': pc.small.push(''); break;
    case 'small-del': pc.small.splice(i, 1); break;
    case 'delete':
      if (!confirm(`Delete ${pc.name} for good?`)) return;
      save(load().filter((p) => p.id !== pc.id)); editing = false; location.hash = '#/';
      return;
    default: return;
  }
  upsert(pc);
  rerender();
  // put the cursor in a freshly added text field
  if (['item-add', 'skill-add', 'small-add'].includes(act)) {
    const sel = act === 'item-add' ? `[data-item="${sec}"]` : act === 'skill-add' ? '[data-skill][data-k="name"]' : '[data-small]';
    [...app.querySelectorAll(sel)].at(-1)?.focus();
  }
});

addEventListener('hashchange', () => { if (location.hash !== '#/new') draft = null; editing = false; render(); scrollTo(0, 0); });
render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

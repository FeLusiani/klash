import { BACKGROUNDS } from './rules.js';
import { rollCharacter } from './gen.js';

const KEY = 'klash.characters';
const app = document.getElementById('app');
let draft = null; // the freshly rolled, unsaved character

// --- storage (each browser keeps its own roster) ---
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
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

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const woundLimit = (pc) => 4 + pc.abilities.STR;

// --- views ---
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
    <nav class="bar"><div class="bar-inner"><a class="btn primary" href="#/new">Roll a character</a></div></nav>`;
}

function sheet(pc, { isDraft }) {
  const bg = BACKGROUNDS[pc.background];
  const { STR, DEX, INT } = pc.abilities;
  const ability = (k, v) => `<div class="ability"><div class="label">${k}</div><div class="value num">${signed(v)}</div><div class="def num">def ${6 + v}</div></div>`;
  const limit = woundLimit(pc);
  const woundBoxes = Array.from({ length: limit }, (_, i) =>
    `<button class="box${i < pc.wounds ? ' on' : ''}" data-act="wound" data-i="${i}" aria-label="Wound ${i + 1}"></button>`).join('');
  const mdPips = Array.from({ length: INT }, (_, i) =>
    `<button class="box md${i < pc.mdSpent ? ' on' : ''}" data-act="md" data-i="${i}" aria-label="Magic Die ${i + 1}"></button>`).join('');
  const skills = pc.skills.map((s) => `
    <div class="skill"><span class="sname">${esc(s.name)}</span><span class="tag">${s.ab || ''}${s.focus ? ' · FOCUS' : ''}</span>
      ${s.text ? `<div class="stext">${esc(s.text)}</div>` : ''}</div>`).join('') || '<p class="muted">No skills.</p>';
  const slotRows = ['hands', 'quick', 'pack'].flatMap((where) =>
    pc.inventory[where].map((it, i) => `<li><span class="where">${i === 0 ? where : ''}</span>${
      it === '^' ? '<span class="item cont">↳ (continued)</span>' : it ? `<span class="item">${esc(it)}</span>` : '<span class="item free">—</span>'}</li>`)).join('');
  const log = pc.log.map((l) => `<tr><td>${esc(l.step)}</td><td class="num">${esc(l.roll)}</td><td>${esc(l.result)}</td></tr>`).join('');

  return `
    <a class="back" href="#/">‹ Characters</a>
    <div class="name-block">
      <input class="name-input" data-field="name" value="${esc(pc.name)}" aria-label="Name">
      <input class="title-input" data-field="title" value="${esc(pc.title)}" aria-label="Title">
      <div class="byline">${esc(bg.name)} · ${esc(pc.gender)}</div>
    </div>

    <section class="section"><div class="abilities">${ability('STR', STR)}${ability('DEX', DEX)}${ability('INT', INT)}</div></section>

    <section class="section">
      <h2>Condition</h2>
      <div class="resource"><span><span class="label">Hit Points</span><br><span class="hint">max ${pc.hpMax}</span></span>
        <span class="stepper"><button data-act="hp" data-d="-1" aria-label="Lose HP">−</button><span class="val num">${pc.hp}</span><button data-act="hp" data-d="1" aria-label="Gain HP">+</button></span></div>
      <div class="resource"><span><span class="label">Wounds</span><br><span class="hint">up to ${limit}, then death</span></span>
        <span class="track">${woundBoxes}<span class="death">†</span></span></div>
      <div class="resource"><span><span class="label">Armor</span><br><span class="hint">${pc.armor ? esc(pc.armor.name + ', ' + pc.armor.level) : 'none'}</span></span>
        <span class="val num serif" style="font-size:22px">DR ${pc.armor ? pc.armor.dr : 0}</span></div>
      ${INT ? `<div class="resource"><span><span class="label">Magic Dice</span><br><span class="hint">${INT - pc.mdSpent} of ${INT} left · all back on a Long Rest</span></span>
        <span class="track">${mdPips}</span></div>` : ''}
    </section>

    <section class="section"><h2>Skills</h2>${skills}
      <div class="skill"><span class="sname">Background</span><div class="stext">${esc(bg.perk)}</div></div></section>

    <section class="section"><h2>Inventory</h2><ul class="slots">${slotRows}</ul></section>

    <section class="section"><h2>Purse</h2>
      <div class="kv"><span class="k">Coin</span><span class="num">${pc.cp} cp</span></div>
      <div class="kv"><span class="k">Debt</span><span class="num">${pc.debt} cp</span></div></section>

    <section class="section"><h2>Character</h2>
      <div class="kv"><span class="k">Virtue / Vice</span><span>${esc(pc.virtueVice.join(' / '))}</span></div>
      <input class="field" data-field="personality" value="${esc(pc.personality)}" placeholder="Personality (e.g. Stubborn)">
      <p class="q">${esc(bg.question)}</p>
      <textarea class="field" data-field="answer" placeholder="Answer…">${esc(pc.answer)}</textarea>
      <textarea class="field" data-field="notes" placeholder="Notes…">${esc(pc.notes)}</textarea></section>

    <section class="section"><h2>How they were rolled</h2><table class="log">${log}</table></section>

    ${isDraft ? '' : '<section class="section"><button class="btn quiet danger" data-act="delete">Delete character</button></section>'}
    <div class="ornament">· · ·</div>
    <nav class="bar"><div class="bar-inner">${isDraft
      ? '<button class="btn quiet" data-act="reroll">Reroll</button><button class="btn accent" data-act="keep">Keep this one</button>'
      : '<a class="btn" href="#/">Characters</a>'}</div></nav>`;
}

// --- routing ---
function current() {
  const h = location.hash;
  if (h === '#/new') { if (!draft) draft = rollCharacter(); return { pc: draft, isDraft: true }; }
  const m = h.match(/^#\/pc\/(.+)$/);
  if (m) { const pc = load().find((p) => p.id === m[1]); if (pc) return { pc, isDraft: false }; }
  return null;
}

function render() {
  const c = current();
  app.innerHTML = c ? sheet(c.pc, c) : roster();
  if (!c && location.hash !== '' && location.hash !== '#/') history.replaceState(null, '', '#/');
}

// --- interactions ---
app.addEventListener('input', (e) => {
  const f = e.target.dataset.field;
  const c = current();
  if (!f || !c) return;
  c.pc[f] = e.target.value;
  if (!c.isDraft) upsert(c.pc);
});

app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  const c = current();
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'reroll') { draft = rollCharacter(); render(); scrollTo(0, 0); return; }
  if (act === 'keep') { upsert(draft); const id = draft.id; draft = null; location.hash = `#/pc/${id}`; return; }
  if (!c) return;
  const pc = c.pc;
  if (act === 'hp') pc.hp = Math.max(0, Math.min(pc.hpMax, pc.hp + Number(b.dataset.d)));
  if (act === 'wound') { const i = Number(b.dataset.i); pc.wounds = pc.wounds === i + 1 ? i : i + 1; }
  if (act === 'md') { const i = Number(b.dataset.i); pc.mdSpent = pc.mdSpent === i + 1 ? i : i + 1; }
  if (act === 'delete') {
    if (!confirm(`Delete ${pc.name} for good?`)) return;
    save(load().filter((p) => p.id !== pc.id));
    location.hash = '#/';
    return;
  }
  if (!c.isDraft) upsert(pc);
  const y = scrollY;
  render();
  scrollTo(0, y);
});

addEventListener('hashchange', () => { if (location.hash !== '#/new') draft = null; render(); scrollTo(0, 0); });
render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

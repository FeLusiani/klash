// Item kinds and their rules. The player describes the item; the kind sets slots, dice and DR.
import { SPELLS } from './rules.js';

export const SECTIONS = { hands: 2, quick: 2, pack: 6 };

export const WEAPONS = {
  fast:   { label: 'Fast',   slots: 1, die: '1d6', mastery: '1d8',  note: 'one-handed' },
  slow:   { label: 'Slow',   slots: 2, die: '1d8', mastery: '1d10', note: 'two-handed' },
  bow:    { label: 'Bow',    slots: 2, die: '1d8', mastery: '1d10', note: 'ranged, two-handed' },
  thrown: { label: 'Thrown', slots: 1, die: '1d6', mastery: '1d10', note: 'ranged' },
};
export const DAMAGE = ['slashing', 'piercing', 'bludgeoning'];
export const ARMOR = { light: { label: 'Light', dr: 1 }, medium: { label: 'Medium', dr: 2 }, heavy: { label: 'Heavy', dr: 3 } };
// Default descriptions, from the rules' examples, used until the player writes their own.
const WEAPON_NAMES = {
  fast: { slashing: 'Dagger', piercing: 'Stiletto', bludgeoning: 'Staff' },
  slow: { slashing: 'Axe', piercing: 'Spear', bludgeoning: 'Mace' },
};
export const SPELL_OBJECTS = {
  'Magic Hand': 'Leather glove', 'Fire Blast': 'Charred wand', 'Light': 'Bronze mirror', 'Command': 'Signet ring',
  'Heal': 'Bone amulet', 'Freeze': 'Vial of snow', 'Grease': 'Clay oil lamp', 'Summon Golem': 'Clay figurine',
  'Fog': 'Bone flute', 'Magic Shield': 'Bronze disc', 'Adhere': 'Pot of resin', 'Wind Gust': 'Bottled storm',
  'Silence': 'Owl-skull fetish', 'Levitate': 'Feathered ring', 'Ball of Lightning': 'Copper rod', 'Web': 'Spider in amber',
  'Invisibility': 'Kohl-pot', 'Control Rope': 'Knotted cord', 'Teleport': 'Cracked compass', 'Wither': 'Blackened iron ring',
};
export function defaultName(it) {
  if (it.kind === 'spell') return it.custom ? '' : SPELL_OBJECTS[it.spell] || '';
  if (it.kind === 'weapon') return it.wtype === 'bow' ? 'Bow' : it.wtype === 'thrown' ? 'Throwing knives' : WEAPON_NAMES[it.wtype][it.dtype];
  if (it.kind === 'armor') return { light: 'Gambeson', medium: 'Chainmail', heavy: 'Plate' }[it.level];
  if (it.kind === 'shield') return 'Shield';
  return '';
}
const DEFAULTS = new Set(['Dagger', 'Stiletto', 'Staff', 'Axe', 'Spear', 'Mace', 'Bow', 'Throwing knives', 'Gambeson', 'Chainmail', 'Plate', 'Shield']);
export const isDefaultName = (name) => !name || DEFAULTS.has(name) || Object.values(SPELL_OBJECTS).includes(name);

export const KINDS = { weapon: 'Weapon', armor: 'Armor', shield: 'Shield', spell: 'Spell object', item: 'Other' };
export const SPELL_NAMES = SPELLS.map(([n]) => n);
export const spellText = (it) => (it.custom ? it.spellText : SPELLS.find(([n]) => n === it.spell)?.[1]) || '';

export function slotsOf(it) {
  if (it.kind === 'weapon') return WEAPONS[it.wtype].slots;
  if (it.kind === 'armor') return ARMOR[it.level].dr;
  if (it.kind === 'shield' || it.kind === 'spell') return 1;
  return Math.max(1, Math.min(3, it.slots || 1));
}

export function newItem(kind = 'item') {
  const base = { id: crypto.randomUUID(), kind, name: '' };
  if (kind === 'weapon') return { ...base, wtype: 'fast', dtype: 'slashing', mastered: false, name: 'Dagger' };
  if (kind === 'armor') return { ...base, level: 'light', worn: true, name: 'Gambeson' };
  if (kind === 'shield') return { ...base, name: 'Shield' };
  if (kind === 'spell') return { ...base, spell: SPELL_NAMES[0], name: SPELL_OBJECTS[SPELL_NAMES[0]] };
  if (kind === 'item') return { ...base, slots: 1, note: '' };
  return base;
}

// What the character knows, read from their skill names.
function know(pc) {
  const names = (pc.skills || []).map((s) => s.name.toLowerCase());
  const has = (re) => names.some((n) => re.test(n));
  const armorLevel = names.reduce((lv, n) => {
    const m = n.match(/armor proficiency:\s*(light|medium|heavy)/);
    return m ? Math.max(lv, ARMOR[m[1]].dr) : lv;
  }, 0);
  return { has, armorLevel };
}

// Title and rules line for an item tile; `warn` flags a missing proficiency.
export function describe(it, pc) {
  const k = pc ? know(pc) : null;
  if (it.kind === 'weapon') {
    const w = WEAPONS[it.wtype];
    const ranged = it.wtype === 'bow' || it.wtype === 'thrown';
    const prof = !k || (ranged ? k.has(/ranged weapon proficiency/) : k.has(new RegExp(`${it.wtype} weapon proficiency: ${it.dtype}`)));
    const die = prof ? (it.mastered ? w.mastery : w.die) : '1d4';
    return {
      title: it.name || `${w.label} weapon`,
      meta: `${w.label}${ranged ? '' : ` · ${it.dtype}`} · ${die} · ${w.note}`,
      die,
      warn: prof ? '' : 'no proficiency: impaired',
    };
  }
  if (it.kind === 'armor') {
    const a = ARMOR[it.level];
    const ok = !k || k.armorLevel >= a.dr;
    return {
      title: it.name || `${a.label} armor`,
      meta: `${a.label} · DR ${a.dr}${it.worn ? ' · worn' : ' · carried'}`,
      warn: ok || !it.worn ? '' : 'no proficiency: attacks impaired, disadvantage on physical tasks',
    };
  }
  if (it.kind === 'shield') return { title: it.name || 'Shield', meta: '+1 DR in rounds you don\'t attack · sacrifice to block one hit', warn: '' };
  if (it.kind === 'spell') return { title: it.name || 'Spell object', meta: `Spell: ${it.spell || 'unnamed'}`, text: spellText(it), warn: '' };
  return { title: it.name || 'Item', meta: it.note || '', warn: '' };
}

// Armor DR from worn armor (the highest, if several).
export function wornDR(pc) {
  return (pc.items || []).filter((it) => it.kind === 'armor' && it.worn).reduce((dr, it) => Math.max(dr, ARMOR[it.level].dr), 0);
}

// Cells taken in a section, optionally ignoring one item (the one being moved).
export function occupied(items, sec, ignoreId) {
  const taken = new Set();
  for (const it of items) {
    if (it.sec !== sec || it.id === ignoreId) continue;
    for (let i = 0; i < slotsOf(it); i++) taken.add(it.pos + i);
  }
  return taken;
}

export function fits(items, it, sec, pos) {
  const n = slotsOf(it);
  if (pos < 0 || pos + n > SECTIONS[sec]) return false;
  const taken = occupied(items, sec, it.id);
  for (let i = 0; i < n; i++) if (taken.has(pos + i)) return false;
  return true;
}

// First free place for an item, trying sections in the given order.
export function findPlace(items, it, order = Object.keys(SECTIONS)) {
  for (const sec of order)
    for (let pos = 0; pos < SECTIONS[sec]; pos++)
      if (fits(items, it, sec, pos)) return { sec, pos };
  return null;
}

// Random character generation, following the KLASH character-creation steps.
import { ABILITY_TABLE, BACKGROUNDS, DAMAGE_TYPES, SPELLS, SKILLS,
  VIRTUES_VICES, NAMES, WEAPONS, ARMOR } from './rules.js';
import { SPELL_OBJECTS } from './items.js';

const d = (n) => 1 + Math.floor(Math.random() * n);
const pick = (a) => a[d(a.length) - 1];

// Rolls only what the rules roll. Name, title, personality, answer and gear are the player's choice.
export function rollCharacter() {
  const log = [];
  const g = d(4);
  const gender = g <= 2 ? 'male' : 'female';
  log.push({ step: 'Gender', roll: `d4: ${g}`, result: gender });

  const a = d(10);
  const [STR, DEX, INT] = ABILITY_TABLE[a - 1];
  log.push({ step: 'Abilities', roll: `d10: ${a}`, result: `STR ${STR}, DEX ${DEX}, INT ${INT}` });

  const b = d(6);
  log.push({ step: 'Background', roll: `d6: ${b}`, result: BACKGROUNDS[b - 1].name });

  const s = { slow: [], fast: [], ranged: false, mastery: {}, armor: 0, spells: [], focusSpell: null, traits: [] };
  for (const [ab, n] of [['STR', STR], ['DEX', DEX], ['INT', INT]])
    for (let i = 0; i < n; i++) rollSkill(ab, s, log);

  const v = d(24);
  log.push({ step: 'Virtue / Vice', roll: `d24: ${v}`, result: VIRTUES_VICES[v - 1].join(' / ') });

  const armor = ARMOR[s.armor];
  return {
    gender,
    background: b - 1,
    abilities: { STR, DEX, INT },
    virtueVice: VIRTUES_VICES[v - 1],
    skills: describeSkills(s),
    hpMax: 4 + (s.traits.includes('Fighting Stance') ? 3 : 0),
    gear: suggestGear(s, armor),
    log,
  };
}

function rollSkill(ab, s, log) {
  for (;;) {
    const r = d(8);
    const out = applySkill(ab, r, s);
    if (out) { log.push({ step: `${ab} skill`, roll: `d8: ${r}`, result: out }); return; }
    log.push({ step: `${ab} skill`, roll: `d8: ${r}`, result: 'duplicate, reroll' });
  }
}

function proficiency(kind, s) {
  const t = DAMAGE_TYPES[d(6) - 1];
  if (!s[kind].includes(t)) { s[kind].push(t); return `${kind} ${t} proficiency (type ${t})`; }
  if (!s.mastery[kind]) { s.mastery[kind] = t; return `${kind} ${t} again → ${kind} weapon mastery`; }
  return null;
}

function trait(name, s) {
  if (s.traits.includes(name)) return null;
  s.traits.push(name);
  return name;
}

function applySkill(ab, r, s) {
  if (ab === 'STR') {
    if (r === 1) return proficiency('slow', s);
    if (r === 2) {
      if (!s.slow.length) return proficiency('slow', s) && `mastery without proficiency → ${s.slow.at(-1)} slow proficiency`;
      if (s.mastery.slow) return null;
      s.mastery.slow = s.slow[0];
      return `slow weapon mastery (${s.slow[0]})`;
    }
    if (r <= 5) {
      if (s.armor >= 3) return null;
      s.armor++;
      return `armor proficiency → ${ARMOR[s.armor].level}`;
    }
    return trait(['Berserker', 'Fighting Stance', 'Unyielding'][r - 6], s);
  }
  if (ab === 'DEX') {
    if (r === 1) return proficiency('fast', s);
    if (r === 2) {
      if (!s.fast.length) return proficiency('fast', s) && `mastery without proficiency → ${s.fast.at(-1)} fast proficiency`;
      if (s.mastery.fast) return null;
      s.mastery.fast = s.fast[0];
      return `fast weapon mastery (${s.fast[0]})`;
    }
    if (r === 5) {
      if (!s.ranged) { s.ranged = true; return 'ranged weapon proficiency'; }
      if (!s.mastery.ranged) { s.mastery.ranged = true; return 'ranged again → ranged mastery'; }
      return null;
    }
    if (r === 6) {
      if (!s.ranged) { s.ranged = true; return 'ranged mastery without proficiency → ranged proficiency'; }
      if (s.mastery.ranged) return null;
      s.mastery.ranged = true;
      return 'ranged weapon mastery';
    }
    if (r === 7 && !s.fast.length) return proficiency('fast', s) && `dual wielder without proficiency → ${s.fast.at(-1)} fast proficiency`;
    return trait({ 3: 'Cat Walk', 4: 'Sneaky Fighter', 7: 'Dual Wielder', 8: 'Light Fingers' }[r], s);
  }
  // INT
  if (r <= 4) return spell(s);
  if (r === 5) {
    if (!s.spells.length) { const out = spell(s); return out && `spell focus without a spell → ${out}`; }
    if (s.focusSpell) return null;
    s.focusSpell = s.spells[0];
    return `spell focus (${s.focusSpell})`;
  }
  return trait({ 6: 'Animal Companion', 7: 'Focus', 8: 'Soul-eater' }[r], s);
}

function spell(s) {
  if (s.spells.length >= SPELLS.length) return null;
  for (;;) {
    const r = d(20);
    const name = SPELLS[r - 1][0];
    if (!s.spells.includes(name)) { s.spells.push(name); return `spell (d20: ${r}) → ${name}`; }
  }
}

const TRAIT_TEXT = {
  'Berserker': SKILLS.STR[5], 'Fighting Stance': SKILLS.STR[6], 'Unyielding': SKILLS.STR[7],
  'Cat Walk': SKILLS.DEX[2], 'Sneaky Fighter': SKILLS.DEX[3], 'Dual Wielder': SKILLS.DEX[6], 'Light Fingers': SKILLS.DEX[7],
  'Animal Companion': SKILLS.INT[5], 'Focus': SKILLS.INT[6], 'Soul-eater': SKILLS.INT[7],
};

function describeSkills(s) {
  const out = [];
  for (const t of s.slow) out.push({ name: `Slow weapon proficiency: ${t}`, ab: 'STR', text: 'Gambits: Push, ' + gambit(t) + '.' });
  if (s.mastery.slow) out.push({ name: `Slow weapon mastery: ${WEAPONS.slow[s.mastery.slow].toLowerCase()}`, ab: 'STR', text: 'You deal 1d10 with it.' });
  for (const t of s.fast) out.push({ name: `Fast weapon proficiency: ${t}`, ab: 'DEX', text: 'Gambits: Evade, ' + gambit(t) + '.' });
  if (s.mastery.fast) out.push({ name: `Fast weapon mastery: ${WEAPONS.fast[s.mastery.fast].toLowerCase()}`, ab: 'DEX', text: 'You deal 1d8 with it.' });
  if (s.ranged) out.push({ name: 'Ranged weapon proficiency', ab: 'DEX', text: '' });
  if (s.mastery.ranged) out.push({ name: 'Ranged weapon mastery: bow', ab: 'DEX', text: 'You deal 1d10 with it.' });
  if (s.armor) out.push({ name: `Armor proficiency: ${ARMOR[s.armor].level}`, ab: 'STR', text: '' });
  for (const t of s.traits) out.push({ name: t, ab: Object.keys(SKILLS).find((k) => SKILLS[k].includes(TRAIT_TEXT[t])), text: TRAIT_TEXT[t].split('→ ')[1] || '' });
  for (const sp of s.spells) {
    const text = SPELLS.find(([n]) => n === sp)[1];
    out.push({ name: `Spell: ${sp}`, ab: 'INT', text, focus: s.focusSpell === sp });
  }
  return out;
}

const gambit = (t) => ({ slashing: 'Impair', piercing: 'Pin', bludgeoning: 'Stun' }[t]);

// Suggested starting gear, as typed items: weapons and armor matching the skills, spell objects, then basics.
function suggestGear(s, armor) {
  const items = [];
  const id = () => crypto.randomUUID();
  if (s.slow.length) {
    const t = s.mastery.slow || s.slow[0];
    items.push({ id: id(), kind: 'weapon', wtype: 'slow', dtype: t, mastered: !!s.mastery.slow, name: WEAPONS.slow[t] });
  }
  if (s.fast.length) {
    const t = s.mastery.fast || s.fast[0];
    items.push({ id: id(), kind: 'weapon', wtype: 'fast', dtype: t, mastered: !!s.mastery.fast, name: WEAPONS.fast[t] });
  }
  if (s.ranged) items.push({ id: id(), kind: 'weapon', wtype: 'bow', dtype: 'piercing', mastered: !!s.mastery.ranged, name: 'Bow' });
  if (armor) items.push({ id: id(), kind: 'armor', level: armor.level.toLowerCase(), worn: true, name: armor.name });
  for (const sp of s.spells) items.push({ id: id(), kind: 'spell', spell: sp, name: SPELL_OBJECTS[sp] });
  const hasWeapon = s.slow.length || s.fast.length || s.ranged;
  const fillers = [
    ...(hasWeapon ? [] : [{ id: id(), kind: 'weapon', wtype: 'fast', dtype: 'slashing', mastered: false, name: 'Dagger' }]),
    { id: id(), kind: 'item', slots: 1, note: '3 rations', name: 'Rations' },
    { id: id(), kind: 'item', slots: 1, note: '1 hour of light', name: 'Torch' },
  ];
  while (items.length < 3 && fillers.length) items.push(fillers.shift());
  return items;
}

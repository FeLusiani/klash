// Random character generation, following the KLASH character-creation steps.
import { ABILITY_TABLE, BACKGROUNDS, DAMAGE_TYPES, SPELLS, SPELL_OBJECTS, SKILLS,
  VIRTUES_VICES, NAMES, WEAPONS, ARMOR } from './rules.js';

const d = (n) => 1 + Math.floor(Math.random() * n);
const pick = (a) => a[d(a.length) - 1];

export function rollCharacter() {
  const log = [];
  const g = d(4);
  const gender = g <= 2 ? 'male' : 'female';
  log.push({ step: 'Gender', roll: `d4: ${g}`, result: gender });

  const a = d(10);
  const [STR, DEX, INT] = ABILITY_TABLE[a - 1];
  log.push({ step: 'Abilities', roll: `d10: ${a}`, result: `STR ${STR}, DEX ${DEX}, INT ${INT}` });

  const b = d(6);
  const bg = BACKGROUNDS[b - 1];
  log.push({ step: 'Background', roll: `d6: ${b}`, result: bg.name });

  const s = { slow: [], fast: [], ranged: false, mastery: {}, armor: 0, spells: [], focusSpell: null, traits: [] };
  for (const [ab, n] of [['STR', STR], ['DEX', DEX], ['INT', INT]])
    for (let i = 0; i < n; i++) rollSkill(ab, s, log);

  const v = d(24);
  log.push({ step: 'Virtue / Vice', roll: `d24: ${v}`, result: VIRTUES_VICES[v - 1].join(' / ') });

  const pc = {
    id: crypto.randomUUID(),
    created: Date.now(),
    name: pick(NAMES[gender]),
    title: 'the ' + pick(bg.titles),
    gender,
    background: b - 1,
    abilities: { STR, DEX, INT },
    virtueVice: VIRTUES_VICES[v - 1],
    personality: '',
    answer: '',
    notes: '',
    skills: describeSkills(s),
    hpMax: 4 + (s.traits.includes('Fighting Stance') ? 3 : 0),
    wounds: 0,
    mdSpent: 0,
    cp: 0,
    debt: 1000,
    log,
  };
  pc.hp = pc.hpMax;
  const armor = ARMOR[s.armor];
  pc.armor = armor ? { name: armor.name, level: armor.level, dr: armor.dr } : null;
  pc.inventory = buildInventory(s, armor);
  return pc;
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

function buildInventory(s, armor) {
  const items = [];
  if (s.slow.length) {
    const t = s.mastery.slow || s.slow[0];
    items.push({ text: `${WEAPONS.slow[t]} (slow, ${t}, ${s.mastery.slow ? '1d10' : '1d8'}, two-handed)`, size: 2, where: 'hands' });
  }
  if (s.fast.length) {
    const t = s.mastery.fast || s.fast[0];
    items.push({ text: `${WEAPONS.fast[t]} (fast, ${t}, ${s.mastery.fast ? '1d8' : '1d6'})`, size: 1, where: 'hands' });
  }
  if (s.ranged) items.push({ text: `Bow (ranged, ${s.mastery.ranged ? '1d10' : '1d8'}, two-handed)`, size: 2, where: 'hands' });
  if (armor) items.push({ text: `${armor.name} (worn, DR ${armor.dr})`, size: armor.dr, where: 'pack' });
  for (const sp of s.spells) {
    const obj = pick(SPELL_OBJECTS);
    items.push({ text: `${obj[0].toUpperCase()}${obj.slice(1)} (${sp})`, size: 1, where: 'quick' });
  }
  const fillers = [
    { text: 'Dagger (fast, slashing, 1d6)', size: 1, where: 'hands' },
    { text: 'Rations ×3', size: 1, where: 'pack' },
    { text: 'Torch', size: 1, where: 'pack' },
  ];
  const hasWeapon = s.slow.length || s.fast.length || s.ranged;
  for (const f of fillers) {
    if (items.length >= 3) break;
    if (f.text.startsWith('Dagger') && hasWeapon) continue;
    items.push(f);
  }

  const inv = { hands: [null, null], quick: [null, null], pack: Array(6).fill(null) };
  const place = (it, where) => {
    const slots = inv[where];
    for (let i = 0; i + it.size <= slots.length; i++) {
      if (slots.slice(i, i + it.size).every((x) => x === null)) {
        slots[i] = it.text;
        for (let k = 1; k < it.size; k++) slots[i + k] = '^';
        return true;
      }
    }
    return false;
  };
  for (const it of items)
    place(it, it.where) || place(it, 'quick') || place(it, 'pack') || place(it, 'hands');
  return inv;
}

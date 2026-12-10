// The rules' skills, for adding one by hand. Names match the generator's, so proficiency checks recognize them.
import { SKILLS, SPELLS } from './rules.js';

export const DTYPES = ['slashing', 'piercing', 'bludgeoning'];
const GAMBIT = { slashing: 'Impair', piercing: 'Pierce', bludgeoning: 'Stun' };
const WEAPON = {
  fast: { slashing: 'Dagger', piercing: 'Stiletto', bludgeoning: 'Staff' },
  slow: { slashing: 'Axe', piercing: 'Spear', bludgeoning: 'Mace' },
};
const after = (t) => t.split('→ ')[1] || t;
const spellText = (sp) => SPELLS.find(([n]) => n === sp)?.[1] || '';

// param: what else the player picks ('dtype' | 'armor' | 'spell' | null)
export const SKILL_DEFS = {
  STR: [
    { key: 'slow-prof', label: 'Slow weapon proficiency', param: 'dtype',
      make: (p) => ({ name: `Slow weapon proficiency: ${p.dtype}`, text: `Gambits: Push, ${GAMBIT[p.dtype]}.` }) },
    { key: 'slow-mastery', label: 'Slow weapon mastery', param: 'dtype',
      make: (p) => ({ name: `Slow weapon mastery: ${WEAPON.slow[p.dtype].toLowerCase()}`, text: 'You deal 1d10 with it. Requires slow weapon proficiency.' }) },
    { key: 'armor', label: 'Armor proficiency', param: 'armor',
      make: (p) => ({ name: `Armor proficiency: ${p.armor}`, text: '' }) },
    { key: 'berserker', label: 'Berserker', make: () => ({ name: 'Berserker', text: after(SKILLS.STR[5]) }) },
    { key: 'stance', label: 'Fighting Stance', make: () => ({ name: 'Fighting Stance', text: after(SKILLS.STR[6]) }) },
    { key: 'unyielding', label: 'Unyielding', make: () => ({ name: 'Unyielding', text: after(SKILLS.STR[7]) }) },
  ],
  DEX: [
    { key: 'fast-prof', label: 'Fast weapon proficiency', param: 'dtype',
      make: (p) => ({ name: `Fast weapon proficiency: ${p.dtype}`, text: `Gambits: Evade, ${GAMBIT[p.dtype]}.` }) },
    { key: 'fast-mastery', label: 'Fast weapon mastery', param: 'dtype',
      make: (p) => ({ name: `Fast weapon mastery: ${WEAPON.fast[p.dtype].toLowerCase()}`, text: 'You deal 1d8 with it. Requires fast weapon proficiency.' }) },
    { key: 'cat', label: 'Cat Walk', make: () => ({ name: 'Cat Walk', text: after(SKILLS.DEX[2]) }) },
    { key: 'sneaky', label: 'Sneaky Fighter', make: () => ({ name: 'Sneaky Fighter', text: after(SKILLS.DEX[3]) }) },
    { key: 'ranged-prof', label: 'Ranged weapon proficiency', make: () => ({ name: 'Ranged weapon proficiency', text: '' }) },
    { key: 'ranged-mastery', label: 'Ranged weapon mastery', make: () => ({ name: 'Ranged weapon mastery: bow', text: 'You deal 1d10 with it. Requires ranged weapon proficiency.' }) },
    { key: 'dual', label: 'Dual Wielder', make: () => ({ name: 'Dual Wielder', text: after(SKILLS.DEX[6]) }) },
    { key: 'fingers', label: 'Light Fingers', make: () => ({ name: 'Light Fingers', text: after(SKILLS.DEX[7]) }) },
  ],
  INT: [
    { key: 'spell', label: 'Spell', param: 'spell', make: (p) => ({ name: `Spell: ${p.spell}`, text: spellText(p.spell) }) },
    { key: 'spell-focus', label: 'Spell focus', param: 'spell',
      make: (p) => ({ name: `Spell focus: ${p.spell}`, text: 'When casting it, only MD that roll 5+ are expended.' }) },
    { key: 'companion', label: 'Animal Companion', make: () => ({ name: 'Animal Companion', text: after(SKILLS.INT[5]) }) },
    { key: 'focus', label: 'Focus', make: () => ({ name: 'Focus', text: after(SKILLS.INT[6]) }) },
    { key: 'soul', label: 'Soul-eater', make: () => ({ name: 'Soul-eater', text: after(SKILLS.INT[7]) }) },
  ],
};

export function buildSkill(p) {
  if (p.ab === 'Custom') return { name: p.name.trim(), ab: '', text: p.text.trim() };
  const def = SKILL_DEFS[p.ab].find((d) => d.key === p.key);
  return { ...def.make(p), ab: p.ab };
}

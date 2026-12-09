// KLASH character-creation data, transcribed from KLASH_rules_v4.md.

export const ABILITY_TABLE = [
  [3, 0, 0], [0, 3, 0], [0, 0, 3], [2, 1, 0], [2, 0, 1],
  [1, 2, 0], [1, 0, 2], [0, 2, 1], [0, 1, 2], [1, 1, 1],
];

export const BACKGROUNDS = [
  { name: 'The Temple', blurb: 'A temple, monastery, or other kind of place of cult.',
    perk: 'Advantage on resisting mind-altering effects.',
    question: 'Did you share the faith practiced by the people around you?',
    titles: ['Templar', 'Paladin', 'Monk', 'Sage'] },
  { name: 'The Slums', blurb: 'The bad neighbours of a city, a travelling band of brigands, or a penal settlement.',
    perk: 'Advantage on intimidation and recognizing hostile intent.',
    question: 'Are you ashamed of where you come from?',
    titles: ['Thug', 'Punk', 'Thief', 'Rogue', 'Witch', 'Hexer', 'Cultist'] },
  { name: 'The Wilderness', blurb: 'Somewhere far from civilisation, in the middle of nature.',
    perk: 'Advantage on nature-related tasks, such as navigation and animal handling.',
    question: 'How did you come to live in such a remote place? Was it by choice?',
    titles: ['Warden', 'Ranger', 'Druid', 'Shaman', 'Hermit', 'Wanderer'] },
  { name: 'The Nobility', blurb: 'A castle, a noble house, or the upper-class neighbourhood of a city.',
    perk: 'Advantage on charisma-related checks.',
    question: 'What moved you to travel so far away from home? Debts, a quest, or something else?',
    titles: ['Knight', 'Champion', 'Gentleman', 'Spy', 'Court Mage'] },
  { name: 'The Townsfolk', blurb: 'A simple village, a nomadic settlement, or the quaint neighbourhood of a city.',
    perk: 'Advantage on checks for haggling and artisanal tasks.',
    question: 'Why are you now an adventurer? Was it by choice or by need?',
    titles: ['Townsguard', 'Mercenary', 'Adventurer', 'Merchant', 'Hunter', 'Alchemist', 'Elder', 'Librarian'] },
  { name: 'The Academy', blurb: 'A school, guild or similar place of teaching.',
    perk: 'Advantage on understanding traps and magic.',
    question: 'What was your role? A student, a teacher, a worker, a lab-subject?',
    titles: ['Scholar', 'Explorer', 'Archivist', 'Lab Rat'] },
];

export const DAMAGE_TYPES = ['slashing', 'slashing', 'piercing', 'piercing', 'bludgeoning', 'bludgeoning'];

export const SPELLS = [
  ["Magic Hand", "Summons a floating spectral hand for [sum] rounds, range Nearby. The hand has [dice] STR and is under the caster's control. Attacking with the hand requires an action and deals 1d4 + [dice] (claws, slashing damage)."],
  ["Fire Blast", "Creates a fire blast dealing [sum] damage to [dice] Nearby creatures."],
  ["Light", "Create light for [sum] hours or blind [dice] Nearby creatures for [dice] rounds (INT save → impaired instead). At 3 [dice], the light has the properties of sunlight."],
  ["Command", "[dice] creatures must follow a one word command for [dice] rounds (INT save)"],
  ["Heal", "(touch) heal [sum] hp, or [dice] Wounds."],
  ["Freeze", "Everything in a Nearby area freezes with a thin veil of ice. Creatures are stuck for [dice] rounds (STR save after each round). The ground stays slippery for anyone but you (DEX check to move or fall) for [sum]/2 rounds."],
  ["Grease", "Everything in a Nearby area gets covered in a thin veil of grease, which lasts [sum] rounds. The grease causes to slip (DEX check to move or fall) and is flammable. Each round of burning consumes 2 rounds of duration and deals 1d4 fire damage."],
  ["Summon Golem", "Create a golem of mud with [sum] hp. It has no fingers, moves slowly, and attacks with its arms dealing [dice] x 1d4 damage."],
  ["Fog", "A Nearby area fills with fog through which only you and creatures you touch can see. The fog causes melee attacks to be impaired, and ranged attacks to miss."],
  ["Magic Shield", "Nearby range, creates a magic sphere of 3m in diameter (or parts of it) fixed in place, with [sum] hp."],
  ["Adhere", "Two Nearby objects on contact are stuck together for [sum] rounds. At 3 [dice], the effect is permanent."],
  ["Wind Gust", "Emit a powerful wind gust, 3 m in diameter, reaching up to Nearby, and pushing with the strength of a charging warrior with STR [sum] and dealing [sum] / 2 damage."],
  ["Silence", "Creates a Nearby area of silence around the caster for [sum] x 10 minutes. Spellcasting is not possible in the area."],
  ["Levitate", "Can levitate up or down, up to [sum] x 2 meters, for up to [sum] x 10 minutes. Horizontal movement only through momentum (jumping, pushing, pulling)."],
  ["Ball of Lightning", "(touch) deal [sum] damage and paralyze for [dice] rounds (DEX save to avoid both). At 2 [dice], can target a Nearby creature."],
  ["Web", "A Nearby area is filled with sticky webs for [sum] rounds. Creatures with less STR than your INT cannot move through the web, and otherwise must pass a STR save to do so. Burning it reduces the duration by 2 rounds each round and deals 1d4 damage to everyone inside it."],
  ["Invisibility", "Turn invisible for [sum] rounds. Attacking or casting spells breaks the duration."],
  ["Control Rope", "Can control any rope or similar object no longer than 10m, moving it up to Nearby, for [sum] rounds. Can be used to restrain a creature (STR or DEX save every round to break free). The rope has STR equivalent to the INT of the caster."],
  ["Teleport", "Can teleport up to [sum] meters of distance, to a place you can see."],
  ["Wither", "(touch) wither a person-sized or smaller object (ice melts, wood rots, fire snuffs out, iron rusts, etc…). Used on a creature, deals [sum] x 2 damage (DEX save to halve damage)."],
];

export const SKILLS = {
  STR: [
    'Weapon proficiency (slow weapon).',
    'Weapon mastery. With a chosen slow weapon you are proficient with, you deal 1d10.',
    'Armor proficiency (Light). Take again for Medium and Heavy.',
    'Armor proficiency (Light). Take again for Medium and Heavy.',
    'Armor proficiency (Light). Take again for Medium and Heavy.',
    'Berserker → as an action, become enraged: 0 hp, melee attacks enhanced.',
    'Fighting Stance → +3 HP.',
    'Unyielding → your critical checks have advantage.',
  ],
  DEX: [
    'Weapon proficiency (fast weapon).',
    'Weapon mastery. With a chosen fast weapon you are proficient with, you deal 1d8.',
    'Cat Walk → advantage on stealth and climbing checks.',
    'Sneaky Fighter → attacking a creature by surprise, you roll enhanced damage.',
    'Weapon proficiency (ranged weapon).',
    'Weapon mastery (ranged). With a chosen ranged weapon you are proficient with, you deal 1d10.',
    'Dual Wielder (requires fast weapon proficiency) → your second fast weapon attack is not impaired.',
    'Light Fingers → you count as having expertise with locks, traps and sleight of hand.',
  ],
  INT: [
    'Spell', 'Spell', 'Spell', 'Spell',
    'Spell focus → with a chosen spell you know, only MD that roll 5+ are expended.',
    'Animal Companion → a natural spirit in the form of a medium-sized animal: 4 hp, 1d6 damage (1d4 if it flies), smart as a very smart dog.',
    'Focus → during your turn, expend 1 MD to gain 2 hp.',
    'Soul-eater → when you kill a monster, store its soul in a weapon as a Soul Die, added to its next attack.',
  ],
};

export const VIRTUES_VICES = [
  ['Generous', 'Greedy'], ['Honest', 'Deceitful'], ['Peaceful', 'Aggressive'], ['Humble', 'Prideful'],
  ['Brave', 'Cowardly'], ['Patient', 'Short-tempered'], ['Respectful', 'Disrespectful'], ['Compassionate', 'Cruel'],
  ['Loyal', 'Treacherous'], ['Merciful', 'Vengeful'], ['Disciplined', 'Indulgent'], ['Curious', 'Close-minded'],
  ['Idealistic', 'Cynical'], ['Dutiful', 'Irresponsible'], ['Trusting', 'Paranoid'], ['Forgiving', 'Grudge-holding'],
  ['Pragmatic', 'Dogmatic'], ['Temperate', 'Gluttonous'], ['Hopeful', 'Fatalistic'], ['Grounded', 'Superstitious'],
  ['Law-abiding', 'Defiant'], ['Community-minded', 'Self-serving'], ['Cautious', 'Overconfident'], ['Stoic', 'Melodramatic'],
];

export const NAMES = {
  male: ['Bashir', 'Brann', 'Odo', 'Zuane', 'Aurel', 'Oswin', 'Casimir', 'Faris', 'Tobia', 'Piero', 'Idris', 'Hobb',
         'Aldous', 'Jamil', 'Corwin', 'Matthias', 'Ulric', 'Teodor', 'Anselm', 'Bertil'],
  female: ['Wren', 'Hala', 'Nur', 'Orsola', 'Sela', 'Marta', 'Salma', 'Zanetta', 'Lucrezia', 'Ottavia', 'Mags', 'Agnese',
           'Brigid', 'Ilse', 'Rosamund', 'Elske', 'Yara', 'Mirela', 'Tamsin', 'Hedda'],
};

export const WEAPONS = {
  fast: { slashing: 'Dagger', piercing: 'Stiletto', bludgeoning: 'Staff' },
  slow: { slashing: 'Axe', piercing: 'Spear', bludgeoning: 'Mace' },
};

export const ARMOR = [null, { name: 'Gambeson', level: 'Light', dr: 1 },
  { name: 'Chainmail', level: 'Medium', dr: 2 }, { name: 'Plate', level: 'Heavy', dr: 3 }];

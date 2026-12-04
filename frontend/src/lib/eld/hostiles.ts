// WarBracket: Hostiles – models the table plays by their Behavior cards (rulebook p. 43–46).
// This file is the cards as data (transcribed from "Skirmish Behavior Cards – Creatures", the conditions in our own
// words). Nothing reads it yet: the Hostile turn itself is the next step, see docs/hostiles.md.

/** Whom a Hostile goes for when several enemies fit a Behavior. */
export type TargetPriority = 'closest' | 'lowest-ag' | 'lowest-hp' | 'activated';

/** The condition in front of the colon of a Behavior. Distances are inches between bases. */
export type HostileCondition =
  | { if: 'any' }
  | { if: 'other' }
  /** Engaged, or an enemy within `inches`. */
  | { if: 'engaged-or-within'; inches: number }
  /** Line of sight to an enemy further than `inches` away (and, when given, no further than `within`). */
  | { if: 'los-outside'; inches: number; within?: number }
  | { if: 'los' }
  /** An enemy within `inches`; `los`: and in line of sight (the Reaction Step always asks for it). */
  | { if: 'enemy-within'; inches: number; los?: boolean }
  /** An enemy the Spray template of this size would cover. */
  | { if: 'enemy-in-spray'; size: 'S' | 'L'; los?: boolean }
  /** Reaction: it is the target of such an Attack; `far`: only when the attacker is outside `far` inches or out of sight. */
  | { if: 'target-of'; attack: 'any' | 'spell' | 'ranged-spell' | 'melee'; far?: number }
  /** Reaction: not Engaged and more than one enemy within Awareness. */
  | { if: 'crowded' };

/** What it does then. */
export type HostileDeed =
  | { do: 'walk' | 'run'; taunt?: boolean; trample?: boolean }
  | { do: 'idle' }
  /** Turn to look for an enemy; with one in sight, Walk towards it. */
  | { do: 'rotate-then-walk'; taunt?: boolean }
  /** Attack with this weapon of its card. `reroll`: a miss, or a lost Confrontation, is rolled again once. */
  | { do: 'attack'; weapon: string; reroll?: boolean }
  | { do: 'dodge'; toward: 'enemy' | 'attacker' }
  /** Cast a Spell of its card; `unlessImmobilized`: not while an enemy within Awareness is already Immobilized. */
  | { do: 'cast'; spell: string; unlessImmobilized?: boolean };

export interface HostileRule {
  when: HostileCondition;
  then: HostileDeed;
}

export interface HostileCard {
  /** The profile (profiles.ts) the card belongs to. */
  profile: string;
  tier: number;
  active: { priority: TargetPriority; move: HostileRule[]; action: HostileRule[] };
  reactive: { react: HostileRule[] };
  /** Standing instructions of the card. */
  special: ('regeneration' | 'leap-and-climbing' | 'protector' | 'step-2-when-targeted')[];
}

export const HOSTILE_CARDS: HostileCard[] = [
  {
    profile: 'sum-water-elemental',
    tier: 3,
    special: ['regeneration', 'step-2-when-targeted'],
    active: {
      priority: 'closest',
      move: [{ when: { if: 'any' }, then: { do: 'walk' } }],
      action: [
        { when: { if: 'enemy-within', inches: 1 }, then: { do: 'attack', weapon: 'Ice Pick', reroll: true } },
        { when: { if: 'enemy-in-spray', size: 'S' }, then: { do: 'attack', weapon: 'Water Tentacle' } },
        { when: { if: 'enemy-in-spray', size: 'L' }, then: { do: 'attack', weapon: 'Tidal Wave' } },
        { when: { if: 'other' }, then: { do: 'dodge', toward: 'enemy' } },
      ],
    },
    reactive: {
      react: [
        { when: { if: 'enemy-within', inches: 1, los: true }, then: { do: 'attack', weapon: 'Ice Pick', reroll: true } },
        { when: { if: 'enemy-in-spray', size: 'S', los: true }, then: { do: 'attack', weapon: 'Water Tentacle' } },
        { when: { if: 'enemy-in-spray', size: 'L', los: true }, then: { do: 'attack', weapon: 'Tidal Wave' } },
        { when: { if: 'target-of', attack: 'spell' }, then: { do: 'dodge', toward: 'enemy' } },
      ],
    },
  },
  {
    profile: 'sum-earth-elemental',
    tier: 3,
    special: ['regeneration'],
    active: {
      priority: 'closest',
      move: [
        { when: { if: 'engaged-or-within', inches: 4 }, then: { do: 'walk' } },
        { when: { if: 'los-outside', inches: 4, within: 16 }, then: { do: 'idle' } },
        { when: { if: 'other' }, then: { do: 'walk' } },
      ],
      action: [
        { when: { if: 'enemy-within', inches: 1 }, then: { do: 'attack', weapon: 'Earthen Fists' } },
        { when: { if: 'enemy-within', inches: 16 }, then: { do: 'attack', weapon: 'Hurl' } },
      ],
    },
    reactive: {
      react: [
        { when: { if: 'crowded' }, then: { do: 'cast', spell: 'Rooting Embrace', unlessImmobilized: true } },
        { when: { if: 'enemy-within', inches: 1, los: true }, then: { do: 'attack', weapon: 'Earthen Fists' } },
        { when: { if: 'enemy-within', inches: 16, los: true }, then: { do: 'attack', weapon: 'Hurl' } },
        { when: { if: 'target-of', attack: 'melee', far: 1 }, then: { do: 'dodge', toward: 'attacker' } },
      ],
    },
  },
  {
    profile: 'sum-colossus',
    tier: 4,
    special: [],
    active: {
      priority: 'lowest-ag',
      move: [
        { when: { if: 'engaged-or-within', inches: 4 }, then: { do: 'walk', taunt: true } },
        { when: { if: 'los-outside', inches: 4 }, then: { do: 'run', taunt: true, trample: true } },
        { when: { if: 'other' }, then: { do: 'rotate-then-walk', taunt: true } },
      ],
      action: [{ when: { if: 'enemy-within', inches: 1 }, then: { do: 'attack', weapon: 'Hack & Thrash' } }],
    },
    reactive: {
      react: [
        { when: { if: 'enemy-within', inches: 1, los: true }, then: { do: 'attack', weapon: 'Hack & Thrash' } },
        { when: { if: 'target-of', attack: 'ranged-spell' }, then: { do: 'dodge', toward: 'attacker' } },
        { when: { if: 'target-of', attack: 'melee', far: 1 }, then: { do: 'dodge', toward: 'attacker' } },
      ],
    },
  },
  {
    profile: 'sum-gargoyle',
    tier: 1,
    special: ['leap-and-climbing'],
    active: {
      priority: 'lowest-hp',
      move: [
        { when: { if: 'engaged-or-within', inches: 5 }, then: { do: 'walk' } },
        { when: { if: 'other' }, then: { do: 'run' } },
      ],
      action: [{ when: { if: 'enemy-within', inches: 0 }, then: { do: 'attack', weapon: "Gargoyle's Claws" } }],
    },
    reactive: { react: [{ when: { if: 'target-of', attack: 'any' }, then: { do: 'dodge', toward: 'attacker' } }] },
  },
  {
    profile: 'sum-golem',
    tier: 2,
    special: ['protector'],
    active: {
      priority: 'closest',
      move: [
        { when: { if: 'engaged-or-within', inches: 3 }, then: { do: 'walk' } },
        { when: { if: 'los' }, then: { do: 'run' } },
        { when: { if: 'other' }, then: { do: 'rotate-then-walk' } },
      ],
      action: [{ when: { if: 'enemy-within', inches: 0 }, then: { do: 'attack', weapon: 'Fists of Stone' } }],
    },
    reactive: {
      react: [
        { when: { if: 'enemy-within', inches: 0, los: true }, then: { do: 'attack', weapon: 'Fists of Stone' } },
        { when: { if: 'target-of', attack: 'ranged-spell' }, then: { do: 'dodge', toward: 'attacker' } },
        { when: { if: 'target-of', attack: 'melee', far: 0 }, then: { do: 'dodge', toward: 'attacker' } },
      ],
    },
  },
];

/** The cards a Quest may draw its Hostile from: every creature of that Tier that has one. */
export const hostilesOfTier = (tier: number): HostileCard[] => HOSTILE_CARDS.filter((c) => c.tier === tier);

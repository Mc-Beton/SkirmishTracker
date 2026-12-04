// WarBracket: Hostiles – models the table plays by their Behavior cards (rulebook p. 43–46).
// The cards as data (transcribed from "Skirmish Behavior Cards – Creatures", the conditions in our own words) and
// what a Hostile does by its card: where it moves, what Action it declares, how it reacts. The engine runs the turn.

import { areaOf, attackOptions, gap, isRanged, planAttack, walkToward, weaponAt, NO_MODS } from './combat.ts';
import { dist } from './geometry.ts';
import { sight } from './los.ts';
import { isSpell } from './spells.ts';
import { modelStats, profileOf } from './stats.ts';
import type { Command, Model, Pt, TableState } from './types.ts';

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

// ---- playing a card ----

export const cardOf = (m: Pick<Model, 'profileId'>): HostileCard | undefined => HOSTILE_CARDS.find((c) => c.profile === m.profileId);
const down = (m: Model): boolean => m.states.includes('Dead') || m.states.includes('Incapacitated');

/** Whom a Hostile may go for: the players' standing models. It ignores tokens, so not the Shrouded ones. */
export const hostileFoes = (state: TableState, h: Model): Model[] => state.models.filter((m) => m.side !== h.side && !down(m) && !m.states.includes('Shrouded'));

/** Supply Run: the pile a guard watches (16" around it is its ground). */
const pileOf = (state: TableState, h: Model) => (h.guard ? state.markers.find((k) => k.id === h.guard!.marker) : undefined);

/** A guard only activates while a player's model is within 16" of its pile. Other Hostiles always do. */
export function hostileAwake(state: TableState, h: Model): boolean {
  const pile = pileOf(state, h);
  return !pile || hostileFoes(state, h).some((m) => dist(m, pile) <= 16 + 1e-6);
}

/** The one of several fitting enemies the card prefers. A carrier of Resources comes first for its guards (Supply Run). */
function prefer(h: Model, pool: Model[], priority: TargetPriority): Model | undefined {
  if (pool.length === 0) return undefined;
  const carriers = h.guard ? pool.filter((m) => (m.resources ?? 0) > 0) : [];
  const from = carriers.length ? carriers : pool;
  const by = (f: (m: Model) => number) => [...from].sort((a, b) => f(a) - f(b) || gap(h, a) - gap(h, b))[0];
  return priority === 'lowest-ag' ? by((m) => modelStats(m).ag) : priority === 'lowest-hp' ? by((m) => m.hp) : by((m) => gap(h, m));
}

const seen = (state: TableState, h: Model, m: Model): boolean => sight(state, h, m).los;

/** The enemies a condition of the Active Role speaks of (empty: the condition is not met). */
function matching(state: TableState, h: Model, when: HostileCondition, foes: Model[]): Model[] {
  switch (when.if) {
    case 'any':
    case 'other':
      return foes;
    case 'engaged-or-within':
      return h.states.includes('Engaged') || foes.some((m) => gap(h, m) <= when.inches + 0.011) ? foes : [];
    case 'los-outside':
      return foes.filter((m) => seen(state, h, m) && gap(h, m) > when.inches + 0.011 && (when.within === undefined || gap(h, m) <= when.within + 0.011));
    case 'los':
      return foes.filter((m) => seen(state, h, m));
    case 'enemy-within':
      return foes.filter((m) => gap(h, m) <= when.inches + 0.011 && (!when.los || seen(state, h, m)));
    default:
      return [];
  }
}

/** The weapon of a card's Attack and the enemies it can be declared against right now. */
function strikes(state: TableState, h: Model, rule: HostileRule, foes: Model[], reactive: boolean): { weapon: number; targets: Model[] } | null {
  if (rule.then.do !== 'attack') return null;
  const name = rule.then.weapon;
  const index = attackOptions(h).find((o) => o.weapon.name === name)?.index;
  const item = index === undefined ? undefined : weaponAt(h, index);
  if (index === undefined || !item) return null;
  const spray = areaOf(item);
  const pool = rule.when.if === 'enemy-in-spray'
    ? foes.filter((m) => spray !== null && spray.shape !== 'circle' && gap(h, m) <= spray.length - 0.5 && (!(rule.when as { los?: boolean }).los || seen(state, h, m)))
    : matching(state, h, rule.when, foes);
  const targets = pool.filter((m) => planAttack(state, h, m, index, NO_MODS, { reactive }).ok);
  return targets.length ? { weapon: index, targets } : null;
}

export type HostileMove = { to: Pt; toward: Model; run: boolean } | { turn: number; then?: { to: Pt; toward: Model } } | null;

/** Movement Step of the Active Role: the first Behavior of the card whose condition is met. */
export function hostileMove(state: TableState, h: Model, card: HostileCard): HostileMove {
  if (h.states.includes('Immobilized')) return null;
  const foes = hostileFoes(state, h);
  const spd = modelStats(h).spd;
  for (const rule of card.active.move) {
    const pool = matching(state, h, rule.when, foes);
    if (pool.length === 0) continue;
    const target = prefer(h, pool, card.active.priority)!;
    if (rule.then.do === 'idle') return null;
    if (rule.then.do === 'walk' || rule.then.do === 'run') {
      const run = rule.then.do === 'run' && !h.states.includes('Engaged') && !h.states.includes('Crouched');
      const to = walkToward(state, h, target, run ? spd * 2 : spd);
      return dist(h, to) > 0.05 ? { to, toward: target, run } : null;
    }
    if (rule.then.do === 'rotate-then-walk') {
      // It turns about; with an enemy in sight then, it Walks towards it.
      const turned: Model = { ...h, facing: (h.facing + 180) % 360 };
      const visible = foes.filter((m) => sight(state, turned, m).los);
      const next = prefer(h, visible, card.active.priority);
      return { turn: turned.facing, ...(next ? { then: { to: walkToward(state, turned, next, spd), toward: next } } : {}) };
    }
  }
  return null;
}

export type HostileAction = { action: 'attack'; weapon: number; target: string } | { action: 'dodge' } | { action: 'nothing' };

/** Action Step of the Active Role. `ran`: it Ran, so only Nothing is left. */
export function hostileAction(state: TableState, h: Model, card: HostileCard, ran: boolean): HostileAction {
  if (ran) return { action: 'nothing' };
  const foes = hostileFoes(state, h);
  for (const rule of card.active.action) {
    if (rule.then.do === 'attack') {
      const hit = strikes(state, h, rule, foes, false);
      if (hit) return { action: 'attack', weapon: hit.weapon, target: prefer(h, hit.targets, card.active.priority)!.id };
    } else if (rule.then.do === 'dodge' && matching(state, h, rule.when, foes).length > 0) return { action: 'dodge' };
  }
  // Crouched or Immobilized with nothing else to do: it Dodges to shake the State off (rulebook p. 43).
  return h.states.includes('Immobilized') ? { action: 'dodge' } : { action: 'nothing' };
}

export type HostileReaction = { intent: 'attack'; weapon: number } | { intent: 'dodge' } | null;

/**
 * Reaction Step: against the activated model only, after its Action is declared (`cmd`). A guard of Supply Run that
 * is attacked from further than 16" off its pile only Dodges, where it stands.
 */
export function hostileReaction(state: TableState, h: Model, card: HostileCard, active: Model, cmd: Command | null): HostileReaction {
  if (down(h) || h.ap < 1 || down(active) || active.states.includes('Shrouded')) return null;
  const attack = cmd && cmd.type === 'ACTION' && cmd.action === 'attack' ? cmd : null;
  const item = attack ? weaponAt(active, Number(attack.weapon ?? 0)) : undefined;
  const aimedAtMe = !!attack && attack.target === h.id;
  const pile = pileOf(state, h);
  if (pile && aimedAtMe && dist(active, pile) > 16 + 1e-6) return { intent: 'dodge' };
  for (const rule of card.reactive.react) {
    if (rule.then.do === 'attack') {
      const hit = strikes(state, h, { ...rule, when: rule.when.if === 'enemy-within' ? { ...rule.when, los: true } : rule.when }, [active], true);
      if (hit) return { intent: 'attack', weapon: hit.weapon };
    } else if (rule.then.do === 'dodge' && rule.when.if === 'target-of') {
      if (!aimedAtMe || !item) continue;
      const spell = isSpell(item);
      const kind = rule.when.attack;
      const fits = kind === 'any' || (kind === 'spell' && spell) || (kind === 'ranged-spell' && spell && isRanged(item)) || (kind === 'melee' && !isRanged(item));
      const far = rule.when.far === undefined || gap(h, active) > rule.when.far + 0.011 || !seen(state, h, active);
      if (fits && far) return { intent: 'dodge' };
    }
    // (Casting – the Earth Elemental's Rooting Embrace – is not played yet: the next Behavior applies.)
  }
  return null;
}

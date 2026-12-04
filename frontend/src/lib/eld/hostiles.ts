// WarBracket: Hostiles – models the table plays by their Behavior cards (rulebook p. 43–46).
// The cards as data (transcribed from "Skirmish Behavior Cards – Creatures", the conditions in our own words) and
// what a Hostile does by its card: where it moves, what Action it declares, how it reacts. The engine runs the turn.

import { areaOf, attackOptions, gap, isRanged, planAttack, weaponAt, NO_MODS } from './combat.ts';
import { baseRadius, checkPlacement, dist } from './geometry.ts';
import { sight } from './los.ts';
import { isSpell } from './spells.ts';
import { awareness, modelStats, profileOf } from './stats.ts';
import type { Command, Model, Pt, TableState } from './types.ts';

const r2 = (n: number): number => Math.round(n * 100) / 100;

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

/** A Hostile neither climbs nor jumps, but it walks over scenery no higher than this (inches). */
export const HOSTILE_STEP = 1;

/** May the base stand here on its way: no model or edge in the way, and no scenery higher than 1" under any part of it? */
function open(state: TableState, m: Model, p: Pt): boolean {
  // Low scenery is ground to it: the edge of the table, other models and what is higher are in its way.
  let high = HIGH.get(state);
  if (!high) HIGH.set(state, (high = { ...state, terrain: state.terrain.filter((t) => t.kind !== 'obstacle' || t.height > HOSTILE_STEP + 0.005) }));
  if (checkPlacement(high, m.size, p.x, p.y, m.id, false)) return false;
  return true;
}
const HIGH = new WeakMap<TableState, TableState>();

/** Straight from `from` towards a model for up to `inches`: it stops in Base Contact, or before what it cannot cross. */
function straight(state: TableState, h: Model, from: Pt, target: Model, inches: number): Pt {
  const len = dist(from, target);
  if (len < 1e-6) return { x: from.x, y: from.y };
  const stopAt = Math.max(0, len - baseRadius(h.size) - baseRadius(target.size) - 0.01);
  let at = { x: from.x, y: from.y };
  for (let d = 0.1; d <= Math.min(inches, stopAt) + 1e-9; d += 0.1) {
    const p = { x: from.x + ((target.x - from.x) * d) / len, y: from.y + ((target.y - from.y) * d) / len };
    if (!open(state, h, p)) break;
    at = p;
  }
  return { x: r2(at.x), y: r2(at.y) };
}

/** Can the base go from `from` straight to `to` with nothing in the way? */
function clear(state: TableState, m: Model, from: Pt, to: Pt): boolean {
  const len = dist(from, to);
  for (let d = 0.2; d < len; d += 0.2) {
    if (!open(state, m, { x: from.x + ((to.x - from.x) * d) / len, y: from.y + ((to.y - from.y) * d) / len })) return false;
  }
  return len < 1e-6 || open(state, m, to);
}

const CELL = 0.5;

/** The shortest way round scenery and models to a spot next to `target` (half-inch grid, corners cut where the way is clear). */
function route(state: TableState, h: Model, target: Model): Pt[] | null {
  const cols = Math.floor(state.width / CELL);
  const rows = Math.floor(state.height / CELL);
  const key = (i: number, j: number): number => j * (cols + 1) + i;
  const at = (i: number, j: number): Pt => ({ x: i * CELL, y: j * CELL });
  const free = new Map<number, boolean>();
  const ok = (i: number, j: number): boolean => {
    if (i < 0 || j < 0 || i > cols || j > rows) return false;
    const k = key(i, j);
    let v = free.get(k);
    if (v === undefined) free.set(k, (v = open(state, h, at(i, j))));
    return v;
  };
  const touch = baseRadius(h.size) + baseRadius(target.size) + CELL;
  const si = Math.round(h.x / CELL);
  const sj = Math.round(h.y / CELL);
  const cost = new Map<number, number>([[key(si, sj), 0]]);
  const prev = new Map<number, number>();
  const queue: { i: number; j: number; f: number }[] = [{ i: si, j: sj, f: 0 }];
  const done = new Set<number>();
  let goal: number | null = null;
  for (let guard = 0; guard < 12000 && queue.length > 0; guard++) {
    let best = 0;
    for (let q = 1; q < queue.length; q++) if (queue[q]!.f < queue[best]!.f) best = q;
    const cur = queue.splice(best, 1)[0]!;
    const ck = key(cur.i, cur.j);
    if (done.has(ck)) continue;
    done.add(ck);
    if (dist(at(cur.i, cur.j), target) <= touch) {
      goal = ck;
      break;
    }
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if ((di === 0 && dj === 0) || !ok(cur.i + di, cur.j + dj)) continue;
        // No squeezing between two blocked cells on a diagonal.
        if (di !== 0 && dj !== 0 && (!ok(cur.i + di, cur.j) || !ok(cur.i, cur.j + dj))) continue;
        const nk = key(cur.i + di, cur.j + dj);
        const g = cost.get(ck)! + (di !== 0 && dj !== 0 ? CELL * Math.SQRT2 : CELL);
        if (g >= (cost.get(nk) ?? Infinity)) continue;
        cost.set(nk, g);
        prev.set(nk, ck);
        queue.push({ i: cur.i + di, j: cur.j + dj, f: g + dist(at(cur.i + di, cur.j + dj), target) });
      }
    }
  }
  if (goal === null) return null;
  const cells: Pt[] = [];
  for (let k: number | undefined = goal; k !== undefined; k = prev.get(k)) cells.unshift(at(k % (cols + 1), Math.floor(k / (cols + 1))));
  // Cut the corners: from each point straight to the furthest one it can reach.
  const out: Pt[] = [];
  let from: Pt = { x: h.x, y: h.y };
  for (let n = 1; n < cells.length; ) {
    let far = n;
    for (let k = cells.length - 1; k > n; k--) {
      if (clear(state, h, from, cells[k]!)) {
        far = k;
        break;
      }
    }
    out.push(cells[far]!);
    from = cells[far]!;
    n = far + 1;
  }
  return out;
}

/**
 * The way towards an enemy for up to `inches`: straight when nothing stops it, otherwise round what does (the
 * points it walks to; the last one is where it stops – in Base Contact when it gets that far).
 */
export function approach(state: TableState, h: Model, target: Model, inches: number): Pt[] {
  const direct = straight(state, h, h, target, inches);
  const want = Math.min(inches, Math.max(0, gap(h, target) - 0.01));
  if (dist(h, direct) >= want - 0.15) return [direct];
  const way = route(state, h, target);
  if (!way || way.length === 0) return [direct];
  const out: Pt[] = [];
  let from: Pt = { x: h.x, y: h.y };
  let left = inches;
  for (let n = 0; n < way.length && left > 0.05; n++) {
    const to = way[n]!;
    const len = dist(from, to);
    if (n === way.length - 1) {
      // The last stretch ends in Base Contact.
      const end = straight(state, h, from, target, left);
      if (dist(from, end) > 0.05) out.push(end);
      break;
    }
    if (len <= left + 1e-9) {
      out.push(to);
      from = to;
      left -= len;
      continue;
    }
    out.push({ x: r2(from.x + ((to.x - from.x) * left) / len), y: r2(from.y + ((to.y - from.y) * left) / len) });
    left = 0;
  }
  return out.length ? out : [direct];
}

const far = (h: Model, path: Pt[]): boolean => path.reduce((n, p, i) => n + dist(i === 0 ? h : path[i - 1]!, p), 0) > 0.05;

export type HostileMove = { path: Pt[]; toward: Model; run: boolean } | { turn: number; then?: { path: Pt[]; toward: Model } } | null;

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
      const path = approach(state, h, target, run ? spd * 2 : spd);
      return far(h, path) ? { path, toward: target, run } : null;
    }
    if (rule.then.do === 'rotate-then-walk') {
      // It turns about; with an enemy in sight then, it Walks towards it.
      const turned: Model = { ...h, facing: (h.facing + 180) % 360 };
      const visible = foes.filter((m) => sight(state, turned, m).los);
      const next = prefer(h, visible, card.active.priority);
      const path = next ? approach(state, turned, next, spd) : [];
      return { turn: turned.facing, ...(next && far(h, path) ? { then: { path, toward: next } } : {}) };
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

export type HostileReaction = { intent: 'attack'; weapon: number } | { intent: 'dodge' } | { intent: 'cast'; spell: string; targets: Model[] } | null;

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
      const away = rule.when.far === undefined || gap(h, active) > rule.when.far + 0.011 || !seen(state, h, active);
      if (fits && away) return { intent: 'dodge' };
    } else if (rule.then.do === 'cast' && rule.when.if === 'crowded') {
      // Not Engaged, more than one enemy within its Awareness – and none of them Immobilized already.
      const near = hostileFoes(state, h).filter((m) => gap(h, m) <= awareness(modelStats(h)) + 0.011);
      if (h.states.includes('Engaged') || near.length < 2) continue;
      if (rule.then.unlessImmobilized && near.some((m) => m.states.includes('Immobilized'))) continue;
      return { intent: 'cast', spell: rule.then.spell, targets: near };
    }
  }
  return null;
}

/** Water Elemental: the target of an Attack, it flows 2" towards the closest enemy (after the Attack is declared). */
export function hostileStepAside(state: TableState, h: Model, card: HostileCard, cmd: Command): { to: Pt; toward: Model } | null {
  if (!card.special.includes('step-2-when-targeted') || down(h) || h.states.includes('Immobilized')) return null;
  if (cmd.type !== 'ACTION' || cmd.action !== 'attack' || cmd.target !== h.id) return null;
  const closest = prefer(h, hostileFoes(state, h), 'closest');
  const to = closest ? straight(state, h, h, closest, 2) : null;
  return closest && to && dist(h, to) > 0.05 ? { to, toward: closest } : null;
}

/**
 * After its Dodge a Hostile moves half its Speed (rounded up) the way its card says: towards the attacker, or the
 * closest enemy. `attacker`: the activated model it reacted to (null: the Dodge was its own Action). A guard of
 * Supply Run attacked from further than 16" off its pile stays where it is.
 */
export function hostileDodgeMove(state: TableState, h: Model, card: HostileCard, attacker: Model | null): { path: Pt[]; toward: Model } | null {
  if (down(h) || h.states.includes('Immobilized')) return null;
  const pile = pileOf(state, h);
  if (pile && attacker && dist(attacker, pile) > 16 + 1e-6) return null;
  const rules = attacker ? card.reactive.react : card.active.action;
  const deed = rules.map((x) => x.then).find((x) => x.do === 'dodge');
  const toward = deed && deed.do === 'dodge' && deed.toward === 'attacker' && attacker && !down(attacker) ? attacker : prefer(h, hostileFoes(state, h), 'closest');
  if (!toward) return null;
  const path = approach(state, h, toward, Math.ceil(modelStats(h).spd / 2));
  return far(h, path) ? { path, toward } : null;
}

/** What the activated Hostile is about to do, for the players who decide how to react. */
export function hostileIntent(state: TableState): { action: 'attack' | 'dodge' | 'nothing'; weapon?: string; target?: string } | null {
  const a = state.activation;
  const h = a ? state.models.find((m) => m.id === a.id) : undefined;
  const card = h && h.side === 2 ? cardOf(h) : undefined;
  if (!a || !h || !card || a.action !== null) return null;
  const act = hostileAction(state, h, card, a.moved > modelStats(h).spd + 0.005);
  if (act.action !== 'attack') return { action: act.action };
  return { action: 'attack', weapon: weaponAt(h, act.weapon)?.name ?? 'weapon', target: state.models.find((m) => m.id === act.target)?.name ?? '?' };
}

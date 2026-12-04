import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deploySpot } from '../../frontend/src/lib/eld/content.ts';
import { apply, emptyState, RuleError } from '../../frontend/src/lib/eld/engine.ts';
import { onShelf } from '../../frontend/src/lib/eld/geometry.ts';
import type { Command, GameEvent, Side, TableState } from '../../frontend/src/lib/eld/types.ts';
import { partyFrom, questFor, terrainFrom } from '../mapping.ts';
import { checkMap, command, create, forget, join, NeedLog, type Hands } from '../service.ts';

const HELIAN = {
  faction: 'HELIAN_LEAGUE',
  units: [{ name: 'Expeditionary Hierophant', leader: true }, { name: 'Citadel Guard', items: ['Additional Protection'] }, { name: 'Flameshaper' }, { name: 'Helrin Expatriate' }],
};

/** What the backend does: keeps the log and the hands, sends them when asked. */
class Backend {
  log: GameEvent[] = [];
  hands: Hands = [null, null];
  id: string;
  constructor(id: string) {
    this.id = id;
  }
  get seq(): number {
    return this.log.length;
  }
  state(): TableState {
    const s = emptyState(this.id);
    for (const ev of this.log) apply(s, ev);
    return s;
  }
  send(cmd: Command, side: Side, withLog = false): GameEvent[] {
    const res = command({ tableId: this.id, seq: this.seq, cmd, side, by: side === 0 ? 'Ann' : 'Bob', hands: this.hands, ...(withLog ? { log: this.log } : {}) });
    this.log.push(...res.events);
    this.hands = res.hands;
    return res.events;
  }
}

function start(id: string, extra: Partial<Parameters<typeof create>[0]> = {}): Backend {
  const b = new Backend(id);
  const made = create({ tableId: id, name: 'Test map', width: 36, height: 36, deployDepth: 8, by: 'Ann', party: HELIAN, ...extra });
  b.log.push(...made.events);
  const sat = join({ tableId: id, seq: b.seq, by: 'Bob', party: { faction: 'Helian League', units: HELIAN.units } });
  b.log.push(...sat.events);
  return b;
}

test('a WarBracket list becomes a party: names, Leader, Upgrades, Mount', () => {
  const party = partyFrom(HELIAN);
  assert.equal(typeof party, 'object');
  if (typeof party === 'string') return;
  assert.deepEqual(party.models, ['hel-hierophant', 'hel-citadel-guard', 'hel-flameshaper', 'hel-helrin-expatriate']);
  assert.equal(party.leader, 0);
  assert.deepEqual(party.upgrades?.[1], ['neu-additional-protection']);
  const rider = partyFrom({ faction: 'ADVENTURERS_GUILD', units: [{ name: 'The Slayer Dragoon', leader: true }, { name: 'Lupus Rex' }] });
  assert.equal(typeof rider, 'object');
  if (typeof rider !== 'string') assert.deepEqual(rider.mounts, [true]);
  assert.match(String(partyFrom({ faction: 'HELIAN_LEAGUE', units: [{ name: 'Nobody Known' }] })), /no card/);
  assert.match(String(partyFrom({ faction: 'HELIAN_LEAGUE', units: [{ name: 'Lupus Rex' }] })), /Rider|no models/);
});

test('map shapes become terrain; only quests the engine runs are passed on', () => {
  const sq = [{ x: 1, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 3 }, { x: 1, y: 3 }];
  const t = terrainFrom([
    { kind: 'OBSTACLE', points: sq, height: 2, envs: [] },
    { kind: 'AREA', points: sq, height: 0, envs: ['FOREST', 'DIFFICULT'] },
    { kind: 'AREA', points: sq, height: 0, envs: ['AQUATIC_SHALLOW'] },
    { kind: 'AREA', points: sq, height: 0, envs: ['DARK'] },
    { kind: 'OBSTACLE', points: sq.slice(0, 2), height: 2 },
  ]);
  assert.deepEqual(t.map((x) => `${x.kind}:${x.env}`), ['obstacle:ruin', 'area:forest', 'area:water']);
  assert.equal(questFor('TREASURE_HUNT'), 'treasure-hunt');
  assert.equal(questFor('MAGIC_STONES'), 'magic-stones');
  assert.equal(questFor('SOMETHING_ELSE'), null);
});

/** After the roll-off: the winner takes the turn order and goes first, the other keeps its side; both deploy, the game starts. */
function prepare(b: Backend): void {
  const winner = b.state().prep!.winner;
  const loser: Side = winner === 0 ? 1 : 0;
  b.send({ type: 'PREP_TAKE', take: 'order' }, winner);
  b.send({ type: 'PREP_FIRST', first: winner }, winner);
  b.send({ type: 'PREP_SIDE', far: false, mode: 'party' }, loser);
  for (const side of [winner, loser]) {
    for (const m of b.state().models.filter((x) => x.side === side && onShelf(b.state(), x) !== null)) {
      const spot = deploySpot(b.state(), side, m.size)!;
      b.send({ type: 'MOVE_MODEL', id: m.id, x: spot.x, y: spot.y }, side);
    }
    b.send({ type: 'DEPLOY_DONE' }, side);
  }
  b.send({ type: 'START_GAME' }, winner);
}

test('create, join and a first exchange with the dice window', () => {
  const b = start('svc-1');
  let s = b.state();
  assert.deepEqual(s.players, ['Ann', 'Bob']);
  assert.equal(s.models.filter((m) => m.side === 0).length, 4);
  assert.equal(s.models.filter((m) => m.side === 1).length, 4);
  assert.equal(s.models.find((m) => m.side === 0 && m.leader)?.profileId, 'hel-hierophant');
  // Not your party.
  assert.throws(() => b.send({ type: 'MOVE_MODEL', id: s.models.find((m) => m.side === 1)!.id, x: 10, y: 4 }, 0), RuleError);
  // Schemes: the cards stay in the hands, the events only count them.
  const drawn = b.send({ type: 'DRAW_SCHEMES' }, 0);
  assert.equal(drawn[0]!.type, 'SCHEMES_DRAWN');
  assert.ok(b.hands[0]!.options.length >= 2);
  assert.ok(!JSON.stringify(drawn).includes(b.hands[0]!.options[0]!));
  b.send({ type: 'KEEP_SCHEME', code: b.hands[0]!.options[0]! }, 0);
  assert.equal(b.hands[0]!.kept, b.hands[0]!.options[0]);
  b.send({ type: 'READY' }, 0);
  b.send({ type: 'READY' }, 1);
  // Both ready: each player rolls their die of the Initiative Check.
  assert.equal(b.state().phase, 'setup');
  b.send({ type: 'ROLL_INITIATIVE' }, 0);
  b.send({ type: 'ROLL_INITIATIVE' }, 1);
  // The roll-off is done: its winner chooses, then the parties are deployed and the game is started.
  assert.deepEqual([b.state().phase, b.state().prep?.stage], ['setup', 'choice']);
  prepare(b);
  s = b.state();
  assert.equal(s.phase, 'playing');
  assert.equal(s.round, 1);
  // Everybody stands in a Deployment Zone.
  assert.ok(s.models.every((m) => m.y > 0 && m.y < 36));
  const active = s.active;
  const mover = s.models.find((m) => m.side === active)!;
  b.send({ type: 'ACTIVATE', id: mover.id }, active);
  assert.throws(() => b.send({ type: 'ACTIVATE', id: mover.id }, active === 0 ? 1 : 0), RuleError);
  b.send({ type: 'ACTION', hold: true, action: 'nothing' }, active);
  b.send({ type: 'END_ACTIVATION' }, active);
  assert.equal(b.state().activation, null);
});

test('a forgotten table asks for the log, and the reply is the same as from memory', () => {
  const b = start('svc-2');
  forget('svc-2');
  assert.throws(() => b.send({ type: 'READY' }, 0), NeedLog);
  const evs = b.send({ type: 'READY' }, 0, true);
  assert.ok(evs.some((e) => e.type === 'PLAYER_READY'));
  // A stale sequence number (the backend rolled back) also asks for the log.
  assert.throws(() => command({ tableId: 'svc-2', seq: b.seq - 1, cmd: { type: 'READY' }, side: 1, by: 'Bob' }), NeedLog);
});

test('a refused command leaves the remembered state untouched', () => {
  const b = start('svc-3');
  const before = b.seq;
  assert.throws(() => b.send({ type: 'END_TURN' }, 0), RuleError);
  assert.equal(b.send({ type: 'READY' }, 0)[0]!.seq, before + 1);
});

test('corner deployment, tokens and conceding', () => {
  const b = start('svc-4', { deploy: 'corner', deployDepth: 9, quest: 'QUARTER_WAR' });
  let s = b.state();
  assert.equal(s.deploy, 'corner');
  const mine = s.models.find((m) => m.side === 0)!;
  // Nobody deploys before the roll-off and the choice of sides.
  assert.throws(() => b.send({ type: 'MOVE_MODEL', id: mine.id, x: 3, y: 32 }, 0), RuleError);
  b.send({ type: 'ADD_MARKER', name: 'Stone', x: 18, y: 18 }, 0);
  s = b.state();
  const token = s.markers.find((k) => k.kind === 'token')!;
  assert.equal(token.name, 'Stone');
  b.send({ type: 'MOVE_MARKER', id: token.id, x: 20, y: 18 }, 1);
  // The table runs Quarter War itself now, so Ready takes a kept Scheme.
  for (const side of [0, 1] as Side[]) {
    b.send({ type: 'DRAW_SCHEMES' }, side);
    b.send({ type: 'KEEP_SCHEME', code: b.hands[side]!.options[0]! }, side);
  }
  b.send({ type: 'READY' }, 0);
  b.send({ type: 'READY' }, 1);
  // Both ready: each player rolls their die of the Initiative Check.
  assert.equal(b.state().phase, 'setup');
  b.send({ type: 'ROLL_INITIATIVE' }, 0);
  b.send({ type: 'ROLL_INITIATIVE' }, 1);
  prepare(b);
  s = b.state();
  assert.equal(s.phase, 'playing');
  // The models stand inside their corners.
  for (const m of s.models) assert.ok(Math.hypot(m.x - (m.side === 0 ? 36 : 0), m.y - (m.side === 0 ? 36 : 0)) <= 9.01, `${m.name} at ${m.x},${m.y}`);
  b.send({ type: 'REMOVE_MARKER', id: token.id }, 0);
  const end = b.send({ type: 'CONCEDE' }, 1);
  assert.equal(end.find((e) => e.type === 'GAME_FINISHED')?.winner, 0);
  assert.equal(b.state().phase, 'finished');
});

test('a 3D table plays on a map of the game: its terrain with models, ground picture and relief', () => {
  const b = start('t-3d', { gameMap: 'garden', terrain: [{ kind: 'OBSTACLE', points: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 2 }], height: 2 }] });
  const s = b.state();
  assert.equal(s.ground, 'garden.jpg');
  assert.equal(s.map, 'Elven garden');
  assert.equal(s.width, 36);
  assert.ok(s.terrain.some((t) => t.model?.file === 'stone-forest-bridge.glb'));
  assert.ok(s.terrain.some((t) => t.env === 'water'));
  assert.ok(!s.terrain.some((t) => t.id === 'w1'), 'shapes of a 2D map are not used');
  assert.equal(s.models.filter((m) => m.side === 0).length, 4);
  assert.throws(() => create({ tableId: 't-3d-x', width: 36, height: 36, deployDepth: 8, by: 'Ann', party: HELIAN, gameMap: 'atlantis' }), (e: unknown) => e instanceof RuleError && e.code === 'BAD_MAP');
  forget('t-3d');
});

test('models of one name on both sides carry their side in the name', () => {
  const b = start('t-names');
  const s = b.state();
  // Both parties are Helian with the same four models.
  assert.deepEqual(s.models.filter((m) => m.side === 0).map((m) => m.name), ['Expeditionary Hierophant (Blue)', 'Citadel Guard (Blue)', 'Flameshaper (Blue)', 'Helrin Expatriate (Blue)']);
  assert.ok(s.models.filter((m) => m.side === 1).every((m) => m.name.endsWith(' (Red)')));
  assert.equal(new Set(s.models.map((m) => m.name)).size, s.models.length);
  forget('t-names');
});

test('Shrouded models are a secret: the other player gets a token until the model is revealed', () => {
  const THENION = { faction: 'COALITION_OF_THENION', units: [{ name: 'Bladebrethren Elite', leader: true }, { name: 'Hired Blade' }, { name: 'Hired Blade' }] };
  const made = create({ tableId: 't-veil', name: 'Test map', width: 36, height: 36, deployDepth: 8, by: 'Ann', party: THENION });
  const sat = join({ tableId: 't-veil', seq: made.events.length, by: 'Bob', party: HELIAN });
  const events = [...made.events, ...sat.events];
  const views = [...made.views, ...sat.views];
  assert.equal(views.length, events.length);
  const seenBy = (who: 'a' | 'b' | 'o', evs = events, vs = views): TableState => {
    const s = emptyState('t-veil');
    evs.forEach((ev, i) => {
      const shown = (vs[i]?.[who] ?? ev) as GameEvent & { unmask?: TableState['models'] };
      apply(s, shown);
      for (const m of shown.unmask ?? []) s.models[s.models.findIndex((x) => x.id === m.id)] = structuredClone(m);
    });
    return s;
  };
  const blades = (s: TableState) => s.models.filter((m) => m.side === 0 && m.states.includes('Shrouded'));
  // The owner sees the models; the opponent and an onlooker see two tokens and nothing that names them.
  assert.deepEqual(blades(seenBy('a')).map((m) => m.profileId), ['the-hired-blade', 'the-hired-blade']);
  for (const who of ['b', 'o'] as const) {
    const s = seenBy(who);
    assert.deepEqual(blades(s).map((m) => [m.name, m.profileId]), [['Shrouded', null], ['Shrouded', null]], who);
    assert.ok(!JSON.stringify(events.map((ev, i) => views[i]?.[who] ?? ev)).includes('Hired Blade'), `${who} is not sent the name`);
    assert.equal(s.models.length, seenBy('a').models.length);
  }
  // The same positions for everybody: the token stands where the model stands.
  assert.deepEqual(blades(seenBy('b')).map((m) => [m.id, m.x, m.y]), blades(seenBy('a')).map((m) => [m.id, m.x, m.y]));
  // Revealed (here: the state is taken off by hand): the event carries the model, the token becomes it.
  const id = blades(seenBy('a'))[0]!.id;
  const res = command({ tableId: 't-veil', seq: events.length, cmd: { type: 'SET_STATE', id, state: 'Shrouded', on: false }, side: 0, by: 'Ann', hands: [null, null] });
  const all = [...events, ...res.events];
  const allViews = [...views, ...res.views];
  const b = seenBy('b', all, allViews);
  assert.deepEqual(b.models.find((m) => m.id === id), seenBy('a', all, allViews).models.find((m) => m.id === id));
  assert.equal(b.models.find((m) => m.id === id)!.profileId, 'the-hired-blade');
  assert.equal(blades(b).length, 1, 'the other one is still a token');
  // After a restart of the service (the log is replayed) the secret is still kept.
  forget('t-veil');
  const again = command({ tableId: 't-veil', seq: all.length, log: all, cmd: { type: 'MOVE_MODEL', id: blades(seenBy('a', all, allViews))[0]!.id, x: 30, y: 30, free: true }, side: 0, by: 'Ann', hands: [null, null] });
  assert.ok(again.events.length > 0 && !JSON.stringify(again.events.map((ev, i) => again.views[i]?.b ?? ev)).includes('Hired Blade'));
  forget('t-veil');
});

test("a map from the admin's creator: checked, stored as returned, played like a map of the game", () => {
  const made = checkMap({ name: 'Bridge  <b>test', base: 'garden', items: [{ kit: 'stone-forest-bridge', x: 27, y: 9.9, size: 7, turn: 360 }, { kit: 'rock', x: 5, y: 5, size: 4, turn: 0 }] });
  assert.deepEqual(made, { id: 'custom', name: 'Bridge   b test', base: 'garden', items: [{ kit: 'stone-forest-bridge', x: 27, y: 9.9, size: 7, turn: 0 }, { kit: 'rock', x: 5, y: 5, size: 4, turn: 0 }] });
  const bad = (m: unknown, re: RegExp) => assert.throws(() => checkMap(m), (e: unknown) => e instanceof RuleError && e.code === 'BAD_MAP' && re.test(e.message));
  bad({ name: 'x', base: 'moon', items: [] }, /ground/);
  bad({ name: 'x', base: 'garden', items: [{ kit: 'castle', x: 1, y: 1, size: 5, turn: 0 }] }, /Unknown terrain/);
  bad({ name: '', base: 'garden', items: [] }, /name/);
  bad({ name: 'x', base: 'meadow', items: Array.from({ length: 13 }, (_, i) => ({ kit: 'altar', x: 2 + i * 2, y: 10, size: 6, turn: 0 })) }, /at most 12/);
  const b = start('t-custom', { customMap: made, gameMap: 'atlantis' });
  const s = b.state();
  assert.equal(s.map, 'Bridge   b test');
  assert.equal(s.ground, 'garden.jpg');
  assert.ok(s.terrain.some((t) => t.model?.file === 'stone-forest-bridge.glb') && s.terrain.some((t) => t.name === 'Rocks'));
  forget('t-custom');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { bag, COST, covers, hexstead, NUMBER_ORDER, points, rates, RES, total, trailLength, TARGET, type Bag, type DevKind, type HexsteadView, type State } from '../lib/games/hexstead.ts';
import { EDGES, neighbors, SHORE, spiral, SPOTS, TILES } from '../lib/games/hex-map.ts';

function seeded(seed: number) {
  let x = seed;
  return (max: number) => ((x = (x * 1103515245 + 12345) % 2147483648), Math.floor((x / 2147483648) * max));
}
const rng = seeded(1);
/** Dice that land on the given faces, then fall back to chance. */
const dice = (...faces: number[]) => (max: number) => (faces.length ? faces.shift()! - 1 : rng(max));
const look = (s: State, p: string | null) => hexstead.view(s, p) as HexsteadView;
const act = (s: State, p: string, action: any, r = rng) => hexstead.act(s, p, action, r);
const start = (names = ['a', 'b', 'c'], seed = 5) => hexstead.setup(names, seeded(seed), null);
/** A chain of joined edges, and the spots along it. */
function path(length: number, from = 0) {
  const edges: number[] = [], spots = [from];
  while (edges.length < length) {
    const e = SPOTS[spots.at(-1)!].edges.find((x) => !spots.includes(EDGES[x].a) || !spots.includes(EDGES[x].b))!;
    edges.push(e);
    spots.push(EDGES[e].a === spots.at(-1) ? EDGES[e].b : EDGES[e].a);
  }
  return { edges, spots };
}
function mid(over: Partial<State> = {}): State {
  const s = start(['a', 'b', 'c']);
  return { ...s, order: ['a', 'b', 'c'], seat: { a: 0, b: 1, c: 2 }, placing: [], turnNo: 5, phase: 'main', rolled: true, ...over };
}
const own = (s: State, hands: Record<string, Bag>) => {
  for (const p of s.order) s.hands[p] = hands[p] ?? bag();
  for (const k of RES) s.bank[k] = 19 - s.order.reduce((n, p) => n + s.hands[p][k], 0);
  return s;
};

test('the board has 19 tiles, 54 corners, 72 edges and 30 shore edges', () => {
  assert.deepEqual([TILES.length, SPOTS.length, EDGES.length, SHORE.length], [19, 54, 72, 30]);
  SHORE.forEach((e, i) => {
    const n = EDGES[SHORE[(i + 1) % 30]];
    assert.ok([n.a, n.b].some((v) => v === EDGES[e].a || v === EDGES[e].b), 'shore edges follow each other');
  });
});
test('every island has the right tiles, numbers and ports, and 6s and 8s never touch', () => {
  for (let seed = 1; seed < 80; seed++) {
    const s = start(['a', 'b'], seed);
    assert.deepEqual([...RES, 'badlands'].map((k) => s.tiles.filter((t) => t.kind === k).length), [4, 3, 4, 4, 3, 1]);
    assert.deepEqual(s.tiles.flatMap((t) => t.num ?? []).sort((a, b) => a - b), [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]);
    const hot = s.tiles.flatMap((t, i) => (t.num === 6 || t.num === 8 ? [i] : []));
    assert.ok(hot.every((i) => neighbors(i).every((n) => !hot.includes(n))));
    assert.equal(s.tiles[s.bandit].kind, 'badlands');
    assert.equal(new Set(s.ports.flatMap((p) => [EDGES[p.edge].a, EDGES[p.edge].b])).size, 18, 'ports never share a corner');
  }
});
test('numbers follow one fixed order around the spiral, from any corner and any badlands', () => {
  for (let corner = 0; corner < 6; corner++) {
    const path = spiral(corner);
    assert.equal(new Set(path).size, 19);
    assert.equal(TILES[path[0]].corners.filter((c) => SPOTS[c].tiles.length === 1).length, 2, 'starts on a corner tile');
    path.slice(1).forEach((t, i) => assert.ok(neighbors(path[i]).includes(t), 'each step is to a touching tile'));
    for (const bare of path) {
      const nums = [...NUMBER_ORDER], at = new Map(path.filter((t) => t !== bare).map((t) => [t, nums.shift()!]));
      for (const [t, n] of at) if (n === 6 || n === 8) assert.ok(neighbors(t).every((x) => at.get(x) !== 6 && at.get(x) !== 8));
    }
  }
  const islands = Array.from({ length: 40 }, (_, i) => start(['a', 'b'], i * 97 + 1));
  assert.ok(new Set(islands.map((s) => s.tiles.map((t) => t.kind).join())).size > 35, 'tiles are shuffled');
  for (const s of islands) assert.ok([0, 1, 2, 3, 4, 5].some((c) => spiral(c).flatMap((t) => s.tiles[t].num ?? []).join() === NUMBER_ORDER.join()));
});
test('setup goes around and back, and the second settlement pays out', () => {
  let s = start();
  const [x, y, z] = s.order, seen: string[] = [];
  while (s.placing.length) {
    const p = hexstead.turn(s)!;
    seen.push(p);
    s = act(s, p, { type: 'town', at: look(s, p).spots.town[0] });
    assert.equal(look(s, p).spots.road.length, SPOTS[s.lastTown!].edges.length);
    if (seen.length <= 3) assert.equal(total(s.hands[p]), 0);
    else assert.equal(total(s.hands[p]), SPOTS[s.lastTown!].tiles.filter((t) => s.tiles[t].kind !== 'badlands').length);
    s = act(s, p, { type: 'road', at: look(s, p).spots.road[0] });
  }
  assert.deepEqual(seen, [x, y, z, z, y, x]);
  assert.deepEqual([hexstead.turn(s), s.phase], [x, 'roll']);
  assert.throws(() => act(s, x, { type: 'end' }), /Roll the dice/);
});
test('settlements keep their distance', () => {
  let s = start();
  const p = hexstead.turn(s)!;
  s = act(s, p, { type: 'town', at: 10 });
  s = act(s, p, { type: 'road', at: look(s, p).spots.road[0] });
  const next = look(s, hexstead.turn(s)!).spots.town;
  for (const v of [10, ...SPOTS[10].next]) assert.ok(!next.includes(v));
});
test('a roll pays settlements once, cities twice, and nothing under the bandit', () => {
  const s = mid({ phase: 'roll', rolled: false });
  const tile = s.tiles.findIndex((t) => t.num === 6), kind = s.tiles[tile].kind as 'wood';
  s.buildings = { [TILES[tile].corners[0]]: { owner: 'a', city: false }, [TILES[tile].corners[2]]: { owner: 'b', city: true } };
  const after = act(s, 'a', { type: 'roll' }, dice(3, 3));
  assert.ok(after.hands.a[kind] >= 1 && after.hands.b[kind] >= 2);
  const blocked = act({ ...s, bandit: tile }, 'a', { type: 'roll' }, dice(3, 3));
  assert.equal(after.hands.b[kind] - blocked.hands.b[kind], 2);
});
test('when the bank runs short, only a lone player is paid what is left', () => {
  const s = mid({ phase: 'roll', rolled: false });
  const tile = s.tiles.findIndex((t) => t.num === 2), kind = s.tiles[tile].kind as 'wood', at = TILES[tile].corners;
  s.bank[kind] = 1;
  s.buildings = { [at[0]]: { owner: 'a', city: true } };
  assert.equal(act(s, 'a', { type: 'roll' }, dice(1, 1)).hands.a[kind], 1);
  s.buildings[at[2]] = { owner: 'b', city: false };
  const both = act(s, 'a', { type: 'roll' }, dice(1, 1));
  assert.deepEqual([both.hands.a[kind], both.hands.b[kind], both.bank[kind]], [0, 0, 1]);
});
test('a seven makes big hands discard half, then moves the bandit and steals', () => {
  let s = own(mid({ phase: 'roll', rolled: false }), { a: bag(3), b: bag(5, 4), c: bag(8) });
  s = act(s, 'a', { type: 'roll' }, dice(3, 4));
  assert.deepEqual(s.discards, { b: 4, c: 4 });
  assert.throws(() => act(s, 'a', { type: 'bandit', tile: 0 }), /discard/);
  assert.throws(() => act(s, 'b', { type: 'discard', cards: { wood: 3 } }), /exactly 4/);
  assert.throws(() => act(s, 'b', { type: 'discard', cards: { rock: 4 } }), /don’t have/);
  s = act(act(s, 'b', { type: 'discard', cards: { wood: 4 } }), 'c', { type: 'discard', cards: { wood: 4 } });
  assert.equal(s.phase, 'bandit');
  const tile = s.bandit === 0 ? 1 : 0;
  s.buildings = { [TILES[tile].corners[0]]: { owner: 'b', city: false }, [TILES[tile].corners[2]]: { owner: 'c', city: false } };
  for (const bad of [s.bandit, -1, 19, 'x']) assert.throws(() => act(s, 'a', { type: 'bandit', tile: bad }), /different tile/);
  s = act(s, 'a', { type: 'bandit', tile });
  assert.deepEqual(look(s, 'a').victims, ['b', 'c']);
  s = act(s, 'a', { type: 'steal', from: 'c' });
  assert.deepEqual([total(s.hands.a), total(s.hands.c), s.phase], [4, 3, 'main']);
  assert.equal(look(s, 'a').log.at(-1)!.secret, 'wood');
  assert.ok(!('secret' in look(s, 'b').log.at(-1)!), 'others don’t learn what was stolen');
});
test('building costs cards, needs a road, and cities replace settlements', () => {
  const s = own(mid(), { a: bag(3, 3, 2, 4, 3) });
  const { edges, spots } = path(3, 20);
  s.buildings = { [spots[0]]: { owner: 'a', city: false } };
  s.roads = { [edges[0]]: 'a' };
  assert.ok(!look(s, 'a').spots.town.includes(spots[1]), 'too close');
  let t = act(s, 'a', { type: 'road', at: edges[1] });
  t = act(t, 'a', { type: 'town', at: spots[2] });
  t = act(t, 'a', { type: 'city', at: spots[0] });
  assert.equal(points(t, 'a'), 3);
  assert.deepEqual(t.hands.a, bag(1, 1, 1, 1, 0));
  assert.throws(() => act(t, 'a', { type: 'city', at: spots[2] }), /cards for a city/);
  assert.throws(() => act(s, 'a', { type: 'road', at: SHORE[0] === edges[1] ? SHORE[5] : 71 }), /can’t build/);
});
test('longest trail needs five, holds on ties, and breaks under a rival building', () => {
  const s = mid(), { edges, spots } = path(6, 20);
  edges.slice(0, 5).forEach((e) => (s.roads[e] = 'a'));
  assert.equal(trailLength(s, 'a'), 5);
  s.buildings[spots[2]] = { owner: 'b', city: false };
  assert.equal(trailLength(s, 'a'), 3);
  s.buildings[spots[2]] = { owner: 'a', city: false };
  own(s, { a: bag(1, 1) });
  const won = act(s, 'a', { type: 'road', at: edges[5] });
  assert.deepEqual([won.trail, points(won, 'a')], ['a', 3]);
  // A loop counts every road in it.
  const ring = mid();
  TILES[9].corners.forEach((c, i, all) => (ring.roads[EDGES.findIndex((e) => [e.a, e.b].includes(c) && [e.a, e.b].includes(all[(i + 1) % 6]))] = 'a'));
  assert.equal(trailLength(ring, 'a'), 6);
});
test('three rangers take the guard bonus, and a card can’t be played the turn it is bought', () => {
  const s = own(mid({ rangers: { a: 2, b: 0, c: 0 } }), { a: bag(0, 0, 1, 1, 1) });
  s.devDeck = ['ranger'];
  const bought = act(s, 'a', { type: 'dev' });
  assert.throws(() => act(bought, 'a', { type: 'play', kind: 'ranger' }), /this turn/);
  bought.turnNo += 1;
  const played = act(bought, 'a', { type: 'play', kind: 'ranger' });
  assert.deepEqual([played.guard, played.phase], ['a', 'bandit']);
});
test('a ranger can be played before rolling', () => {
  const s = mid({ phase: 'roll', rolled: false });
  s.devs.a = [{ kind: 'ranger', turn: 1 }, { kind: 'windfall', turn: 1 }];
  const t = act(act(s, 'a', { type: 'play', kind: 'ranger' }), 'a', { type: 'bandit', tile: s.bandit === 3 ? 4 : 3 });
  assert.equal(t.phase, 'roll');
  assert.throws(() => act(t, 'a', { type: 'play', kind: 'windfall', cards: { wood: 2 } }), /already played/);
});
test('windfall, corner the market and road crew', () => {
  const give = (kind: DevKind) => {
    const s = own(mid(), { b: bag(2), c: bag(3, 1) });
    s.devs.a = [{ kind, turn: 1 }];
    return s;
  };
  assert.deepEqual(act(give('windfall'), 'a', { type: 'play', kind: 'windfall', cards: { rock: 1, wheat: 1 } }).hands.a, bag(0, 0, 0, 1, 1));
  assert.throws(() => act(give('windfall'), 'a', { type: 'play', kind: 'windfall', cards: { rock: 3 } }), /Pick 2/);
  const m = act(give('corner'), 'a', { type: 'play', kind: 'corner', res: 'wood' });
  assert.deepEqual([m.hands.a.wood, m.hands.b.wood, m.hands.c], [5, 0, bag(0, 1)]);
  const r = give('crew'), { edges } = path(3, 20);
  r.roads = { [edges[0]]: 'a' };
  let t = act(r, 'a', { type: 'play', kind: 'crew' });
  assert.throws(() => act(t, 'a', { type: 'end' }), /free roads/);
  t = act(act(t, 'a', { type: 'road', at: edges[1] }), 'a', { type: 'road', at: edges[2] });
  assert.deepEqual([t.freeRoads, total(t.hands.a)], [0, 0]);
});
test('ports set the bank’s prices', () => {
  const s = own(mid(), { a: bag(9) });
  s.ports = [{ edge: SHORE[0], kind: 'any' }, { edge: SHORE[5], kind: 'wood' }];
  assert.equal(rates(s, 'a').wood, 4);
  s.buildings[EDGES[SHORE[0]].a] = { owner: 'a', city: false };
  assert.deepEqual(rates(s, 'a'), bag(3, 3, 3, 3, 3));
  s.buildings[EDGES[SHORE[5]].a] = { owner: 'a', city: false };
  assert.deepEqual(rates(s, 'a'), bag(2, 3, 3, 3, 3));
  const t = act(s, 'a', { type: 'bank', give: { wood: 4 }, want: { rock: 1, brick: 1 } });
  assert.deepEqual(t.hands.a, bag(5, 1, 0, 0, 1));
  for (const bad of [{ give: { wood: 3 }, want: { rock: 1 } }, { give: { wood: 2 }, want: { rock: 2 } }, { give: { wood: 2 }, want: { wood: 1 } }, { give: {}, want: {} }])
    assert.throws(() => act(s, 'a', { type: 'bank', ...bad }), /won’t take/);
});
test('stats count gains, losses, blocks and trades, and stay secret until the end', () => {
  let s = own(mid(), { a: bag(2), b: bag(0, 0, 0, 0, 1) });
  s = act(s, 'a', { type: 'offer', give: { wood: 2 }, want: { rock: 1 } });
  s = act(s, 'b', { type: 'reply', id: s.offer!.id, yes: true });
  s = act(s, 'a', { type: 'trade', id: s.offer!.id, with: 'b' });
  const { a, b } = s.stats!.players;
  assert.deepEqual([a.trades, b.trades, a.from.trades, b.from.trades, a.gained.rock, b.gained.wood], [1, 1, 1, 2, 1, 2]);
  assert.equal(look(s, 'a').stats, null);

  const tile = s.tiles.findIndex((t) => t.num === 8), blocked = { ...s, phase: 'roll' as const, rolled: false, bandit: tile, buildings: { [TILES[tile].corners[0]]: { owner: 'c', city: true } } };
  assert.equal(act(blocked, 'a', { type: 'roll' }, dice(4, 4)).stats!.players.c.blocked, 2);

  const { stats, ...old } = mid({ phase: 'roll', rolled: false });
  assert.equal(act(old, 'a', { type: 'roll' }, dice(4, 4)).stats, undefined, 'rounds from before stats still work');
});
test('offers need a yes, and the player whose turn it is picks the partner', () => {
  const s = own(mid(), { a: bag(2), b: bag(0, 1), c: bag(0, 1) });
  let t = act(s, 'a', { type: 'offer', give: { wood: 1 }, want: { brick: 1 } });
  const id = t.offer!.id;
  assert.throws(() => act(t, 'a', { type: 'trade', id, with: 'b' }), /haven’t accepted/);
  assert.throws(() => act(t, 'b', { type: 'reply', id: 99, yes: true }), /gone/);
  t = act(act(t, 'b', { type: 'reply', id, yes: false }), 'c', { type: 'reply', id, yes: true });
  t = act(t, 'a', { type: 'trade', id, with: 'c' });
  assert.deepEqual([t.hands.a, t.hands.c, t.offer], [bag(1, 1), bag(1, 0), null]);
  for (const give of [{ wood: -1 }, { wood: 1.5 }, { wood: 3 }, { wood: '1' }, {}])
    assert.throws(() => act(s, 'a', { type: 'offer', give, want: { brick: 1 } }));
});
test('hidden cards stay hidden, and landmarks count for the win', () => {
  const s = mid();
  s.devs.a = Array.from({ length: 5 }, () => ({ kind: 'landmark' as const, turn: 1 }));
  assert.deepEqual([look(s, 'a').players.a.points, look(s, 'b').players.a.points], [5, 0]);
  assert.deepEqual([look(s, 'b').devs, look(s, null).hand], [[], null]);
  for (const key of ['hands', 'devDeck']) assert.ok(!(key in look(s, 'b')));
  assert.ok(!JSON.stringify(look(s, 'b')).includes('landmark'));
});
test('leaving returns cards, frees land and keeps the game moving', () => {
  let s = start();
  const [x, y, z] = s.order;
  s = hexstead.leave(act(s, x, { type: 'town', at: 10 }), x, rng);
  assert.deepEqual([hexstead.turn(s), s.phase, Object.keys(s.buildings).length], [y, 'first-town', 0]);
  const m = own(mid({ phase: 'discard', discards: { b: 4 } }), { b: bag(8) });
  const n = hexstead.leave(m, 'b', rng);
  assert.deepEqual([n.phase, n.bank.wood], ['bandit', 19]);
  assert.deepEqual(hexstead.result(hexstead.leave(s, y, rng))?.winners, [z]);
});

/** A simple player that always builds the best thing it can. */
function choose(v: HexsteadView, me: string, tries: number, r: (n: number) => number): any {
  const hand = v.hand!, pips = (t: number) => (v.tiles[t].num ? 6 - Math.abs(7 - v.tiles[t].num!) : 0);
  const worth = (i: number) => SPOTS[i].tiles.reduce((n, t) => n + pips(t), 0) + new Set(SPOTS[i].tiles.map((t) => v.tiles[t].kind)).size;
  const best = (list: number[]) => list.toSorted((a, b) => worth(b) - worth(a))[0];
  if (v.discards[me]) {
    const cards = bag();
    for (let n = v.discards[me]; n; n--) cards[RES.toSorted((a, b) => hand[b] - cards[b] - hand[a] + cards[a])[0]]++;
    return { type: 'discard', cards };
  }
  if (v.phase === 'first-town') return { type: 'town', at: best(v.spots.town) };
  if (v.phase === 'first-road' || v.freeRoads) return { type: 'road', at: v.spots.road[r(v.spots.road.length)] };
  if (v.phase === 'bandit') return { type: 'bandit', tile: v.tiles.findIndex((_, i) => i !== v.bandit && pips(i) >= 3 && TILES[i].corners.some((c) => v.buildings[c] && v.buildings[c].owner !== me) && !TILES[i].corners.some((c) => v.buildings[c]?.owner === me)) + 1 || (v.bandit + 1) % 19 };
  if (v.phase === 'steal') return { type: 'steal', from: v.victims[0] };
  const dev = v.devs.find((d) => d.playable && (d.kind !== 'crew' || v.left!.road > 1));
  if (dev && tries < 3) return { type: 'play', kind: dev.kind, res: 'wheat', cards: { rock: 1, wheat: 1 } };
  if (v.phase === 'roll') return { type: 'roll' };
  if (v.spots.city.length) return { type: 'city', at: best(v.spots.city) };
  if (v.spots.town.length) return { type: 'town', at: best(v.spots.town) };
  const open = v.spots.road.length && tries < 4 && (hand.wood > 1 || !v.left!.town || Object.keys(v.roads).length < 30);
  if (open) return { type: 'road', at: v.spots.road[r(v.spots.road.length)] };
  if (v.canDev) return { type: 'dev' };
  const spare = RES.find((k) => hand[k] >= v.rates![k] + (k === 'rock' || k === 'wheat' ? 2 : 1));
  const need = RES.filter((k) => k !== spare && v.bank[k]).toSorted((a, b) => hand[a] - hand[b])[0];
  if (spare && need) return { type: 'bank', give: { [spare]: v.rates![spare] }, want: { [need]: 1 } };
  return { type: 'end' };
}

test('simulated games finish by the rules, with every card accounted for', (t) => {
  for (const count of [2, 3, 4]) {
    const names = ['a', 'b', 'c', 'd'].slice(0, count), wins = Array(count).fill(0), rounds: number[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const r = seeded(seed * 7919);
      let s = hexstead.setup(names, r, null), tries = 0, turnNo = 0;
      for (let moves = 0; !s.winner; moves++) {
        assert.ok(moves < 6000, 'the game never ends');
        if (s.turnNo !== turnNo) { turnNo = s.turnNo; tries = 0; }
        const p = Object.keys(s.discards)[0] ?? hexstead.turn(s)!;
        const action = choose(look(s, p), p, tries++, r);
        try { s = act(s, p, action, r); } catch (e) {
          // The bot may try a card that has no use right now.
          if (action.type !== 'play' && action.type !== 'bandit') throw e;
          if (action.type === 'bandit') s = act(s, p, { type: 'bandit', tile: (s.bandit + 1) % 19 }, r);
        }
        for (const k of RES) {
          assert.ok(s.bank[k] >= 0 && s.order.every((x) => s.hands[x][k] >= 0));
          assert.equal(s.bank[k] + s.order.reduce((n, x) => n + s.hands[x][k], 0), 19);
        }
      }
      assert.ok(points(s, s.winner!) >= TARGET);
      // The stats have to agree with what actually happened.
      const st = look(s, null).stats!, sum = (o: object) => Object.values(o).reduce((x, y) => x + y, 0);
      assert.equal(sum(st.rolls), s.turnNo - (s.rolled ? 0 : 1));
      assert.equal(sum(names.map((n) => st.players[n].turns)), s.turnNo);
      assert.deepEqual(st.history.at(-1), [s.turnNo, Object.fromEntries(s.order.map((n) => [n, points(s, n)]))]);
      for (const n of names) {
        assert.equal(sum(st.parts[n]), points(s, n));
        assert.equal(sum(st.players[n].from), total(st.players[n].gained));
      }
      assert.equal(sum(names.map((n) => st.players[n].from.steals)), sum(names.map((n) => st.players[n].lost.steals)));
      for (const i of Object.keys(s.buildings)) assert.ok(SPOTS[Number(i)].next.every((n) => !s.buildings[n]));
      wins[s.order.indexOf(s.winner!)]++;
      rounds.push(s.turnNo / count);
    }
    rounds.sort((a, b) => a - b);
    t.diagnostic(`${count} players: median ${rounds[30].toFixed(0)} rounds, range ${rounds[0].toFixed(0)} to ${rounds[59].toFixed(0)}, wins by seat ${wins.join('/')}`);
  }
  assert.ok(covers(COST.town, COST.road));
});

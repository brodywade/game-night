import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLORS, faceOf, rackValue, readSet, regroup, type Color, type RegroupView } from '../lib/games/regroup.ts';
import { regroupBot, solve } from '../lib/games/regroup-bot.ts';

function seeded(seed: number) {
  return (max: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % max;
  };
}
const J = 104, K = 105;
/** r5 is the first red 5 and r5' the second. */
const t = (text: string) => text.split(' ').map((s) => (s === 'J' ? J : s === 'K' ? K
  : COLORS.findIndex((c: Color) => c[0] === s[0]) * 13 + parseInt(s.slice(1)) - 1 + (s.endsWith("'") ? 52 : 0)));
/** A two-player game with player a to move. */
function setUp(rack: string, table: string[] = [], extra: Record<string, unknown> = {}) {
  const s = regroup.setup(['a', 'b'], seeded(1), null, { turnTime: 0 });
  return { ...s, turn: 0, racks: { a: t(rack), b: t("y1' y2' b13'") }, table: table.map(t), opened: ['a', 'b'], pool: t("g1' g2' g3' g4' g5'"), ...extra } as any;
}
const play = (s: any, ...sets: string[]) => regroup.act(s, 'a', { type: 'play', table: sets.map(t) }, seeded(1));

test('106 tiles: two of each number in four colors, and two jokers', () => {
  const s = regroup.setup(['a', 'b', 'c', 'd'], seeded(5), null) as any;
  const all = [...s.pool, ...Object.values(s.racks).flat() as number[]];
  assert.equal(new Set(all).size, 106);
  assert.ok(Object.values(s.racks).every((r: any) => r.length === 14));
  for (const color of COLORS) for (let n = 1; n <= 13; n++) assert.equal(all.filter((id) => faceOf(id)?.num === n && faceOf(id)!.color === color).length, 2);
  assert.equal(s.limit, 60, 'a minute a turn unless the host says otherwise');
});

test('sets', () => {
  const points = (text: string) => readSet(t(text))?.points ?? null;
  assert.equal(points('r7 b7 g7'), 21);
  assert.equal(points('r7 b7 g7 y7'), 28);
  assert.equal(points("r7 b7 r7'"), null, 'a color twice');
  assert.equal(points('r3 r4'), null);
  assert.equal(points('r5 r3 r4 r6'), 18, 'any order');
  assert.equal(points('r3 r4 b5'), null);
  assert.equal(points('r12 r13 r1'), null, 'no wrapping round');
  assert.equal(points('r1 r2 r3 r4 r5 r6 r7 r8 r9 r10 r11 r12 r13'), 91);
  assert.equal(points('r3 J r5'), 12);
  assert.equal(points('r3 r4 J'), 12);
  assert.equal(points('r12 r13 J'), 36, 'the joker goes underneath');
  assert.equal(points('r9 b9 J'), 27);
  assert.equal(points('r3 J K r6'), 18);
  assert.equal(points('r3 J r6'), null);
  assert.equal(points('r7 b7 g7 y7 J'), null);
  assert.equal(points('r13 J K'), 39);
  assert.deepEqual(readSet(t('r5 J r3'))!.tiles, t('r3 J r5'));
});

test('the first play needs 30 points from your own rack', () => {
  const fresh = { opened: ['b'] };
  assert.throws(() => play(setUp('r9 b9 g9 y1', [], fresh), 'r9 b9 g9'), /30 points or more. That’s 27/);
  const s = play(setUp('r10 b10 J y1', [], fresh), 'r10 b10 J') as any;
  assert.deepEqual(s.opened, ['b', 'a']);
  // Two sets may add up to 30, but nothing may be added to the table yet.
  play(setUp('r9 b9 g9 y1 y2 y3', ['r1 r2 r3'], fresh), 'r1 r2 r3', 'r9 b9 g9', 'y1 y2 y3');
  assert.throws(() => play(setUp('r10 b10 g10 r4', ['r1 r2 r3'], fresh), 'r1 r2 r3 r4', 'r10 b10 g10'), /Leave the table as it is/);
  assert.throws(() => play(setUp('r10 b10 g10 r4', ['r1 r2 r3 r4\''], fresh), 'r1 r2 r3', "r4' r10 b10"), /finished group/);
});

test('rearranging, from the examples in the classic rules', () => {
  play(setUp('b3 b5 b6 y9', ['b4 r4 g4 y4']), 'r4 g4 y4', 'b3 b4 b5 b6');
  play(setUp('b11 g8 y8 y9', ['b8 b9 b10']), 'b9 b10 b11', 'b8 g8 y8');
  play(setUp("r6' y9", ['r4 r5 r6 r7 r8']), 'r4 r5 r6', "r6' r7 r8");
  play(setUp('g10 b5 y9', ['y5 y6 y7', 'r5 r6 r7', 'g5 g6 g7 g8 g9']), 'b5 y5 r5 g5', 'y6 r6 g6', 'y7 r7 g7', 'g8 g9 g10');
  // Clearing a joker: replaced, split off, or freed by taking its set apart.
  play(setUp('g3 y9 y10 b1', ['r3 b3 J']), 'r3 b3 g3', 'y9 y10 J');
  play(setUp('r1 r7 y9 y10 b1', ['r2 r3 J r5 r6']), 'r1 r2 r3', 'r5 r6 r7', 'y9 y10 J');
  play(setUp('y9 y10 b1', ['g1 g2 J', 'b1\' y1 r1', 'b2 y2 r2']), "g1 b1' y1 r1", 'g2 b2 y2 r2', 'J y9 y10');
});

test('what isn’t allowed', () => {
  const s = setUp('g3 y9 y10', ['r3 b3 J']);
  assert.throws(() => play(s, 'r3 b3 g3'), /has to stay/, 'a freed joker can’t be kept');
  assert.throws(() => play(s, 'r3 b3 J'), /at least one tile/);
  assert.throws(() => play(s, 'r3 b3 J', 'y9 y10 y11'), /not on your rack/);
  assert.throws(() => play(s, 'r3 b3 J g3', 'y9'), /finished group/);
  assert.throws(() => play(s, 'r3 b3 J g3 g3'), /one place/);
  assert.throws(() => regroup.act(s, 'b', { type: 'draw' }, seeded(1)), /Wait/);
  for (const table of [null, [null], [['r3']], [[1.5]], 'x']) assert.throws(() => regroup.act(s, 'a', { type: 'play', table }, seeded(1)));
});

test('drawing ends the turn, and an empty pool ends the game once nobody plays', () => {
  let s = regroup.act(setUp('r1 r2 J', [], { pool: [30] }), 'a', { type: 'draw' }, seeded(1)) as any;
  assert.equal(s.racks.a.length, 4);
  assert.equal(regroup.turn(s), 'b');
  s = regroup.act(s, 'b', { type: 'draw' }, seeded(1));
  assert.equal(s.end, null, 'one pass isn’t the end');
  s = regroup.act(s, 'a', { type: 'draw' }, seeded(1));
  // b has 1 + 2 + 13 = 16. a has 1 + 2 + 30 for the joker + 5 for the tile drawn.
  assert.deepEqual(s.end.winners, ['b']);
  assert.deepEqual(s.end.points, { a: -22, b: 22 });
});

test('going out scores what everyone else is left with, and totals carry over', () => {
  const s = play(setUp('r4', ['r1 r2 r3']), 'r1 r2 r3 r4') as any;
  assert.deepEqual(regroup.result(s)!.winners, ['a']);
  assert.deepEqual(s.end.points, { a: 16, b: -16 });
  const again = regroup.setup(['a', 'b', 'c'], seeded(2), s) as any;
  assert.deepEqual(again.totals, { a: { score: 16, wins: 1 }, b: { score: -16, wins: 0 }, c: { score: 0, wins: 0 } });
});

test('running out of time costs one tile, or three partway through a move', () => {
  const late = setUp('r1 r2 r3 r4', [], { limit: 60, ends: Date.now() - 5 });
  assert.equal(regroup.timeLeft!(late)! <= 0, true);
  assert.equal((regroup.expire!(late) as any).racks.a.length, 5);
  const moving = regroup.act({ ...late, ends: Date.now() + 5000 }, 'a', { type: 'moving', on: true }, seeded(1)) as any;
  const s = play({ ...moving, ends: Date.now() - 5 }, 'r1 r2 r3') as any;
  assert.equal(s.racks.a.length, 7, 'too late to play');
  assert.deepEqual(s.table, []);
  assert.equal(regroup.turn(s), 'b');
  assert.ok(regroup.timeLeft!(s)! > 59_000);
});

test('nobody sees another rack or the pool until the end', () => {
  const v = regroup.view(setUp('r1 r2'), 'a') as any;
  assert.deepEqual(v.rack, t('r1 r2'));
  assert.equal(v.racks, null);
  assert.ok(!('pool' in v));
  assert.deepEqual((regroup.view(setUp('r1'), null) as any).rack, []);
});

test('you can see which tile you drew, until you play', () => {
  const look = (s: any, p: string) => (regroup.view(s, p) as RegroupView).drawn;
  let s = regroup.act(setUp('r1 r2 r3 r9'), 'a', { type: 'draw' }, seeded(1)) as any;
  assert.deepEqual(look(s, 'a'), t("g5'"));
  assert.deepEqual(look(s, 'b'), [], 'nobody else sees it');
  assert.ok(!JSON.stringify(regroup.view(s, 'b')).includes('"a":['));
  s = regroup.act(s, 'b', { type: 'draw' }, seeded(1));
  assert.deepEqual(look(s, 'a'), t("g5'"), 'still marked on your next turn');
  assert.deepEqual(look(play(s, 'r1 r2 r3'), 'a'), []);
  assert.equal(look(regroup.expire!({ ...s, moving: true }), 'a').length, 3, 'a penalty marks all three');
});

test('leaving returns the tiles, and the last one left wins', () => {
  const s = regroup.setup(['a', 'b', 'c'], seeded(3), null, {}) as any, mover = regroup.turn(s)!;
  const next = regroup.leave(s, mover, seeded(1)) as any;
  assert.equal(next.pool.length, 106 - 28);
  assert.notEqual(regroup.turn(next), mover);
  assert.deepEqual(regroup.result(regroup.leave(next, regroup.turn(next)!, seeded(1)))!.winners.length, 1);
});

test('the solver finds the most tiles, using every table tile', () => {
  const weights = { tile: () => 1, joker: () => 1 };
  const used = (table: string[], rack: string) => {
    const old = table.flatMap(t), sets = solve(old, t(rack), weights);
    if (!sets) return null;
    assert.ok(sets.every(readSet), JSON.stringify(sets));
    assert.ok(old.every((id) => sets.flat().includes(id)));
    return sets.flat().length - old.length;
  };
  assert.equal(used([], 'r1 b5 g9'), 0);
  assert.equal(used(['y5 y6 y7', 'r5 r6 r7', 'g5 g6 g7 g8 g9'], 'g10 b5'), 2);
  assert.equal(used(['r2 r3 J r5 r6'], 'r1 r7 y9 y10 b1'), 4);
  assert.equal(used([], "r7 b7 g7 r7' b7' y7'"), 6);
  assert.equal(used([], 'r13 J K'), 3);
  assert.equal(used(['r4 r5 r6 r7 r8'], "r6'"), 1);
});

test('bots play full games legally, quickly, and finish', () => {
  let slowest = 0, out = 0, turns = 0, opened = 0;
  const games = 24;
  for (let game = 0; game < games; game++) {
    const players = ['a', 'b', 'c', 'd'].slice(0, 2 + (game % 3)), rng = seeded(game + 40);
    let s = regroup.setup(players, rng, null, { turnTime: 0 }) as any;
    for (let n = 0; !regroup.result(s); n++) {
      assert.ok(n < 600, 'the game ends');
      const p = regroup.turn(s)!, v = regroup.view(s, p) as RegroupView, at = performance.now(), move = regroupBot.move(v, p, p, rng);
      slowest = Math.max(slowest, performance.now() - at);
      if (n % 5 === 0) {
        // Bots only rearrange one set at a time, so the solver gets the whole table here.
        const old = s.table.flat(), sets = solve(old, s.racks[p], { tile: () => 1, joker: () => 1 })!;
        assert.ok(sets.every(readSet) && old.every((id: number) => sets.flat().includes(id)));
        assert.ok(move.type === 'draw' || sets.flat().length >= move.table.flat().length, 'nobody can play more than the solver');
      }
      s = regroup.act(s, p, move, rng);
      assert.equal(new Set([...s.pool, ...s.table.flat(), ...Object.values(s.racks).flat() as number[]]).size, 106);
      turns++;
    }
    opened += s.opened.length / players.length;
    if (players.some((p) => !s.racks[p].length)) out++;
    assert.equal(Object.values(s.end.points as Record<string, number>).reduce((a, b) => a + b, 0), 0);
    assert.ok(s.end.winners.every((w: string) => players.every((p) => rackValue(s.racks[w]) <= rackValue(s.racks[p]))));
  }
  console.log(`${games} games, ${Math.round(turns / games)} turns each, ${out} won by going out, slowest move ${Math.round(slowest)} ms`);
  assert.ok(out > 0);
  assert.ok(opened > games * 0.8);
  assert.ok(slowest < 1500, `${slowest} ms`);
});

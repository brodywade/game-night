import assert from 'node:assert/strict';
import { test } from 'node:test';
import { climb, COLUMNS, HEIGHT, ledge, pairingsOf, positionOf, type LedgeView } from '../lib/games/ledge.ts';
import { chooseAction, ledgeBot } from '../lib/games/ledge-bot.ts';

function seeded(seed: number) {
  return (max: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % max;
  };
}
/** Dice that land exactly as listed. */
const loaded = (...dice: number[]) => () => dice.shift()! - 1;
const names = (n: number) => ['a', 'b', 'c', 'd'].slice(0, n);
type S = ReturnType<typeof ledge.setup>;
/** A game where `a` is to move. */
const start = (over: Partial<S> = {}, n = 2): S => ({ ...ledge.setup(names(n), () => 0, null), ...over });
const moves = (over: Partial<S>, dice: number[]) => pairingsOf(positionOf(start(over)), dice).flatMap((p) => p.moves);
const roll = (s: S, ...dice: number[]) => ledge.act(s, s.order[s.turn], { type: 'roll' }, loaded(...dice));
const pick = (s: S, ...cols: number[]) => ledge.act(s, s.order[s.turn], { type: 'pick', cols }, seeded(1));
const stop = (s: S) => ledge.act(s, s.order[s.turn], { type: 'stop' }, seeded(1));

test('columns run from 3 spaces at the edges to 13 in the middle', () => {
  assert.deepEqual(COLUMNS.map((c) => HEIGHT[c]), [3, 5, 7, 9, 11, 13, 11, 9, 7, 5, 3]);
});

test('dice pair up three ways, and repeats are shown once', () => {
  assert.deepEqual(moves({}, [1, 2, 4, 6]), [[3, 10], [5, 8], [6, 7]]);
  assert.deepEqual(moves({}, [3, 3, 3, 3]), [[6, 6]]);
  assert.deepEqual(moves({}, [1, 1, 6, 6]), [[2, 12], [7, 7]]);
});

test('you move for both pairs when you can, and choose one when only one climber is left', () => {
  const two = { climbers: { 2: 1, 12: 1 } };
  assert.deepEqual(moves(two, [1, 2, 4, 6]), [[3], [10], [5], [8], [6], [7]]);
  assert.deepEqual(moves(two, [1, 1, 4, 6]), [[2, 10], [5], [7]], 'a column already being climbed needs no new climber');
  assert.deepEqual(moves(two, [3, 3, 3, 3]), [[6, 6]], 'one climber can take both steps');
  assert.deepEqual(moves({ climbers: { 2: 1, 12: 1, 7: 4 } }, [1, 2, 4, 6]), [[7]]);
});

test('finished columns and columns at the top are closed', () => {
  assert.deepEqual(moves({ owners: { 6: 'b' } }, [3, 3, 3, 3]), []);
  assert.deepEqual(moves({ climbers: { 6: 11 } }, [3, 3, 3, 3]), []);
  assert.deepEqual(moves({ climbers: { 6: 10 } }, [3, 3, 3, 3]), [[6]], 'a double takes the last space once');
  assert.deepEqual(moves({ owners: { 3: 'b' } }, [1, 2, 4, 6]), [[10], [5, 8], [6, 7]]);
});

test('stopping saves the climb, and the next turn carries on from there', () => {
  let s = pick(roll(start(), 3, 4, 3, 5), 7, 8);
  assert.deepEqual(s.climbers, { 7: 1, 8: 1 });
  assert.deepEqual(s.camps.a, {}, 'nothing is saved yet');
  s = stop(pick(roll(s, 3, 4, 3, 4), 7, 7));
  assert.deepEqual(s.camps.a, { 7: 3, 8: 1 });
  assert.equal(ledge.turn(s), 'b');
  s = stop(pick(roll(s, 3, 4, 3, 4), 7, 7));
  assert.deepEqual([s.camps.a[7], s.camps.b[7]], [3, 2], 'players can share a column');
  s = pick(roll(s, 3, 4, 6, 6), 7, 12);
  assert.deepEqual(s.climbers, { 7: 4, 12: 1 });
});

test('a roll with no move is a bust: the climb is lost and the turn passes', () => {
  const s = roll(start({ climbers: { 2: 1, 3: 2, 12: 1 }, camps: { a: { 3: 1 }, b: {} } }), 4, 4, 4, 4);
  assert.deepEqual([s.camps.a, s.climbers, s.phase, ledge.turn(s)], [{ 3: 1 }, {}, 'roll', 'b']);
  assert.equal(s.last!.kind, 'bust');
  assert.deepEqual([s.last!.dice, s.last!.climbers], [[4, 4, 4, 4], { 2: 1, 3: 2, 12: 1 }]);
});

test('reaching the top closes a column and clears it', () => {
  const camps = { a: { 7: 2 }, b: { 12: 2, 7: 5 } };
  let s = stop(start({ climbers: { 12: 3, 7: 3 }, camps }));
  assert.deepEqual([s.owners, s.camps], [{ 12: 'a' }, { a: { 7: 3 }, b: { 7: 5 } }]);
  assert.equal(ledge.result(s), null);
  s = pick(roll(start({ climbers: { 12: 2 }, owners: { 2: 'a' }, camps }), 6, 6, 3, 4), 7, 12);
  assert.deepEqual([ledge.result(s), s.owners, ledge.turn(s)], [null, { 2: 'a' }, 'a'], 'a second column only counts once you stop');
});

test('the third column ends the game at once, without stopping', () => {
  const camps = { a: { 7: 2 }, b: { 12: 2, 7: 5 } };
  let s = pick(roll(start({ climbers: { 12: 2 }, owners: { 2: 'a' }, camps }), 6, 6, 3, 4), 7, 12);
  s = pick(roll({ ...s, climbers: { ...s.climbers, 3: 4 } }, 1, 2, 3, 4), 3, 7);
  assert.deepEqual([s.owners, s.camps], [{ 2: 'a', 3: 'a', 12: 'a' }, { a: { 7: 4 }, b: { 7: 5 } }], 'the whole climb is saved');
  assert.deepEqual(ledge.result(s), { winners: ['a'], reason: 'reached the top of 3 columns' });
  assert.equal(ledge.turn(s), null);
  for (const p of ['a', 'b']) for (const type of ['roll', 'stop']) assert.throws(() => ledge.act(s, p, { type }, seeded(1)), /over/);
});

test('moves out of order are refused', () => {
  const s = start(), act = (state: S, p: string, action: unknown) => () => ledge.act(state, p, action, seeded(1));
  assert.throws(act(s, 'b', { type: 'roll' }), /Wait for your turn/);
  assert.throws(act(s, 'z', { type: 'roll' }), /not in this game/);
  assert.throws(act(s, 'a', { type: 'stop' }), /at least once/);
  assert.throws(act(s, 'a', { type: 'pick', cols: [7] }), /Roll the dice/);
  const rolled = roll(s, 1, 2, 4, 6);
  assert.throws(act(rolled, 'a', { type: 'roll' }), /Choose a pairing/);
  assert.throws(act(rolled, 'a', { type: 'stop' }), /Choose a pairing/);
  for (const cols of [[3], [3, 5], [], undefined, 'x']) assert.throws(act(rolled, 'a', { type: 'pick', cols }), /don’t allow/);
  assert.throws(act(s, 'a', null), /Unknown move/);
});

test('leaving frees their columns and keeps the turn right', () => {
  const s = start({ turn: 1, climbers: { 7: 2 }, owners: { 2: 'a', 12: 'b' } }, 3);
  const other = ledge.leave(s, 'a', seeded(1));
  assert.deepEqual([ledge.turn(other), other.climbers, other.owners], ['b', { 7: 2 }, { 12: 'b' }]);
  const mover = ledge.leave(s, 'b', seeded(1));
  assert.deepEqual([ledge.turn(mover), mover.climbers, mover.owners], ['c', {}, { 2: 'a' }]);
  assert.equal(ledge.turn(ledge.leave({ ...s, turn: 2 }, 'c', seeded(1))), 'a');
  assert.deepEqual(ledge.result(ledge.leave(start(), 'a', seeded(1))), { winners: ['b'], reason: 'is the last one at the table' });
});

/** The well known "rule of 28" for when to stop, moving wherever it scores most. */
function ruleOf28(v: LedgeView) {
  const p = positionOf(v), weight = (c: number) => Math.abs(7 - c) + 1;
  const score = (climbers: Record<number, number>) => {
    const cols = Object.keys(climbers).map(Number);
    let sum = cols.reduce((n, c) => n + weight(c) * (climbers[c] - (p.camp[c] ?? 0) + 1), 0);
    if (cols.length === 3) {
      if (cols.every((c) => c % 2)) sum += 2;
      if (cols.every((c) => c % 2 === 0)) sum -= 2;
      if (cols.every((c) => c < 7) || cols.every((c) => c > 7)) sum += 4;
    }
    return sum;
  };
  if (v.phase === 'pick') return { type: 'pick', cols: v.pairings.flatMap((x) => x.moves).reduce((a, b) => (score(climb(p, b)) > score(climb(p, a)) ? b : a)) };
  return { type: Object.keys(v.climbers).length === 3 && score(v.climbers) >= 28 ? 'stop' : 'roll' };
}

function playOut(n: number, seed: number, brains: ((v: LedgeView) => any)[]) {
  const rng = seeded(seed);
  let s = ledge.setup(names(n), rng, null), steps = 0;
  while (!ledge.result(s)) {
    assert.ok(++steps < 5000, 'the game ends');
    const p = ledge.turn(s)!, v = ledge.view(s, p) as LedgeView;
    assert.ok(Object.keys(v.climbers).length <= 3);
    for (const camp of [...Object.values(v.camps), v.climbers]) for (const [c, at] of Object.entries(camp)) assert.ok(at >= 1 && at <= HEIGHT[Number(c)] && !(c in v.owners));
    assert.ok(ledgeBot.wait(v, p, p)! > 0);
    s = ledge.act(s, p, brains[names(n).indexOf(p)](v), rng);
  }
  return ledge.result(s)!.winners[0];
}

test('bots finish legal games with 2 to 4 players', () => {
  for (const n of [2, 3, 4]) for (let seed = 0; seed < 8; seed++) playOut(n, seed, names(n).map(() => chooseAction));
});

test('the bot holds its own against the rule of 28', (t) => {
  let won = 0;
  const games = 100;
  for (let seed = 0; seed < games; seed++) if (playOut(2, seed, [chooseAction, ruleOf28]) === 'a') won++;
  t.diagnostic(`won ${won} of ${games}`);
  assert.ok(won > games * 0.45, `won ${won} of ${games}`);
});

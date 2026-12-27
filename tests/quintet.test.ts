import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOXES, choicesFor, LOWER, pointsFor, quintet, totals, UPPER, type Box, type Card } from '../lib/games/quintet.ts';
import { chooseAction, quintetBot } from '../lib/games/quintet-bot.ts';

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
const names = (n: number) => ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, n);
type S = ReturnType<typeof quintet.setup>;
/** A game where `a` is to move, with some boxes filled in. */
const start = (boxes: Card = {}, n = 2): S => {
  const s = quintet.setup(names(n), () => 0, null);
  s.sheets.a.boxes = { ...boxes };
  return s;
};
const roll = (s: S, dice: number[], keep: number[] = []) => quintet.act(s, s.order[s.turn], { type: 'roll', keep }, loaded(...dice));
const score = (s: S, box: Box) => quintet.act(s, s.order[s.turn], { type: 'score', box }, seeded(1));
const filled = (boxes: readonly Box[], points = 0): Card => Object.fromEntries(boxes.map((b) => [b, points]));

test('every box scores by the classic rules', () => {
  const cases: [Box, number[], number][] = [
    ['ones', [1, 1, 3, 4, 1], 3], ['twos', [2, 2, 2, 2, 2], 10], ['threes', [1, 2, 4, 5, 6], 0], ['fours', [4, 1, 4, 2, 3], 8], ['fives', [5, 5, 5, 1, 1], 15], ['sixes', [6, 6, 6, 6, 1], 24],
    ['three', [3, 3, 3, 5, 6], 20], ['three', [3, 3, 5, 5, 6], 0], ['three', [2, 2, 2, 2, 2], 10], ['four', [4, 4, 4, 4, 6], 22], ['four', [4, 4, 4, 6, 6], 0], ['four', [6, 6, 6, 6, 6], 30],
    ['house', [2, 5, 2, 5, 2], 25], ['house', [2, 2, 5, 5, 6], 0], ['house', [2, 2, 2, 2, 5], 0], ['house', [3, 3, 3, 3, 3], 0],
    ['small', [4, 1, 3, 2, 6], 30], ['small', [2, 3, 4, 5, 5], 30], ['small', [6, 5, 4, 3, 3], 30], ['small', [1, 2, 3, 5, 6], 0], ['small', [1, 2, 3, 4, 5], 30],
    ['large', [5, 4, 3, 2, 1], 40], ['large', [2, 3, 4, 5, 6], 40], ['large', [1, 2, 3, 4, 6], 0],
    ['quintet', [4, 4, 4, 4, 4], 50], ['quintet', [4, 4, 4, 4, 5], 0], ['chance', [1, 3, 4, 6, 6], 20],
  ];
  for (const [box, dice, points] of cases) assert.equal(pointsFor(box, dice), points, `${box} ${dice}`);
});

test('you roll up to three times and may change which dice you keep', () => {
  let s = roll(start(), [1, 2, 3, 4, 6]);
  s = roll(s, [6, 6], [0, 1, 4]);
  assert.deepEqual([s.dice, s.kept], [[1, 2, 6, 6, 6], [true, true, false, false, true]]);
  s = roll(s, [6, 5], [2, 3, 4]);
  assert.deepEqual(s.dice, [6, 5, 6, 6, 6], 'dice kept earlier can be rolled later');
  assert.throws(() => roll(s, [1], [0, 1, 2, 3]), /out of rolls/);
  s = score(s, 'four');
  assert.deepEqual([s.sheets.a.boxes, s.dice, s.rolls, quintet.turn(s)], [{ four: 29 }, null, 0, 'b']);
});

test('illegal moves are refused', () => {
  const s = start({ chance: 20 });
  assert.throws(() => score(s, 'ones'), /Roll the dice first/);
  assert.throws(() => quintet.act(s, 'b', { type: 'roll' }, seeded(1)), /your turn/);
  assert.throws(() => quintet.act(s, 'z', { type: 'roll' }, seeded(1)), /not in this game/);
  const rolled = roll(s, [1, 2, 3, 4, 6]);
  assert.throws(() => score(rolled, 'chance'), /already filled/);
  for (const box of ['nope', '__proto__', undefined]) assert.throws(() => score(rolled, box as Box), /Pick a box/);
  assert.throws(() => roll(rolled, [1], [0, 1, 2, 3, 4]), /at least one die/);
  for (const keep of [[7], [-1], ['0'], 'abc', { 0: true }]) assert.throws(() => roll(rolled, [1, 1, 1, 1, 1], keep as number[]), /which dice/);
  assert.throws(() => quintet.act(rolled, 'a', { type: 'end' }, seeded(1)), /Unknown move/);
  assert.deepEqual(roll(s, [1, 2, 3, 4, 5], [0, 1]).kept, Array(5).fill(false), 'nothing can be kept before the first roll');
});

test('63 in the upper section earns 35', () => {
  const upper = (ones: number): Card => ({ ones, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 });
  assert.deepEqual(totals({ boxes: upper(3), extras: 0 }), { upper: 63, bonus: 35, extra: 0, total: 98 });
  assert.equal(totals({ boxes: upper(2), extras: 0 }).total, 62);
  assert.equal(totals({ boxes: { ...upper(3), quintet: 50 }, extras: 2 }).total, 348);
});

test('a first quintet can go in any box, at its ordinary value', () => {
  const choices = choicesFor({}, [4, 4, 4, 4, 4]);
  assert.equal(Object.keys(choices).length, 13);
  assert.deepEqual([choices.quintet, choices.house, choices.large, choices.fours], [50, 0, 0, 20]);
  assert.equal(score(roll(start(), [4, 4, 4, 4, 4]), 'quintet').sheets.a.extras, 0);
});

test('an extra quintet pays 100 and must take its upper box first', () => {
  const s = roll(start({ quintet: 50 }), [4, 4, 4, 4, 4]);
  assert.deepEqual(choicesFor(s.sheets.a.boxes, s.dice!), { fours: 20 });
  assert.throws(() => score(s, 'large'), /your Fours box/);
  const { a } = score(s, 'fours').sheets;
  assert.deepEqual([a.extras, totals(a).total], [1, 170]);
});

test('with its upper box filled, an extra quintet scores in full in the lower section', () => {
  const s = roll(start({ quintet: 50, fours: 8 }), [4, 4, 4, 4, 4]);
  assert.deepEqual(choicesFor(s.sheets.a.boxes, s.dice!), { three: 20, four: 20, house: 25, small: 30, large: 40, chance: 20 });
  assert.throws(() => score(s, 'ones'), /lower section/);
  assert.equal(totals(score(s, 'large').sheets.a).total, 198);
});

test('with the lower section full too, it takes a zero in the upper section', () => {
  const s = roll(start({ ...filled(LOWER, 20), quintet: 50, fours: 8 }), [4, 4, 4, 4, 4]);
  assert.deepEqual(choicesFor(s.sheets.a.boxes, s.dice!), { ones: 0, twos: 0, threes: 0, fives: 0, sixes: 0 });
  assert.equal(score(s, 'ones').sheets.a.extras, 1);
});

test('a zero in the Quintet box rules out the 100, but not the stand-in scores', () => {
  const s = roll(start({ quintet: 0, fours: 8 }), [4, 4, 4, 4, 4]);
  const { a } = score(s, 'small').sheets;
  assert.deepEqual([a.extras, a.boxes.small], [0, 30]);
});

test('the game ends when every card is full, and equal scores share the win', () => {
  const end = (b: number) => {
    const s = start(filled(BOXES.filter((x) => x !== 'chance')));
    s.sheets.b.boxes = { ...filled(BOXES), chance: b };
    return quintet.result(score(roll(s, [1, 2, 3, 4, 6]), 'chance'));
  };
  assert.deepEqual(end(10), { winners: ['a'], reason: 'finished with 16 points' });
  assert.deepEqual(end(20)!.winners, ['b']);
  assert.deepEqual(end(16)!.winners, ['a', 'b']);
});

test('the table carries on when someone leaves', () => {
  let s = roll(start({}, 3), [1, 2, 3, 4, 6]);
  assert.deepEqual(quintet.leave(s, 'b', seeded(1)).dice, s.dice, 'someone else leaving keeps the roll');
  s = quintet.leave(s, 'a', seeded(1));
  assert.deepEqual([quintet.turn(s), s.dice, Object.keys(s.sheets)], ['b', null, ['b', 'c']]);
  assert.deepEqual(quintet.result(quintet.leave(s, 'b', seeded(1))), { winners: ['c'], reason: 'is the last one at the table' });
  // The last player with a box to fill leaves in the final round.
  const last = start(filled(BOXES), 3);
  last.sheets.b.boxes = { ...filled(BOXES), chance: 9 };
  last.turn = 2;
  assert.deepEqual(quintet.result(quintet.leave(last, 'c', seeded(1)))!.winners, ['b']);
});

function playOut(n: number, seed: number) {
  const rng = seeded(seed);
  let s = quintet.setup(names(n), rng, null), turns = 0;
  while (!quintet.result(s)) {
    const p = quintet.turn(s)!;
    assert.ok(quintetBot.wait(s, p, p)! > 0);
    const move = chooseAction(s);
    if (move.type === 'score') turns++;
    s = quintet.act(s, p, move, rng);
  }
  assert.equal(turns, 13 * n);
  return s.order.map((p) => totals(s.sheets[p]).total);
}

test('bots finish legal games with 2 to 6 players', () => {
  for (const n of [2, 4, 6]) playOut(n, n);
});

test('the bot plays a decent game', (t) => {
  const scores = Array.from({ length: 60 }, (_, seed) => playOut(2, seed)).flat(), average = scores.reduce((a, b) => a + b) / scores.length;
  t.diagnostic(`averaged ${average.toFixed(1)}`);
  // Perfect play averages about 254, and most people land near 200.
  assert.ok(average > 215, `averaged ${average}`);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { wayback } from '../lib/games/wayback.ts';
import { waybackBot } from '../lib/games/wayback-bot.ts';
import { GOAL, spotText, yearText } from '../lib/games/wayback-dates.ts';
import { EVENTS } from '../lib/games/wayback-events.ts';

function seeded(seed: number) {
  return (max: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % max;
  };
}
const names = (n: number) => ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].slice(0, n);
type S = ReturnType<typeof wayback.setup>;
const ev = (year: number) => ({ text: `Event of ${year}`, year, about: false });
/** `a` draws first, and everyone starts with the year 1000. */
const start = (n: number): S => {
  const s = wayback.setup(names(n), () => 0, null);
  for (const p of s.order) s.lines[p] = [ev(1000)];
  return s;
};
/** Draws for the player to move, with the event swapped for one from `year`. */
const draw = (s: S, year: number): S => ({ ...wayback.act(s, s.turn, { type: 'draw' }, () => 0), event: ev(year) });
const place = (s: S, at: number) => wayback.act(s, s.turn, { type: 'place', at }, () => 0);
const cards = (s: S) => s.box.length + Object.values(s.lines).flat().length + (s.event ? 1 : 0);

test('the deck has 1,000 different events across all of history, in order, with no dates given away', () => {
  assert.equal(EVENTS.length, 1000);
  assert.equal(new Set(EVENTS.map((e) => e.text)).size, 1000);
  assert.equal(EVENTS[0].year, -10000);
  assert.equal(EVENTS.at(-1)!.year, 2026);
  EVENTS.forEach((e, i) => {
    assert.ok(Number.isInteger(e.year) && e.year !== 0 && e.text.length > 5 && e.text.length <= 85, e.text);
    assert.ok(!i || EVENTS[i - 1].year <= e.year, `${e.text} is out of order`);
    assert.doesNotMatch(e.text, /\b\d{4}\b|\bBC\b|\bAD\b|century/, e.text);
  });
});

test('years and spots read naturally', () => {
  assert.deepEqual([-2560, 79, 1066].map(yearText), ['2560 BC', 'AD 79', '1066']);
  assert.deepEqual([spotText(null, 5), spotText(1492, null), spotText(-44, 1066)], ['before AD 5', 'after 1492', 'between 44 BC and 1066']);
});

test('everyone starts with one event and a correct placement is kept', () => {
  const fresh = wayback.setup(names(8), seeded(1), null);
  assert.ok(Object.values(fresh.lines).every((l) => l.length === 1));
  let s = place(draw(start(3), 1500), 1);
  assert.deepEqual(s.lines.a.map((e) => e.year), [1000, 1500]);
  assert.equal(s.turn, 'b');
  assert.equal(s.last!.player, 'a');
  s = place(draw(s, 1000), 0);
  assert.equal(s.lines.b.length, 2, 'the same year fits on either side');
});

test('a miss passes round the table, and play resumes after the player who drew', () => {
  let s = place(draw(start(4), 1500), 0);
  assert.equal(s.turn, 'b');
  assert.deepEqual(s.tries, [{ player: 'a', after: null, before: 1000 }]);
  assert.throws(() => wayback.act(s, 'b', { type: 'draw' }, () => 0), /Place the event/);
  s = place(place(s, 0), 1);
  assert.equal(s.lines.c.length, 2, 'c steals it');
  assert.equal(s.lines.a.length, 1);
  assert.deepEqual([s.last!.player, s.last!.misses, s.turn], ['c', ['a', 'b'], 'b']);
});

test('an event everybody misses goes back in the box', () => {
  let s = wayback.act(start(3), 'a', { type: 'draw' }, () => 0);
  const before = cards(s), year = s.event!.year, wrong = year > 1000 ? 0 : 1;
  for (let i = 0; i < 3; i++) s = place(s, wrong);
  assert.equal(s.event, null);
  assert.deepEqual([s.last!.player, s.last!.misses.length, s.turn], [null, 3, 'b']);
  assert.equal(EVENTS[s.box[0]].year, year);
  assert.equal(cards(s), before);
});

test('with two players a miss goes straight back in the box', () => {
  const s = place(draw(start(2), 1500), 0);
  assert.equal(s.event, null);
  assert.deepEqual([s.last!.player, s.turn], [null, 'b']);
});

test('the tenth event wins, even on someone else’s turn', () => {
  let s = start(3);
  s.lines.b = Array.from({ length: GOAL - 1 }, (_, i) => ev(1000 + i));
  s = place(place(draw(s, 1500), 0), GOAL - 1);
  assert.deepEqual(wayback.result(s)?.winners, ['b']);
  assert.equal(wayback.turn(s), null);
  assert.throws(() => place(s, 0), /over/);
});

test('bad moves are refused', () => {
  const s = start(3), drawn = draw(s, 1500);
  assert.throws(() => place(s, 0), /Draw/);
  assert.throws(() => wayback.act(drawn, 'b', { type: 'place', at: 0 }, () => 0), /Wait/);
  for (const at of [-1, 2, 0.5, '0', null, undefined]) assert.throws(() => wayback.act(drawn, 'a', { type: 'place', at }, () => 0), /Pick a spot/);
  assert.throws(() => wayback.act(s, 'a', { type: 'end' }, () => 0), /Unknown/);
});

test('nobody is sent the date of the event in play, or the box', () => {
  const s = draw(start(3), 1500);
  for (const p of ['a', 'b', null]) {
    const v = wayback.view(s, p) as any;
    assert.deepEqual(v.event, { text: s.event!.text });
    assert.equal(v.box, undefined);
  }
  // The page may use the rules' types, but importing the rules themselves would send every date to the browser.
  const board = readFileSync(new URL('../components/wayback-board.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(board, /import (?!type)[^;]*games\/wayback(-events|-bot)?\.ts/);
});

test('players can leave at any point', () => {
  // The player placing leaves: the next one gets a try, then draws, since it was the leaver's turn.
  let s = wayback.leave(draw(start(4), 1500), 'a', () => 0);
  assert.equal(s.turn, 'b');
  s = place(s, 1);
  assert.deepEqual([s.last!.player, s.turn], ['b', 'b']);
  // The player who drew leaves while the last in line is trying.
  s = wayback.leave(place(draw(start(3), 1500), 0), 'a', () => 0);
  assert.equal(place(s, 1).turn, 'b');
  // Someone waiting leaves.
  s = wayback.leave(place(draw(start(4), 1500), 0), 'c', () => 0);
  assert.equal(place(s, 0).turn, 'd');
  // The last one in line leaves, so the event goes back.
  s = wayback.leave(place(place(draw(start(3), 1500), 0), 0), 'c', () => 0);
  assert.deepEqual([s.event, s.last!.player, s.turn], [null, null, 'b']);
  // Between draws.
  s = wayback.leave(start(3), 'a', () => 0);
  assert.equal(s.turn, 'b');
  assert.deepEqual(wayback.result(wayback.leave(s, 'b', () => 0))?.winners, ['c']);
});

test('a rematch carries on through the box', () => {
  const first = wayback.setup(names(2), seeded(3), null), again = wayback.setup(names(2), seeded(4), first);
  assert.deepEqual(again.box, first.box.slice(0, -2));
  assert.equal(wayback.setup(names(2), seeded(4), { ...first, box: [1, 2, 3] }).box.length, 998);
});

test('bots finish games of every size, make mistakes, and lose no cards', () => {
  let late = 0, lateHits = 0;
  for (let n = 2; n <= 8; n++) for (let g = 0; g < 12; g++) {
    const rng = seeded(n * 1000 + g);
    let s = wayback.setup(names(n), rng, null), moves = 0;
    while (!s.winners.length) {
      const v = wayback.view(s, s.turn) as any, me = s.turn, had = s.lines[me].length, placing = !!s.event;
      s = wayback.act(s, me, waybackBot.move(v, me, me, rng), rng);
      if (placing && had >= 6) { late++; if (s.lines[me].length > had) lateHits++; }
      assert.equal(cards(s), 1000);
      assert.ok(++moves < 2000);
    }
    for (const p of s.order) assert.deepEqual(s.lines[p].map((e) => e.year), s.lines[p].map((e) => e.year).toSorted((a, b) => a - b));
  }
  assert.ok(lateHits / late > 0.45 && lateHits / late < 0.75, 'a bot with a long timeline should be beatable but not hopeless');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDeck, lastCard, type Card, type LastCardView, type State } from '../lib/games/last-card.ts';

function seeded(seed: number) {
  let x = seed;
  return (max: number) => ((x = (x * 1103515245 + 12345) % 2147483648), Math.floor((x / 2147483648) * max));
}
const rng = seeded(1);
let nextId = 1000;
const c = (color: Card['color'], kind: string): Card => ({ id: nextId++, color, kind });
function table(hands: Record<string, Card[]>, over: Partial<State> = {}): State {
  return {
    order: Object.keys(hands), hands, deck: Array.from({ length: 20 }, () => c('green', '1')), discard: [c('red', '5')],
    color: 'red', dir: 1, turn: 0, drawn: null, exposed: null, winner: null, reason: '', log: [], ...over,
  };
}
const play = (s: State, p: string, card: Card, extra = {}) => lastCard.act(s, p, { type: 'play', cardId: card.id, ...extra }, rng);
const filler = () => [c('blue', '9'), c('blue', '8'), c('blue', '7')];

test('deck has the standard 108 cards', () => {
  const d = buildDeck();
  assert.equal(d.length, 108);
  assert.equal(new Set(d.map((x) => x.id)).size, 108);
});
test('matching by color, by number, and rejecting a mismatch', () => {
  const byColor = c('red', '2'), byKind = c('blue', '5'), bad = c('green', '3');
  const s = table({ a: [byColor, byKind, bad, ...filler()], b: filler() });
  assert.equal(lastCard.turn(play(s, 'a', byColor)), 'b');
  assert.equal(play(s, 'a', byKind).color, 'blue');
  assert.throws(() => play(s, 'a', bad), /does not match/);
  assert.throws(() => play(s, 'b', s.hands.b[0]), /your turn/);
});
test('skip, reverse and draw two with three players', () => {
  const skip = c('red', 'skip'), rev = c('red', 'reverse'), d2 = c('red', 'draw2');
  const s = table({ a: [skip, rev, d2, ...filler()], b: filler(), c: filler() });
  assert.equal(lastCard.turn(play(s, 'a', skip)), 'c');
  assert.equal(lastCard.turn(play(s, 'a', rev)), 'c');
  const after = play(s, 'a', d2);
  assert.equal(after.hands.b.length, 5);
  assert.equal(lastCard.turn(after), 'c');
});
test('reverse acts as a skip with two players', () => {
  const rev = c('red', 'reverse');
  assert.equal(lastCard.turn(play(table({ a: [rev, ...filler()], b: filler() }), 'a', rev)), 'a');
});
test('wild needs a color, wild +4 needs no matching color in hand', () => {
  const wild = c(null, 'wild'), w4 = c(null, 'wild4');
  const s = table({ a: [wild, w4, c('red', '1'), ...filler()], b: filler() });
  assert.throws(() => play(s, 'a', wild), /Pick a color/);
  assert.equal(play(s, 'a', wild, { color: 'green' }).color, 'green');
  assert.throws(() => play(s, 'a', w4, { color: 'green' }), /no matching color/);
  const ok = play(table({ a: [w4, ...filler()], b: filler() }), 'a', w4, { color: 'blue' });
  assert.equal(ok.hands.b.length, 7);
  assert.equal(lastCard.turn(ok), 'a');
});
test('a drawn card can be played or passed, an unplayable one ends the turn', () => {
  const good = c('red', '9');
  const s = table({ a: filler(), b: filler() }, { deck: [c('green', '1'), good] });
  const drew = lastCard.act(s, 'a', { type: 'draw' }, rng);
  assert.equal(lastCard.turn(drew), 'a');
  assert.throws(() => lastCard.act(drew, 'a', { type: 'draw' }, rng), /already drew/);
  assert.throws(() => play(drew, 'a', drew.hands.a[0]), /just drew/);
  assert.equal(lastCard.turn(play(drew, 'a', good)), 'b');
  assert.equal(lastCard.turn(lastCard.act(drew, 'a', { type: 'pass' }, rng)), 'b');
  const bad = lastCard.act(table({ a: filler(), b: filler() }), 'a', { type: 'draw' }, rng);
  assert.equal(lastCard.turn(bad), 'b');
});
test('calling, catching, and the catch window closing', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const r = c('red', '2');
  const s = table({ a: [r, c('blue', '9')], b: filler(), c: filler() });
  assert.equal(play(s, 'a', r, { call: true }).exposed, null);
  const quiet = play(s, 'a', r);
  assert.equal(quiet.exposed, 'a');
  assert.throws(() => lastCard.act(quiet, 'a', { type: 'catch' }, rng), /Too late/);
  assert.equal(lastCard.act(quiet, 'a', { type: 'call' }, rng).exposed, null);
  // Nobody can catch during the first two seconds, but the player can call throughout.
  const wait = () => (lastCard.view(quiet, 'c') as LastCardView).catchIn;
  assert.equal(wait(), 2000);
  assert.throws(() => lastCard.act(quiet, 'c', { type: 'catch' }, rng), /Too soon/);
  t.mock.timers.tick(1999);
  assert.throws(() => lastCard.act(quiet, 'c', { type: 'catch' }, rng), /Too soon/);
  t.mock.timers.tick(1);
  assert.equal(wait(), 0);
  assert.equal(lastCard.act(quiet, 'c', { type: 'catch' }, rng).hands.a.length, 3);
  const moved = lastCard.act(quiet, 'b', { type: 'draw' }, rng);
  assert.throws(() => lastCard.act(moved, 'c', { type: 'catch' }, rng), /Too late/);
});
test('the discard pile is reshuffled when the deck runs out, and an empty table does not hang', () => {
  const s = table({ a: filler(), b: filler() }, { deck: [], discard: [c('green', '1'), c('green', '2'), c('red', '5')] });
  const drew = lastCard.act(s, 'a', { type: 'draw' }, rng);
  assert.equal(drew.hands.a.length, 4);
  assert.equal(drew.discard.length, 1);
  const none = lastCard.act(table({ a: filler(), b: filler() }, { deck: [] }), 'a', { type: 'draw' }, rng);
  assert.equal(lastCard.turn(none), 'b');
});
test('leaving keeps the turn on the right player in both directions', () => {
  const hands = () => ({ a: filler(), b: filler(), c: filler(), d: filler() });
  const turnAfter = (turn: number, dir: 1 | -1, who: string) => lastCard.turn(lastCard.leave(table(hands(), { turn, dir }), who, rng));
  assert.equal(turnAfter(1, 1, 'b'), 'c');
  assert.equal(turnAfter(1, -1, 'b'), 'a');
  assert.equal(turnAfter(0, -1, 'a'), 'd');
  assert.equal(turnAfter(3, 1, 'd'), 'a');
  assert.equal(turnAfter(2, 1, 'a'), 'c');
  assert.equal(turnAfter(1, 1, 'd'), 'b');
  assert.deepEqual(lastCard.result(lastCard.leave(table({ a: filler(), b: filler() }), 'a', rng))?.winners, ['b']);
});
test('views never expose another hand or the deck', () => {
  const s = lastCard.setup(['a', 'b', 'c'], seeded(7), null);
  const json = JSON.stringify(lastCard.view(s, 'a'));
  for (const card of [...s.hands.b, ...s.hands.c, ...s.deck]) assert.ok(!json.includes(`"id":${card.id},`));
  assert.equal((lastCard.view(s, null) as any).hand.length, 0);
});
test('500 random full games finish and never lose a card', () => {
  for (let g = 0; g < 500; g++) {
    const r = seeded(g + 1);
    const players = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].slice(0, 2 + (g % 7));
    let s = lastCard.setup(players, r, null);
    let steps = 0;
    while (!lastCard.result(s)) {
      assert.ok(steps++ < 20000, 'game never ended');
      const p = lastCard.turn(s)!;
      const v = lastCard.view(s, p) as any;
      s = v.playable.length
        ? lastCard.act(s, p, { type: 'play', cardId: v.playable[r(v.playable.length)], color: 'red', call: r(2) === 0 }, r)
        : lastCard.act(s, p, { type: v.drawn === null ? 'draw' : 'pass' }, r);
      const ids = [...Object.values(s.hands).flat(), ...s.deck, ...s.discard].map((x) => x.id);
      assert.equal(new Set(ids).size, 108);
      assert.equal(ids.length, 108);
    }
  }
});

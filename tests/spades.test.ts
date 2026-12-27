import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDeck, type Card, type Suit } from '../lib/games/river.ts';
import { deck52, legal, scoreTeam, spades, teamOf, type SpadesView } from '../lib/games/spades.ts';

/** Repeatable random numbers. */
function seeded(seed: number) {
  return (max: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % max;
  };
}
const card = (suit: Suit, rank: number): Card => buildDeck().find((c) => c.suit === suit && c.rank === rank)!;
const players = ['a', 'b', 'c', 'd'];
const start = (seed = 1, goal = 500) => spades.setup(players, seeded(seed), null, { goal });
const look = (s: any, p: string | null) => spades.view(s, p) as SpadesView;
const bidAll = (s: any, bids: number[]) => {
  for (const bid of bids) s = spades.act(s, spades.turn(s)!, { type: 'bid', bid }, seeded(1));
  return s;
};

test('a normal deck without jokers, 13 cards each', () => {
  assert.equal(new Set(deck52().map((c) => c.suit + c.rank)).size, 52);
  assert.ok(deck52().every((c) => c.rank <= 14));
  const s = start();
  assert.equal(new Set(s.hands.flat().map((c) => c.id)).size, 52);
  assert.ok(s.hands.every((h) => h.length === 13));
});

test('following suit and breaking spades', () => {
  const spade = card('spades', 4), heart = card('hearts', 9), club = card('clubs', 3);
  assert.deepEqual(legal([spade, heart, club], 'hearts', false), [heart]);
  assert.deepEqual(legal([spade, club], 'hearts', false), [spade, club], 'out of the suit, anything goes');
  assert.deepEqual(legal([spade, heart], undefined, false), [heart], 'no leading spades yet');
  assert.deepEqual(legal([spade, heart], undefined, true), [spade, heart]);
  assert.deepEqual(legal([spade], undefined, false), [spade], 'only spades left');
});

test('scoring', () => {
  const score = (bids: [number, number], won: [number, number], bags = 0) => scoreTeam(bids, won, bags);
  assert.deepEqual(score([4, 3], [4, 3]), { points: 70, bags: 0, penalty: false });
  assert.deepEqual(score([4, 3], [2, 5]), { points: 70, bags: 0, penalty: false }, 'partners add up');
  assert.deepEqual(score([4, 3], [5, 4]), { points: 72, bags: 2, penalty: false });
  assert.deepEqual(score([4, 3], [3, 3]), { points: -70, bags: 0, penalty: false });
  assert.deepEqual(score([0, 4], [0, 4]), { points: 140, bags: 0, penalty: false });
  assert.deepEqual(score([0, 4], [1, 4]), { points: -59, bags: 1, penalty: false }, 'a failed nil: -100, +40, and a bag');
  assert.deepEqual(score([0, 4], [1, 3]), { points: -139, bags: 1, penalty: false }, 'it does not help the partner');
  assert.deepEqual(score([0, 0], [0, 2]), { points: 2, bags: 2, penalty: false });
  assert.deepEqual(score([4, 3], [5, 4], 8), { points: -28, bags: 0, penalty: true }, 'the tenth bag costs 100');
  assert.deepEqual(score([4, 3], [6, 4], 8), { points: -27, bags: 1, penalty: true }, 'the rest carry over');
});

test('bidding goes once around, then the same player leads', () => {
  let s = start();
  const first = spades.turn(s)!;
  assert.equal(first, players[(s.dealer + 1) % 4]);
  const other = players.find((p) => p !== first)!;
  assert.throws(() => spades.act(s, other, { type: 'bid', bid: 3 }, seeded(1)), /Wait for your turn/);
  for (const bid of [-1, 14, 1.5, '3', null]) assert.throws(() => spades.act(s, first, { type: 'bid', bid }, seeded(1)), /Bid nil/);
  assert.throws(() => spades.act(s, first, { type: 'play', cardId: s.hands[0][0].id }, seeded(1)), /bids before/);
  s = bidAll(s, [3, 0, 4, 2]);
  assert.equal(s.phase, 'play');
  assert.equal(spades.turn(s), first);
  assert.throws(() => spades.act(s, first, { type: 'bid', bid: 3 }, seeded(1)), /over/);
});

test('nobody sees other hands', () => {
  const s = start(), v = look(s, 'a');
  assert.ok(!('hands' in v));
  const text = JSON.stringify(v);
  for (const i of [1, 2, 3]) for (const c of s.hands[i]) assert.ok(!text.includes(JSON.stringify(c)));
  assert.deepEqual([look(s, null).cards, look(s, null).seat], [[], -1]);
});

test('full games of random play keep every rule', () => {
  for (let seed = 0; seed < 30; seed++) {
    const rng = seeded(seed), goal = [200, 300, 500][seed % 3];
    let s = start(seed, goal);
    while (!spades.result(s)) {
      const p = spades.turn(s)!, v = look(s, p), before = s.last?.n ?? 0;
      if (v.phase === 'bid') s = spades.act(s, p, { type: 'bid', bid: rng(5) }, rng);
      else {
        for (const c of v.cards) if (!v.playable.includes(c.id)) assert.throws(() => spades.act(s, p, { type: 'play', cardId: c.id }, rng), /follow suit|lead a spade/);
        s = spades.act(s, p, { type: 'play', cardId: v.playable[rng(v.playable.length)] }, rng);
        if (s.last && s.last.n > before && !s.last.endsHand) assert.equal(s.turn, s.last.winner, 'the winner leads');
      }
    }
    for (const [i, h] of s.history.entries()) {
      assert.equal(h.won.reduce((a, b) => a + b), 13);
      assert.equal(h.dealer, (s.history[0].dealer + i) % 4);
      if (i < s.history.length - 1) assert.ok(h.totals[0] === h.totals[1] || (Math.max(...h.totals) < goal && Math.min(...h.totals) > -200), 'the game was not over yet');
    }
    for (const t of [0, 1]) assert.equal(s.scores[t], s.history.reduce((a, h) => a + h.teams[t].points, 0));
    const { winners } = spades.result(s)!, team = s.scores[0] > s.scores[1] ? 0 : 1;
    assert.deepEqual(winners, players.filter((_, i) => teamOf(i) === team));
  }
});

test('a bot takes over the seat of someone who leaves', () => {
  let s = bidAll(start(), [3, 3, 3, 3]);
  const gone = spades.turn(s)!, seat = players.indexOf(gone), cards = s.hands[seat];
  s = spades.replace!(s, gone, 'bot');
  assert.equal(spades.turn(s), 'bot');
  assert.deepEqual(look(s, 'bot').cards, cards);
  assert.deepEqual(look(s, gone).cards, []);
  assert.throws(() => spades.act(s, gone, { type: 'play', cardId: cards[0].id }, seeded(1)), /not in this game/);
  assert.ok(spades.act(s, 'bot', { type: 'play', cardId: look(s, 'bot').playable[0] }, seeded(1)));
});

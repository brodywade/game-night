import assert from 'node:assert/strict';
import { test } from 'node:test';
import { topLimit } from '../lib/games/catalog.ts';
import { ALL_ZERO, barredBid, beats, buildDeck, cardsIn, HIGH_JOKER, legal, LOW_JOKER, points, river, roundCount, sortHand, winning, type Card, type Suit } from '../lib/games/river.ts';
import { chooseBid, chooseCard, riverBot } from '../lib/games/river-bot.ts';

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
const names = (n: number) => ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, n);
const start = (n: number, top: number, seed = 1) => river.setup(names(n), seeded(seed), null, { top });

test('54 different cards with one high and one low joker', () => {
  const deck = buildDeck();
  assert.equal(new Set(deck.map((c) => c.id)).size, 54);
  assert.equal(new Set(deck.map((c) => c.suit + c.rank)).size, 54);
  assert.deepEqual(deck.filter((c) => c.rank > 14).map((c) => c.rank), [LOW_JOKER, HIGH_JOKER]);
});

test('rounds climb to the top and come back down', () => {
  assert.deepEqual(Array.from({ length: roundCount(4) }, (_, i) => cardsIn(i, 4)), [1, 2, 3, 4, 3, 2, 1]);
  assert.deepEqual([2, 3, 4, 5, 6].map(topLimit), [27, 18, 13, 10, 9]);
  assert.equal(river.setup(names(5), seeded(1), null, { top: 27 }).top, 10, 'never more than the deck allows');
});

test('which card wins', () => {
  assert.ok(beats(card('spades', HIGH_JOKER), card('spades', LOW_JOKER)));
  assert.ok(beats(card('spades', LOW_JOKER), card('spades', 14)));
  assert.ok(beats(card('spades', 2), card('hearts', 14)));
  assert.ok(beats(card('hearts', 14), card('hearts', 13)), 'aces are high');
  assert.ok(!beats(card('clubs', 14), card('hearts', 2)), 'another suit never wins');
  const plays = [card('hearts', 10), card('clubs', 14), card('spades', 3), card('hearts', 14)].map((c, i) => ({ player: String(i), card: c }));
  assert.equal(winning(plays).player, '2');
});

test('jokers follow suit as spades', () => {
  const joker = card('spades', LOW_JOKER), heart = card('hearts', 4), club = card('clubs', 9);
  assert.deepEqual(legal([joker, heart, club], 'spades'), [joker], 'a joker must answer spades');
  assert.deepEqual(legal([joker, heart, club], 'hearts'), [heart], 'a joker cannot dodge hearts');
  assert.deepEqual(legal([joker, club], 'hearts'), [joker, club]);
  assert.deepEqual(legal([joker, heart], undefined), [joker, heart]);
});

test('suits in a hand alternate colors, whichever suits it holds', () => {
  const suits: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'], red = (s: Suit) => s === 'hearts' || s === 'diamonds';
  for (let mask = 1; mask < 16; mask++) {
    const held = suits.filter((_, i) => mask & (1 << i));
    const hand = sortHand(held.flatMap((s) => [card(s, 9), card(s, 3)]));
    assert.equal(hand.length, held.length * 2);
    const runs = hand.map((c) => c.suit).filter((s, i, all) => s !== all[i - 1]);
    assert.equal(runs.length, held.length, 'each suit stays together');
    for (let i = 0; i < hand.length; i += 2) assert.ok(hand[i].rank < hand[i + 1].rank);
    // Two suits of one color and nothing else can't alternate.
    if (held.some(red) && !held.every(red)) for (let i = 1; i < runs.length; i++) assert.notEqual(red(runs[i]), red(runs[i - 1]), runs.join(' '));
  }
  assert.equal(sortHand([card('spades', HIGH_JOKER), card('hearts', 5), card('spades', LOW_JOKER), card('clubs', 2)]).at(-1)!.rank, HIGH_JOKER);
});

test('scoring', () => {
  assert.deepEqual([points(0, 0), points(3, 3), points(5, 5), points(3, 2), points(0, 1)], [10, 19, 35, 0, 0]);
});

test('the dealer cannot make the bids add up, except with one card', () => {
  assert.equal(barredBid(5, 3, { a: 2, b: 2 }), 1);
  assert.equal(barredBid(5, 3, { a: 3, b: 2 }), 0);
  assert.equal(barredBid(5, 3, { a: 4, b: 2 }), null, 'already over');
  assert.equal(barredBid(5, 3, { a: 2 }), null, 'only the dealer is limited');
  assert.equal(barredBid(1, 3, { a: 0, b: 0 }), null);
});

test('bidding starts after the dealer and the first highest bid leads', () => {
  const dealers = new Set<string>();
  for (let seed = 0; seed < 40; seed++) dealers.add(river.view(start(4, 5, seed), null) && (river.view(start(4, 5, seed), null) as any).dealer);
  assert.equal(dealers.size, 4, 'anyone can be the first dealer');

  let s = start(4, 5);
  s.round = 2;
  s.dealer = 1;
  s.turn = 2;
  for (const p of s.order) s.hands[p] = s.hands[p].concat(s.hands[p]).slice(0, 3);
  assert.throws(() => river.act(s, 'b', { type: 'bid', bid: 0 }, seeded(1)), /Wait for your turn/);
  assert.throws(() => river.act(s, 'c', { type: 'bid', bid: 4 }, seeded(1)), /0 to 3/);
  assert.throws(() => river.act(s, 'c', { type: 'bid', bid: 1.5 }, seeded(1)), /0 to 3/);
  assert.throws(() => river.act(s, 'c', { type: 'play', cardId: 1 }, seeded(1)), /bids before/);
  for (const [p, bid] of [['c', 0], ['d', 1], ['a', 1]] as const) s = river.act(s, p, { type: 'bid', bid }, seeded(1));
  assert.throws(() => river.act(s, 'b', { type: 'bid', bid: 1 }, seeded(1)), /dealer/);
  s = river.act(s, 'b', { type: 'bid', bid: 0 }, seeded(1));
  assert.equal(river.turn(s), 'd', 'd bid 1 before a did');
});

test('when everyone bids 0, the same dealer deals the same round again', () => {
  for (const round of [0, 2]) {
    let s = river.leave(start(4, 5, 3), 'd', seeded(3));
    s.round = round;
    s = river.leave(s, 'c', seeded(4));
    const before = river.view(s, null) as any, first = river.turn(s)!, old = JSON.stringify(s.hands), rng = seeded(8);
    s = river.act(s, first, { type: 'bid', bid: 0 }, rng);
    assert.equal(s.redealt, 'c', 'not until everyone has bid');
    s = river.act(s, river.turn(s)!, { type: 'bid', bid: 0 }, rng);
    const v = river.view(s, null) as any;
    assert.deepEqual([v.phase, v.round, v.cards, v.dealer, v.bids, v.redealt], ['bid', round, before.cards, before.dealer, {}, ALL_ZERO]);
    assert.equal(river.turn(s), first, 'the same player bids first');
    assert.notEqual(JSON.stringify(s.hands), old);
    assert.equal(s.history.length, 0, 'nobody scores');
    s = river.act(s, first, { type: 'bid', bid: 1 }, rng);
    s = river.act(s, river.turn(s)!, { type: 'bid', bid: 0 }, rng);
    assert.equal(s.phase, 'play', 'one trick bid is enough');
  }
});

test('full games keep every rule, for every table size', () => {
  for (let n = 2; n <= 6; n++) {
    const rng = seeded(n), top = topLimit(n);
    let s = start(n, top, n), dealer = (river.view(s, null) as any).dealer, round = 0;
    while (!river.result(s)) {
      const p = river.turn(s)!, v = river.view(s, p) as any;
      if (v.round !== round) {
        assert.equal(v.dealer, s.order[(s.order.indexOf(dealer) + 1) % n], 'the deal moves on');
        [round, dealer] = [v.round, v.dealer];
      }
      if (v.phase === 'bid') {
        const bids = Array.from({ length: v.cards + 1 }, (_, i) => i).filter((b) => b !== v.barred);
        s = river.act(s, p, { type: 'bid', bid: bids[rng(bids.length)] }, rng);
      } else {
        const before = s.last?.n ?? 0;
        for (const c of v.hand) if (!v.playable.includes(c.id)) assert.throws(() => river.act(s, p, { type: 'play', cardId: c.id }, rng), /follow suit/);
        s = river.act(s, p, { type: 'play', cardId: v.playable[rng(v.playable.length)] }, rng);
        if (s.last && s.last.n > before && !s.last.endsRound) assert.equal(river.turn(s), s.last.winner, 'the winner leads');
      }
    }
    assert.equal(s.history.length, roundCount(top));
    for (const h of s.history) {
      assert.ok(Object.values(h.results).some((r) => r.bid), 'someone bid a trick');
      assert.equal(Object.values(h.results).reduce((a, r) => a + r.won, 0), h.cards);
      if (h.cards > 1) assert.notEqual(Object.values(h.results).reduce((a, r) => a + r.bid, 0), h.cards);
    }
    for (const p of s.order) assert.equal(s.scores[p], s.history.reduce((a, h) => a + h.results[p].points, 0));
    const best = Math.max(...Object.values(s.scores));
    assert.deepEqual(river.result(s)!.winners, s.order.filter((p) => s.scores[p] === best));
  }
});

test('nobody sees other hands', () => {
  const s = start(3, 5), text = JSON.stringify(river.view(s, 'a'));
  assert.ok(!('hands' in JSON.parse(text)));
  for (const p of ['b', 'c']) for (const c of s.hands[p]) assert.ok(!text.includes(JSON.stringify(c)));
  assert.deepEqual((river.view(s, null) as any).hand, []);
});

test('when someone leaves, the round is dealt again and scores stay', () => {
  for (const gone of names(4)) {
    const s = start(4, 5);
    s.round = 3;
    s.scores = { a: 10, b: 20, c: 30, d: 40 };
    const dealer = s.order[s.dealer], next = s.order[(s.dealer + 1) % 4];
    const t = river.leave(s, gone, seeded(9)), v = river.view(t, null) as any;
    assert.equal(v.dealer, gone === dealer ? next : dealer);
    assert.equal(t.order.length, 3);
    assert.ok(t.order.every((p) => t.hands[p].length === 4));
    assert.equal(v.phase, 'bid');
    assert.equal(t.scores.a, 10);
  }
  const alone = river.leave(start(2, 5), 'a', seeded(1));
  assert.deepEqual(river.result(alone), { winners: ['b'], reason: 'is the last one at the table' });
});

test('bots only make legal moves, quickly, and beat simple players', () => {
  let slowest = 0, bot = 0, simple = 0, hit = 0, rounds = 0;
  for (let game = 0; game < 12; game++) {
    const n = 2 + (game % 5), rng = seeded(game + 50);
    let s = start(n, Math.min(topLimit(n), 10), game);
    while (!river.result(s)) {
      const p = river.turn(s)!, v = river.view(s, p) as any;
      if (p === 'a') {
        assert.ok(riverBot.wait(v, p, p)! > 0);
        const at = performance.now(), move = riverBot.move(v, p, p, rng);
        slowest = Math.max(slowest, performance.now() - at);
        s = river.act(s, p, move, rng);
      } else if (v.phase === 'bid') {
        // Counts high cards, then plays any legal card.
        const guess = v.hand.filter((c: Card) => c.rank > 13 || (c.suit === 'spades' && c.rank > 9)).length;
        s = river.act(s, p, { type: 'bid', bid: guess === v.barred ? (guess ? guess - 1 : 1) : guess }, rng);
      } else s = river.act(s, p, { type: 'play', cardId: v.playable[rng(v.playable.length)] }, rng);
    }
    bot += s.scores.a;
    simple += names(n).slice(1).reduce((a, p) => a + s.scores[p], 0) / (n - 1);
    rounds += s.history.length;
    hit += s.history.filter((h) => h.results.a.points).length;
  }
  console.log(`bot ${bot} points, simple players ${Math.round(simple)}; bids made ${Math.round((hit / rounds) * 100)}%; slowest move ${Math.round(slowest)} ms`);
  assert.ok(bot > simple * 1.4);
  // The longest hands there are.
  const v = river.view({ ...start(2, 27), round: 26, hands: { a: buildDeck().slice(0, 27), b: buildDeck().slice(27) } }, 'a') as any;
  const at = performance.now();
  chooseBid(v, 'a', seeded(1));
  chooseCard({ ...v, phase: 'play', bids: { a: 14, b: 12 }, playable: v.hand.map((c: Card) => c.id) }, 'a', seeded(1));
  assert.ok(performance.now() - at < 1500);
});

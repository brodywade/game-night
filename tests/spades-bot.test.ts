import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spades, teamOf, type SpadesView } from '../lib/games/spades.ts';
import { spadesBot } from '../lib/games/spades-bot.ts';

/** Repeatable random numbers. */
function seeded(seed: number) {
  return (max: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % max;
  };
}
const start = (seed: number, goal: number) => spades.setup(['a', 'b', 'c', 'd'], seeded(seed), null, { goal });
const look = (s: any, p: string) => spades.view(s, p) as SpadesView;

test('bots only make legal moves, quickly, and beat simple players', () => {
  let slowest = 0, wins = 0, made = 0, hands = 0, nils = 0, nilsMade = 0, bags = 0;
  const games = 14;
  for (let game = 0; game < games; game++) {
    const rng = seeded(game + 90), team = game % 2;
    let s = start(game, 300);
    while (!spades.result(s)) {
      const p = spades.turn(s)!, v = look(s, p);
      if (teamOf(v.seat) === team) {
        assert.ok(spadesBot.wait(v, p, p)! > 0);
        const at = performance.now(), move = spadesBot.move(v, p, p, rng);
        slowest = Math.max(slowest, performance.now() - at);
        s = spades.act(s, p, move, rng);
      } else if (v.phase === 'bid') {
        // Counts high cards, then plays high to win and low when it can't.
        const guess = v.cards.filter((c) => c.rank > 12 || (c.suit === 'spades' && c.rank > 9)).length;
        s = spades.act(s, p, { type: 'bid', bid: Math.max(1, guess) }, rng);
      } else {
        const options = v.cards.filter((c) => v.playable.includes(c.id)).sort((a, b) => a.rank - b.rank);
        s = spades.act(s, p, { type: 'play', cardId: (v.trick.length === 1 || !v.trick.length ? options.at(-1)! : options[0]).id }, rng);
      }
    }
    wins += s.scores[team] > s.scores[1 - team] ? 1 : 0;
    for (const h of s.history) {
      const mine = [team, team + 2], contract = mine.reduce((a, i) => a + h.bids[i], 0), took = mine.filter((i) => h.bids[i]).reduce((a, i) => a + h.won[i], 0);
      hands += 1;
      made += took >= contract ? 1 : 0;
      bags += Math.max(0, took - contract);
      for (const i of mine) if (!h.bids[i]) [nils, nilsMade] = [nils + 1, nilsMade + (h.won[i] ? 0 : 1)];
    }
  }
  console.log(`bots won ${wins} of ${games}; bids made ${Math.round((made / hands) * 100)}%, ${(bags / hands).toFixed(1)} bags a hand; nils ${nilsMade} of ${nils}; slowest move ${Math.round(slowest)} ms`);
  assert.ok(wins >= games * 0.75);
  assert.ok(slowest < 1500);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { chessBot as bot } from '../lib/games/chess-bot.ts';
import { rate, review } from '../lib/games/chess-rating.ts';
import { chess, type ChessView } from '../lib/games/chess.ts';

function judge(moves: string[]) {
  const run = review(moves);
  for (let last = 0; ;) {
    const step = run.next();
    if (step.done) return step.value;
    assert.ok(step.value > last && step.value < 1, 'progress moves forward');
    last = step.value;
  }
}

test('mistakes are charged to the player who made them', () => {
  // White gives the queen away on move 3.
  const judged = judge(['e4', 'e5', 'Qh5', 'Nc6', 'Qxh7', 'Rxh7']);
  assert.equal(judged.length, 6);
  assert.ok(judged[4].loss > 0.3);
  assert.ok(judged.filter((m) => m.ply !== 4).every((m) => m.loss < 0.15), JSON.stringify(judged));
});
test('missing nothing in a checkmate, and allowing one is the worst mistake', () => {
  const judged = judge(['f3', 'e5', 'g4', 'Qh4#']);
  assert.ok(judged[2].loss > 0.4);
  assert.ok(judged[3].loss < 0.01);
});
test('short and empty games get no rating', () => {
  assert.deepEqual(judge([]), []);
  assert.equal(rate(judge(['e4', 'e5', 'Nf3']), 'white'), null);
});
test('stronger bots are rated higher', async () => {
  let seed = 11;
  const rng = (max: number) => (seed = (seed * 48271) % 2147483647) % max, found: number[] = [];
  for (const level of [100, 1000, 2000]) {
    const ratings: number[] = [];
    for (let g = 0; g < 3; g++) {
      let s = chess.setup(['w', 'b'], () => 0, null);
      while (!s.end && s.moves.length < 70) {
        const me = chess.turn(s)!;
        s = chess.act(s, me, await bot.move(chess.view(s, me) as ChessView, me, me, rng, level), rng);
      }
      const judged = judge(s.moves);
      for (const side of ['white', 'black'] as const) {
        const r = rate(judged, side);
        if (!r) continue;
        assert.ok(r.low <= r.rating && r.rating <= r.high && r.low >= 100 && r.high <= 2000);
        ratings.push(r.rating);
      }
    }
    found.push(ratings.reduce((a, b) => a + b, 0) / ratings.length);
  }
  assert.ok(found[0] < 600 && found[1] > found[0] + 250 && found[2] > found[1] + 250 && found[2] > 1600, String(found));
});

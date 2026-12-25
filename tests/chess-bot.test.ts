import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../lib/games/catalog.ts';
import { chessBot as bot } from '../lib/games/chess-bot.ts';
import { chess, type ChessView, type State } from '../lib/games/chess.ts';

const seeded = (seed: number) => (max: number) => (seed = (seed * 48271) % 2147483647) % max;
const look = (s: State, p: string) => chess.view(s, p) as ChessView;
async function play(white: number, black: number, seed: number, plies: number) {
  const rng = seeded(seed);
  let s = chess.setup(['w', 'b'], () => 0, null);
  for (let i = 0; i < plies && !s.end; i++) {
    const me = chess.turn(s)!;
    s = chess.act(s, me, await bot.move(look(s, me), me, me, rng, me === 'w' ? white : black), rng);
  }
  return s;
}

test('every rating makes allowed moves', async () => {
  for (const level of LEVELS) await play(level, level, level, 12);
});
test('a much stronger bot wins, with either color', async () => {
  for (const [strong, weak] of [[1000, 100], [2000, 1000]]) {
    assert.deepEqual(chess.result(await play(strong, weak, 5, 400))?.winners, ['w']);
    assert.deepEqual(chess.result(await play(weak, strong, 6, 400))?.winners, ['b']);
  }
});
test('answers draw offers, and otherwise waits for its turn', async () => {
  const start = chess.setup(['w', 'b'], () => 0, null), rng = seeded(1);
  assert.equal(bot.wait(look(start, 'b'), 'b', 'w'), null);
  assert.equal(bot.wait(look(start, 'w'), 'w', 'w'), 700);
  const offered = chess.act(start, 'w', { type: 'offer_draw' }, rng);
  assert.equal(bot.wait(look(offered, 'b'), 'b', 'w'), 700);
  assert.deepEqual(await bot.move(look(offered, 'b'), 'b', 'w', rng, 2000), { type: 'decline_draw' });
  // Black has lost the queen for nothing, and is glad of a draw.
  const s = ['e2e4', 'e7e5', 'g1f3', 'd8g5', 'f3g5'].reduce((g, m) => chess.act(g, chess.turn(g)!, { type: 'move', from: m.slice(0, 2), to: m.slice(2) }, rng), start);
  assert.deepEqual(await bot.move(look(chess.act(s, 'w', { type: 'offer_draw' }, rng), 'b'), 'b', 'b', rng, 2000), { type: 'accept_draw' });
});
test('hurries when short of time', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  let s = chess.setup(['w', 'b'], () => 0, null, { time: '1+0' });
  for (const [p, from, to] of [['w', 'e2', 'e4'], ['b', 'e7', 'e5']]) s = chess.act(s, p, { type: 'move', from, to }, seeded(1));
  t.mock.timers.tick(58_000);
  assert.equal(bot.wait(look(s, 'w'), 'w', 'w'), 50);
  const start = performance.now();
  await bot.move(look(s, 'w'), 'w', 'w', seeded(1), 2000);
  assert.ok(performance.now() - start < 250);
});

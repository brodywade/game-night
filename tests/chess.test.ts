import test from 'node:test';
import assert from 'node:assert/strict';
import { chess, type State } from '../lib/games/chess.ts';

const fresh = () => chess.setup(['w', 'b'], () => 0, null);
const act = (s: State, p: string, a: any) => chess.act(s, p, a, () => 0);
function run(moves: string, s = fresh()) {
  for (const m of moves.split(' '))
    s = act(s, chess.turn(s)!, { type: 'move', from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  return s;
}
test('checkmate ends the game', () => {
  assert.deepEqual(chess.result(run('f2f3 e7e5 g2g4 d8h4')), { winners: ['b'], reason: 'wins by checkmate' });
});
test('castling, en passant and promotion', () => {
  assert.equal(run('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1').moves.at(-1), 'O-O');
  assert.equal(run('e2e4 a7a6 e4e5 d7d5 e5d6').moves.at(-1), 'exd6');
  const promo = 'h2h4 g7g5 h4g5 h7h6 g5h6 a7a6 h6h7 a6a5 ';
  assert.equal(run(promo + 'h7g8n').moves.at(-1), 'hxg8=N');
  const legal = (chess.view(run(promo.trim()), 'w') as any).legal.filter((m: any) => m.from === 'h7');
  assert.deepEqual(legal, [{ from: 'h7', to: 'g8', promotion: true }]);
});
test('illegal and out-of-turn moves are refused', () => {
  assert.throws(() => act(fresh(), 'w', { type: 'move', from: 'e2', to: 'e5' }), /not legal/);
  assert.throws(() => act(fresh(), 'b', { type: 'move', from: 'e7', to: 'e5' }), /your turn/);
  assert.throws(() => act(fresh(), 'x', { type: 'resign' }), /not in this game/);
});
test('threefold repetition and stalemate are draws', () => {
  assert.equal(chess.result(run('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'))?.reason, 'Same position three times');
  const stale = run('e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6');
  assert.deepEqual(chess.result(stale), { winners: [], reason: 'Stalemate' });
});
test('draw offers, resigning and leaving', () => {
  const offered = act(fresh(), 'w', { type: 'offer_draw' });
  assert.throws(() => act(offered, 'w', { type: 'accept_draw' }), /no draw offer/);
  assert.deepEqual(chess.result(act(offered, 'b', { type: 'accept_draw' }))?.winners, []);
  assert.equal(act(offered, 'b', { type: 'decline_draw' }).drawOffer, null);
  const moved = act(offered, 'w', { type: 'move', from: 'e2', to: 'e4' });
  assert.equal(moved.drawOffer, 'w');
  assert.equal(act(moved, 'b', { type: 'move', from: 'e7', to: 'e5' }).drawOffer, null);
  assert.deepEqual(chess.result(act(fresh(), 'w', { type: 'resign' }))?.winners, ['b']);
  assert.deepEqual(chess.result(chess.leave(fresh(), 'b', () => 0))?.winners, ['w']);
});
test('colors swap on a rematch', () => {
  assert.equal(chess.setup(['w', 'b'], () => 0, fresh()).white, 'b');
});

test('a chosen color beats taking turns', () => {
  for (const pick of ['w', 'b']) {
    const s = chess.setup(['w', 'b'], () => 0, fresh(), { white: pick });
    assert.deepEqual([s.white, s.black], pick === 'w' ? ['w', 'b'] : ['b', 'w']);
  }
});

test('no time limit unless one is picked', () => {
  assert.equal((chess.view(fresh(), 'w') as any).clock, null);
  assert.equal(chess.timeLeft!(run('e2e4 e7e5')), null);
});
test('clocks start after both have moved, and add time per move', (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  let s = chess.setup(['w', 'b'], () => 0, null, { time: '1+1' });
  t.mock.timers.tick(90_000);
  s = run('e2e4 e7e5', s);
  assert.equal(chess.timeLeft!(s), 60_000);
  t.mock.timers.tick(5000);
  assert.deepEqual((chess.view(s, 'w') as any).clock, { white: 55_000, black: 60_000, add: 1000, running: true });
  s = run('g1f3', s);
  assert.deepEqual([s.clock!.white, chess.timeLeft!(s)], [56_000, 60_000]);
});
test('running out of time loses, even if you then try to move', (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const s = run('e2e4 e7e5', chess.setup(['w', 'b'], () => 0, null, { time: '1+0' }));
  t.mock.timers.tick(60_000);
  assert.ok(chess.timeLeft!(s)! <= 0);
  for (const end of [chess.expire!(s), run('g1f3', s)]) {
    assert.deepEqual(chess.result(end), { winners: ['b'], reason: 'wins on time' });
    assert.equal(chess.timeLeft!(end), null);
    assert.equal(end.moves.length, 2);
  }
});
test('undo goes back to your last turn', () => {
  assert.deepEqual(chess.undo!(run('e2e4 e7e5 g1f3 b8c6'), 'w').moves, ['e4', 'e5']);
  // While the other side is still thinking, only your own move comes off.
  assert.deepEqual(chess.undo!(run('e2e4 e7e5 g1f3'), 'w').moves, ['e4', 'e5']);
  assert.deepEqual(chess.undo!(run('e2e4 e7e5 g1f3'), 'b').moves, ['e4']);
  assert.throws(() => chess.undo!(fresh(), 'w'), /no move to undo/);
  assert.throws(() => chess.undo!(run('e2e4'), 'b'), /no move to undo/);
  assert.throws(() => chess.undo!(run('f2f3 e7e5 g2g4 d8h4'), 'w'), /over/);
});
test('undo gives back the time the move took', (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  let s = run('e2e4 e7e5', chess.setup(['w', 'b'], () => 0, null, { time: '1+1' }));
  t.mock.timers.tick(5000);
  s = run('g1f3', s);
  t.mock.timers.tick(3000);
  s = run('b8c6', s);
  t.mock.timers.tick(4000);
  s = chess.undo!(s, 'w');
  assert.deepEqual([s.clock!.white, s.clock!.black, chess.timeLeft!(s)], [60_000, 60_000, 60_000]);
  t.mock.timers.tick(2000);
  assert.equal(run('f1c4', s).clock!.white, 59_000);
  // Before both have moved, the clock waits again.
  assert.equal(chess.timeLeft!(chess.undo!(s, 'w')), null);
  t.mock.timers.tick(60_000);
  assert.equal(chess.result(chess.undo!(s, 'w'))?.reason, 'wins on time');
});

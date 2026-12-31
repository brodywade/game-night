import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { describe, Position, Search } from '../lib/games/chess-engine.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const best = (fen: string, depth = 6, nodes = 200_000) => {
  const [top] = [...finish(new Search(new Position(fen), [], { depth, nodes, margin: 0 }))];
  return { ...describe(top.move), score: top.score };
};
function finish(search: Search) {
  const run = search.run();
  for (;;) { const step = run.next(); if (step.done) return step.value; }
}
function perft(p: Position, depth: number): number {
  let n = 0;
  for (const m of p.moves()) if (p.make(m)) { n += depth > 1 ? perft(p, depth - 1) : 1; p.unmake(); }
  return n;
}

test('counts the known number of positions', () => {
  // Published counts, covering castling, en passant, promotion and pins.
  for (const [fen, depth, count] of [
    [START, 4, 197_281],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97_862],
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674_624],
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422_333],
    ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62_379],
  ] as const) assert.equal(perft(new Position(fen), depth), count, fen);
});

test('agrees with chess.js through random games, and undoes every move exactly', () => {
  let seed = 7;
  const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let g = 0; g < 25; g++) {
    const game = new Chess(), p = new Position(START);
    for (let i = 0; i < 120 && !game.isGameOver(); i++) {
      const before = JSON.stringify(p.copy()), mine = p.legal();
      assert.equal(JSON.stringify(p.copy()), before);
      const theirs = game.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? '')).sort();
      const name = (m: number) => { const d = describe(m); return d.from + d.to + (d.promotion ?? ''); };
      assert.deepEqual(mine.map(name).sort(), theirs);
      const m = mine[pick(mine.length)];
      p.make(m);
      game.move(describe(m));
      const fresh = new Position(game.fen());
      assert.deepEqual([p.lo, p.hi, p.ep, p.castling], [fresh.lo, fresh.hi, fresh.ep, fresh.castling], 'same key however it was reached');
      assert.equal(p.evaluate(), fresh.evaluate());
    }
  }
});

test('judges mirrored positions the same', () => {
  const white = new Position('r1bq1rk1/ppp2ppp/2n5/3pP3/3P4/2N2N2/PP3PPP/R1BQK2R w KQ - 0 9');
  const black = new Position('r1bqk2r/pp3ppp/2n2n2/3p4/3Pp3/2N5/PPP2PPP/R1BQ1RK1 b kq - 0 9');
  assert.equal(white.evaluate(), black.evaluate());
});

test('finds mates and wins material', () => {
  assert.equal(best('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1').to, 'd8');
  assert.ok(best('r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 0').score > 29_000, 'mate in two');
  assert.equal(best('4k3/8/8/3q4/8/4N3/8/4K3 w - - 0 1').to, 'd5');
  assert.equal(best('8/P7/8/8/8/8/k7/2K5 w - - 0 1').promotion, 'q');
});

test('running out of nodes leaves the position as it was', () => {
  const p = new Position(START), before = JSON.stringify(p.copy());
  assert.equal(finish(new Search(p, [], { depth: 20, nodes: 5000, margin: 0 })).length, 20);
  assert.equal(JSON.stringify(p.copy()), before);
});

test('running out of nodes keeps moves made before the search', () => {
  const p = new Position(START), before = JSON.stringify(p.copy()), [first] = p.legal();
  p.make(first);
  for (const run = new Search(p, [], { depth: 10, nodes: 3000, margin: 0 }).run(); !run.next().done;);
  p.unmake();
  assert.equal(JSON.stringify(p.copy()), before);
});

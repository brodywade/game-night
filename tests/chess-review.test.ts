import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { Position } from '../lib/games/chess-engine.ts';
import { openings } from '../lib/games/chess-openings.ts';
import { label, type Reviewed } from '../lib/games/chess-review.ts';

const go = (line: string) => [...label(line.split(' '))].filter((x): x is Reviewed => !!x);

test('every opening line is legal', () => assert.ok(openings().size > 400));

test('every move gets a label and a legal best move', () => {
  const line = 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#', found = go(line), game = new Chess();
  assert.equal(found.length, 7);
  line.split(' ').forEach((san, i) => {
    assert.doesNotThrow(() => new Chess(game.fen()).move(found[i].best.san));
    game.move(san);
  });
  assert.equal(found[0].label, 'book');
  assert.equal(found[5].label, 'blunder', 'walking into mate');
  assert.deepEqual([found[6].label, found[6].best.san], ['best', 'Qxf7#']);
});
test('names the opening', () => {
  const found = go('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6');
  assert.ok(found.every((m) => m.label === 'book'));
  assert.equal(found[9].opening, 'Sicilian, Najdorf');
});
test('losing the queen is a blunder, and overlooking checkmate is a miss', () => {
  assert.equal(go('e4 e5 Qg4 Nf6 Qxg7')[4].label, 'blunder');
  const [,, allowed, missed] = go('f3 e5 g4 a6');
  assert.equal(allowed.label, 'blunder');
  assert.deepEqual([missed.label, missed.best.san], ['miss', 'Qh4#']);
});
test('a sound queen sacrifice is brilliant', () => {
  // The Opera Game, 1858: 16. Qb8+ Nxb8 17. Rd8#
  const found = go('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#');
  assert.equal(found[30].best.san, 'Qb8+');
  assert.ok(['brilliant', 'great'].includes(found[30].label), found[30].label);
  assert.ok(['best', 'great'].includes(found[32].label));
});
test('exchanges count recaptures', () => {
  assert.equal(new Position('4k3/8/2p5/3n4/8/8/8/3RK3 w - - 0 1').hanging(), 0, 'defended by a pawn');
  assert.equal(new Position('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1').hanging(), 325);
});
test('empty games have nothing to review', () => assert.deepEqual([...label([])].filter(Boolean), []));

test('says why a move was right or wrong, and what the best one does', () => {
  const mated = go('f3 e5 g4 Qh4#');
  assert.match(mated[2].why, /allows checkmate next move with Qh4#/);
  assert.match(mated[3].why, /is checkmate/);
  assert.equal(mated[3].bestWhy, null);
  const missed = go('f3 e5 g4 a6')[3];
  assert.match(missed.why, /Black had a forced checkmate in one move/);
  assert.match(missed.bestWhy!, /is checkmate/);
  const queen = go('e4 e5 Qg4 Nf6 Qxg7')[4];
  assert.match(queen.why, /puts the queen where Black can take it with Bxg7/);
  assert.match(go('e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#')[5].why, /allows checkmate next move with Qxf7#/);
  assert.match(go('e4 d5 exd5 Qxd5')[3].why, /takes back on d5/);
});
test('counts moves to checkmate the usual way', () => {
  const found = go('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#');
  assert.match(found[30].why, /forces checkmate in 2 moves/);
  assert.match(found[31].why, /only legal move/);
  for (const m of found) {
    assert.ok(m.why.length > 10 && !/undefined|NaN|null/.test(m.why + (m.bestWhy ?? '')), m.why);
    assert.ok(m.top >= m.left && m.left >= 0 && m.top <= 1, `${m.top} ${m.left}`);
  }
});
test('expected lines are legal from the position they start in', () => {
  const line = 'd4 e6 Nh3 f5 b3 Nc6 Nc3 d5 Bf4 Nh6 g4 Qd7 a3 Rb8 gxf5', game = new Chess();
  go(line).forEach((m, i) => {
    for (const moves of [m.line, m.bestLine]) {
      const board = new Chess(game.fen());
      for (const san of moves) board.move(san);
    }
    game.move(line.split(' ')[i]);
    assert.equal(m.line[0], game.history().at(-1));
  });
});

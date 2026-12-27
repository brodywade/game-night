import { Chess } from 'chess.js';
import { MATE, Position, Search } from './chess-engine.ts';

/** Chance of winning, 0 to 1, that a score in hundredths of a pawn stands for. */
export const chance = (score: number) => 1 / (1 + 10 ** (-score / 400));

/** One move, judged: the winning chance before it, and how much of that it gave away. */
export type Judged = { ply: number; before: number; loss: number; choices: number };

/** Goes through a game move by move. Yields how far along it is, so the page can stay responsive. */
export function* review(moves: string[]): Generator<number, Judged[]> {
  const game = new Chess(), past: Position[] = [], judged: Judged[] = [];
  let last: Judged | null = null;
  for (let ply = 0; ply <= moves.length; ply++) {
    const position = new Position(game.fen()), choices = position.legal().length;
    let score = choices ? 0 : position.inCheck() ? -MATE : 0;
    if (choices && !(ply === moves.length && game.isDraw())) {
      const run = new Search(position, past, { depth: 5, nodes: 25_000, margin: 0 }).run();
      let step = run.next();
      while (!step.done) step = run.next();
      score = step.value[0].score;
    }
    const before = chance(score);
    // What is good for the player now to move is what the last move gave away.
    if (last) last.loss = Math.max(0, last.before - (1 - before));
    if (ply === moves.length) break;
    judged.push(last = { ply, before, loss: 0, choices });
    past.push(position);
    game.move(moves[ply]);
    yield (ply + 1) / (moves.length + 1);
  }
  return judged;
}

/** Fewer real decisions than this say too little about anyone. */
export const ENOUGH = 8;
/**
 * Fitted to 421 games between bots of known rating: a perfect player would score
 * BEST, and mistakes bring it down. Half the estimates were within 175 points.
 */
const BEST = 2670, SLOPE = 7400;
/** `low` to `high` holds the true rating about two times in three. */
export type Rating = { rating: number; low: number; high: number; moves: number };

/** The rating one side played at, or null when the game was too short to tell. */
export function rate(judged: Judged[], side: 'white' | 'black'): Rating | null {
  // Forced moves and games already decided show little about the player.
  const real = judged.filter((m) => m.ply % 2 === (side === 'white' ? 0 : 1) && m.choices > 1 && m.before > 0.03 && m.before < 0.97);
  if (real.length < ENOUGH) return null;
  const error = real.reduce((sum, m) => sum + Math.sqrt(m.loss), 0) / real.length;
  const exact = Math.min(2000, Math.max(100, BEST - SLOPE * error));
  const spread = 400 - exact * 0.1; // weaker play varies more from game to game
  const tidy = (n: number) => Math.min(2000, Math.max(100, Math.round(n / 50) * 50));
  return { rating: tidy(exact), low: tidy(exact - spread), high: tidy(exact + spread), moves: real.length };
}

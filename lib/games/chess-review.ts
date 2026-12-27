import { Chess } from 'chess.js';
import { describe, identify, MATE, Position, Search, type Scored } from './chess-engine.ts';
import { keyOf, openings } from './chess-openings.ts';
import { chance } from './chess-rating.ts';

/** Best to worst, with what each one means. */
export const LABELS = {
  brilliant: { name: 'Brilliant', mark: '!!', means: 'A strong move that gives up a piece for something better.' },
  great: { name: 'Great', mark: '!', means: 'The only good move, and not an obvious one.' },
  tricky: { name: 'Tricky', mark: '⚑', means: 'A sound move that sets a trap: the natural reply is a mistake.' },
  best: { name: 'Best', mark: '★', means: 'The engine’s first choice.' },
  excellent: { name: 'Excellent', mark: '✓', means: 'Almost as good as the best move.' },
  good: { name: 'Good', mark: '+', means: 'A decent move, though there was better.' },
  book: { name: 'Book', mark: '≡', means: 'A known opening move.' },
  inaccuracy: { name: 'Inaccuracy', mark: '?!', means: 'Gave away a little of the winning chances.' },
  mistake: { name: 'Mistake', mark: '?', means: 'Gave away a good part of the winning chances.' },
  miss: { name: 'Miss', mark: '×', means: 'Let the opponent’s mistake, or a quick checkmate, go unpunished.' },
  blunder: { name: 'Blunder', mark: '??', means: 'Gave away a large part of the winning chances.' },
} as const;
export type Label = keyof typeof LABELS;

export type Reviewed = {
  label: Label;
  /** The engine's choice in the position before this move. */
  best: { from: string; to: string; san: string };
  played: { from: string; to: string };
  /** Name of the opening, for book moves that have one. */
  opening: string | null;
};

const DEPTH = 10, NODES = 60_000;
/** A checkmate this many half-moves away is one people are expected to look for. */
const QUICK_MATE = 5;

/**
 * Labels a whole game, one move at a time. Yields each move as it is done, and
 * null in between so the page can stay responsive.
 */
export function* label(moves: string[]): Generator<Reviewed | null, void> {
  const game = new Chess(), book = openings(), past: Position[] = [];
  let inBook = true, lastLoss = 0;

  function* score(p: Position, only?: number[], nodes = NODES, depth = DEPTH): Generator<null, Scored> {
    const run = new Search(p, past, { depth, nodes, margin: 0, only }).run();
    for (;;) {
      const step = run.next();
      if (step.done) return step.value[0];
      yield null;
    }
  }
  /** What the side to move can expect, whether or not the game goes on. */
  function* judge(p: Position, over: boolean): Generator<null, Scored> {
    if (over || !p.legal().length) return { move: 0, score: p.legal().length || !p.inCheck() ? 0 : -MATE };
    return yield* score(p);
  }

  let now = yield* judge(new Position(game.fen()), false);
  for (const san of moves) {
    const before = new Position(game.fen()), legal = before.legal();
    const move = game.move(san), after = new Position(game.fen());
    const played = identify(legal, move.from, move.to, move.promotion), best = now;
    const won = before.worthOf(played), top = chance(best.score);
    past.push(before);
    const next = yield* judge(after, game.isDraw());

    // How much of the winning chances the move gave away.
    let left = 1 - chance(next.score), loss = played === best.move ? 0 : Math.max(0, top - left);
    if (loss > 0.05) {
      // Look just as far past the engine's choice, so neither move is judged on a shorter view.
      before.make(best.move);
      const other = before.legal().length ? yield* score(before) : { score: before.inCheck() ? -MATE : 0 };
      before.unmake();
      loss = Math.max(0, Math.min(loss, 1 - chance(other.score) - left));
    }

    const name = book.get(keyOf(game.fen()));
    inBook &&= name !== undefined;
    const quickMate = best.score >= MATE - QUICK_MATE;
    let found: Label;
    if (inBook) found = 'book';
    else if (played !== best.move && quickMate && next.score > -(MATE - QUICK_MATE - 2)) found = 'miss';
    else if (loss > 0.1 && lastLoss > 0.1 && left > 0.4) found = 'miss';
    else if (loss > 0.2) found = 'blunder';
    else if (loss > 0.1) found = 'mistake';
    else if (loss > 0.05) found = 'inaccuracy';
    else {
      found = played === best.move ? 'best' : loss > 0.02 ? 'good' : 'excellent';
      if (legal.length > 1) found = (yield* special(before, after, { played, legal, loss, left, top, won, isBest: played === best.move, next })) ?? found;
    }
    const choice = describe(best.move);
    yield {
      label: found, played: { from: move.from, to: move.to }, opening: (inBook && name) || null,
      best: { from: choice.from, to: choice.to, san: new Chess(past.length ? move.before : undefined).move(choice).san },
    };
    lastLoss = loss;
    now = next;
  }

  function* special(before: Position, after: Position, m: { played: number; legal: number[]; loss: number; left: number; top: number; won: number; isBest: boolean; next: Scored }): Generator<null, Label | null> {
    past.pop(); // these looks start from the position before the move
    const others = m.legal.filter((x) => x !== m.played);
    const obvious = (yield* score(before, undefined, 5_000, 1)).move === m.played;
    const gives = m.loss <= 0.02 && m.left > 0.45 ? after.hanging() - m.won : 0;
    let found: Label | null = null;
    if (gives >= 200 || (m.isBest && !obvious && m.top > 0.3)) {
      const second = chance((yield* score(before, others)).score);
      if (gives >= 200 && second < 0.9) found = 'brilliant';
      else if (m.isBest && !obvious && m.top - second > 0.12) found = 'great';
    }
    past.push(before);
    if (found || m.loss > 0.02 || m.left < 0.4 || after.legal().length < 2) return found;
    // Would someone glancing at the board fall for it?
    const natural = (yield* score(after, undefined, 5_000, 1)).move;
    if (natural === m.next.move) return null;
    const fooled = chance((yield* score(after, [natural])).score);
    return chance(m.next.score) - fooled > 0.15 ? 'tricky' : null;
  }
}

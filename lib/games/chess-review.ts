import { Chess } from 'chess.js';
import { describe, identify, MATE, Position, Search, toOf, type Scored } from './chess-engine.ts';
import { explain, targets, type Idea } from './chess-explain.ts';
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
  /** Why the move was or wasn't right, and why the best one is best when that was something else. */
  why: string; bestWhy: string | null;
  /** How the engine expects play to go on from the played move and from the best one, starting with the move itself. */
  line: string[]; bestLine: string[];
  /** Chances for the side that moved, 0 to 1, with the best move and with the one played. */
  top: number; left: number;
};
/** A score, and the moves the engine expects. */
type Outlook = Scored & { line: number[] };

const DEPTH = 10, NODES = 60_000;
/** A checkmate this many half-moves away is one people are expected to look for. */
const QUICK_MATE = 5;

/**
 * Labels a whole game, one move at a time. Yields each move as it is done, and
 * null in between so the page can stay responsive.
 */
export function* label(moves: string[]): Generator<Reviewed | null, void> {
  const game = new Chess(), book = openings(), past: Position[] = [];
  let inBook = true, lastLoss = 0, retake: number | null = null;

  function* score(p: Position, only?: number[], nodes = NODES, depth = DEPTH): Generator<null, Outlook> {
    // A search stops early when there is only one move, unless told to look at it.
    const legal = p.legal();
    const search = new Search(p, past, { depth, nodes, margin: 0, only: only ?? (legal.length === 1 ? legal : undefined) }), run = search.run();
    for (;;) {
      const step = run.next();
      if (step.done) return { ...step.value[0], line: search.line(step.value[0].move) };
      yield null;
    }
  }
  /** What the side to move can expect, whether or not the game goes on. */
  function* judge(p: Position, over: boolean): Generator<null, Outlook> {
    if (over || !p.legal().length) return { move: 0, line: [], score: p.legal().length || !p.inCheck() ? 0 : -MATE };
    return yield* score(p);
  }
  /** Follows a line until the captures die down, so it can be explained. */
  function* idea(p: Position, move: number, rest: number[], value: number): Generator<null, Idea> {
    const line = [move, ...rest];
    for (const m of line) p.make(m);
    const quiet = () => !p.inCheck() && !targets(p).size;
    while (line.length < 12 && p.legal().length && !(line.length >= 4 && quiet())) {
      const { move: next } = yield* score(p, undefined, 3_000, 4);
      p.make(next);
      line.push(next);
    }
    const settled = !p.legal().length || quiet();
    for (const _ of line) p.unmake();
    return { move, line, settled, score: value };
  }

  let now = yield* judge(new Position(game.fen()), false);
  for (const san of moves) {
    const before = new Position(game.fen()), legal = before.legal();
    const move = game.move(san), after = new Position(game.fen());
    const played = identify(legal, move.from, move.to, move.promotion), best = now, drawn = game.isDraw();
    const won = before.worthOf(played), top = chance(best.score);
    past.push(before);
    const next = yield* judge(after, drawn);
    let bestLine = best.line.slice(1);

    // How much of the winning chances the move gave away.
    let left = 1 - chance(next.score), loss = played === best.move ? 0 : Math.max(0, top - left);
    if (loss > 0.05) {
      // Look just as far past the engine's choice, so neither move is judged on a shorter view.
      before.make(best.move);
      const other = before.legal().length ? yield* score(before) : { score: before.inCheck() ? -MATE : 0, line: [] };
      before.unmake();
      if (other.line.length) bestLine = other.line;
      loss = Math.max(0, Math.min(loss, 1 - chance(other.score) - left));
    }

    const name = book.get(keyOf(game.fen()));
    inBook &&= name !== undefined;
    const quickMate = best.score >= MATE - QUICK_MATE;
    let found: Label, note: string | null = null;
    if (inBook) found = 'book';
    else if (played !== best.move && quickMate && next.score > -(MATE - QUICK_MATE - 2)) found = 'miss';
    else if (loss > 0.1 && lastLoss > 0.1 && left > 0.4) found = 'miss';
    else if (loss > 0.2) found = 'blunder';
    else if (loss > 0.1) found = 'mistake';
    else if (loss > 0.05) found = 'inaccuracy';
    else {
      found = played === best.move ? 'best' : loss > 0.02 ? 'good' : 'excellent';
      if (legal.length > 1) {
        const extra = yield* special(before, after, { played, legal, loss, left, top, won, isBest: played === best.move, next, fens: [move.before, move.after] });
        if (extra) { found = extra.label; note = extra.note; }
      }
    }
    const reality = yield* idea(before, played, next.line, -next.score - (Math.abs(next.score) > MATE - 200 ? Math.sign(-next.score) : 0));
    const ideal = played === best.move ? reality : yield* idea(before, best.move, bestLine, best.score);
    const write = (line: number[]) => {
      const board = new Chess(move.before);
      return line.map((m) => board.move(describe(m)).san);
    };
    const why = explain({ before, played: reality, best: ideal, loss, top, left, retake, note, drawn, san: write });
    const choice = describe(best.move);
    yield {
      label: found, played: { from: move.from, to: move.to }, opening: (inBook && name) || null,
      best: { from: choice.from, to: choice.to, san: write([best.move])[0] },
      why: why.played, bestWhy: why.best, line: write(reality.line), bestLine: write(ideal.line), ...(played === best.move ? { top, left: top } : { top: left + loss, left }),
    };
    lastLoss = loss;
    retake = move.captured ? toOf(played) : null;
    now = next;
  }

  function* special(before: Position, after: Position, m: { played: number; legal: number[]; loss: number; left: number; top: number; won: number; isBest: boolean; next: Scored; fens: [string, string] }): Generator<null, { label: Label; note: string } | null> {
    const name = (fen: string, x: number) => new Chess(fen).move(describe(x)).san;
    past.pop(); // these looks start from the position before the move
    const others = m.legal.filter((x) => x !== m.played);
    const obvious = (yield* score(before, undefined, 5_000, 1)).move === m.played;
    const gives = m.loss <= 0.02 && m.left > 0.45 ? after.hanging() - m.won : 0;
    const foe = before.side > 0 ? 'Black' : 'White', me = before.side > 0 ? 'White' : 'Black';
    let found: { label: Label; note: string } | null = null;
    if (gives >= 200 || (m.isBest && !obvious && m.top > 0.3)) {
      const next = yield* score(before, others), second = chance(next.score);
      if (gives >= 200 && second < 0.9) found = { label: 'brilliant', note: `It leaves a piece for ${foe} to take, but ${me} comes out fine even then.` };
      else if (m.isBest && !obvious && m.top - second > 0.12) found = { label: 'great', note: `Nothing else comes close: the next best move, ${name(m.fens[0], next.move)}, is clearly weaker.` };
    }
    past.push(before);
    if (found || m.loss > 0.02 || m.left < 0.4 || after.legal().length < 2) return found;
    // Would someone glancing at the board fall for it?
    const natural = (yield* score(after, undefined, 5_000, 1)).move;
    if (natural === m.next.move) return null;
    const fooled = chance((yield* score(after, [natural])).score);
    return chance(m.next.score) - fooled > 0.15 ? { label: 'tricky', note: `It sets a trap: the natural reply, ${name(m.fens[1], natural)}, is a mistake.` } : null;
  }
}

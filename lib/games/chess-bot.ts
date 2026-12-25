import { Chess } from 'chess.js';
import { DEFAULT_LEVEL } from './catalog.ts';
import type { ChessView } from './chess.ts';
import { cutoff, describe, MATE, Position, Search, WON, type Scored } from './chess-engine.ts';
import type { Rng } from './types.ts';

/** How far a bot looks ahead, and how loosely it picks: a mistake of `slip` hundredths of a pawn is about a third as likely as the best move. */
export type Skill = { depth: number; slip: number; nodes: number };

/**
 * Settings for each rating, spaced by playing bots against each other so every
 * step is about equally hard. The numbers are a guide, not official ratings.
 */
const SKILLS: Record<number, Skill> = Object.fromEntries(([
  [0, 300], [0, 130], [1, 255], [1, 195], [1, 145], [1, 112], [1, 80], [1, 57], [1, 40], [2, 64],
  [2, 51], [2, 40], [2, 31], [2, 23], [3, 28], [3, 22], [4, 24], [4, 17], [5, 14], [6, 9],
] as const).map(([depth, slip], i) => [(i + 1) * 100, { depth, slip, nodes: depth < 6 ? 50_000 : 100_000 }]));

const margin = (slip: number) => Math.min(slip * 6, 4000);
/** Weaker bots see "winning" and "mate" as much the same thing, so they can overlook a mate. */
const worth = (score: number) => (Math.abs(score) <= WON ? score : Math.sign(score) * (WON + (Math.abs(score) - WON) / 20));

export function pick(moves: Scored[], slip: number, rng: Rng): Scored {
  const [best] = moves; // sorted by score
  if (slip <= 40 && best.score > MATE - 200) return best;
  const weights = moves.map((m) => (m === best || m.score > cutoff(best.score, margin(slip)) ? Math.exp((worth(m.score) - worth(best.score)) / slip) : 0));
  let at = (rng(1_000_000) / 1_000_000) * weights.reduce((a, b) => a + b, 0);
  return moves.find((_, i) => (at -= weights[i]) < 0) ?? best;
}

export function search(position: Position, past: Position[], { depth, slip, nodes }: Skill) {
  return new Search(position, past, { depth, nodes, margin: margin(slip) }).run();
}

/** Lets the server get on with other rooms between slices of thinking. */
async function think(position: Position, past: Position[], skill: Skill): Promise<Scored[]> {
  const run = search(position, past, skill);
  for (let since = performance.now(); ;) {
    const step = run.next();
    if (step.done) return step.value;
    if (performance.now() - since > 12) {
      await new Promise((resolve) => setImmediate(resolve));
      since = performance.now();
    }
  }
}

const mine = (v: ChessView, me: string) => v.clock && v.clock[me === v.white ? 'white' : 'black'];

export const chessBot = {
  wait(v: ChessView, me: string, turn: string | null): number | null {
    if (!turn) return null;
    if (v.drawOffer && v.drawOffer !== me) return 700;
    if (turn !== me) return null;
    const left = v.clock?.running ? mine(v, me)! : Infinity;
    return Math.max(50, Math.min(700, left / 80));
  },

  async move(v: ChessView, me: string, _turn: string | null, rng: Rng, level = DEFAULT_LEVEL): Promise<any> {
    const game = new Chess(), past: Position[] = [];
    for (const san of v.moves) {
      past.push(new Position(game.fen()));
      game.move(san);
    }
    const position = new Position(v.fen);
    if (v.drawOffer && v.drawOffer !== me) {
      // Glad of a draw when losing, or when a long game is going nowhere.
      const [best] = await think(position, past, { depth: 3, slip: 1, nodes: 50_000 });
      const score = best.score * ((position.side > 0) === (me === v.white) ? 1 : -1);
      return { type: score < -200 || (v.moves.length >= 80 && score < 40) ? 'accept_draw' : 'decline_draw' };
    }
    const skill = SKILLS[level];
    // Short of time, look at fewer positions. Even a slow server manages 200 in a millisecond.
    const nodes = v.clock?.running ? Math.min(skill.nodes, 200 * (mine(v, me)! / 60 + v.clock.add / 2)) : skill.nodes;
    return { type: 'move', ...describe(pick(await think(position, past, { ...skill, nodes }), skill.slip, rng).move) };
  },
};

import { Chess } from 'chess.js';
import { TIMES } from './catalog.ts';
import { GameError, type GameDef } from './types.ts';

export type State = {
  white: string;
  black: string;
  /** Moves in SAN. Replayed to rebuild the position, so repetition is detected. */
  moves: string[];
  drawOffer: string | null;
  end: { winner: string | null; reason: string } | null;
  /** Milliseconds each side has left as of `since`, and what a move adds. It starts once both have moved. */
  clock?: { white: number; black: number; add: number; since: number | null } | null;
  /** What both clocks showed before each move, so undoing one gives the time back. */
  times?: { white: number; black: number }[];
};

export type ChessView = {
  white: string; black: string; fen: string; moves: string[]; drawOffer: string | null; check: boolean;
  last: { from: string; to: string } | null;
  legal: { from: string; to: string; promotion: boolean }[];
  /** Milliseconds left right now. */
  clock: { white: number; black: number; add: number; running: boolean } | null;
};

function load(s: State): Chess {
  const game = new Chess();
  for (const san of s.moves) game.move(san);
  return game;
}
const toMove = (s: State) => (s.moves.length % 2 === 0 ? s.white : s.black);
const other = (s: State, p: string) => (p === s.white ? s.black : s.white);

/** What the player to move has left, or null while the clock isn't running. */
function timeLeft(s: State): number | null {
  if (s.end || !s.clock || s.clock.since === null) return null;
  return s.clock[toMove(s) === s.white ? 'white' : 'black'] - (Date.now() - s.clock.since);
}

/** Running out of time loses, unless the opponent has nothing left that could ever mate. */
function expire(prev: State): State {
  const s = structuredClone(prev), late = toMove(s), winner = other(s, late), color = winner === s.white ? 'w' : 'b';
  s.clock![late === s.white ? 'white' : 'black'] = 0;
  s.clock!.since = null;
  const army = load(s).board().flat().filter((p) => p?.color === color && p.type !== 'k').map((p) => p!.type);
  const cannotWin = !army.length || (army.length === 1 && 'bn'.includes(army[0]));
  s.end = cannotWin ? { winner: null, reason: 'Time ran out, but the other side can’t checkmate' } : { winner, reason: 'wins on time' };
  return s;
}

export const chess: GameDef<State> = {
  id: 'chess',

  setup(players, rng, previous, options) {
    let [white, black] = rng(2) ? [players[1], players[0]] : players;
    // Swap colors when the same two play again.
    if (previous && players.includes(previous.white) && players.includes(previous.black))
      [white, black] = [previous.black, previous.white];
    if (options?.white && players.includes(options.white))
      [white, black] = [options.white, players.find((p) => p !== options.white)!];
    const { minutes, add } = TIMES[options?.time ?? 'none'], start = minutes * 60_000;
    return { white, black, moves: [], drawOffer: null, end: null, clock: start ? { white: start, black: start, add: add * 1000, since: null } : null };
  },

  act(prev, player, action) {
    const s = structuredClone(prev);
    if (s.end) throw new GameError('This game is over.');
    if (player !== s.white && player !== s.black) throw new GameError('You are not in this game.');

    // Too late, whatever it was.
    if ((timeLeft(s) ?? 1) <= 0) return expire(s);

    switch (action?.type) {
      case 'resign':
        s.end = { winner: other(s, player), reason: 'wins by resignation' };
        return s;
      case 'offer_draw':
        if (s.drawOffer) throw new GameError('There is already a draw offer.');
        s.drawOffer = player;
        return s;
      case 'accept_draw':
        if (s.drawOffer !== other(s, player)) throw new GameError('There is no draw offer to accept.');
        s.end = { winner: null, reason: 'Draw agreed' };
        return s;
      case 'decline_draw':
        if (s.drawOffer !== other(s, player)) throw new GameError('There is no draw offer to decline.');
        s.drawOffer = null;
        return s;
      case 'move': {
        if (toMove(s) !== player) throw new GameError('Wait for your turn.');
        const game = load(s), left = timeLeft(s);
        try {
          s.moves.push(game.move({ from: action.from, to: action.to, promotion: action.promotion }).san);
        } catch {
          throw new GameError('That move is not legal.');
        }
        if (s.clock) {
          (s.times ??= [])[s.moves.length - 1] = { white: s.clock.white, black: s.clock.black };
          if (left !== null) s.clock[player === s.white ? 'white' : 'black'] = left + s.clock.add;
          s.clock.since = s.moves.length >= 2 ? Date.now() : null;
        }
        // Moving declines the opponent's offer; your own stays open for them.
        if (s.drawOffer !== player) s.drawOffer = null;
        if (game.isCheckmate()) s.end = { winner: player, reason: 'wins by checkmate' };
        else if (game.isStalemate()) s.end = { winner: null, reason: 'Stalemate' };
        else if (game.isInsufficientMaterial()) s.end = { winner: null, reason: 'Not enough pieces left to win' };
        else if (game.isThreefoldRepetition()) s.end = { winner: null, reason: 'Same position three times' };
        else if (game.isDraw()) s.end = { winner: null, reason: 'Fifty moves without progress' };
        if (s.end && s.clock) s.clock.since = null;
        return s;
      }
      default:
        throw new GameError('Unknown move.');
    }
  },

  undo(prev, player) {
    const s = structuredClone(prev);
    if (s.end) throw new GameError('This game is over.');
    if (player !== s.white && player !== s.black) throw new GameError('You are not in this game.');
    if ((timeLeft(s) ?? 1) <= 0) return expire(s);
    // Back to this player's last turn: one move while the opponent is thinking, otherwise two.
    const keep = s.moves.length - (toMove(s) === player ? 2 : 1);
    if (keep < 0) throw new GameError('You have no move to undo.');
    // The moves are gone for good, so the rating and review after the game never see them.
    s.moves.length = keep;
    s.drawOffer = null;
    if (s.clock) {
      Object.assign(s.clock, s.times?.[keep], { since: keep >= 2 ? Date.now() : null });
      s.times?.splice(keep);
    }
    return s;
  },

  leave(prev, player) {
    if (prev.end || (player !== prev.white && player !== prev.black)) return prev;
    return { ...prev, end: { winner: other(prev, player), reason: 'wins, opponent left' } };
  },

  view(s, viewer): ChessView {
    const game = load(s);
    const last = game.history({ verbose: true }).at(-1);
    const left = timeLeft(s), side = toMove(s) === s.white ? 'white' : 'black';
    const legal = !s.end && toMove(s) === viewer ? game.moves({ verbose: true }) : [];
    return {
      white: s.white, black: s.black, fen: game.fen(), moves: s.moves, drawOffer: s.drawOffer, check: game.isCheck(),
      last: last ? { from: last.from, to: last.to } : null,
      legal: legal
        .filter((m) => !m.promotion || m.promotion === 'q')
        .map((m) => ({ from: m.from, to: m.to, promotion: !!m.promotion })),
      clock: s.clock ? { white: s.clock.white, black: s.clock.black, add: s.clock.add, running: left !== null, ...(left !== null && { [side]: Math.max(0, left) }) } : null,
    };
  },

  timeLeft,
  expire,
  turn: (s) => (s.end ? null : toMove(s)),
  result: (s) => (s.end ? { winners: s.end.winner ? [s.end.winner] : [], reason: s.end.reason } : null),
};

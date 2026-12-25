import { Chess } from 'chess.js';
import { GameError, type GameDef } from './types.ts';

export type State = {
  white: string;
  black: string;
  /** Moves in SAN. Replayed to rebuild the position, so repetition is detected. */
  moves: string[];
  drawOffer: string | null;
  end: { winner: string | null; reason: string } | null;
};

export type ChessView = {
  white: string; black: string; fen: string; moves: string[]; drawOffer: string | null; check: boolean;
  last: { from: string; to: string } | null;
  legal: { from: string; to: string; promotion: boolean }[];
};

function load(s: State): Chess {
  const game = new Chess();
  for (const san of s.moves) game.move(san);
  return game;
}
const toMove = (s: State) => (s.moves.length % 2 === 0 ? s.white : s.black);
const other = (s: State, p: string) => (p === s.white ? s.black : s.white);

export const chess: GameDef<State> = {
  id: 'chess',

  setup(players, rng, previous) {
    let [white, black] = rng(2) ? [players[1], players[0]] : players;
    // Swap colors when the same two play again.
    if (previous && players.includes(previous.white) && players.includes(previous.black))
      [white, black] = [previous.black, previous.white];
    return { white, black, moves: [], drawOffer: null, end: null };
  },

  act(prev, player, action) {
    const s = structuredClone(prev);
    if (s.end) throw new GameError('This game is over.');
    if (player !== s.white && player !== s.black) throw new GameError('You are not in this game.');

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
        const game = load(s);
        try {
          s.moves.push(game.move({ from: action.from, to: action.to, promotion: action.promotion }).san);
        } catch {
          throw new GameError('That move is not legal.');
        }
        // Moving declines the opponent's offer; your own stays open for them.
        if (s.drawOffer !== player) s.drawOffer = null;
        if (game.isCheckmate()) s.end = { winner: player, reason: 'wins by checkmate' };
        else if (game.isStalemate()) s.end = { winner: null, reason: 'Stalemate' };
        else if (game.isInsufficientMaterial()) s.end = { winner: null, reason: 'Not enough pieces left to win' };
        else if (game.isThreefoldRepetition()) s.end = { winner: null, reason: 'Same position three times' };
        else if (game.isDraw()) s.end = { winner: null, reason: 'Fifty moves without progress' };
        return s;
      }
      default:
        throw new GameError('Unknown move.');
    }
  },

  leave(prev, player) {
    if (prev.end || (player !== prev.white && player !== prev.black)) return prev;
    return { ...prev, end: { winner: other(prev, player), reason: 'wins, opponent left' } };
  },

  view(s, viewer): ChessView {
    const game = load(s);
    const last = game.history({ verbose: true }).at(-1);
    const legal = !s.end && toMove(s) === viewer ? game.moves({ verbose: true }) : [];
    return {
      white: s.white, black: s.black, fen: game.fen(), moves: s.moves, drawOffer: s.drawOffer, check: game.isCheck(),
      last: last ? { from: last.from, to: last.to } : null,
      legal: legal
        .filter((m) => !m.promotion || m.promotion === 'q')
        .map((m) => ({ from: m.from, to: m.to, promotion: !!m.promotion })),
    };
  },

  turn: (s) => (s.end ? null : toMove(s)),
  result: (s) => (s.end ? { winners: s.end.winner ? [s.end.winner] : [], reason: s.end.reason } : null),
};

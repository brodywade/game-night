import { GameError, type GameDef, type Rng } from './types.ts';
import { DEFAULT_TOP, topLimit } from './catalog.ts';

export type Suit = 'spades' | 'hearts' | 'clubs' | 'diamonds';
/** Ranks run from 2 to 14 (ace). The jokers are the two highest spades: 15 is the low joker, 16 the high one. */
export type Card = { id: number; suit: Suit; rank: number };
export type Play = { player: string; card: Card };
export type Tally = { bid: number; won: number; points: number };
export type RoundScore = { round: number; cards: number; dealer: string; results: Record<string, Tally> };
export type Trick = { n: number; round: number; plays: Play[]; winner: string; endsRound: boolean };

export const LOW_JOKER = 15, HIGH_JOKER = 16;
export const ALL_ZERO = 'all-zero';
export const SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

type State = {
  /** Seats in the order play moves around the table. */
  order: string[];
  /** The most cards each player gets, reached halfway through the game. */
  top: number;
  /** Counts from 0. */
  round: number;
  dealer: number;
  hands: Record<string, Card[]>;
  bids: Record<string, number>;
  won: Record<string, number>;
  scores: Record<string, number>;
  phase: 'bid' | 'play' | 'over';
  /** Index of the player to bid or play. */
  turn: number;
  trick: Play[];
  /** Cards played in this round's finished tricks. */
  gone: number[];
  /** Tricks finished in the whole game. */
  tricks: number;
  last: Trick | null;
  history: RoundScore[];
  /** Why this round was dealt again: the player who left, or ALL_ZERO when nobody bid a trick. */
  redealt: string | null;
  winners: string[];
  reason: string;
};

export const roundCount = (top: number) => top * 2 - 1;
export const cardsIn = (round: number, top: number) => (round < top ? round + 1 : roundCount(top) - round);
export const points = (bid: number, won: number) => (bid === won ? 10 + bid * bid : 0);

export function buildDeck(): Card[] {
  const cards = SUITS.flatMap((suit) => Array.from({ length: 13 }, (_, i) => ({ suit, rank: i + 2 })));
  cards.push({ suit: 'spades', rank: LOW_JOKER }, { suit: 'spades', rank: HIGH_JOKER });
  return cards.map((c, id) => ({ id, ...c }));
}

/** Whether `card` takes the trick from `best`, the card winning it so far. */
export const beats = (card: Card, best: Card) => (card.suit === best.suit ? card.rank > best.rank : card.suit === 'spades');

export const winning = (plays: Play[]) => plays.reduce((best, p) => (beats(p.card, best.card) ? p : best));

/** You must follow the suit that was led if you can. Jokers count as spades. */
export function legal(hand: Card[], led: Suit | undefined): Card[] {
  const same = hand.filter((c) => c.suit === led);
  return same.length ? same : hand;
}

/** Sorts a hand so red and black suits alternate, with trumps at the right unless that would put two red suits together. */
export function sortHand(hand: Card[]): Card[] {
  const has = (suit: Suit) => hand.some((c) => c.suit === suit);
  const order: Suit[] = has('clubs') ? ['diamonds', 'clubs', 'hearts', 'spades'] : has('diamonds') ? ['diamonds', 'spades', 'hearts'] : ['hearts', 'spades'];
  // Without diamonds or hearts, the red suit left goes between the black ones.
  if (has('clubs') && !has('hearts')) order.splice(0, 2, 'clubs', 'diamonds');
  return [...hand].sort((a, b) => order.indexOf(a.suit) - order.indexOf(b.suit) || a.rank - b.rank);
}

/** The bid the dealer can't make, because the bids would add up to the number of tricks. */
export function barredBid(cards: number, players: number, bids: Record<string, number>): number | null {
  const made = Object.values(bids);
  const rest = cards - made.reduce((a, b) => a + b, 0);
  return cards > 1 && made.length === players - 1 && rest >= 0 ? rest : null;
}

function deal(s: State, rng: Rng) {
  const deck = buildDeck(), cards = cardsIn(s.round, s.top);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  s.hands = Object.fromEntries(s.order.map((p) => [p, deck.splice(0, cards)]));
  s.won = Object.fromEntries(s.order.map((p) => [p, 0]));
  s.bids = {};
  s.trick = [];
  s.gone = [];
  s.phase = 'bid';
  // The player after the dealer gets the first card, so they bid first and the dealer bids last.
  s.turn = (s.dealer + 1) % s.order.length;
}

function finishTrick(s: State, rng: Rng) {
  const { player: winner } = winning(s.trick);
  s.won[winner] += 1;
  s.gone.push(...s.trick.map((p) => p.card.id));
  const endsRound = !s.hands[winner].length;
  s.last = { n: ++s.tricks, round: s.round, plays: s.trick, winner, endsRound };
  s.trick = [];
  s.turn = s.order.indexOf(winner);
  if (!endsRound) return;

  const results = Object.fromEntries(s.order.map((p) => [p, { bid: s.bids[p], won: s.won[p], points: points(s.bids[p], s.won[p]) }]));
  for (const p of s.order) s.scores[p] += results[p].points;
  s.history.push({ round: s.round, cards: cardsIn(s.round, s.top), dealer: s.order[s.dealer], results });
  s.redealt = null;
  if (s.round + 1 < roundCount(s.top)) {
    s.round += 1;
    s.dealer = (s.dealer + 1) % s.order.length;
    return deal(s, rng);
  }
  const best = Math.max(...s.order.map((p) => s.scores[p]));
  s.phase = 'over';
  s.winners = s.order.filter((p) => s.scores[p] === best);
  s.reason = s.winners.length > 1 ? `tied on ${best} points` : `had the most points, ${best}`;
}

export const river: GameDef<State> = {
  id: 'river',

  setup(players, rng, _previous, options) {
    const s: State = {
      order: [...players], top: Math.min(options?.top ?? DEFAULT_TOP, topLimit(players.length)), round: 0, dealer: rng(players.length),
      hands: {}, bids: {}, won: {}, scores: Object.fromEntries(players.map((p) => [p, 0])), phase: 'bid', turn: 0,
      trick: [], gone: [], tricks: 0, last: null, history: [], redealt: null, winners: [], reason: '',
    };
    deal(s, rng);
    return s;
  },

  act(prev, player, action, rng) {
    const s = structuredClone(prev);
    if (s.phase === 'over') throw new GameError('This game is over.');
    if (!s.order.includes(player)) throw new GameError('You are not in this game.');
    if (s.order[s.turn] !== player) throw new GameError('Wait for your turn.');

    if (action?.type === 'bid') {
      if (s.phase !== 'bid') throw new GameError('Bidding is over for this round.');
      const cards = cardsIn(s.round, s.top), { bid } = action;
      if (!Number.isInteger(bid) || bid < 0 || bid > cards) throw new GameError(`Bid a number from 0 to ${cards}.`);
      if (bid === barredBid(cards, s.order.length, s.bids)) throw new GameError(`The dealer can’t bid ${bid} here, because the bids would add up to ${cards}.`);
      s.bids[player] = bid;
      s.turn = (s.turn + 1) % s.order.length;
      if (Object.keys(s.bids).length < s.order.length) return s;
      if (Object.values(s.bids).every((b) => b === 0)) {
        // Nobody wants a trick, so the same dealer deals the same round again.
        s.redealt = ALL_ZERO;
        deal(s, rng);
        return s;
      }
      // The highest bid leads. On a tie it is whoever said it first, and bidding ends back where it started.
      const bidders = s.order.map((_, i) => (s.turn + i) % s.order.length);
      s.turn = bidders.reduce((best, i) => (s.bids[s.order[i]] > s.bids[s.order[best]] ? i : best));
      s.phase = 'play';
      return s;
    }
    if (action?.type !== 'play') throw new GameError('Unknown move.');
    if (s.phase !== 'play') throw new GameError('Everyone bids before the first card.');
    const hand = s.hands[player], card = hand.find((c) => c.id === action.cardId), led = s.trick[0]?.card.suit;
    if (!card) throw new GameError('That card is not in your hand.');
    if (!legal(hand, led).includes(card)) throw new GameError(`You have to follow suit: play ${led === 'spades' ? 'a spade or a joker' : `one of your ${led}`}.`);
    s.hands[player] = hand.filter((c) => c !== card);
    s.trick.push({ player, card });
    if (s.trick.length === s.order.length) finishTrick(s, rng);
    else s.turn = (s.turn + 1) % s.order.length;
    return s;
  },

  leave(prev, player, rng) {
    const s = structuredClone(prev), index = s.order.indexOf(player);
    if (index < 0 || s.phase === 'over') return s;
    s.order.splice(index, 1);
    if (s.order.length === 1) {
      s.phase = 'over';
      s.winners = [...s.order];
      s.reason = 'is the last one at the table';
      return s;
    }
    // Bids no longer fit the table, so the same round is dealt again. If the dealer left, the next player deals.
    if (index < s.dealer) s.dealer -= 1;
    s.dealer %= s.order.length;
    s.last = null;
    s.redealt = player;
    deal(s, rng);
    return s;
  },

  view(s, viewer) {
    const hand = (viewer && s.hands[viewer]) || [], cards = cardsIn(s.round, s.top);
    const mine = s.phase !== 'over' && s.order[s.turn] === viewer;
    return {
      order: s.order, top: s.top, round: s.round, cards, dealer: s.order[s.dealer], phase: s.phase, hand,
      playable: mine && s.phase === 'play' ? legal(hand, s.trick[0]?.card.suit).map((c) => c.id) : [],
      barred: mine && s.phase === 'bid' ? barredBid(cards, s.order.length, s.bids) : null,
      bids: s.bids, won: s.won, scores: s.scores, trick: s.trick, gone: s.gone, last: s.last, history: s.history, redealt: s.redealt,
    } satisfies RiverView;
  },

  turn: (s) => (s.phase === 'over' ? null : s.order[s.turn]),
  result: (s) => (s.phase === 'over' ? { winners: s.winners, reason: s.reason } : null),
};

export type RiverView = Pick<State, 'order' | 'top' | 'round' | 'phase' | 'bids' | 'won' | 'scores' | 'trick' | 'gone' | 'last' | 'history' | 'redealt'> & {
  cards: number; dealer: string; hand: Card[]; playable: number[]; barred: number | null;
};

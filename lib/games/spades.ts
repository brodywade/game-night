import { GameError, type GameDef, type Rng } from './types.ts';
import { DEFAULT_GOAL } from './catalog.ts';
import { beats, buildDeck, type Card, type Suit } from './river.ts';

/** Seats are numbered 0 to 3 clockwise. Partners sit across: 0 and 2 against 1 and 3. */
export type Play = { seat: number; card: Card };
export type TeamScore = { points: number; bags: number; penalty: boolean };
export type HandScore = { hand: number; dealer: number; bids: number[]; won: number[]; teams: TeamScore[]; totals: number[] };
export type Trick = { n: number; hand: number; plays: Play[]; winner: number; endsHand: boolean };

export const SEATS = 4, TRICKS = 13, NIL = 100, BAG_LIMIT = 10, FLOOR = -200;
export const teamOf = (seat: number) => seat % 2;
/** The usual 52 cards. The jokers come last in the other game's deck. */
export const deck52 = () => buildDeck().slice(0, 52);

type State = {
  /** Who sits in each seat. */
  order: string[];
  goal: number;
  /** Counts from 0. */
  hand: number;
  dealer: number;
  hands: Card[][];
  bids: (number | null)[];
  won: number[];
  /** Whether a spade has been played this hand, so spades may be led. */
  broken: boolean;
  /** Suits each seat has shown they don't have. */
  voids: Suit[][];
  scores: number[];
  bags: number[];
  phase: 'bid' | 'play' | 'over';
  turn: number;
  trick: Play[];
  /** Cards played in this hand's finished tricks. */
  gone: number[];
  /** Tricks finished in the whole game. */
  tricks: number;
  last: Trick | null;
  history: HandScore[];
  /** The latest bot to take over from someone who left. */
  sub: { from: string; to: string } | null;
  winners: string[];
  reason: string;
};

export const winning = (plays: Play[]) => plays.reduce((best, p) => (beats(p.card, best.card) ? p : best));

/** Follow suit if you can. Spades can't be led until one has been played, unless they are all you have. */
export function legal(hand: Card[], led: Suit | undefined, broken: boolean): Card[] {
  const some = hand.filter((c) => (led ? c.suit === led : broken || c.suit !== 'spades'));
  return some.length ? some : hand;
}

/** Scores one team's hand. `bags` is how many they already had. */
export function scoreTeam(bids: [number, number], won: [number, number], bags: number): TeamScore {
  let points = 0, contract = 0, took = 0, extra = 0;
  bids.forEach((bid, i) => {
    if (bid) {
      contract += bid;
      took += won[i];
    } else {
      points += won[i] ? -NIL : NIL;
      // A failed nil doesn't help the partner's bid, but its tricks are still bags.
      extra += won[i];
    }
  });
  if (took >= contract) {
    points += contract * 10;
    extra += took - contract;
  } else points -= contract * 10;
  points += extra;
  const penalty = bags + extra >= BAG_LIMIT;
  return { points: penalty ? points - 100 : points, bags: penalty ? bags + extra - BAG_LIMIT : bags + extra, penalty };
}

function deal(s: State, rng: Rng) {
  const deck = deck52();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  s.hands = s.order.map(() => deck.splice(0, TRICKS));
  s.bids = s.order.map(() => null);
  s.won = s.order.map(() => 0);
  s.voids = s.order.map(() => []);
  s.broken = false;
  s.trick = [];
  s.gone = [];
  s.phase = 'bid';
  s.turn = (s.dealer + 1) % SEATS;
}

function finishTrick(s: State, rng: Rng) {
  const { seat: winner } = winning(s.trick);
  s.won[winner] += 1;
  s.gone.push(...s.trick.map((p) => p.card.id));
  const endsHand = !s.hands[winner].length;
  s.last = { n: ++s.tricks, hand: s.hand, plays: s.trick, winner, endsHand };
  s.trick = [];
  s.turn = winner;
  if (!endsHand) return;

  const bids = s.bids as number[];
  const teams = [0, 1].map((t) => scoreTeam([bids[t], bids[t + 2]], [s.won[t], s.won[t + 2]], s.bags[t]));
  s.scores = s.scores.map((score, t) => score + teams[t].points);
  s.bags = teams.map((t) => t.bags);
  s.history.push({ hand: s.hand, dealer: s.dealer, bids, won: s.won, teams, totals: [...s.scores] });
  const [a, b] = s.scores;
  // Level scores play another hand, so there is always one winning team.
  if (a === b || (Math.max(a, b) < s.goal && Math.min(a, b) > FLOOR)) {
    s.hand += 1;
    s.dealer = (s.dealer + 1) % SEATS;
    s.sub = null;
    return deal(s, rng);
  }
  const team = a > b ? 0 : 1;
  s.phase = 'over';
  s.winners = s.order.filter((_, i) => teamOf(i) === team);
  s.reason = `${s.scores[team] >= s.goal ? `reached ${s.goal} points` : 'came out ahead'}, ${s.scores[team]} to ${s.scores[1 - team]}`.replace(/-/g, '−');
}

export const spades: GameDef<State> = {
  id: 'spades',

  setup(players, rng, _previous, options) {
    const s: State = {
      order: [...players], goal: options?.goal ?? DEFAULT_GOAL, hand: 0, dealer: rng(SEATS), hands: [], bids: [], won: [], broken: false, voids: [],
      scores: [0, 0], bags: [0, 0], phase: 'bid', turn: 0, trick: [], gone: [], tricks: 0, last: null, history: [], sub: null, winners: [], reason: '',
    };
    deal(s, rng);
    return s;
  },

  act(prev, player, action, rng) {
    const s = structuredClone(prev), seat = s.order.indexOf(player);
    if (s.phase === 'over') throw new GameError('This game is over.');
    if (seat < 0) throw new GameError('You are not in this game.');
    if (s.turn !== seat) throw new GameError('Wait for your turn.');

    if (action?.type === 'bid') {
      if (s.phase !== 'bid') throw new GameError('Bidding is over for this hand.');
      const { bid } = action;
      if (!Number.isInteger(bid) || bid < 0 || bid > TRICKS) throw new GameError(`Bid nil, or a number from 1 to ${TRICKS}.`);
      s.bids[seat] = bid;
      // The player after the dealer bids first and also leads, so the turn comes back to them.
      s.turn = (seat + 1) % SEATS;
      if (s.bids.every((b) => b !== null)) s.phase = 'play';
      return s;
    }
    if (action?.type !== 'play') throw new GameError('Unknown move.');
    if (s.phase !== 'play') throw new GameError('Everyone bids before the first card.');
    const hand = s.hands[seat], card = hand.find((c) => c.id === action.cardId), led = s.trick[0]?.card.suit;
    if (!card) throw new GameError('That card is not in your hand.');
    if (!legal(hand, led, s.broken).includes(card))
      throw new GameError(led ? `You have to follow suit: play one of your ${led}.` : 'You can’t lead a spade until one has been played.');
    s.hands[seat] = hand.filter((c) => c !== card);
    s.trick.push({ seat, card });
    if (led && card.suit !== led && !s.voids[seat].includes(led)) s.voids[seat].push(led);
    if (card.suit === 'spades') s.broken = true;
    if (s.trick.length === SEATS) finishTrick(s, rng);
    else s.turn = (seat + 1) % SEATS;
    return s;
  },

  /** Only used when nobody is left to play on with. Otherwise a bot takes the seat. */
  leave(prev, player) {
    const s = structuredClone(prev), seat = s.order.indexOf(player);
    if (seat < 0 || s.phase === 'over') return s;
    s.phase = 'over';
    s.winners = s.order.filter((_, i) => teamOf(i) !== teamOf(seat));
    s.reason = 'the other team left';
    return s;
  },

  replace(prev, player, sub) {
    const s = structuredClone(prev), seat = s.order.indexOf(player);
    if (seat < 0) return s;
    s.order[seat] = sub;
    s.sub = { from: player, to: sub };
    return s;
  },

  view(s, viewer) {
    const seat = viewer ? s.order.indexOf(viewer) : -1, hand = s.hands[seat] ?? [];
    return {
      order: s.order, goal: s.goal, hand: s.hand, dealer: s.dealer, phase: s.phase, turn: s.turn, seat, cards: hand,
      playable: s.phase === 'play' && s.turn === seat ? legal(hand, s.trick[0]?.card.suit, s.broken).map((c) => c.id) : [],
      bids: s.bids, won: s.won, broken: s.broken, voids: s.voids, scores: s.scores, bags: s.bags,
      trick: s.trick, gone: s.gone, last: s.last, history: s.history, sub: s.sub,
    } satisfies SpadesView;
  },

  turn: (s) => (s.phase === 'over' ? null : s.order[s.turn]),
  result: (s) => (s.phase === 'over' ? { winners: s.winners, reason: s.reason } : null),
};

export type SpadesView = Omit<State, 'hands' | 'tricks' | 'winners' | 'reason'> & {
  /** The viewer's seat, or -1 for someone watching. */
  seat: number; cards: Card[]; playable: number[];
};

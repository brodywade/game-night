import { GameError, type GameDef, type Rng } from './types.ts';

export type Color = 'red' | 'yellow' | 'green' | 'blue';
export type Card = { id: number; color: Color | null; kind: string };
export type LogEntry = { n: number; player: string; type: string; card?: Card; color?: Color; target?: string; count?: number };

export type State = {
  order: string[];
  hands: Record<string, Card[]>;
  deck: Card[];
  discard: Card[];
  color: Color;
  dir: 1 | -1;
  turn: number;
  /** Card just drawn that may still be played this turn. */
  drawn: number | null;
  /** Player holding one card who has not called it yet. */
  exposed: string | null;
  /** When they became exposed. Missing in rounds started before this existed. */
  exposedAt?: number;
  winner: string | null;
  reason: string;
  log: LogEntry[];
};

export const COLORS: Color[] = ['red', 'yellow', 'green', 'blue'];
const HAND_SIZE = 7;
/** Head start to call "last card" before anyone else may catch you. */
export const CATCH_DELAY_MS = 2000;

export function buildDeck(): Card[] {
  const cards: Omit<Card, 'id'>[] = [];
  for (const color of COLORS) {
    cards.push({ color, kind: '0' });
    for (const kind of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'])
      cards.push({ color, kind }, { color, kind });
  }
  for (let i = 0; i < 4; i++) cards.push({ color: null, kind: 'wild' }, { color: null, kind: 'wild4' });
  return cards.map((c, id) => ({ id, ...c }));
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const catchIn = (s: State) => (s.exposed ? Math.max(0, (s.exposedAt ?? 0) + CATCH_DELAY_MS - Date.now()) : 0);
const top = (s: State) => s.discard[s.discard.length - 1];

export function canPlay(s: Pick<State, 'color' | 'discard'>, hand: Card[], card: Card): boolean {
  if (card.kind === 'wild') return true;
  // A Wild +4 is only legal when nothing in hand matches the current color.
  if (card.kind === 'wild4') return !hand.some((c) => c.color === s.color);
  return card.color === s.color || card.kind === s.discard[s.discard.length - 1].kind;
}

function drawCards(s: State, player: string, count: number, rng: Rng): Card[] {
  const got: Card[] = [];
  while (got.length < count) {
    if (!s.deck.length) {
      if (s.discard.length < 2) break; // every other card is in someone's hand
      const keep = top(s);
      s.deck = shuffle(s.discard.slice(0, -1), rng);
      s.discard = [keep];
    }
    got.push(s.deck.pop()!);
  }
  s.hands[player].push(...got);
  return got;
}

function advance(s: State, steps = 1) {
  const n = s.order.length;
  s.turn = (((s.turn + s.dir * steps) % n) + n) % n;
  s.drawn = null;
}

function log(s: State, entry: Omit<LogEntry, 'n'>) {
  s.log = [...s.log, { n: (s.log.at(-1)?.n ?? 0) + 1, ...entry }].slice(-12);
}

export const lastCard: GameDef<State> = {
  id: 'last-card',

  setup(players, rng) {
    const order = shuffle(players, rng);
    const deck = shuffle(buildDeck(), rng);
    const hands = Object.fromEntries(order.map((p) => [p, deck.splice(-HAND_SIZE)]));
    // Open on a plain number so nobody is penalised before their first turn.
    const first = deck.findLastIndex((c) => /^\d$/.test(c.kind));
    const [start] = deck.splice(first, 1);
    return {
      order, hands, deck, discard: [start], color: start.color!, dir: 1, turn: 0,
      drawn: null, exposed: null, winner: null, reason: '', log: [],
    };
  },

  act(prev, player, action, rng) {
    const s = structuredClone(prev);
    const hand = s.hands[player];
    if (s.winner) throw new GameError('This round is over.');
    if (!s.order.includes(player)) throw new GameError('You are not in this round.');

    if (action?.type === 'call') {
      if (s.exposed !== player) throw new GameError('Nothing to call right now.');
      s.exposed = null;
      log(s, { player, type: 'call' });
      return s;
    }
    if (action?.type === 'catch') {
      const target = s.exposed;
      if (!target || target === player) throw new GameError('Too late, nobody to catch.');
      if (catchIn(s) > 0) throw new GameError('Too soon, give them a moment to call it.');
      const count = drawCards(s, target, 2, rng).length;
      s.exposed = null;
      log(s, { player, type: 'catch', target, count });
      return s;
    }

    if (s.order[s.turn] !== player) throw new GameError('Wait for your turn.');

    if (action?.type === 'draw') {
      if (s.drawn !== null) throw new GameError('You already drew. Play it or pass.');
      s.exposed = null;
      const [card] = drawCards(s, player, 1, rng);
      log(s, { player, type: 'draw', count: card ? 1 : 0 });
      if (card && canPlay(s, hand, card)) s.drawn = card.id;
      else advance(s);
      return s;
    }
    if (action?.type === 'pass') {
      if (s.drawn === null) throw new GameError('Draw a card first.');
      log(s, { player, type: 'pass' });
      advance(s);
      return s;
    }
    if (action?.type !== 'play') throw new GameError('Unknown move.');

    const index = hand.findIndex((c) => c.id === action.cardId);
    const card = hand[index];
    if (!card) throw new GameError('That card is not in your hand.');
    if (s.drawn !== null && s.drawn !== card.id) throw new GameError('You can only play the card you just drew.');
    if (!canPlay(s, hand, card))
      throw new GameError(card.kind === 'wild4' ? 'Wild +4 only works when you have no matching color.' : 'That card does not match.');
    if (!card.color && !COLORS.includes(action.color)) throw new GameError('Pick a color.');

    hand.splice(index, 1);
    s.discard.push(card);
    s.color = card.color ?? action.color;
    s.exposed = null;
    log(s, { player, type: 'play', card, color: s.color });

    if (!hand.length) {
      s.winner = player;
      s.reason = 'played their last card';
      return s;
    }
    if (hand.length === 1) {
      if (action.call === true) log(s, { player, type: 'call' });
      else {
        s.exposed = player;
        s.exposedAt = Date.now();
      }
    }

    const next = () => s.order[(((s.turn + s.dir) % s.order.length) + s.order.length) % s.order.length];
    if (card.kind === 'reverse') {
      s.dir = s.dir === 1 ? -1 : 1;
      // With two players a reverse works as a skip.
      advance(s, s.order.length === 2 ? 2 : 1);
    } else if (card.kind === 'skip') {
      log(s, { player, type: 'skip', target: next() });
      advance(s, 2);
    } else if (card.kind === 'draw2' || card.kind === 'wild4') {
      const target = next();
      const count = drawCards(s, target, card.kind === 'draw2' ? 2 : 4, rng).length;
      log(s, { player, type: 'penalty', target, count });
      advance(s, 2);
    } else advance(s);
    return s;
  },

  leave(prev, player) {
    const s = structuredClone(prev);
    const index = s.order.indexOf(player);
    if (index < 0 || s.winner) return s;
    s.deck.unshift(...s.hands[player]);
    delete s.hands[player];
    s.order.splice(index, 1);
    if (index === s.turn) {
      if (s.dir === -1) s.turn -= 1;
      s.drawn = null;
    } else if (index < s.turn) s.turn -= 1;
    s.turn = (s.turn + s.order.length) % s.order.length;
    if (s.exposed === player) s.exposed = null;
    log(s, { player, type: 'leave' });
    if (s.order.length === 1) {
      s.winner = s.order[0];
      s.reason = 'is the last one at the table';
    }
    return s;
  },

  view(s, viewer) {
    const hand = (viewer && s.hands[viewer]) || [];
    const myTurn = !s.winner && viewer !== null && s.order[s.turn] === viewer;
    return {
      order: s.order,
      counts: Object.fromEntries(s.order.map((p) => [p, s.hands[p].length])),
      hand,
      playable: myTurn ? hand.filter((c) => (s.drawn === null || s.drawn === c.id) && canPlay(s, hand, c)).map((c) => c.id) : [],
      top: top(s),
      color: s.color,
      dir: s.dir,
      drawn: myTurn ? s.drawn : null,
      exposed: s.exposed,
      // Time left rather than a timestamp, so players' clocks don't have to agree.
      catchIn: catchIn(s),
      deckCount: s.deck.length,
      log: s.log,
    };
  },

  turn: (s) => (s.winner ? null : s.order[s.turn]),
  result: (s) => (s.winner ? { winners: [s.winner], reason: s.reason } : null),
};

export type LastCardView = {
  order: string[]; counts: Record<string, number>; hand: Card[]; playable: number[]; top: Card; color: Color;
  dir: 1 | -1; drawn: number | null; exposed: string | null; catchIn: number; deckCount: number; log: LogEntry[];
};

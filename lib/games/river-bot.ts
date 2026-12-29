import { ALL_ZERO, barredBid, beats, buildDeck, legal, points, type Card, type RiverView, type Suit } from './river.ts';
import type { Rng } from './types.ts';

const deck = buildDeck();
/** Roughly how many card plays a bot imagines before each decision. Takes a small fraction of a second. */
const EFFORT = 150_000;

/** Bidding 0 after everyone else did deals the round again. A fresh round earns a bot about this much. */
const REDEAL_WORTH = 8;

/** Rough chance that a card takes a trick. */
function strength({ suit, rank }: Card): number {
  if (suit === 'spades') return Math.min(1, 0.35 + 0.045 * (rank - 2));
  return { 14: 0.75, 13: 0.5, 12: 0.25, 11: 0.1 }[rank] ?? 0.03;
}
const lowest = (cards: Card[]) => cards.reduce((a, b) => (strength(b) - strength(a) || b.rank - a.rank) < 0 ? b : a);
const highest = (cards: Card[]) => cards.reduce((a, b) => (strength(b) - strength(a) || b.rank - a.rank) > 0 ? b : a);

/** A sensible quick choice: go for the trick while you still need some, duck otherwise. */
function quick(hand: Card[], led: Suit | undefined, best: Card | null, need: number, isLast: boolean): Card {
  const options = legal(hand, led);
  if (options.length === 1) return options[0];
  if (!best) return need > 0 ? highest(options) : lowest(options);
  const wins = options.filter((c) => beats(c, best)), loses = options.filter((c) => !beats(c, best));
  if (need > 0) return !wins.length ? lowest(loses) : isLast ? lowest(wins) : highest(wins);
  return loses.length ? highest(loses) : isLast ? highest(wins) : lowest(wins);
}

/** Plays a round to the end and returns how many tricks player 0 took in it. */
function playOut(hands: Card[][], need: number[], trick: { who: number; card: Card }[], turn: number, first: Card | null): number {
  const n = hands.length;
  let took = 0, best = trick.length ? trick.reduce((a, b) => (beats(b.card, a.card) ? b : a)) : null;
  let count = trick.length, led: Suit | undefined = trick[0]?.card.suit;
  while (count || hands[turn].length) {
    const hand = hands[turn];
    const card: Card = turn === 0 && first ? first : quick(hand, led, best?.card ?? null, need[turn], count === n - 1);
    if (turn === 0) first = null;
    hand.splice(hand.indexOf(card), 1);
    led ??= card.suit;
    if (!best || beats(card, best.card)) best = { who: turn, card };
    turn = (turn + 1) % n;
    if (++count < n) continue;
    turn = best.who;
    need[turn] -= 1;
    if (turn === 0) took += 1;
    best = null;
    led = undefined;
    count = 0;
  }
  return took;
}

/** Deals the cards nobody has seen to the other players, `sizes[i]` each. */
function imagine(unseen: Card[], hand: Card[], sizes: number[], rng: Rng): Card[][] {
  let at = 0;
  return sizes.map((size, who) => {
    if (!who) return [...hand];
    for (let end = at + size, i = at; i < end; i++) {
      const j = i + rng(unseen.length - i);
      [unseen[i], unseen[j]] = [unseen[j], unseen[i]];
    }
    return unseen.slice(at, at += size);
  });
}

/** What a result is worth, leaning towards near misses so bots don't give up on a lost round. */
const worth = (bid: number, won: number) => points(bid, won) - Math.abs(bid - won) * 0.5;

const bestOf = <T,>(options: T[], total: (option: T) => number) => {
  let best = options[0], top = -Infinity;
  for (const option of options) {
    const score = total(option);
    if (score > top) [best, top] = [option, score];
  }
  return best;
};

export function chooseBid(v: RiverView, me: string, rng: Rng): number {
  const n = v.order.length, at = v.order.indexOf(me), seats = v.order.map((_, i) => v.order[(at + i) % n]);
  const unseen = deck.filter((c) => !v.hand.some((h) => h.id === c.id)), sizes = seats.map(() => v.cards);
  const firstBidder = (seats.indexOf(v.dealer) + 1) % n;
  const guess = Math.round(v.hand.reduce((sum, c) => sum + strength(c), 0));
  const barred = barredBid(v.cards, n, v.bids);
  const options = Array.from({ length: v.cards + 1 }, (_, i) => i).filter((b) => b !== barred && Math.abs(b - guess) <= 5);
  const samples = Math.max(12, Math.min(400, Math.floor(EFFORT / (options.length * n * v.cards))));
  const totals = new Map(options.map((b) => [b, 0]));
  for (let k = 0; k < samples; k++) {
    const hands = imagine(unseen, v.hand, sizes, rng);
    // Players who haven't bid yet are taken to split the tricks nobody has claimed.
    const power = hands.map((h) => h.reduce((sum, c) => sum + strength(c), 0));
    const open = seats.map((p, i) => (i && !(p in v.bids) ? power[i] : 0)), sum = open.reduce((a, b) => a + b, 0) + power[0];
    const left = Math.max(0, v.cards - Object.values(v.bids).reduce((a, b) => a + b, 0));
    const others = seats.map((p, i) => v.bids[p] ?? Math.round((open[i] / sum) * left));
    for (const bid of options) {
      const bids = [bid, ...others.slice(1)];
      let leader = firstBidder;
      for (let i = 1; i < n; i++) if (bids[(firstBidder + i) % n] > bids[leader]) leader = (firstBidder + i) % n;
      totals.set(bid, totals.get(bid)! + worth(bid, playOut(hands.map((h) => [...h]), bids, [], leader, null)));
    }
  }
  const redeals = Object.keys(v.bids).length === n - 1 && Object.values(v.bids).every((b) => b === 0);
  return bestOf(options, (b) => (redeals && b === 0 ? REDEAL_WORTH * samples : totals.get(b)!));
}

export function chooseCard(v: RiverView, me: string, rng: Rng): number {
  const options = v.hand.filter((c) => v.playable.includes(c.id));
  if (options.length === 1) return options[0].id;
  const n = v.order.length, at = v.order.indexOf(me), seats = v.order.map((_, i) => v.order[(at + i) % n]);
  const known = new Set([...v.hand.map((c) => c.id), ...v.gone, ...v.trick.map((p) => p.card.id)]);
  const unseen = deck.filter((c) => !known.has(c.id)), trick = v.trick.map((p) => ({ who: seats.indexOf(p.player), card: p.card }));
  const sizes = seats.map((_, i) => v.hand.length - (trick.some((t) => t.who === i) ? 1 : 0));
  const samples = Math.max(12, Math.min(400, Math.floor(EFFORT / (options.length * n * v.hand.length))));
  const totals = new Map(options.map((c) => [c, 0]));
  for (let k = 0; k < samples; k++) {
    const hands = imagine(unseen, v.hand, sizes, rng);
    for (const card of options) {
      const won = v.won[me] + playOut(hands.map((h) => [...h]), seats.map((p) => v.bids[p] - v.won[p]), trick, 0, card);
      totals.set(card, totals.get(card)! + worth(v.bids[me], won));
    }
  }
  return bestOf(options, (c) => totals.get(c)!).id;
}

export const riverBot = {
  /** Leaves everyone time to see who took the trick, and how the round was scored. */
  wait(v: RiverView, me: string, turn: string | null): number | null {
    if (turn !== me) return null;
    if (v.phase === 'bid' && v.redealt === ALL_ZERO && !Object.keys(v.bids).length) return 3000;
    if (v.phase === 'bid') return v.history.length && !Object.keys(v.bids).length ? 5600 : 1100;
    return !v.trick.length && v.last?.round === v.round ? 2100 : 1000;
  },
  move: (v: RiverView, me: string, _turn: string | null, rng: Rng) =>
    (v.phase === 'bid' ? { type: 'bid', bid: chooseBid(v, me, rng) } : { type: 'play', cardId: chooseCard(v, me, rng) }),
};

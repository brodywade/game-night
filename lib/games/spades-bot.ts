import { beats, type Card, type Suit } from './river.ts';
import { deck52, legal, scoreTeam, SEATS, teamOf, TRICKS, type Play, type SpadesView } from './spades.ts';
import type { Rng } from './types.ts';

const deck = deck52();
/** Roughly how many card plays a bot imagines before each decision. Takes a small fraction of a second. */
const EFFORT = 150_000;
/** Nil looks easier in the bot's head than at the table, where opponents go after it. */
const NIL_CAUTION = 45;

/** Rough chance that a card takes a trick. Adds up to about 13 over the whole deck. */
function strength({ suit, rank }: Card): number {
  if (suit === 'spades') return { 14: 1, 13: 0.95, 12: 0.85, 11: 0.7, 10: 0.6, 9: 0.5, 8: 0.45, 7: 0.4, 6: 0.35 }[rank] ?? 0.3;
  return { 14: 0.9, 13: 0.65, 12: 0.35, 11: 0.1 }[rank] ?? 0.01;
}
const power = (hand: Card[]) => hand.reduce((sum, c) => sum + strength(c), 0);
const order = (c: Card) => (c.suit === 'spades' ? 100 : 0) + c.rank;
const lowest = (cards: Card[]) => cards.reduce((a, b) => (order(b) < order(a) ? b : a));
const highest = (cards: Card[]) => cards.reduce((a, b) => (order(b) > order(a) ? b : a));

type Table = { hands: Card[][]; bids: number[]; won: number[]; trick: Play[]; turn: number; broken: boolean };

/** A sensible quick choice, used for everyone while imagining the rest of a hand. */
function quick(t: Table, best: Play | null): Card {
  const me = t.turn, mate = (me + 2) % SEATS, { bids, won } = t;
  const options = legal(t.hands[me], t.trick[0]?.card.suit, t.broken);
  if (options.length === 1) return options[0];
  const isLast = t.trick.length === SEATS - 1, left = t.hands[me].length;
  const need = (seat: number) => bids[seat] + bids[(seat + 2) % SEATS]
    - (bids[seat] ? won[seat] : 0) - (bids[(seat + 2) % SEATS] ? won[(seat + 2) % SEATS] : 0);
  const nil = (seat: number) => !bids[seat] && !won[seat];
  const wins = best ? options.filter((c) => beats(c, best.card)) : options, loses = options.filter((c) => !wins.includes(c));

  if (nil(me)) return !best ? lowest(options) : loses.length ? highest(loses) : lowest(wins);
  if (best && nil(mate) && best.seat === mate && wins.length) return isLast ? lowest(wins) : highest(wins);
  // Win tricks to make the bid, or to stop the other team making theirs. After that, avoid bags.
  const hungry = need(me) > 0 || nil(mate) || (need((me + 1) % SEATS) > 0 && left - need((me + 1) % SEATS) <= 1);
  if (!best) return hungry ? highest(options) : lowest(options);
  // An opponent's nil is worth breaking: stay under it if possible.
  if (best.seat !== mate && nil(best.seat) && loses.length) return highest(loses);
  if (!hungry) return loses.length ? highest(loses) : isLast ? highest(wins) : lowest(wins);
  if (best.seat === mate && (isLast || strength(best.card) > 0.6)) return loses.length ? lowest(loses) : lowest(wins);
  return !wins.length ? lowest(loses) : isLast || wins.every((c) => c.suit === 'spades') ? lowest(wins) : highest(wins);
}

/** Plays a hand to the end, starting with `first`, and leaves the tricks taken in `t.won`. */
function playOut(t: Table, first: Card | null) {
  let best: Play | null = null;
  for (const p of t.trick) if (!best || beats(p.card, best.card)) best = p;
  while (t.trick.length || t.hands[t.turn].length) {
    const hand = t.hands[t.turn], card = first ?? quick(t, best), play = { seat: t.turn, card };
    first = null;
    hand.splice(hand.indexOf(card), 1);
    t.trick.push(play);
    if (card.suit === 'spades') t.broken = true;
    if (!best || beats(card, best.card)) best = play;
    t.turn = (t.turn + 1) % SEATS;
    if (t.trick.length < SEATS) continue;
    t.turn = best.seat;
    t.won[t.turn] += 1;
    t.trick = [];
    best = null;
  }
}

/** Deals the cards nobody has seen to the other seats, respecting suits they are known to be out of. */
function imagine(unseen: Card[], v: SpadesView, sizes: number[], rng: Rng): Card[][] {
  const hands: Card[][] = sizes.map((_, i) => (i === v.seat ? [...v.cards] : []));
  const others = [0, 1, 2, 3].filter((i) => i !== v.seat), room = [...sizes];
  const can = (i: number, suit: Suit) => !v.voids[i].includes(suit);
  const choices = (c: Card) => others.filter((i) => can(i, c.suit)).length;
  for (let i = unseen.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [unseen[i], unseen[j]] = [unseen[j], unseen[i]];
  }
  // Cards that fit the fewest seats go first, so the rest nearly always still fit.
  for (const card of [...unseen].sort((a, b) => choices(a) - choices(b))) {
    const open = others.filter((i) => room[i] > 0), fits = open.filter((i) => can(i, card.suit)), from = fits.length ? fits : open;
    let pick = rng(from.reduce((sum, i) => sum + room[i], 0));
    const seat = from.find((i) => (pick -= room[i]) < 0)!;
    hands[seat].push(card);
    room[seat] -= 1;
  }
  return hands;
}

/** How good a finished hand is for `team`. Bags count against it, since ten of them cost 100. */
function worth(bids: number[], won: number[], v: SpadesView, team: number): number {
  const [us, them] = [team, 1 - team].map((t) => {
    const r = scoreTeam([bids[t], bids[t + 2]], [won[t], won[t + 2]], 0);
    const bags = r.bags + (r.penalty ? 10 : 0);
    return (r.penalty ? r.points + 100 : r.points) - bags * (v.bags[t] + bags >= 10 ? 12 : 8);
  });
  return us - them;
}

function bestOf<T>(options: T[], total: (option: T) => number): T {
  return options.reduce((a, b) => (total(b) > total(a) ? b : a));
}

export function chooseBid(v: SpadesView, rng: Rng): number {
  const unseen = deck.filter((c) => !v.cards.some((h) => h.id === c.id)), sizes = v.bids.map(() => TRICKS);
  const guess = Math.max(1, Math.round(power(v.cards)));
  const options = [0, ...Array.from({ length: TRICKS }, (_, i) => i + 1).filter((b) => Math.abs(b - guess) <= 2)];
  const samples = Math.min(300, Math.floor(EFFORT / (options.length * 52))), totals = new Map(options.map((b) => [b, 0]));
  for (let k = 0; k < samples; k++) {
    const hands = imagine(unseen, v, sizes, rng);
    const others = v.bids.map((b, i) => b ?? Math.max(1, Math.floor(power(hands[i]))));
    for (const bid of options) {
      const bids = others.map((b, i) => (i === v.seat ? bid : b));
      const t: Table = { hands: hands.map((h) => [...h]), bids, won: [0, 0, 0, 0], trick: [], turn: (v.dealer + 1) % SEATS, broken: false };
      playOut(t, null);
      totals.set(bid, totals.get(bid)! + worth(bids, t.won, v, teamOf(v.seat)) - (bid ? 0 : NIL_CAUTION));
    }
  }
  return bestOf(options, (b) => totals.get(b)!);
}

export function chooseCard(v: SpadesView, rng: Rng): number {
  const options = v.cards.filter((c) => v.playable.includes(c.id));
  if (options.length === 1) return options[0].id;
  const known = new Set([...v.cards.map((c) => c.id), ...v.gone, ...v.trick.map((p) => p.card.id)]);
  const unseen = deck.filter((c) => !known.has(c.id)), bids = v.bids as number[];
  const sizes = bids.map((_, i) => v.cards.length - (v.trick.some((p) => p.seat === i) ? 1 : 0));
  const samples = Math.min(300, Math.floor(EFFORT / (options.length * SEATS * v.cards.length))), totals = new Map(options.map((c) => [c, 0]));
  for (let k = 0; k < samples; k++) {
    const hands = imagine(unseen, v, sizes, rng);
    for (const card of options) {
      const t: Table = { hands: hands.map((h) => [...h]), bids, won: [...v.won], trick: [...v.trick], turn: v.seat, broken: v.broken };
      playOut(t, card);
      totals.set(card, totals.get(card)! + worth(bids, t.won, v, teamOf(v.seat)));
    }
  }
  return bestOf(options, (c) => totals.get(c)!).id;
}

export const spadesBot = {
  /** Leaves everyone time to see who took the trick, and how the hand was scored. */
  wait(v: SpadesView, me: string, turn: string | null): number | null {
    if (turn !== me) return null;
    if (v.phase === 'bid') return v.history.length && v.bids.every((b) => b === null) ? 6600 : 1100;
    return !v.trick.length && v.last?.hand === v.hand ? 2100 : 900;
  },
  move: (v: SpadesView, _me: string, _turn: string | null, rng: Rng) =>
    (v.phase === 'bid' ? { type: 'bid', bid: chooseBid(v, rng) } : { type: 'play', cardId: chooseCard(v, rng) }),
};

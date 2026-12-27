import { GameError, type GameDef } from './types.ts';

/** The 13 boxes on a scorecard, from top to bottom. */
export const UPPER = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'] as const;
export const LOWER = ['three', 'four', 'house', 'small', 'large', 'quintet', 'chance'] as const;
export const BOXES = [...UPPER, ...LOWER] as const;
export type Box = (typeof BOXES)[number];
export const BOX_NAMES: Record<Box, string> = {
  ones: 'Ones', twos: 'Twos', threes: 'Threes', fours: 'Fours', fives: 'Fives', sixes: 'Sixes',
  three: 'Three of a kind', four: 'Four of a kind', house: 'Full house', small: 'Small straight', large: 'Large straight', quintet: 'Quintet', chance: 'Chance',
};
export const DICE = 5, ROLLS = 3;
export const UPPER_GOAL = 63, UPPER_BONUS = 35, EXTRA_BONUS = 100;

/** Boxes filled in so far. Empty ones are left out. */
export type Card = Partial<Record<Box, number>>;
/** `extras` counts the 100-point bonuses for further quintets. */
export type Sheet = { boxes: Card; extras: number };
export type Scored = { n: number; player: string; box: Box; points: number; extra: boolean; dice: number[] };

type State = {
  order: string[];
  /** Index of the player whose turn it is. */
  turn: number;
  /** Null until the first roll of a turn. */
  dice: number[] | null;
  /** Which dice were kept, rather than rolled, in the latest roll. */
  kept: boolean[];
  /** Rolls made this turn. */
  rolls: number;
  /** Rolls made in the whole game. */
  rollNo: number;
  sheets: Record<string, Sheet>;
  last: Scored | null;
  winners: string[];
  reason: string;
};
/** Nothing is hidden in this game. */
export type QuintetView = State;

const sum = (dice: number[]) => dice.reduce((a, b) => a + b, 0);
export const isQuintet = (dice: number[]) => dice.every((d) => d === dice[0]);

/** A quintet rolled once the Quintet box is filled. It can stand in for any lower box. */
export const isWild = (card: Card, dice: number[]) => isQuintet(dice) && card.quintet !== undefined;
/** Further quintets pay a bonus, unless the Quintet box was filled with a zero. */
export const earnsExtra = (card: Card, dice: number[]) => isQuintet(dice) && !!card.quintet;

export function pointsFor(box: Box, dice: number[], wild = false): number {
  const face = (UPPER as readonly string[]).indexOf(box) + 1;
  if (face) return dice.filter((d) => d === face).length * face;
  const counts = [1, 2, 3, 4, 5, 6].map((f) => dice.filter((d) => d === f).length), most = Math.max(...counts);
  const run = Math.max(...counts.map((c) => (c ? '1' : '0')).join('').split('0').map((r) => r.length));
  switch (box) {
    case 'three': return most >= 3 ? sum(dice) : 0;
    case 'four': return most >= 4 ? sum(dice) : 0;
    case 'house': return wild || (most === 3 && counts.includes(2)) ? 25 : 0;
    case 'small': return wild || run >= 4 ? 30 : 0;
    case 'large': return wild || run >= 5 ? 40 : 0;
    case 'quintet': return most === DICE ? 50 : 0;
    default: return sum(dice);
  }
}

/** The boxes these dice may go in, and what each is worth without the bonus for an extra quintet. */
export function choicesFor(card: Card, dice: number[]): Card {
  const wild = isWild(card, dice), open = (list: readonly Box[]) => list.filter((b) => card[b] === undefined);
  let boxes = open(BOXES);
  if (wild) {
    // The matching upper box comes first, then the lower boxes, and only then a zero in another upper box.
    const match = UPPER[dice[0] - 1], lower = open(LOWER);
    boxes = card[match] === undefined ? [match] : lower.length ? lower : boxes;
  }
  return Object.fromEntries(boxes.map((b) => [b, pointsFor(b, dice, wild)]));
}

export function totals({ boxes, extras }: Sheet) {
  const add = (list: readonly Box[]) => list.reduce((n, b) => n + (boxes[b] ?? 0), 0);
  const upper = add(UPPER), bonus = upper >= UPPER_GOAL ? UPPER_BONUS : 0;
  return { upper, bonus, extra: extras * EXTRA_BONUS, total: upper + bonus + add(LOWER) + extras * EXTRA_BONUS };
}

const isFull = (sheet: Sheet) => BOXES.every((b) => sheet.boxes[b] !== undefined);
const newTurn = { dice: null, kept: Array<boolean>(DICE).fill(false), rolls: 0 };

/** Ends the game once every scorecard is full. */
const settle = (s: State) => {
  if (!s.order.every((p) => isFull(s.sheets[p]))) return;
  const best = Math.max(...s.order.map((p) => totals(s.sheets[p]).total));
  s.winners = s.order.filter((p) => totals(s.sheets[p]).total === best);
  s.reason = `finished with ${best} points`;
};

export const quintet: GameDef<State> = {
  id: 'quintet',

  setup: (players, rng) => ({
    order: [...players], turn: rng(players.length), ...structuredClone(newTurn), rollNo: 0,
    sheets: Object.fromEntries(players.map((p) => [p, { boxes: {}, extras: 0 }])), last: null, winners: [], reason: '',
  }),

  act(prev, player, action, rng) {
    const s = structuredClone(prev);
    if (s.winners.length) throw new GameError('This game is over.');
    if (!s.order.includes(player)) throw new GameError('You are not in this game.');
    if (s.order[s.turn] !== player) throw new GameError('Wait for your turn.');

    if (action?.type === 'roll') {
      if (s.rolls >= ROLLS) throw new GameError('You’re out of rolls. Pick a box to score.');
      const keep: unknown = s.dice ? action.keep ?? [] : [];
      if (!Array.isArray(keep) || keep.some((i) => !Number.isInteger(i) || i < 0 || i >= DICE)) throw new GameError('Pick which dice to keep.');
      const kept = Array.from({ length: DICE }, (_, i) => keep.includes(i));
      if (kept.every(Boolean)) throw new GameError('Leave at least one die to roll.');
      s.dice = kept.map((k, i) => (k ? s.dice![i] : rng(6) + 1));
      s.kept = kept;
      s.rolls += 1;
      s.rollNo += 1;
      return s;
    }
    if (action?.type !== 'score') throw new GameError('Unknown move.');
    if (!s.dice) throw new GameError('Roll the dice first.');
    if (!BOXES.includes(action.box)) throw new GameError('Pick a box to score.');
    const box: Box = action.box, sheet = s.sheets[player], points = choicesFor(sheet.boxes, s.dice)[box];
    if (sheet.boxes[box] !== undefined) throw new GameError('That box is already filled.');
    if (points === undefined) throw new GameError(`An extra Quintet has to go in ${sheet.boxes[UPPER[s.dice[0] - 1]] === undefined ? `your ${BOX_NAMES[UPPER[s.dice[0] - 1]]} box` : 'the lower section'}.`);
    const extra = earnsExtra(sheet.boxes, s.dice);
    sheet.boxes[box] = points;
    if (extra) sheet.extras += 1;
    s.last = { n: (s.last?.n ?? 0) + 1, player, box, points, extra, dice: s.dice };
    Object.assign(s, structuredClone(newTurn));
    s.turn = (s.turn + 1) % s.order.length;
    settle(s);
    return s;
  },

  leave(prev, player) {
    const s = structuredClone(prev), index = s.order.indexOf(player);
    if (index < 0 || s.winners.length) return s;
    if (index === s.turn) Object.assign(s, structuredClone(newTurn));
    s.order.splice(index, 1);
    if (index < s.turn) s.turn -= 1;
    s.turn %= s.order.length;
    delete s.sheets[player];
    if (s.last?.player === player) s.last = null;
    if (s.order.length === 1) Object.assign(s, { winners: [...s.order], reason: 'is the last one at the table' });
    else settle(s);
    return s;
  },

  view: (s): QuintetView => s,
  turn: (s) => (s.winners.length ? null : s.order[s.turn]),
  result: (s) => (s.winners.length ? { winners: s.winners, reason: s.reason } : null),
};

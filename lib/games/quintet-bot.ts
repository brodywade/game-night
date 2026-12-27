import { choicesFor, DICE, earnsExtra, EXTRA_BONUS, ROLLS, UPPER, type Box, type Card, type QuintetView } from './quintet.ts';

/** How many dice show each face, as a string like "200300"[face - 1]. Order doesn't matter to the score. */
const keyOf = (dice: number[]) => [1, 2, 3, 4, 5, 6].map((f) => dice.filter((d) => d === f).length).join('');

/** Every set of `n` dice, sorted. */
const sets = (n: number, from = 1): number[][] =>
  n ? Array.from({ length: 7 - from }, (_, i) => from + i).flatMap((f) => sets(n - 1, f).map((rest) => [f, ...rest])) : [[]];
const HANDS = sets(DICE).map((dice) => ({ dice, key: keyOf(dice) }));
/** Every set of dice you could keep, biggest first, so each one can build on those with one die more. */
const KEEPS = Array.from({ length: DICE + 1 }, (_, i) => sets(DICE - i)).flat().map((dice) => ({ dice, key: keyOf(dice), next: [1, 2, 3, 4, 5, 6].map((f) => keyOf([...dice, f])) }));
/** The different ways to keep some of a hand. */
const waysToKeep = (dice: number[]) => {
  const ways = new Map<string, number[]>();
  for (let mask = 0; mask < 1 << DICE; mask++) {
    const keep = dice.flatMap((_, i) => (mask & (1 << i) ? [i] : []));
    ways.set(keyOf(keep.map((i) => dice[i])), keep);
  }
  return ways;
};
const WAYS = new Map(HANDS.map((h) => [h.key, [...waysToKeep(h.dice).keys()]]));

/** What each box usually ends up worth in a well played game. Filling one gives this up. */
const PAR: Record<Box, number> = {
  ones: 2.1, twos: 5.3, threes: 8.6, fours: 12.2, fives: 15.7, sixes: 19.2,
  three: 21.7, four: 13.1, house: 22.6, small: 29.5, large: 32.7, quintet: 16.9, chance: 22,
};
/** What each point above or below three of a kind is worth towards the upper bonus. */
const TOWARDS_BONUS = 0.6;

/** The best box for these dice and how much better than par it does. */
function bestBox(card: Card, dice: number[]): { box: Box; value: number } {
  let best: { box: Box; value: number } | null = null;
  for (const [box, points] of Object.entries(choicesFor(card, dice)) as [Box, number][]) {
    const face = (UPPER as readonly string[]).indexOf(box) + 1;
    const value = points - PAR[box] + (face ? (points - 3 * face) * TOWARDS_BONUS : 0);
    if (!best || value > best.value) best = { box, value };
  }
  return { ...best!, value: best!.value + (earnsExtra(card, dice) ? EXTRA_BONUS : 0) };
}

/** What each set of kept dice is worth on average after rolling the rest, given what each hand is worth. */
function averages(hands: Map<string, number>) {
  const worth = new Map(hands);
  for (const { dice, key, next } of KEEPS) if (dice.length < DICE) worth.set(key, next.reduce((n, k) => n + worth.get(k)!, 0) / 6);
  return worth;
}

export function chooseAction(v: QuintetView): { type: 'roll'; keep: number[] } | { type: 'score'; box: Box } {
  if (!v.dice) return { type: 'roll', keep: [] };
  const card = v.sheets[v.order[v.turn]].boxes, now = bestBox(card, v.dice);
  if (v.rolls >= ROLLS) return { type: 'score', box: now.box };
  let worth = averages(new Map(HANDS.map((h) => [h.key, bestBox(card, h.dice).value])));
  // With more than one roll to come, a hand is worth its best way to keep dice. Keeping all five means stopping.
  for (let left = ROLLS - v.rolls; left > 1; left--) worth = averages(new Map(HANDS.map((h) => [h.key, Math.max(...WAYS.get(h.key)!.map((k) => worth.get(k)!))])));
  const ways = [...waysToKeep(v.dice)].map(([key, keep]) => ({ keep, value: worth.get(key)! }));
  const best = ways.reduce((a, b) => (b.value > a.value + 1e-9 ? b : a));
  return best.keep.length === DICE || best.value <= now.value + 1e-9 ? { type: 'score', box: now.box } : { type: 'roll', keep: best.keep };
}

export const quintetBot = {
  /** Slow enough to see what was kept and what came up. */
  wait: (v: QuintetView, me: string, turn: string | null): number | null => (turn !== me ? null : v.dice ? 1100 : 900),
  move: (v: QuintetView) => chooseAction(v),
};

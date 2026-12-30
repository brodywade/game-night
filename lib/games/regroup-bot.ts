import { COLORS, faceOf, HIGHEST, isJoker, OPENING, readSet, type RegroupView } from './regroup.ts';
import type { Rng } from './types.ts';

/**
 * Finds the best way to lay out tiles by going through the numbers from 1 to 13 and remembering only how long the
 * open runs are. Each color has at most two runs going at once, because there are two of each tile. A length of 3 means 3 or more.
 */
const PAIRS = [[0, 0], [1, 0], [1, 1], [2, 0], [2, 1], [2, 2], [3, 0], [3, 1], [3, 2], [3, 3]];
const PAIR_INDEX = new Map(PAIRS.map(([a, b], i) => [a * 4 + b, i]));
const STEPS = PAIRS.map(([a, b]) => [[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([x, y]) => {
  // A run that stops here has to be long enough already.
  if ((!x && a % 3) || (!y && b % 3)) return [];
  const p = x ? Math.min(a + 1, 3) : 0, q = y ? Math.min(b + 1, 3) : 0;
  return [{ x, y, used: x + y, swap: q > p, to: PAIR_INDEX.get(Math.max(p, q) * 4 + Math.min(p, q))! }];
}));
const POWER = [1, 10, 100, 1000];

/** Whether tiles of one number can be split into groups, given how many there are of each color. */
function groupsFit(g: number[]) {
  const total = g[0] + g[1] + g[2] + g[3];
  return total === 0 || total >= 6 || ((total === 3 || total === 4) && g.every((n) => n < 2));
}

type Weights = { tile: (num: number) => number; joker: (num: number) => number };
type Choice = { x: number; y: number; swap: boolean; group: number; jokers: number };
type Node = { score: number; from: number; choices: Choice[] | null };

/**
 * Lays out every table tile and whichever rack tiles score the most. Returns null when the table can't be laid out.
 * `joker` scores each joker from the rack by the number it stands for.
 */
export function solve(table: number[], rack: number[], weights: Weights): number[][] | null {
  const count = (ids: number[]) => {
    const n = Array.from({ length: HIGHEST + 1 }, () => [0, 0, 0, 0]);
    for (const id of ids) if (!isJoker(id)) n[faceOf(id)!.num][COLORS.indexOf(faceOf(id)!.color)] += 1;
    return n;
  };
  const must = count(table), may = count(rack), mustJokers = table.filter(isJoker).length, allJokers = mustJokers + rack.filter(isJoker).length;
  // A state is the four pairs of runs as decimal digits, plus 10,000 for each joker used.
  const layers: Map<number, Node>[] = [new Map([[0, { score: 0, from: -1, choices: null }]])];
  for (let num = 1; num <= HIGHEST; num++) {
    const next = new Map<number, Node>(), group = [0, 0, 0, 0], picks: Choice[] = [];
    const tileScore = weights.tile(num), jokerScore = weights.joker(num);
    for (const [key, node] of layers[num - 1]) {
      const jokersBefore = Math.floor(key / 10_000);
      const visit = (c: number, to: number, jokers: number, score: number) => {
        if (c === 4) {
          if (!groupsFit(group)) return;
          const id = to + jokers * 10_000, old = next.get(id);
          if (!old || score > old.score + 1e-9) next.set(id, { score, from: key, choices: [...picks] });
          return;
        }
        const have = must[num][c] + may[num][c];
        for (const step of STEPS[Math.floor(key / POWER[c]) % 10]) {
          for (let g = 0; g <= 2; g++) {
            const need = step.used + g, extra = Math.max(0, need - have);
            if (need < must[num][c]) continue;
            if (jokers + extra > allJokers) break;
            // The table's own jokers are used first and score nothing.
            const paid = Math.max(0, jokers + extra - mustJokers) - Math.max(0, jokers - mustJokers);
            group[c] = g;
            picks[c] = { x: step.x, y: step.y, swap: step.swap, group: g, jokers: extra };
            visit(c + 1, to + step.to * POWER[c], jokers + extra, score + (need - extra - must[num][c]) * tileScore + paid * jokerScore);
          }
        }
        group[c] = 0;
      };
      visit(0, 0, jokersBefore, node.score);
    }
    layers.push(next);
  }

  let best: Node | null = null;
  for (const [key, node] of layers[HIGHEST]) {
    const ended = [...String(key % 10_000)].every((d) => PAIRS[Number(d)].every((n) => n % 3 === 0));
    if (ended && Math.floor(key / 10_000) >= mustJokers && (!best || node.score > best.score)) best = node;
  }
  if (!best) return null;
  const path: Choice[][] = [];
  for (let num = HIGHEST, node = best; num > 0; num--) {
    path.unshift(node.choices!);
    node = layers[num - 1].get(node.from)!;
  }
  return deal(path, table, rack);
}

/** Turns the choices for each number back into sets of real tiles. */
function deal(path: Choice[][], table: number[], rack: number[]): number[][] {
  // Table tiles are handed out before the same tile from the rack.
  const left = [...table, ...rack], sets: number[][] = [], runs: number[][][] = COLORS.map(() => [[], []]);
  const take = (fits: (id: number) => boolean) => left.splice(left.findIndex(fits), 1)[0];
  path.forEach((choices, i) => {
    const piles: number[][] = choices.map(({ x, y, group, jokers }, c) =>
      Array.from({ length: x + y + group }, (_, n) => (n < jokers ? take(isJoker) : take((id) => faceOf(id)?.num === i + 1 && faceOf(id)!.color === COLORS[c]))));
    choices.forEach(({ x, y, swap }, c) => {
      const pair = runs[c];
      [x, y].forEach((on, k) => {
        if (on) pair[k].push(piles[c].pop()!);
        else {
          if (pair[k].length) sets.push(pair[k]);
          pair[k] = [];
        }
      });
      if (swap) pair.reverse();
    });
    // Colors with two tiles go in both groups, and the rest even them out.
    const total = piles.flat().length, groups: number[][] = total >= 6 ? [[], []] : [[]];
    for (const pile of piles.filter((p) => p.length === 2)) pile.forEach((id, k) => groups[k].push(id));
    for (const pile of piles.filter((p) => p.length === 1)) groups.reduce((a, b) => (b.length < a.length ? b : a)).push(pile[0]);
    sets.push(...groups.filter((g) => g.length));
  });
  return [...sets, ...runs.flat().filter((run) => run.length)];
}

/** Puts new sets where the old ones they came from were, so the table moves around as little as possible. */
function settle(before: number[][], after: number[][]): number[][] {
  // Two tiles with the same face are interchangeable, so sets that look the same keep their own tiles.
  const face = (id: number) => (isJoker(id) ? 104 : id % 52), at = new Map(after.flatMap((set, i) => set.map((id, k) => [id, [i, k]] as const)));
  const sign = (set: number[]) => set.map(face).sort((a, b) => a - b).join();
  const sets = after.map((set) => [...set]), slots: (number[] | null)[] = before.map(() => null), placed = new Set<number>();
  before.forEach((old, i) => {
    const match = sets.findIndex((set, k) => !placed.has(k) && sign(set) === sign(old));
    if (match < 0) return;
    for (const id of old) {
      if (sets[match].includes(id)) continue;
      const twin = sets[match].find((t) => !old.includes(t) && face(t) === face(id))!, [a, b] = at.get(twin)!, [c, d] = at.get(id)!;
      sets[a][b] = id;
      sets[c][d] = twin;
      at.set(id, [a, b]);
      at.set(twin, [c, d]);
    }
    placed.add(match);
    slots[i] = sets[match];
  });
  before.forEach((old, i) => {
    if (slots[i]) return;
    const shared = (set: number[]) => set.filter((id) => old.includes(id)).length;
    const next = sets.map((set, k) => ({ k, n: placed.has(k) ? 0 : shared(set) })).reduce((a, b) => (b.n > a.n ? b : a));
    if (!next.n) return;
    placed.add(next.k);
    slots[i] = sets[next.k];
  });
  return [...slots.filter((set) => set !== null), ...sets.filter((_, k) => !placed.has(k))].map((set) => readSet(set)?.tiles ?? set);
}

/** Sets from the rack alone, then any tile that fits straight onto a set. The table is never taken apart. */
function playSimply(table: number[][], rack: number[], weights: Weights): number[][] {
  const sets = [...table, ...solve([], rack, weights)!];
  const placed = new Set(sets.flat());
  for (let again = true; again;) {
    again = false;
    for (const id of rack) {
      if (placed.has(id) || (isJoker(id) && weights.joker(1) < 0)) continue;
      const i = sets.findIndex((set) => readSet([...set, id]));
      if (i < 0) continue;
      sets[i] = readSet([...sets[i], id])!.tiles;
      placed.add(id);
      again = true;
    }
  }
  return sets;
}

/** How many tiles each number is worth to a bot. High ones cost the most to be left with. */
const tile = (num: number) => 10 + num / 10;
/** Jokers are only worth using to get rid of two more tiles, until someone is about to go out. */
const SAVE: Weights = { tile, joker: () => -15 }, SPEND: Weights = { tile, joker: () => 13 };
/** How many times in 100 a bot overlooks each tile on its rack for a turn. */
const OVERLOOKS = 30;
/** How many times in 100 it thinks of rearranging, and then only one set at a time. */
const REARRANGES = 10;

export function choosePlay(v: RegroupView, me: string, rng: Rng): { type: 'play'; table: number[][] } | { type: 'draw' } {
  // With nothing left to draw it looks harder, so a game never ends while there are easy plays.
  const rack = v.rack.filter(() => !v.poolCount || rng(100) >= OVERLOOKS);
  const { table } = v, old = table.flat(), used = (sets: number[][]) => sets.flat().length - old.length;
  if (!v.opened.includes(me)) {
    const value: Weights = { tile: (n) => n, joker: (n) => n };
    for (const tiles of [rack.filter((id) => !isJoker(id)), rack]) {
      const sets = solve([], tiles, value)!.map((set) => readSet(set)!);
      if (sets.reduce((n, set) => n + set.points, 0) >= OPENING) return { type: 'play', table: [...table, ...sets.map((set) => set.tiles)] };
    }
    return { type: 'draw' };
  }
  const danger = v.order.some((p) => p !== me && v.counts[p] <= 3) || !v.poolCount, weights = danger ? SPEND : SAVE;
  const ideas = [playSimply(table, rack, weights), playSimply(table, rack, SPEND)];
  // Going out wins, however many jokers it takes. Otherwise the first idea stands.
  let best = used(ideas[1]) === v.rack.length ? ideas[1] : ideas[0];
  if (rng(100) < REARRANGES) {
    // Takes one set apart to fit in tiles that are left, such as splitting a run or borrowing from a group of four.
    const placed = new Set(best.flat()), left = rack.filter((id) => !placed.has(id));
    for (const [i, set] of best.entries()) {
      const sets = left.length ? solve(set, left, weights) : null;
      if (!sets || sets.flat().length <= set.length) continue;
      best = settle(best, [...best.filter((_, k) => k !== i), ...sets]);
      break;
    }
  }
  return used(best) ? { type: 'play', table: best } : { type: 'draw' };
}

export const regroupBot = {
  /** Long enough to see what the last player did. */
  wait: (_v: RegroupView, me: string, turn: string | null): number | null => (turn === me ? 2200 : null),
  move: (v: RegroupView, me: string, _turn: string | null, rng: Rng) => choosePlay(v, me, rng),
};

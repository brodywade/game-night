import { climb, columnsOf, HEIGHT, movesFor, positionOf, TO_WIN, type Climb, type LedgeView } from './ledge.ts';

/** Every roll of four dice as its pairs of sums, with how often it comes up. */
const ROLLS = (() => {
  const rolls = new Map<string, { sums: [number, number][]; weight: number }>();
  for (let n = 0; n < 1296; n++) {
    const d = [n % 6, Math.floor(n / 6) % 6, Math.floor(n / 36) % 6, Math.floor(n / 216)].map((x) => x + 1).sort();
    const known = rolls.get(d.join());
    if (known) known.weight += 1 / 1296;
    else rolls.set(d.join(), { sums: [[d[0] + d[1], d[2] + d[3]], [d[0] + d[2], d[1] + d[3]], [d[0] + d[3], d[1] + d[2]]], weight: 1 / 1296 });
  }
  return [...rolls.values()];
})();

/** Added for finishing a column, on top of the climb itself. */
const TOP_BONUS = 0.4;

type Position = ReturnType<typeof positionOf>;

/** How much this turn has gained so far, counted in whole columns. */
const gained = (p: Position, climbers: Climb) => Object.entries(climbers).reduce((sum, [c, at]) => {
  const col = Number(c);
  return sum + (at - (p.camp[col] ?? 0)) / HEIGHT[col] + (at === HEIGHT[col] ? TOP_BONUS : 0);
}, 0);

/** What rolling once more and then stopping is worth on average. A bust is worth nothing. */
function worthRolling(p: Position): number {
  let total = 0;
  for (const { sums, weight } of ROLLS) {
    let best = 0;
    for (const [a, b] of sums) for (const move of movesFor(p, a, b)) best = Math.max(best, gained(p, climb(p, move)));
    total += best * weight;
  }
  return total;
}

export function chooseAction(v: LedgeView): { type: 'roll' | 'stop' } | { type: 'pick'; cols: number[] } {
  const p = positionOf(v);
  if (v.phase === 'pick') {
    const moves = v.pairings.flatMap((x) => x.moves);
    const value = (cols: number[]) => {
      const next = { ...p, climbers: climb(p, cols) };
      return Math.max(gained(p, next.climbers), worthRolling(next));
    };
    return { type: 'pick', cols: moves.map((cols) => ({ cols, value: value(cols) })).reduce((a, b) => (b.value > a.value ? b : a)).cols };
  }
  const climbers = Object.entries(v.climbers), topped = climbers.filter(([c, at]) => at === HEIGHT[Number(c)]).length;
  if (!climbers.length) return { type: 'roll' };
  if (columnsOf(v.owners, v.order[v.turn]).length + topped >= TO_WIN) return { type: 'stop' };
  return { type: worthRolling(p) > gained(p, v.climbers) ? 'roll' : 'stop' };
}

export const ledgeBot = {
  /** Slow enough to follow, with extra time to take in how the last turn ended. */
  wait(v: LedgeView, me: string, turn: string | null): number | null {
    if (turn !== me) return null;
    if (v.phase === 'pick') return 1500;
    return v.dice ? 1100 : v.last?.kind === 'bust' ? 3200 : 1500;
  },
  move: (v: LedgeView) => chooseAction(v),
};

import { COLUMNS, HEIGHT, type Climb, type LedgeView } from '@/lib/games/ledge.ts';

const COL = 52, ROW = 34, BASE = 494;
const xOf = (col: number) => 36 + (col - 2) * COL;
/** The middle of a space. Space 1 is the lowest. */
const yOf = (at: number) => BASE - at * ROW + ROW / 2;

/** Drawn standing on the origin. */
export const Climber = () => (
  <>
    <path className="line" d="M9-25 17-8M4-23q6-6 12-1" />
    <path className="body" d="M-9 0v-9q0-9 9-9t9 9v9H2v-6h-4v6z" /><path className="line" d="M-9 0v-9q0-9 9-9t9 9v9H2v-6h-4v6z" />
    <circle className="body" cy="-24" r="7" /><circle className="line" cy="-24" r="7" /><path className="line" d="M-8-24H8" />
  </>
);
const Tent = () => <><path className="body" d="M-15 0 0-21 15 0z" /><path className="shade" d="M0-21 15 0H0z" /><path className="line" d="M-15 0 0-21 15 0zM-5 0 0-11 5 0" /></>;
const Flag = () => <><path d="M0 2V-26" stroke="#f3f5fc" strokeWidth="3" strokeLinecap="round" /><path className="body" d="M1-26 21-19 1-12z" /><path className="line" d="M1-26 21-19 1-12z" /></>;

/** Where tents sharing a space go, so all of them stay visible. */
const SHARED: Record<number, { s: number; at: [number, number][] }> = {
  1: { s: 0.95, at: [[0, 11]] },
  2: { s: 0.68, at: [[-11, 9], [11, 9]] },
  3: { s: 0.56, at: [[-12, 13], [12, 13], [0, 0]] },
  4: { s: 0.56, at: [[-11, 13], [11, 13], [-11, 0], [11, 0]] },
};

const RANGE = 'M-20 560V330L40 250 96 292 170 170 214 208 296 40 340 96 378 74 448 220 492 188 560 300 640 380V560z';
const SNOW = 'M296 40 340 96 322 120 304 96 286 128 262 108z';

export function Mountain({ s, climbers, mover, fallen, targets, preview, nameOf, color }: {
  s: LedgeView; climbers: Climb; mover: string | null; fallen: boolean; targets: number[][]; preview: number[] | null;
  nameOf: (id: string) => string; color: (id: string) => string;
}) {
  const at = (col: number) => climbers[col] ?? (mover && s.camps[mover]?.[col]) ?? 0;
  const goal = (col: number, cols: number[]) => at(col) + cols.filter((c) => c === col).length;
  const marks = new Set(targets.flatMap((cols) => cols.map((c) => `${c}-${goal(c, cols)}`)));
  const strong = new Set(preview?.flatMap((c) => Array.from({ length: goal(c, preview) - at(c) }, (_, i) => `${c}-${at(c) + i + 1}`)));
  return (
    <svg className="mountain" viewBox="0 0 592 536" role="group" aria-label="The mountain">
      <path d={RANGE} className="range" /><path d={SNOW} className="snow" />
      {COLUMNS.map((col) => {
        const owner = s.owners[col], top = HEIGHT[col], x = xOf(col);
        const camps = s.order.filter((p) => s.camps[p][col]);
        const label = owner ? `finished by ${nameOf(owner)}` : [
          ...camps.map((p) => `${nameOf(p)} at ${s.camps[p][col]}`), ...(climbers[col] ? [`climber at ${climbers[col]}`] : []),
        ].join(', ') || 'empty';
        return (
          <g key={col} className={owner ? `lg-col owned c-${color(owner)}` : 'lg-col'} role="img" aria-label={`Column ${col}, ${top} spaces: ${label}`}>
            {Array.from({ length: top }, (_, i) => i + 1).map((n) => (
              <g key={n} className={`ledge${n === top ? ' top' : ''}${strong.has(`${col}-${n}`) ? ' strong' : marks.has(`${col}-${n}`) ? ' mark' : ''}`}>
                <rect x={x - 23} y={yOf(n) - 15} width="46" height="30" rx="6" /><path d={`M${x - 18} ${yOf(n) + 13}h36`} />
              </g>
            ))}
            <text className="lg-num" x={x} y={BASE + 27}>{col}</text>
            {!owner && <text className="lg-top" x={x} y={yOf(top) - 20}>{col}</text>}
            {owner && <g key={owner} className="pop"><g transform={`translate(${x - 7} ${yOf(top) + 8})`}><Flag /></g></g>}
          </g>
        );
      })}
      {COLUMNS.flatMap((col) => s.order.filter((p) => s.camps[p][col]).map((p) => {
        const group = s.order.filter((o) => s.camps[o][col] === s.camps[p][col]), { s: size, at: spots } = SHARED[group.length];
        const [dx, dy] = spots[group.indexOf(p)];
        return (
          <g key={`${p}-${col}`} className={`tent c-${color(p)}`} style={{ transform: `translate(${xOf(col) + dx}px, ${yOf(s.camps[p][col]) + dy}px) scale(${size})` }}><Tent /></g>
        );
      }))}
      {mover && Object.entries(climbers).map(([c, n]) => (
        <g key={`${mover}-${c}`} className={`climber c-${color(mover)}${fallen ? ' fallen' : ''}`} style={{ transform: `translate(${xOf(Number(c))}px, ${yOf(n) + 12}px)` }}>
          <g className="bob"><Climber /></g>
        </g>
      ))}
    </svg>
  );
}

/** The homepage picture: a close race near the peak. */
export function LedgeArt() {
  const tents = [[6, 8, 'red'], [7, 10, 'blue'], [8, 7, 'purple'], [9, 6, 'red']] as const;
  const climbers = [[6, 10], [7, 12], [8, 9]] as const;
  return (
    <svg className="mountain art-ledge" viewBox="60 4 472 260" preserveAspectRatio="xMidYMid slice">
      <path d={RANGE} className="range" /><path d={SNOW} className="snow" />
      {COLUMNS.map((col) => (
        <g key={col} className={col === 5 ? 'lg-col owned c-green' : 'lg-col'}>
          {Array.from({ length: HEIGHT[col] }, (_, i) => (
            <g key={i} className={i + 1 === HEIGHT[col] ? 'ledge top' : 'ledge'}><rect x={xOf(col) - 23} y={yOf(i + 1) - 15} width="46" height="30" rx="6" /><path d={`M${xOf(col) - 18} ${yOf(i + 1) + 13}h36`} /></g>
          ))}
        </g>
      ))}
      <g className="c-green" transform={`translate(${xOf(5) - 7} ${yOf(9) + 8})`}><Flag /></g>
      {tents.map(([c, n, color]) => <g key={c} className={`c-${color}`} transform={`translate(${xOf(c)} ${yOf(n) + 11})`}><Tent /></g>)}
      {climbers.map(([c, n]) => <g key={c} className="climber c-gold" transform={`translate(${xOf(c)} ${yOf(n) + 12})`}><Climber /></g>)}
    </svg>
  );
}

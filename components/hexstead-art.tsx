import type { DevKind, Res, Tile } from '@/lib/games/hexstead.ts';

/** Solid shapes on a 24 by 24 grid. Lines marked "cut" show the card color through the ink. */
const glyphs: Record<Res | DevKind, React.ReactNode> = {
  wood: <><rect x="4" y="3.500" width="16" height="7.500" rx="3.700" /><rect x="1.500" y="12.500" width="21" height="8" rx="4" /><circle className="cut" cx="18.500" cy="16.500" r="1.900" /><circle className="cut" cx="16.500" cy="7.200" r="1.700" /></>,
  brick: <><rect x="6.500" y="4" width="11" height="7.200" rx="1.300" /><rect x="1" y="12.800" width="10.400" height="7.200" rx="1.300" /><rect x="12.600" y="12.800" width="10.400" height="7.200" rx="1.300" /></>,
  wool: <><path d="M7 17.500v3.500M14 17.500v3.500" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" /><path d="M6 18a4 4 0 0 1-3-6.500A4 4 0 0 1 6.500 6a4.500 4.500 0 0 1 8 0 4 4 0 0 1 3.500 5.500A4 4 0 0 1 15 18z" /><ellipse className="edge" cx="19" cy="11" rx="3.500" ry="4.300" /></>,
  wheat: <><path d="M12 23V8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M12 1c2.200 2.200 2.200 4.800 0 7-2.200-2.200-2.200-4.800 0-7zM11.300 12.500C8 12.600 6 10.800 5.800 7.500c3.300 0 5.300 1.700 5.500 5zM12.700 12.500c3.300.1 5.300-1.700 5.500-5-3.300 0-5.300 1.700-5.500 5zM11.300 18.500C8 18.600 6 16.800 5.800 13.500c3.300 0 5.300 1.700 5.500 5zM12.700 18.500c3.300.1 5.300-1.700 5.500-5-3.300 0-5.300 1.700-5.500 5z" /></>,
  rock: <><path d="M2 20 6 9l6-5 6.500 4L22 20z" /><path className="cut-line" d="m6 9 5 3.500L18.500 8M11 12.500 9 20M11 12.500l6 7.500" /></>,
  ranger: <><path d="M7 14c0-6 1.500-9.500 3.200-9.500.9 0 1.200.8 1.800.8s.9-.8 1.800-.8C15.500 4.500 17 8 17 14z" /><path d="M1 15.500c2 0 3.500-1 5-1.500h12c1.500.5 3 1.500 5 1.500-2 3.500-20 3.500-22 0z" /><path className="cut-line" d="M7.200 12.500h9.600" /></>,
  landmark: <><path d="M9.500 9h5l2 12h-9z" /><path d="M8.500 4.500 12 1.500l3.500 3V8h-7z" /><rect x="4.500" y="20" width="15" height="2.500" rx="1" /><path className="cut-line" d="M8.800 13.500h6.400M8.200 17h7.600" /></>,
  crew: <><path d="M9 3h6l6 18.500H3z" /><path className="cut-line" d="M12 5v3M12 11v3.500M12 17.500v3" /></>,
  windfall: <><path d="M3 10h18v3H3zM4.500 14.500h15V22h-15z" /><path d="M12 9.500C6 9.500 5 7 6 5s4.500-1.500 6 3c1.500-4.500 5-5 6-3s0 4.500-6 4.500z" /><path className="cut-line" d="M12 10v12" /></>,
  corner: <><ellipse cx="12" cy="6" rx="8" ry="3.200" /><path d="M4 8.500c2 3.300 14 3.300 16 0V12c-2 3.300-14 3.300-16 0zM4 14c2 3.300 14 3.300 16 0v4c-2 4-14 4-16 0z" /></>,
};
export const resName: Record<Res, string> = { wood: 'Wood', brick: 'Brick', wool: 'Wool', wheat: 'Wheat', rock: 'Rock' };

/** Small square version, used wherever cards are mentioned. */
export const Chip = ({ kind, size }: { kind: Res | DevKind; size?: number }) => (
  <svg className={`chip r-${kind}`} width={size} height={size} viewBox="0 0 30 30" aria-hidden="true"><rect className="chip-bg" width="30" height="30" rx="7" /><g transform="translate(3 3)">{glyphs[kind]}</g></svg>
);
export const HexCard = ({ kind }: { kind: Res | DevKind }) => (
  <svg className={`hs-face r-${kind}`} viewBox="0 0 70 96" aria-hidden="true">
    <rect className="chip-bg" x="1" y="1" width="68" height="94" rx="9" />
    <g transform="translate(13 26) scale(1.85)">{glyphs[kind]}</g>
    <g transform="translate(6 6) scale(.6)">{glyphs[kind]}</g>
  </svg>
);

/** Board units to pixels. A tile is 104 wide and 120 tall. */
export const px = (p: { x: number; y: number }) => ({ x: p.x * 52, y: p.y * 30 });
export const hexPoints = (inset = 0) =>
  [[0, -60], [52, -30], [52, 30], [0, 60], [-52, 30], [-52, -30]].map(([x, y]) => `${x * (1 - inset / 52)},${y * (1 - inset / 52)}`).join(' ');

const Pine = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <ellipse cy="17" rx="11" ry="3" fill="#0003" /><rect x="-2" y="10" width="4" height="7" fill="#5b3a26" />
    <path d="M0-20 9-5H5l8 11H-13L-5-5h-4z" fill="#1c7a50" /><path d="M0-20 9-5H5l8 11H0z" fill="#125a3b" />
  </g>
);
const Stalk = ({ x, y, tilt = 0 }: { x: number; y: number; tilt?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
    <path d="M0 16V-6" stroke="#a8701c" strokeWidth="2" strokeLinecap="round" />
    <path d="M0-20c3.500 3 3.500 6 0 9-3.500-3-3.500-6 0-9zM-1-4c-5 0-7-3-7-7 4 0 7 2 7 7zM1-4c5 0 7-3 7-7-4 0-7 2-7 7zM-1 5c-5 0-7-3-7-7 4 0 7 2 7 7zM1 5c5 0 7-3 7-7-4 0-7 2-7 7z" fill="#ffe08a" stroke="#c98a22" strokeWidth=".8" />
  </g>
);
const Sheep = ({ x, y, flip }: { x: number; y: number; flip?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
    <ellipse cy="13" rx="14" ry="3" fill="#0002" /><path d="M-6 6v7M5 6v7" stroke="#39404f" strokeWidth="3" strokeLinecap="round" />
    <path d="M-9 8a6 6 0 0 1-3-9 6 6 0 0 1 6-7 7 7 0 0 1 11 0 6 6 0 0 1 6 7 6 6 0 0 1-3 9z" fill="#fbfaf3" /><path d="M-9 8a6 6 0 0 1-3-6c5 4 15 4 23-1a6 6 0 0 1-3 7z" fill="#dcdfe4" />
    <ellipse cx="12" cy="-1" rx="4.500" ry="6" fill="#39404f" transform="rotate(-20 12 -1)" />
  </g>
);
const Peak = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-24 18-4-20 2-26 24 18z" fill="#a9b6d2" /><path d="M2-26 24 18H4L-1 0z" fill="#6c7a9d" /><path d="M-10-9-4-20 2-26 11-8 5-12 1-6-4-12z" fill="#f4f7ff" />
  </g>
);
const Kiln = ({ x, y, rows }: { x: number; y: number; rows: number[] }) => (
  <g transform={`translate(${x} ${y})`}>
    {rows.map((n, r) => Array.from({ length: n }, (_, i) => (
      <g key={`${r}-${i}`} transform={`translate(${(i - n / 2) * 17} ${-r * 10})`}><rect width="16" height="9" rx="1.500" fill={(r + i) % 2 ? '#e98663' : '#f39c76'} /><rect y="6" width="16" height="3" rx="1.500" fill="#a94c30" /></g>
    )))}
  </g>
);

/** The scenery for each kind of land. The number sits just below the middle. */
const scenery: Record<Tile['kind'], React.ReactNode> = {
  wood: <><path d="M-52 4q26-14 52 0t52 0V30L0 60-52 30z" fill="#2f8f5d" /><Pine x={-15} y={-32} s={0.9} /><Pine x={16} y={-31} s={0.95} /><Pine x={-34} y={-12} /><Pine x={34} y={-12} /><Pine x={0} y={-22} s={1.05} /><Pine x={-33} y={20} s={0.85} /><Pine x={34} y={20} s={0.85} /></>,
  wheat: <><path d="M-52-6q50-16 104 0v36L0 60-52 30z" fill="#e2a52f" /><path d="M-52 10Q0-8 52 10M-52 24Q0 4 52 24M-36 39Q0 24 36 39" stroke="#c9851f" strokeWidth="3" fill="none" /><Stalk x={-14} y={-24} tilt={-8} /><Stalk x={14} y={-24} tilt={8} /><Stalk x={0} y={-28} /><Stalk x={-34} y={2} tilt={-10} /><Stalk x={34} y={2} tilt={10} /></>,
  wool: <><path d="M-52 0Q-20-22 8-6T52-8v38L0 60-52 30z" fill="#7fc863" /><path d="M-52 22Q-10 2 52 24v6L0 60-52 30z" fill="#6cb655" /><Sheep x={-20} y={-20} /><Sheep x={20} y={-26} flip /><g transform="translate(35 14) scale(.75)"><Sheep x={0} y={0} flip /></g></>,
  brick: <><path d="M-52 2Q-26-26 0-8T52-4v34L0 60-52 30z" fill="#b9583a" /><path d="M-52 20Q0 2 52 22v8L0 60-52 30z" fill="#a34a30" /><Kiln x={-1} y={-17} rows={[3, 2, 1]} /><Kiln x={-34} y={22} rows={[1]} /><Kiln x={35} y={16} rows={[1]} /></>,
  rock: <><path d="M-52 6Q0-14 52 6v24L0 60-52 30z" fill="#65739a" /><Peak x={-22} y={-14} s={0.85} /><Peak x={22} y={-14} s={0.85} /><Peak x={0} y={-20} s={1.05} /><path d="m-40 26 6-9 8 3 3 8zM26 28l5-10 8 2 3 6z" fill="#a9b6d2" /></>,
  badlands: <><path d="M-52-2Q-20-22 6-6T52-10v40L0 60-52 30z" fill="#d8bf87" /><path d="M-52 22Q-14 4 14 18t38 2v10L0 60-52 30z" fill="#c9ac70" /><path d="M-24-8v-22M-24-14h-8v-9M-24-19h8v-7" stroke="#5d9468" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" /><path d="m14-14 5-10 9-3 7 8 1 7z" fill="#a98c5a" /></>,
};
export const Land = ({ kind }: { kind: Tile['kind'] }) => (
  <g><polygon points={hexPoints(1.5)} className={`land l-${kind}`} /><g clipPath="url(#hs-tile)">{scenery[kind]}</g><polygon points={hexPoints(2.5)} className="land-rim" /></g>
);
export const TileClip = () => <clipPath id="hs-tile"><polygon points={hexPoints(1.5)} /></clipPath>;

export function NumberToken({ num }: { num: number }) {
  const pips = 6 - Math.abs(7 - num);
  return (
    <g className={num === 6 || num === 8 ? 'token hot' : 'token'}>
      <circle r="18" cy="2" fill="#0005" /><circle r="17.500" className="token-bg" /><text y="5">{num}</text>
      {Array.from({ length: pips }, (_, i) => <circle key={i} cx={(i - (pips - 1) / 2) * 4.6} cy="10.500" r="1.600" />)}
    </g>
  );
}

export const House = () => <><path className="body" d="M-13 11V-3L0-14 13-3v14z" /><path className="shade" d="M0-14 13-3v14H0z" /><path className="line" d="M-13 11V-3L0-14 13-3v14z" /></>;
export const CityHall = () => <><path className="body" d="M-19 13V-7l8.500-9L-2-7v4h21v16z" /><path className="shade" d="M-2-3h21v16H-2z" /><path className="line" d="M-19 13V-7l8.500-9L-2-7v4h21v16zM-2-3v16" /><path className="window" d="M4 3h4M12 3h3M-12-4h3" /></>;
export const Bandit = () => (
  <g className="bandit"><ellipse cy="21" rx="17" ry="4" fill="#0006" />
    <path d="M0-24c-10 0-13 8-13 16 0 4-5 18-6 28h38c-1-10-6-24-6-28 0-8-3-16-13-16z" fill="#1d2130" stroke="#f3f5fc" strokeWidth="2" /><path d="M-9-11C-6-15 6-15 9-11l-1 7H-8z" fill="#f2b8a0" /><path d="M-10-11h20v5H-10z" fill="#ff6464" /><circle cx="-4" cy="-8.500" r="1.500" fill="#fff" /><circle cx="4" cy="-8.500" r="1.500" fill="#fff" /></g>
);

const faces = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
export const Die = ({ value }: { value: number }) => (
  <svg className="die" viewBox="0 0 48 48" aria-hidden="true"><rect x="1.500" y="1.500" width="45" height="45" rx="11" />
    {faces[value - 1].map((p) => <circle key={p} cx={12 + (p % 3) * 12} cy={12 + Math.floor(p / 3) * 12} r="4.200" />)}</svg>
);

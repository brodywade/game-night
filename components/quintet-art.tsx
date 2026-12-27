import { Die } from './hexstead-art.tsx';

/** The homepage picture: five sixes, just landed. */
export const QuintetArt = () => <div className="art-quintet">{[0, 1, 2, 3, 4].map((i) => <Die key={i} value={6} />)}</div>;

/** A die in a player's color, drawn around the origin. */
export const ColorDie = () => (
  <>
    <rect className="body" x="-13" y="-13" width="26" height="26" rx="6" /><rect className="line" x="-13" y="-13" width="26" height="26" rx="6" />
    {[[-6, -6], [6, -6], [0, 0], [-6, 6], [6, 6]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.500" fill="var(--edge)" />)}
  </>
);

import { HIGH_JOKER, LOW_JOKER, type Card, type Suit } from '@/lib/games/river.ts';

const faces: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const words: Record<number, string> = { 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' };
export const playingCardName = ({ suit, rank }: Card) =>
  rank === HIGH_JOKER ? 'High joker' : rank === LOW_JOKER ? 'Low joker' : `${words[rank] ?? rank} of ${suit}`;

/** Drawn in a 20 by 20 box. */
const pips: Record<Suit, string> = {
  hearts: 'M10 18.500C4 13.500 1 10.200 1 6.500C1 3.700 3.100 1.700 5.600 1.700C7.500 1.700 9.100 2.800 10 4.600C10.900 2.800 12.500 1.700 14.400 1.700C16.900 1.700 19 3.700 19 6.500C19 10.200 16 13.500 10 18.500Z',
  diamonds: 'M10 .800L17.300 10L10 19.200L2.700 10Z',
  spades: 'M10 1C12.500 4.500 18.600 7.600 18.600 11.700C18.600 14 16.900 15.500 14.900 15.500C13.300 15.500 12 14.700 11.200 13.500C11.300 15.900 12 17.700 13.400 19H6.600C8 17.700 8.700 15.900 8.800 13.500C8 14.700 6.700 15.500 5.100 15.500C3.100 15.500 1.400 14 1.400 11.700C1.400 7.600 7.500 4.500 10 1Z',
  clubs: 'M10 1C12.400 1 14.200 2.800 14.200 5.100C14.200 6.200 13.800 7.200 13.100 7.900C13.700 7.700 14.300 7.600 14.900 7.600C17.100 7.600 18.900 9.300 18.900 11.600C18.900 13.800 17.100 15.600 14.900 15.600C13.300 15.600 12 14.700 11.300 13.400C11.400 15.800 12.100 17.700 13.400 19H6.600C7.900 17.700 8.600 15.800 8.700 13.400C8 14.700 6.700 15.600 5.100 15.600C2.900 15.600 1.100 13.800 1.100 11.600C1.100 9.300 2.900 7.600 5.100 7.600C5.700 7.600 6.300 7.700 6.900 7.900C6.200 7.200 5.800 6.200 5.800 5.100C5.800 2.800 7.600 1 10 1Z',
};

export function Pip({ suit, x = 0, y = 0, size = 20 }: { suit: Suit; x?: number; y?: number; size?: number }) {
  return <path d={pips[suit]} transform={`translate(${x} ${y}) scale(${size / 20})`} />;
}

/** The high joker wears a gold crown, the low joker a silver jester's cap, so they differ at a glance. */
function Joker({ high }: { high: boolean }) {
  const label = high ? 'HIGH' : 'LOW';
  return (
    <>
      <text x="6" y="19" fontSize="13" fontWeight="800">{label}</text>
      {high ? (
        <g strokeLinejoin="round">
          <path className="joker-fill" d="M15 62L11 36L24 47L35 28L46 47L59 36L55 62Z" /><rect className="joker-fill" x="15" y="65" width="40" height="6" rx="2" />
          <circle className="joker-fill" cx="11" cy="33" r="3.500" /><circle className="joker-fill" cx="35" cy="25" r="3.500" /><circle className="joker-fill" cx="59" cy="33" r="3.500" />
        </g>
      ) : (
        <g strokeLinejoin="round">
          <path className="joker-fill" d="M19 64C17 50 14 45 8 47C11 35 24 35 27 45C28 36 31 30 35 27C39 30 42 36 43 45C46 35 59 35 62 47C56 45 53 50 51 64Z" />
          <circle className="joker-fill" cx="8" cy="51" r="3.500" /><circle className="joker-fill" cx="62" cy="51" r="3.500" /><circle className="joker-fill" cx="35" cy="24" r="3.500" />
        </g>
      )}
      <text x="35" y="90" fontSize="12" fontWeight="800" textAnchor="middle">JOKER</text>
    </>
  );
}

export function PlayingCard({ card }: { card: Card }) {
  const { suit, rank } = card, joker = rank >= LOW_JOKER, label = faces[rank] ?? String(rank);
  return (
    <svg className={`card pc ${joker ? (rank === HIGH_JOKER ? 'joker-high' : 'joker-low') : suit}`} viewBox="0 0 70 100" aria-hidden="true">
      <rect className="card-bg" x="1" y="1" width="68" height="98" rx="8" />
      {joker ? <Joker high={rank === HIGH_JOKER} /> : (
        <>
          <text x="15" y="24" fontSize="22" fontWeight="800" textAnchor="middle" letterSpacing="-1">{label}</text>
          <Pip suit={suit} x={8} y={29} size={14} />
          <Pip suit={suit} x={22} y={46} size={40} />
        </>
      )}
    </svg>
  );
}

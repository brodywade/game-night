import { CARDS, KINDS, type Card, type Critter, type Look } from '@/lib/games/dibs-cards.ts';

const INK = '#14131c';
const bodies: Record<Look['shape'], string> = {
  blob: 'M18 84C8 60 20 30 48 28C78 26 92 54 84 84C78 92 70 82 62 88C54 93 48 84 40 88C32 92 24 92 18 84Z',
  box: 'M22 30Q22 24 28 24H72Q78 24 78 30V80Q78 86 72 86H28Q22 86 22 80Z',
  tall: 'M36 26Q36 12 50 12Q64 12 64 26L67 82Q67 88 60 88H40Q33 88 33 82Z',
  puff: 'M50 24L58 31L69 27L72 38L84 41L80 52L89 61L79 68L80 80L68 80L61 90L50 83L39 90L32 80L20 80L21 68L11 61L20 52L16 41L28 38L31 27L42 31Z',
  ghost: 'M50 13C66 13 72 27 72 40C84 38 94 46 90 57C87 63 79 60 75 57C76 70 84 78 92 76C88 92 66 95 52 87C40 92 28 88 29 78C31 71 27 65 26 57C21 60 13 63 10 57C6 46 16 38 28 40C28 27 34 13 50 13Z',
  round: 'M50 22A33 33 0 1 1 50 88A33 33 0 1 1 50 22Z',
  frame: 'M18 20H82V88H18Z',
};
const eyeLine: Record<Look['shape'], number> = { blob: 50, box: 44, tall: 32, puff: 50, ghost: 42, round: 48, frame: 46 };

function Extra({ look }: { look: Look }) {
  const line = { fill: 'none', stroke: look.color, strokeWidth: 4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const top = look.shape === 'tall' ? 12 : look.shape === 'ghost' ? 14 : look.shape === 'frame' ? 20 : 25;
  switch (look.extra) {
    case 'legs': return <path {...line} d="M28 78L14 84L10 95M38 84L30 95M62 84L70 95M72 78L86 84L90 95M24 62L8 62M76 62L92 62" />;
    case 'antlers': return <path {...line} stroke="#d9b98a" d="M36 32L28 16L14 14M28 16L30 5M20 15L16 5M64 32L72 16L86 14M72 16L70 5M80 15L84 5" />;
    case 'ears': return <g fill={look.color} stroke={INK} strokeWidth="2.5"><path d="M26 38L22 10L42 30Z" /><path d="M74 38L78 10L58 30Z" /></g>;
    case 'wings': return <g fill="#f3e3c0" stroke={INK} strokeWidth="2.5"><path d="M24 48C4 22 -2 50 8 60C2 74 16 80 26 66Z" /><path d="M76 48C96 22 102 50 92 60C98 74 84 80 74 66Z" /></g>;
    case 'cables': return <g {...line}><path d="M26 30C10 10 40 4 34 24M52 24C46 4 74 2 64 24M76 40C96 34 94 60 78 58M24 66C4 60 6 92 24 82" /><path stroke="#ffc94d" d="M42 24C38 8 56 10 50 24M78 72C96 74 88 92 74 86" /></g>;
    case 'keys': return <g transform="translate(26 80)"><rect width="48" height="13" rx="2" fill="#fff" stroke={INK} strokeWidth="2" />{[7, 14, 24, 31, 38].map((x) => <rect key={x} x={x} width="4" height="8" fill={INK} />)}</g>;
    case 'hat': return <g transform={`translate(50 ${top + 3})`} stroke={INK} strokeWidth="2.5"><path d="M-13 0L-11 -15H11L13 0Z" fill="#39405c" /><path d="M-20 0H20" strokeWidth="5" strokeLinecap="round" /><path d="M-12 -5H12" stroke="#ff7a59" strokeWidth="3.5" /></g>;
    case 'flames': return <path d={`M30 ${top + 8}C22 ${top - 6} 34 ${top - 8} 32 ${top - 20}C42 ${top - 12} 40 ${top - 6} 46 ${top - 4}C44 ${top - 14} 52 ${top - 18} 50 ${top - 24}C62 ${top - 14} 56 ${top - 6} 62 ${top - 4}C64 ${top - 10} 66 ${top - 12} 68 ${top - 16}C76 ${top - 4} 74 ${top + 2} 70 ${top + 8}Z`} fill="#ffb13d" stroke={INK} strokeWidth="2" />;
    case 'bow': return <g transform={`translate(50 ${top + 1})`} fill="#ff6f91" stroke={INK} strokeWidth="2.5"><path d="M0 0L-15 -8V8Z" /><path d="M0 0L15 -8V8Z" /><circle r="4" /></g>;
    case 'drip': return <g fill={look.color}><path d="M12 70C6 80 8 88 12 88S18 80 12 70ZM90 62C84 74 86 82 90 82S96 74 90 62ZM86 84C82 90 83 95 86 95S90 90 86 84Z" /></g>;
    case 'antenna': return <g {...line}><path d={`M42 ${top + 4}L34 ${top - 12}M58 ${top + 4}L66 ${top - 12}`} /><g fill="#ff6464" stroke="none"><circle cx="33" cy={top - 13} r="4.5" /><circle cx="67" cy={top - 13} r="4.5" /></g></g>;
    case 'bubbles': return <g fill="none" stroke={look.color} strokeWidth="2.5"><circle cx="14" cy="30" r="6" /><circle cx="24" cy="15" r="4" /><circle cx="86" cy="24" r="7" /><circle cx="76" cy="10" r="3.5" /><circle cx="92" cy="44" r="3" /></g>;
    default: return null;
  }
}
function Eyes({ look }: { look: Look }) {
  const y = eyeLine[look.shape], n = look.eyes;
  if (!n) return <path d={`M42 ${y}h5M54 ${y}h5`} stroke={INK} strokeWidth="2" opacity=".45" />;
  const wide = look.shape === 'tall' ? 8 : 13;
  // One, a pair, or a scattering in two rows.
  const spots = n === 1 ? [[50, y, 11]] : n === 2 ? [[50 - wide, y, look.shape === 'tall' ? 6 : 8], [50 + wide, y, look.shape === 'tall' ? 6 : 8]]
    : Array.from({ length: n }, (_, i) => { const top = Math.ceil(n / 2), row = i < top ? 0 : 1, count = row ? n - top : top, at = row ? i - top : i; return [50 + (at - (count - 1) / 2) * (44 / Math.max(count, 3)), y - 7 + row * 13 + (at % 2) * 2, 5.5 - (i % 2)]; });
  return <>{spots.map(([x, cy, size], i) => <g key={i}><circle cx={x} cy={cy} r={size} fill="#fff" stroke={INK} strokeWidth="2" /><circle cx={x + size * 0.15} cy={cy + size * 0.15} r={size * 0.45} fill={INK} /></g>)}</>;
}
function Mouth({ look }: { look: Look }) {
  const y = eyeLine[look.shape] + (look.shape === 'tall' ? 16 : look.eyes > 2 ? 20 : 19), w = look.shape === 'tall' ? 9 : 16;
  switch (look.mouth) {
    case 'grin': return <path d={`M${50 - w} ${y - 3}Q50 ${y + 14} ${50 + w} ${y - 3}Z`} fill={INK} />;
    case 'flat': return <path d={`M${50 - w * 0.6} ${y + 2}Q50 ${y - 2} ${50 + w * 0.6} ${y + 2}`} fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />;
    case 'oh': return <ellipse cx="50" cy={y + 2} rx="5" ry="6.5" fill={INK} />;
    case 'slot': return <><rect x={50 - w * 0.8} y={y - 2} width={w * 1.6} height="6" rx="2" fill={INK} /><path d={`M${50 - w * 0.5} ${y + 3}h${w}v9h${-w}Z`} fill="#fff" stroke={INK} strokeWidth="1.5" /></>;
    case 'teeth': return <><path d={`M${50 - w * 1.3} ${y - 4}H${50 + w * 1.3}Q${50 + w} ${y + 13} 50 ${y + 13}Q${50 - w} ${y + 13} ${50 - w * 1.3} ${y - 4}Z`} fill={INK} /><path d={`M${50 - w * 1.2} ${y - 4}${`l${w * 0.24} 7l${w * 0.24} -7`.repeat(5)}Z`} fill="#fff" /></>;
  }
}
/** Every critter is drawn from its own shape, color, eyes, mouth and accessory. */
export function CritterArt({ critter }: { critter: Critter }) {
  const { look } = critter, behind = look.extra === 'legs' || look.extra === 'wings' || look.extra === 'antlers' || look.extra === 'cables' || look.extra === 'ears';
  return (
    <svg className="db-critter" viewBox="-4 -4 108 108" aria-hidden="true">
      <ellipse cx="50" cy="94" rx="34" ry="5" fill="#0006" />
      {behind && <Extra look={look} />}
      <path d={bodies[look.shape]} fill={look.color} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      {look.shape === 'frame' && <path d="M26 28H74V80H26Z" fill="#241f33" stroke={INK} strokeWidth="2" />}
      {look.shape === 'frame' && <ellipse cx="50" cy="57" rx="22" ry="24" fill={look.color} opacity=".92" />}
      {look.shape === 'box' && <path d="M28 30H72" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".35" />}
      {(look.shape === 'blob' || look.shape === 'round') && <path d="M28 46Q34 34 46 32" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".35" />}
      <Eyes look={look} /><Mouth look={look} />
      {!behind && <Extra look={look} />}
    </svg>
  );
}

/** Simple line-and-fill pictures on a 48 by 48 grid. `f` parts are filled with the card's color. */
const icons: Record<string, { f?: string; l?: string }> = {
  arrow: { f: 'M24 6L40 24H31V42H17V24H8Z' }, bag: { f: 'M10 20H38L41 42H7Z', l: 'M16 20Q16 8 24 8T32 20M20 30H28' },
  ball: { f: 'M24 14A15 15 0 1 1 24 44A15 15 0 1 1 24 14Z', l: 'M24 4V14M10 24H38M10 34H38M24 14Q14 29 24 44Q34 29 24 14' },
  bill: { f: 'M10 5H38V43L33 39L28 43L24 39L19 43L15 39L10 43Z', l: 'M16 14H32M16 21H32M16 28H25' },
  bird: { f: 'M5 17L14 13Q17 5 25 7Q32 9 32 18L45 36L32 33Q25 39 18 33Q12 27 14 19Z', l: 'M20 14H21M21 24Q28 23 32 31M21 36V44M27 36V44M17 44H31' }, blower: { f: 'M5 16H27L43 11V33L27 28H22L19 42H11L13 28H5Z', l: 'M12 22H20' }, board: { f: 'M10 10H38V42H10Z', l: 'M16 10V4M32 10V4M16 20H32M16 27H32M20 34H28' },
  boot: { f: 'M14 5H29V25Q42 28 42 38V42H14Z', l: 'M14 13H29M14 36H42' }, bottle: { f: 'M20 4H28V14Q35 19 35 26V44H13V26Q13 19 20 14Z', l: 'M13 28H35M13 37H35' },
  box: { f: 'M6 14L24 6L42 14V35L24 43L6 35Z', l: 'M6 14L24 22L42 14M24 22V43' }, brick: { f: 'M5 12H43V38H5Z', l: 'M5 25H43M24 12V25M14 25V38M34 25V38' },
  can: { f: 'M13 10L17 5H31L35 10V39L31 44H17L13 39Z', l: 'M13 10H35M13 39H35M26 16L20 26H28L22 34' }, canoe: { f: 'M3 20Q24 32 45 20Q41 38 24 38T3 20Z', l: 'M36 6L16 32M32 3L40 8' },
  cape: { f: 'M16 6H32L43 42Q36 37 31 42Q24 37 17 42Q12 37 5 42Z', l: 'M16 6Q24 14 32 6M20 16L16 38M28 16L32 38' }, cloud: { f: 'M12 30A8 8 0 0 1 13 15A11 11 0 0 1 34 14A8 8 0 0 1 37 30Z', l: 'M15 36L12 43M25 36L22 43M35 36L32 43' },
  coat: { f: 'M16 5L24 11L32 5L43 14L38 24L34 21V43H14V21L10 24L5 14Z', l: 'M24 11V43M29 28H31M17 28H19' }, cone: { f: 'M20 5H28L37 37H11ZM5 37H43V43H5Z', l: 'M17 17H31M14 27H34' },
  crowbar: { f: 'M31 5Q43 5 43 16L37 18Q37 11 31 11L12 38L15 43L8 44L5 37Z' }, crown: { f: 'M6 38L4 14L15 23L24 8L33 23L44 14L42 38Z', l: 'M7 32H41' },
  cup: { f: 'M8 14H34V32Q34 41 25 41H17Q8 41 8 32Z', l: 'M34 19H38Q43 19 43 25T34 31M16 9V4M25 9V4' }, door: { f: 'M11 4H37V44H11Z', l: 'M5 44H43M31 25V27M17 11H31V19H17Z' },
  drip: { f: 'M24 4Q39 25 39 31A15 13 0 0 1 9 31Q9 25 24 4Z', l: 'M16 31Q17 37 23 38' }, fist: { f: 'M9 18Q9 12 14 13Q15 8 20 10Q23 6 27 10Q32 7 34 13Q40 12 40 18V29Q40 37 32 38V44H16V38Q9 35 9 28Z', l: 'M15 13V23M21 11V23M28 11V23M34 14V23' },
  ghost: { f: 'M9 43V21A15 16 0 0 1 39 21V43L32 37L24 43L16 37Z', l: 'M18 19V23M30 19V23M20 30H28' }, glass: { f: 'M19 5A14 14 0 1 1 19 33A14 14 0 1 1 19 5Z', l: 'M29 29L43 43M12 17Q13 11 19 11' },
  hammer: { f: 'M8 7H36V20H8ZM19 20H25V44H19Z', l: 'M36 10H41V17H36' }, helmet: { f: 'M7 31Q7 9 24 9T41 31Z', l: 'M3 31H45M15 22H16M24 17H25M33 22H34M20 26H21M29 26H30' },
  key: { f: 'M14 12A10 10 0 1 1 14 32A10 10 0 1 1 14 12ZM23 19H44V25H40V31H35V25H23Z', l: 'M12 22H15' }, lamp: { f: 'M15 5H33L40 22H8ZM15 40H33V44H15Z', l: 'M24 22V40M32 22V29' },
  level: { f: 'M4 16H44V33H4Z', l: 'M16 21H32V28H16ZM24 21V28M9 24H10M38 24H39' }, lid: { f: 'M4 32Q4 14 24 14T44 32Z', l: 'M20 14Q20 7 24 7T28 14M3 36H45' },
  mitt: { f: 'M15 43V31Q5 27 6 19Q12 16 16 23V12Q17 4 26 4T36 13V43Z', l: 'M15 36H36' }, moon: { f: 'M31 6A19 19 0 1 0 42 31A16 16 0 0 1 31 6Z', l: 'M34 10H42L34 19H42' },
  oar: { f: 'M29 4L43 18Q39 27 30 25L23 18Q21 9 29 4Z', l: 'M27 21L6 42' }, person: { f: 'M24 4A8 8 0 1 1 24 20A8 8 0 1 1 24 4ZM8 44Q8 24 24 24T40 44Z', l: 'M24 27L21 34L24 41L27 34Z' },
  phone: { f: 'M14 4H34V44H14Z', l: 'M18 10H30V34H18ZM23 39H25' }, pipe: { f: 'M4 10H31Q38 10 38 17V44H25V23H4Z', l: 'M10 10V23M25 37H38' },
  rabbit: { f: 'M15 21Q8 3 15 4T22 18H26Q26 4 33 4T33 21Q41 28 36 37T24 44T12 37T15 21Z', l: 'M19 29H20M29 29H30M22 35L24 37L26 35' }, rocket: { f: 'M24 3Q35 13 32 33H16Q13 13 24 3Z', l: 'M16 25L9 36L16 34M32 25L39 36L32 34M20 38V44M28 38V44M24 16V18' },
  shade: { f: 'M15 6H33L44 38H4Z', l: 'M12 38V43M24 38V44M36 38V43M9 28H39' }, shoe: { f: 'M4 24Q12 26 17 18Q26 31 40 31Q45 33 44 40H4Z', l: 'M4 35H44M21 25L25 21M26 28L30 24' },
  skate: { f: 'M12 5H27V19Q41 21 41 31H12Z', l: 'M17 39H18M34 39H35M12 12H27', }, spatula: { f: 'M14 3H34V24H14Z', l: 'M20 8V19M28 8V19M24 24V45' },
  spray: { f: 'M15 18H33V44H15ZM19 10H29V18H19Z', l: 'M29 12H34M38 7L42 5M38 12H43M38 17L42 19M20 28H28' }, star: { f: 'M24 4L30 17L44 19L34 29L36 43L24 36L12 43L14 29L4 19L18 17Z' },
  swatter: { f: 'M12 3H36V25H12Z', l: 'M18 8V20M24 8V20M30 8V20M17 14H31M24 25V45' }, ticket: { f: 'M4 13H44V21A4 4 0 0 0 44 29V36H4V29A4 4 0 0 0 4 21Z', l: 'M31 13V18M31 22V27M31 31V36M11 21H24M11 28H20' },
  truck: { f: 'M3 11H28V34H3ZM28 19H37L45 27V34H28Z', l: 'M12 37H13M36 37H37M33 23V27H39' }, umbrella: { f: 'M4 25Q6 6 24 6T44 25Q39 21 34 25Q29 21 24 25Q19 21 14 25Q9 21 4 25Z', l: 'M24 3V38Q24 44 30 44T35 39' },
  vacuum: { f: 'M4 43V36H22V43ZM20 13Q32 8 34 22L36 38H25Z', l: 'M13 36L18 13Q20 4 30 5L41 8M27 20V30' }, whistle: { f: 'M4 14H44V23H31A12 12 0 1 1 8 27Z', l: 'M20 24A5 5 0 1 1 20 34A5 5 0 1 1 20 24M38 10V5M30 9L27 5' },
  wrench: { f: 'M35 4L29 13L35 19L44 13Q45 24 34 26L17 43Q11 47 6 42T5 31L22 14Q23 3 35 4Z', l: 'M11 37H12' },
};
export function Icon({ name }: { name: string }) {
  const { f, l } = icons[name] ?? icons.box;
  return (
    <svg className="db-icon" viewBox="0 0 48 48" aria-hidden="true">
      {f && <path d={f} fill="var(--kind)" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />}
      {l && <path d={l} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'skate' && <g fill="#fff" stroke={INK} strokeWidth="2.2"><circle cx="17" cy="38" r="5" /><circle cx="35" cy="38" r="5" /></g>}
    </svg>
  );
}

const badge = (c: Card) => (c.type === 'critter' ? String(c.str) : 'plus' in c && c.plus ? `${c.plus < 0 ? '−' : '+'}${Math.abs(c.plus)}` : c.type === 'gear' && c.escape ? 'esc' : '');
export const cardLabel = (id: number) => `${CARDS[id].name}, ${KINDS[CARDS[id].type]}${badge(CARDS[id]) ? ` ${badge(CARDS[id])}` : ''}`;
export function DibsCard({ id }: { id: number }) {
  const c = CARDS[id], b = badge(c);
  return (
    <span className={`db-card k-${c.type}`}>
      <span className="db-kind">{KINDS[c.type]}{b && <b>{b}</b>}</span>
      <span className="db-pic">{c.type === 'critter' ? <CritterArt critter={c} /> : <Icon name={c.icon} />}</span>
      <span className="db-name">{c.name}</span>
    </span>
  );
}

/** The back of every card: a closed storage door. */
export const CardBack = () => <span className="db-card db-back"><i /></span>;

/** A roll-up storage door. */
export function UnitDoor({ number, lifted }: { number: number; lifted?: boolean }) {
  return (
    <svg className="db-door" viewBox="0 0 200 150" aria-hidden="true">
      <rect x="10" y="6" width="180" height="144" rx="6" fill="#3a3550" /><rect x="22" y="20" width="156" height="130" fill="#0b0a12" />
      {lifted && <g fill="#fff"><circle cx="86" cy="122" r="6" /><circle cx="110" cy="122" r="6" /><g fill="#0b0a12"><circle cx="88" cy="123" r="2.6" /><circle cx="112" cy="123" r="2.6" /></g></g>}
      <g transform={lifted ? 'translate(0 -44)' : undefined}>
        <clipPath id={`db-door-${number}`}><rect x="22" y={lifted ? 64 : 20} width="156" height="130" /></clipPath>
        <g clipPath={`url(#db-door-${number})`}>
          {Array.from({ length: 10 }, (_, i) => <rect key={i} x="22" y={20 + i * 13} width="156" height="13" fill={i % 2 ? '#e8703f' : '#f58450'} />)}
          <path d="M84 138H116" stroke="#0b0a12" strokeWidth="6" strokeLinecap="round" />
        </g>
      </g>
      <rect x="76" y="34" width="48" height="26" rx="4" fill="#fff4dc" stroke={INK} strokeWidth="2" /><text x="100" y="53" textAnchor="middle" fontSize="18" fontWeight="800" fill={INK}>{number}</text>
    </svg>
  );
}

const find = (key: string) => CARDS.find((c) => c.key === key) as Critter;
/** The homepage picture: something is home in unit 13. */
export const DibsArt = () => (
  <div className="art-dibs"><CritterArt critter={find('raccoons')} /><UnitDoor number={13} lifted /><CritterArt critter={find('vending')} /></div>
);

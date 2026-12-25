import type { Card, Color } from '@/lib/games/last-card.ts';

export const kindName: Record<string, string> = { skip: 'Skip', reverse: 'Reverse', draw2: '+2', wild: 'Wild', wild4: 'Wild +4' };
export const cardName = (c: Card) => [c.color && c.color[0].toUpperCase() + c.color.slice(1), kindName[c.kind] ?? c.kind].filter(Boolean).join(' ');

/** Every color also has its own shape, so cards can be told apart without color. */
export function Shape({ color, x = 0, y = 0, size = 10 }: { color: Color; x?: number; y?: number; size?: number }) {
  const s = size, h = size / 2;
  if (color === 'green') return <circle cx={x + h} cy={y + h} r={h} />;
  if (color === 'blue') return <rect x={x + s * 0.06} y={y + s * 0.06} width={s * 0.88} height={s * 0.88} rx={s * 0.1} />;
  if (color === 'yellow') return <path d={`M${x + h} ${y}L${x + s} ${y + s * 0.94}H${x}Z`} />;
  return <path d={`M${x + h} ${y}L${x + s} ${y + h}L${x + h} ${y + s}L${x} ${y + h}Z`} />;
}

function Center({ kind }: { kind: string }) {
  if (kind === 'skip')
    return <g fill="none" stroke="currentColor" strokeWidth="6"><circle cx="35" cy="50" r="17" /><path d="M23 62L47 38" /></g>;
  if (kind === 'reverse')
    return (
      <g fill="none" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round">
        <path d="M18 44H50M40 33L51 44L40 55" /><path d="M52 62H20M30 51L19 62L30 73" transform="translate(0 2)" />
      </g>
    );
  if (kind === 'wild' || kind === 'wild4')
    return (
      <g>
        <g fill="var(--red)"><Shape color="red" x={13} y={26} size={20} /></g><g fill="var(--yellow)"><Shape color="yellow" x={38} y={27} size={19} /></g>
        <g fill="var(--green)"><Shape color="green" x={14} y={52} size={18} /></g><g fill="var(--blue)"><Shape color="blue" x={38} y={52} size={19} /></g>
      </g>
    );
  return <text x="35" y="67" textAnchor="middle" fontSize={kind === 'draw2' ? 38 : 50} fontWeight="800" dy={kind === 'draw2' ? -4 : 0}>{kind === 'draw2' ? '+2' : kind}</text>;
}

export function CardFace({ card }: { card: Card }) {
  const corner = card.kind === 'wild4' ? '+4' : card.kind === 'draw2' ? '+2' : /^\d$/.test(card.kind) ? card.kind : '';
  // Action cards need a mark in the corner too, since hands overlap on phones.
  const glyph = { skip: 'S', reverse: 'R', wild: 'W' }[card.kind];
  return (
    <svg className={`card ${card.color ?? 'wild'}`} viewBox="0 0 70 100" aria-hidden="true">
      <rect className="card-bg" x="1" y="1" width="68" height="98" rx="8" />
      {card.color && <><Shape color={card.color} x={51} y={8} size={11} /><Shape color={card.color} x={8} y={81} size={11} /></>}
      {corner && (
        <><text x="8" y="21" fontSize="17" fontWeight="800">{corner}</text>
          <text x="62" y="93" fontSize="17" fontWeight="800" textAnchor="end">{corner}</text></>
      )}
      {glyph && <text x="8" y="20" fontSize="15" fontWeight="800">{glyph}</text>}
      <Center kind={card.kind} />
    </svg>
  );
}

export function CardBack() {
  return (
    <svg className="card back" viewBox="0 0 70 100" aria-hidden="true">
      <rect className="card-bg" x="1" y="1" width="68" height="98" rx="8" />
      <path d="M35 28L57 50L35 72L13 50Z" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <path d="M35 40L45 50L35 60L25 50Z" fill="currentColor" />
    </svg>
  );
}

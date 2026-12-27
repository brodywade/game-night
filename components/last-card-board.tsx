'use client';
import { useEffect, useState, type CSSProperties } from 'react';
import { type Card, type Color, type LastCardView, type LogEntry } from '@/lib/games/last-card.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { CardBack, CardFace, cardName, Shape } from './card-face.tsx';
import type { Act } from './use-room.ts';

/** Where the other players sit, in percent of the table, clockwise from your left. You sit at the bottom. */
const PLACES: Record<number, [number, number][]> = {
  1: [[50, 12]],
  2: [[15, 32], [85, 32]],
  3: [[14, 46], [50, 12], [86, 46]],
  4: [[14, 60], [24, 13], [76, 13], [86, 60]],
  5: [[14, 65], [14, 31], [50, 12], [86, 31], [86, 65]],
  6: [[14, 70], [14, 41], [30, 12], [70, 12], [86, 41], [86, 70]],
  7: [[14, 72], [14, 43], [18, 13], [50, 12], [82, 13], [86, 43], [86, 72]],
};

const colors: Color[] = ['red', 'yellow', 'green', 'blue'];
const rank = (c: Card) => (c.color ? colors.indexOf(c.color) : 4) * 100 + ['skip', 'reverse', 'draw2', 'wild', 'wild4'].indexOf(c.kind) * 20 + (Number(c.kind) || 0);

export function LastCardBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as LastCardView;
  const me = room.you;
  const [wild, setWild] = useState<Card | null>(null);
  const [calling, setCalling] = useState(false);
  const myTurn = me !== null && room.turn === me;
  useEffect(() => {
    if (!myTurn) {
      setWild(null);
      setCalling(false);
    }
  }, [myTurn]);

  const nameOf = (id: string) => (id === me ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Someone');
  const move = (m: Record<string, unknown>) => act({ type: 'move', move: m });
  const play = (card: Card, color?: Color) => {
    setWild(null);
    void move({ type: 'play', cardId: card.id, color, call: calling });
    setCalling(false);
  };

  const mine = me ? s.order.indexOf(me) : -1;
  const around = [...s.order.slice(Math.max(mine, 0)), ...s.order.slice(0, Math.max(mine, 0))];
  const places: [number, number][] = [[50, 88], ...(PLACES[around.length - 1] ?? [])];
  // The top card slides in from whoever played it.
  const [playedX, playedY] = places[around.indexOf(s.log.findLast((e) => e.type === 'play')?.player ?? '')] ?? [50, 50];
  const fromX = playedX - 50, fromY = playedY - 50;
  const hand = [...s.hand].sort((a, b) => rank(a) - rank(b));
  const target = s.exposed && s.exposed !== me ? s.exposed : null;
  const seated = me !== null && mine >= 0;
  const mustDraw = myTurn && s.drawn === null;

  return (
    <div className={`lc lc-${s.color}`}>
      <div className="rv-table lc-table">
        <div className="felt" />
        {s.order.length > 2 && (
          <svg className={s.dir === 1 ? 'flow' : 'flow back'} viewBox="0 0 200 100" aria-hidden="true">
            <path d="M58 86A84 42 0 0 1 58 14M50 13L59 13.5L55 21.5M142 14A84 42 0 0 1 142 86M150 87L141 86.5L145 78.500" />
          </svg>
        )}
        <ul aria-label="Players in turn order">
          {around.map((id, i) => {
            const seat = room.seats.find((p) => p.id === id), [x, y] = places[i], count = s.counts[id], shown = Math.min(count, 8);
            return (
              <li key={id} className={room.turn === id ? 'rv-seat active' : 'rv-seat'} style={{ left: `${x}%`, top: `${y}%` }}>
                <span className="fan" aria-hidden="true">
                  {Array.from({ length: shown }, (_, n) => <i key={n} style={{ rotate: `${(n - (shown - 1) / 2) * 7}deg` }} />)}
                </span>
                <span className="seat-name">{nameOf(id)}</span>
                <span className={count === 1 ? 'seat-count last' : 'seat-count'}>{count} {count === 1 ? 'card' : 'cards'}{seat && !seat.online && ', away'}</span>
              </li>
            );
          })}
        </ul>
        <div className="piles">
          <div className="pile">
            <button className={mustDraw ? 'deck can-draw' : 'deck'} disabled={!mustDraw || busy} onClick={() => move({ type: 'draw' })} aria-label="Draw a card">
              <CardBack />
            </button>
            <span className="pile-label">{mustDraw ? (s.playable.length ? 'Draw' : 'Tap to draw') : `${s.deckCount} left`}</span>
          </div>
          <div className="pile">
            <div className="discard" key={s.top.id} role="img" aria-label={`Top card: ${cardName(s.top)}`}
              style={{ '--dx': `${fromX * 2}px`, '--dy': `${fromY * 2}px` } as CSSProperties}><CardFace card={s.top} /></div>
            <span className="pile-label color-label">
              <svg viewBox="0 0 10 10" aria-hidden="true"><Shape color={s.color} /></svg>{s.color}
            </span>
          </div>
        </div>
        {wild && (
          <div className="picker" role="dialog" aria-label="Pick a color">
            <p>Pick a color</p>
            <div>
              {colors.map((c) => (
                <button key={c} className={`swatch ${c}`} aria-label={c} onClick={() => play(wild, c)}><svg viewBox="0 0 10 10"><Shape color={c} /></svg></button>
              ))}
            </div>
            <button className="btn small" onClick={() => setWild(null)}>Cancel</button>
          </div>
        )}
      </div>

      <div className="lc-info">
        <p className="turn-line" aria-live="polite">
          {room.turn ? (myTurn ? (s.drawn !== null ? 'Play the card you drew, or pass' : 'Your turn') : `${nameOf(room.turn)}’s turn`) : 'Round over'}
          <span className="direction">{s.order.length > 2 && (s.dir === 1 ? 'Going clockwise ↻' : 'Going counterclockwise ↺')}</span>
        </p>
        <p className="log-line">{s.log.slice(-2).map((e) => describe(e, nameOf)).join(' ')}</p>
      </div>

      {seated && (
        <>
          <div className="lc-actions">
            {s.exposed === me && room.turn && <button className="btn loud" disabled={busy} onClick={() => move({ type: 'call' })}>Call “last card” now!</button>}
            {target && room.turn && <CatchButton key={room.version} delay={s.catchIn} name={nameOf(target)} busy={busy} onCatch={() => move({ type: 'catch' })} />}
            {myTurn && s.hand.length === 2 && s.playable.length > 0 && (
              <button className={calling ? 'btn pressed' : 'btn'} aria-pressed={calling} onClick={() => setCalling(!calling)}>
                {calling ? 'Calling “last card” with this play' : 'Call “last card”'}
              </button>
            )}
            {myTurn && s.drawn !== null && <button className="btn" disabled={busy} onClick={() => move({ type: 'pass' })}>Pass</button>}
          </div>
          <div className="hand" aria-label={`Your hand, ${hand.length} cards`}>
            {hand.map((card) => {
              const ok = s.playable.includes(card.id);
              return (
                <button key={card.id} aria-label={cardName(card)} disabled={!ok || busy}
                  className={['hand-card', ok && 'playable', wild?.id === card.id && 'chosen'].filter(Boolean).join(' ')}
                  onClick={() => (card.color ? play(card) : setWild(card))}>
                  <CardFace card={card} />
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** Stays disabled for the head start the other player gets to call it themselves. */
function CatchButton({ delay, name, busy, onCatch }: { delay: number; name: string; busy: boolean; onCatch: () => void }) {
  const [ready, setReady] = useState(delay <= 0);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), delay);
    return () => clearTimeout(timer);
  }, [delay]);
  return <button className="btn loud" disabled={!ready || busy} onClick={onCatch}>Catch {name}!</button>;
}

function describe(e: LogEntry, nameOf: (id: string) => string): string {
  const who = nameOf(e.player);
  const to = e.target ? nameOf(e.target) : '';
  const them = to === 'You' ? 'you' : to;
  switch (e.type) {
    case 'play': return `${who} played ${cardName(e.card!)}${e.card!.color ? '' : `, now ${e.color}`}.`;
    case 'draw': return e.count ? `${who} drew a card.` : `${who} had nothing left to draw.`;
    case 'pass': return `${who} passed.`;
    case 'skip': return `${to} ${to === 'You' ? 'were' : 'was'} skipped.`;
    case 'penalty': return `${to} drew ${e.count} and missed a turn.`;
    case 'call': return `${who} called last card.`;
    case 'catch': return `${who} caught ${them}: ${e.count} extra cards.`;
    case 'leave': return `${who} left.`;
    default: return '';
  }
}

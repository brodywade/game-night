'use client';
import { useEffect, useState } from 'react';
import { type Card, type Color, type LastCardView, type LogEntry } from '@/lib/games/last-card.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { CardBack, CardFace, cardName, Shape } from './card-face.tsx';
import type { Act } from './use-room.ts';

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
  const others = [...s.order.slice(mine + 1), ...s.order.slice(0, Math.max(mine, 0))];
  const hand = [...s.hand].sort((a, b) => rank(a) - rank(b));
  const target = s.exposed && s.exposed !== me ? s.exposed : null;
  const seated = me !== null && mine >= 0;
  const mustDraw = myTurn && s.drawn === null;

  return (
    <div className={`lc lc-${s.color}`}>
      <ul className="opponents" aria-label="Other players in turn order">
        {others.map((id) => {
          const seat = room.seats.find((p) => p.id === id);
          return (
            <li key={id} className={room.turn === id ? 'seat active' : 'seat'}>
              <span className="seat-name">{seat?.name}</span>
              <span className="mini-hand" aria-hidden="true">{Array.from({ length: Math.min(s.counts[id], 10) }, (_, i) => <i key={i} />)}</span>
              <span className="seat-count">{s.counts[id]} {s.counts[id] === 1 ? 'card' : 'cards'}{seat && !seat.online && ', away'}</span>
            </li>
          );
        })}
      </ul>

      <div className="table">
        <div className="pile">
          <button className={mustDraw ? 'deck can-draw' : 'deck'} disabled={!mustDraw || busy} onClick={() => move({ type: 'draw' })} aria-label="Draw a card">
            <CardBack />
          </button>
          <span className="pile-label">{mustDraw ? (s.playable.length ? 'Draw' : 'Tap to draw') : `${s.deckCount} left`}</span>
        </div>
        <div className="pile">
          <div className="discard" key={s.top.id} role="img" aria-label={`Top card: ${cardName(s.top)}`}><CardFace card={s.top} /></div>
          <span className="pile-label color-label">
            <svg viewBox="0 0 10 10" aria-hidden="true"><Shape color={s.color} /></svg>{s.color}
          </span>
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
          <span className="direction">{s.order.length > 2 && (s.dir === 1 ? 'Play moves right →' : '← Play moves left')}</span>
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

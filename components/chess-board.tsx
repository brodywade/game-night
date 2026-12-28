'use client';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ChessView } from '@/lib/games/chess.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Plate, Squares } from './chess-parts.tsx';
import { Piece, pieceName } from './chess-pieces.tsx';
import type { Act } from './use-room.ts';

// Only needed once a game ends.
const ChessReview = lazy(() => import('./chess-review.tsx'));

/** The game while it is played, then a walkthrough of it. */
export function ChessBoard(props: { room: RoomView; act: Act; busy: boolean }) {
  const live = <LiveBoard {...props} />;
  return props.room.status === 'finished' ? <Suspense fallback={live}><ChessReview room={props.room} /></Suspense> : live;
}

function LiveBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as ChessView;
  const me = room.you;
  const [from, setFrom] = useState<string | null>(null);
  const [promoting, setPromoting] = useState<{ from: string; to: string } | null>(null);
  const [resigning, setResigning] = useState(false);
  const moveList = useRef<HTMLOListElement>(null);
  const flipped = me === s.black;
  const playing = room.status === 'playing' && (me === s.white || me === s.black);

  useEffect(() => {
    setFrom(null);
    setPromoting(null);
    moveList.current?.scrollTo({ top: 1e6, left: 1e6 });
  }, [s.fen]);

  const vsBot = room.seats.some((p) => p.bot && (p.id === s.white || p.id === s.black));
  const whiteToMove = s.fen.split(' ')[1] === 'w';
  const targets = new Map(s.legal.filter((m) => m.from === from).map((m) => [m.to, m]));
  const movable = new Set(s.legal.map((m) => m.from));
  const move = (m: Record<string, unknown>) => act({ type: 'move', move: m });

  function tap(square: string) {
    const target = targets.get(square);
    if (target && from) {
      if (target.promotion) setPromoting({ from, to: square });
      else void move({ type: 'move', from, to: square });
      setFrom(null);
    } else setFrom(movable.has(square) && square !== from ? square : null);
  }

  return (
    <div className="chess">
      <div className="board-side">
        <Plate room={room} color={flipped ? 'White' : 'Black'} />
        <div className="board-wrap">
          <Squares fen={s.fen} flipped={flipped} check={s.check} last={s.last} onTap={tap} busy={busy}
            from={from} targets={new Set(targets.keys())} movable={movable} />
          {promoting && (
            <div className="picker" role="dialog" aria-label="Promote pawn">
              <p>Promote to</p>
              <div>
                {['q', 'r', 'b', 'n'].map((p) => (
                  <button key={p} className="swatch" aria-label={pieceName[p]} onClick={() => { void move({ type: 'move', ...promoting, promotion: p }); setPromoting(null); }}>
                    <Piece code={(whiteToMove ? 'w' : 'b') + p} />
                  </button>
                ))}
              </div>
              <button className="btn small" onClick={() => setPromoting(null)}>Cancel</button>
            </div>
          )}
        </div>
        <Plate room={room} color={flipped ? 'Black' : 'White'} />
      </div>

      <aside className="chess-panel">
        <h2>Moves</h2>
        {s.moves.length ? (
          <ol className="moves" ref={moveList} tabIndex={0}>
            {Array.from({ length: Math.ceil(s.moves.length / 2) }, (_, i) => (
              <li key={i}><span>{i + 1}.</span><b>{s.moves[i * 2]}</b><b>{s.moves[i * 2 + 1]}</b></li>
            ))}
          </ol>
        ) : <p className="muted">White moves first.</p>}
        {playing && (
          <div className="chess-actions">
            {s.drawOffer && s.drawOffer !== me ? (
              <><p>Your opponent offers a draw.</p>
                <button className="btn primary" disabled={busy} onClick={() => move({ type: 'accept_draw' })}>Accept draw</button>
                <button className="btn" disabled={busy} onClick={() => move({ type: 'decline_draw' })}>Decline</button></>
            ) : resigning ? (
              <><p>Resign this game?</p>
                <button className="btn danger" disabled={busy} onClick={() => { setResigning(false); void move({ type: 'resign' }); }}>Resign</button>
                <button className="btn" onClick={() => setResigning(false)}>Keep playing</button></>
            ) : (
              <>{vsBot && <button className="btn" disabled={busy || s.moves.length < (flipped ? 2 : 1)} onClick={() => act({ type: 'undo' })}>Undo</button>}
                <button className="btn" disabled={busy || !!s.drawOffer} onClick={() => move({ type: 'offer_draw' })}>{s.drawOffer ? 'Draw offered' : 'Offer draw'}</button>
                <button className="btn" onClick={() => setResigning(true)}>Resign</button></>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

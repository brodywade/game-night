'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChessView } from '@/lib/games/chess.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Piece, pieceName } from './chess-pieces.tsx';
import type { Act } from './use-room.ts';

function readFen(fen: string): Record<string, string> {
  const pieces: Record<string, string> = {};
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch);
      else pieces['abcdefgh'[file++] + (8 - r)] = (ch === ch.toLowerCase() ? 'b' : 'w') + ch.toLowerCase();
    }
  });
  return pieces;
}

/** Counts down by itself between updates. `ms` was right when it arrived. */
function Clock({ ms, running }: { ms: number; running: boolean }) {
  const arrived = useMemo(() => performance.now(), [ms, running]);
  const [now, setNow] = useState(arrived);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(timer);
  }, [running]);
  const left = Math.max(0, running ? ms - Math.max(0, now - arrived) : ms), low = left < 20_000;
  // Whole seconds round up, so 0:00 only ever means the time is gone.
  const seconds = low ? Math.floor(left / 100) / 10 : Math.ceil(left / 1000);
  const text = `${Math.floor(seconds / 60)}:${low ? (seconds % 60).toFixed(1).padStart(4, '0') : String(seconds % 60).padStart(2, '0')}`;
  return <time className={`clock${running ? ' running' : ''}${low ? ' low' : ''}`} role="timer" aria-label={`${text} left`}>{text}</time>;
}

export function ChessBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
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

  const pieces = readFen(s.fen);
  const whiteToMove = s.fen.split(' ')[1] === 'w';
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? 'hgfedcba' : 'abcdefgh';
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

  const plate = (id: string, color: 'White' | 'Black') => {
    const seat = room.seats.find((p) => p.id === id);
    return (
      <div className={room.turn === id ? 'plate active' : 'plate'}>
        <i className={`dot ${color.toLowerCase()}`} />
        <strong>{seat?.name ?? 'Player'}{id === me && ' (you)'}</strong>
        {seat?.level && <span className="rating">{seat.level}</span>}
        <span>{color}{seat && !seat.online && ', away'}</span>
        {room.turn === id && <em>{s.check ? 'In check' : seat?.bot ? 'Thinking' : 'To move'}</em>}
        {s.clock && <Clock ms={s.clock[color === 'White' ? 'white' : 'black']} running={s.clock.running && room.turn === id} />}
      </div>
    );
  };
  const topIsWhite = flipped;

  return (
    <div className="chess">
      <div className="board-side">
        {topIsWhite ? plate(s.white, 'White') : plate(s.black, 'Black')}
        <div className="board-wrap">
          <div className="board" role="group" aria-label="Chess board">
            {ranks.flatMap((rank, r) => [...files].map((file, f) => {
              const square = file + rank;
              const piece = pieces[square];
              const label = `${square}${piece ? `, ${piece[0] === 'w' ? 'white' : 'black'} ${pieceName[piece[1]]}` : ''}${targets.has(square) ? ', can move here' : ''}`;
              const cls = ['square', (r + f) % 2 ? 'sq-dark' : 'sq-light',
                square === from && 'selected', targets.has(square) && (piece ? 'capture' : 'target'),
                (s.last?.from === square || s.last?.to === square) && 'last',
                s.check && piece === (whiteToMove ? 'wk' : 'bk') && 'in-check', movable.has(square) && 'movable'];
              return (
                <button key={square} className={cls.filter(Boolean).join(' ')} aria-label={label} disabled={busy} onClick={() => tap(square)}>
                  {piece && <Piece code={piece} />}
                  {f === 0 && <span className="rank">{rank}</span>}
                  {r === 7 && <span className="file">{file}</span>}
                </button>
              );
            }))}
          </div>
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
        {topIsWhite ? plate(s.black, 'Black') : plate(s.white, 'White')}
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
              <><button className="btn" disabled={busy || !!s.drawOffer} onClick={() => move({ type: 'offer_draw' })}>{s.drawOffer ? 'Draw offered' : 'Offer draw'}</button>
                <button className="btn" onClick={() => setResigning(true)}>Resign</button></>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

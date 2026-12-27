'use client';
import { useEffect, useMemo, useState } from 'react';
import type { ChessView } from '@/lib/games/chess.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Piece, pieceName } from './chess-pieces.tsx';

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

/** A player's name, rating and clock, above or below the board. */
export function Plate({ room, color }: { room: RoomView; color: 'White' | 'Black' }) {
  const s = room.state as ChessView, id = color === 'White' ? s.white : s.black;
  const seat = room.seats.find((p) => p.id === id);
  return (
    <div className={room.turn === id ? 'plate active' : 'plate'}>
      <i className={`dot ${color.toLowerCase()}`} />
      <strong>{seat?.name ?? 'Player'}{id === room.you && ' (you)'}</strong>
      {seat?.level && <span className="rating">{seat.level}</span>}
      <span>{color}{seat && !seat.online && ', away'}</span>
      {room.turn === id && <em>{s.check ? 'In check' : seat?.bot ? 'Thinking' : 'To move'}</em>}
      {s.clock && <Clock ms={s.clock[color === 'White' ? 'white' : 'black']} running={s.clock.running && room.turn === id} />}
    </div>
  );
}

type Squares = {
  fen: string; flipped: boolean; check: boolean; last: { from: string; to: string } | null;
  /** Leave these out for a board that is only for looking at. */
  onTap?: (square: string) => void; busy?: boolean; from?: string | null; targets?: Set<string>; movable?: Set<string>;
  /** Something to pin on one square. */
  pin?: { square: string; node: React.ReactNode } | null;
};

export function Squares({ fen, flipped, check, last, onTap, busy, from, targets, movable, pin }: Squares) {
  const pieces = readFen(fen), checked = check && (fen.split(' ')[1] === 'w' ? 'wk' : 'bk');
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1], files = flipped ? 'hgfedcba' : 'abcdefgh';
  return (
    <div className="board" role="group" aria-label="Chess board">
      {ranks.flatMap((rank, r) => [...files].map((file, f) => {
        const square = file + rank, piece = pieces[square], target = !!targets?.has(square);
        const label = `${square}${piece ? `, ${piece[0] === 'w' ? 'white' : 'black'} ${pieceName[piece[1]]}` : ''}${target ? ', can move here' : ''}`;
        const cls = ['square', (r + f) % 2 ? 'sq-dark' : 'sq-light',
          square === from && 'selected', target && (piece ? 'capture' : 'target'),
          (last?.from === square || last?.to === square) && 'last',
          checked && piece === checked && 'in-check', movable?.has(square) && 'movable'].filter(Boolean).join(' ');
        const inside = (
          <>
            {piece && <Piece code={piece} />}
            {f === 0 && <span className="rank">{rank}</span>}
            {r === 7 && <span className="file">{file}</span>}
            {pin?.square === square && pin.node}
          </>
        );
        return onTap
          ? <button key={square} className={cls} aria-label={label} disabled={busy} onClick={() => onTap(square)}>{inside}</button>
          : <div key={square} className={cls} role="img" aria-label={label}>{inside}</div>;
      }))}
    </div>
  );
}

'use client';
import { useEffect, useState } from 'react';
import { CLIMBERS, columnsOf, HEIGHT, TO_WIN, type Climb, type LedgeView } from '@/lib/games/ledge.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Die } from './hexstead-art.tsx';
import { Mountain } from './ledge-art.tsx';
import type { Act } from './use-room.ts';

/** How long a bust stays on screen before the next turn shows. */
const BUST_MS = 2600;

export function LedgeBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as LedgeView, me = room.you && s.order.includes(room.you) ? room.you : null;
  const [hover, setHover] = useState<number[] | null>(null);
  const ended = s.last?.n ?? 0;
  const [seen, setSeen] = useState(ended);
  const [falling, setFalling] = useState(false);
  if (ended !== seen) {
    setSeen(ended);
    setFalling(ended > seen && s.last!.kind === 'bust');
  }
  useEffect(() => {
    if (!falling) return;
    const timer = setTimeout(() => setFalling(false), BUST_MS);
    return () => clearTimeout(timer);
  }, [falling, ended]);
  useEffect(() => setHover(null), [s.rolls, s.phase]);

  // The next player may already be rolling. Their dice take over from the bust.
  const bust = falling && !s.dice ? s.last : null;
  const mover = bust?.player ?? room.turn;
  const myTurn = me !== null && room.turn === me && !bust, picking = myTurn && s.phase === 'pick';
  const nameOf = (id: string) => (id === room.you ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Someone');
  const color = (id: string) => room.seats.find((p) => p.id === id)?.color ?? 'none';
  const climbers: Climb = bust?.climbers ?? s.climbers, dice = bust?.dice ?? s.dice;
  const used = Object.keys(climbers).length;
  const topped = Object.keys(s.climbers).map(Number).filter((c) => s.climbers[c] === HEIGHT[c]);
  const winning = !!room.turn && topped.length > 0 && columnsOf(s.owners, room.turn).length + topped.length >= TO_WIN;
  const move = (m: Record<string, unknown>) => act({ type: 'move', move: m });

  let line = '', note = '';
  if (bust) {
    line = `${nameOf(bust.player)} went bust`;
    note = `Nothing in that roll could move, so this turn’s climb is lost.`;
  } else if (s.phase === 'over') line = 'Game over';
  else if (picking) {
    line = 'Choose how to pair the dice';
    if (s.pairings.some((p) => p.moves.length > 1)) note = 'Where only one pair can move, you choose which.';
  } else if (myTurn && !used) line = 'Your turn. Roll the dice';
  else if (myTurn) {
    line = winning ? 'Stop now and you win!' : 'Roll again, or stop here?';
    note = winning ? '' : used < CLIMBERS ? `You have ${CLIMBERS - used} more ${CLIMBERS - used === 1 ? 'climber' : 'climbers'} to place.` : 'All your climbers are out.';
  } else line = s.phase === 'pick' ? `${nameOf(room.turn!)} is choosing a pair` : `${nameOf(room.turn!)}’s turn`;
  if (!note && !used && !dice && s.last?.kind === 'stop' && s.phase !== 'over')
    note = `${nameOf(s.last.player)} stopped${s.last.topped.length ? ` and finished ${s.last.topped.length > 1 ? 'columns' : 'column'} ${s.last.topped.join(' and ')}` : ''}.`;

  return (
    <div className={`lg c-${mover ? color(mover) : 'none'}`}>
      <Mountain s={s} climbers={climbers} mover={mover} fallen={!!bust} targets={picking ? s.pairings.flatMap((p) => p.moves) : []} preview={picking ? hover : null}
        nameOf={nameOf} color={color} />
      <div className="lg-side">
        <ul className="lg-players" aria-label="Players in turn order">
          {s.order.map((id) => {
            const seat = room.seats.find((p) => p.id === id), won = columnsOf(s.owners, id);
            return (
              <li key={id} className={`seat c-${color(id)}${mover === id ? ' active' : ''}`}>
                <span className="seat-name"><i className="swab" /> {nameOf(id)}{seat && !seat.online && <small className="muted"> away</small>}</span>
                <span className="lg-won" role="img" aria-label={`${won.length} of ${TO_WIN} columns${won.length ? `: ${won.join(', ')}` : ''}`}>
                  {Array.from({ length: Math.max(TO_WIN, won.length) }, (_, i) => <i key={i} className={won[i] ? 'on' : ''}>{won[i]}</i>)}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="lg-play">
          <div className="lg-status">
            <p className="turn-line" aria-live="polite">{line}</p>
            <p className="log-line">{note}</p>
          </div>
          {!picking && s.phase !== 'over' && (
            <div className={`lg-dice${bust ? ' bust' : ''}`} key={s.rolls} role="img" aria-label={dice ? `Rolled ${dice.join(', ')}` : 'No dice rolled yet'}>
              {dice ? dice.map((d, i) => <Die key={i} value={d} />) : [0, 1, 2, 3].map((i) => <i key={i} />)}
            </div>
          )}
          {picking && (
            <div className="lg-pairs" role="group" aria-label="Pairings" key={s.rolls}>
              {s.pairings.map((p) => (
                <div key={p.sums[0]} className={p.moves.length ? 'lg-pair' : 'lg-pair none'}>
                  {[0, 1].map((half) => (
                    <span key={half} role="img" aria-label={`${p.dice[half * 2]} and ${p.dice[half * 2 + 1]} make ${p.sums[half]}`}>
                      <Die value={p.dice[half * 2]} /><Die value={p.dice[half * 2 + 1]} />
                    </span>
                  ))}
                  <div>
                    {!p.moves.length && <span className="muted">No move</span>}
                    {p.moves.map((cols) => (
                      <button key={String(cols)} className="btn" disabled={busy} onClick={() => move({ type: 'pick', cols })}
                        aria-label={cols[0] === cols[1] ? `Climb twice in column ${cols[0]}` : `Climb in ${cols.length > 1 ? 'columns' : 'column'} ${cols.join(' and ')}`}
                        onPointerEnter={() => setHover(cols)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(cols)} onBlur={() => setHover(null)}>
                        {cols[0] === cols[1] ? `${cols[0]} twice` : cols.join(' + ')}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {me && s.phase !== 'over' && !picking && (
            <div className="lg-actions">
              <button className={`btn${winning && myTurn ? '' : ' primary'}`} disabled={busy || !myTurn} onClick={() => move({ type: 'roll' })}>{myTurn && used ? 'Roll again' : 'Roll dice'}</button>
              <button className={`btn${winning && myTurn ? ' loud' : ''}`} disabled={busy || !myTurn || !used} onClick={() => move({ type: 'stop' })}>Stop and save</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function LedgeRules() {
  return (
    <div className="rules">
      <p>Be the first to reach the top of <b>3 columns</b>.</p>
      <p>On your turn, roll four dice and split them into <b>two pairs</b>. Each pair’s total is a column, and you climb one space in each. A pair of 7s climbs two spaces in column 7.</p>
      <p>You have <b>3 climbers</b> a turn, one per column. Once all three are out, only their columns can move. If both pairs can move you must take both. If only one can, you take that one, and if there’s a climber for either but not both, you choose.</p>
      <p>After each move, <b>roll again or stop</b>. Stopping saves your climb: tents mark your spots, and you carry on from them next time.</p>
      <p>If nothing in a roll can move, you <b>go bust</b> and lose everything you climbed this turn.</p>
      <p>Stop with a climber at the top and the <b>column is yours</b>. It’s closed for the rest of the game, and everyone else’s tents in it come down. Players can share a space anywhere else.</p>
    </div>
  );
}

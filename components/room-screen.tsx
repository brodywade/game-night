'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { catalog, COLORS, DEFAULT_LEVEL, GOALS, LEVELS, SIDES, TIMES, topLimit, TURN_TIMES, type Side, type TimeId } from '@/lib/games/catalog.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { ChessBoard } from './chess-board.tsx';
import { ChessRating } from './chess-rating.tsx';
import { DibsBoard, DibsRules } from './dibs-board.tsx';
import { HexsteadBoard, HexsteadRules } from './hexstead-board.tsx';
import { gameLength, HexsteadStats } from './hexstead-stats.tsx';
import { House } from './hexstead-art.tsx';
import { LastCardBoard } from './last-card-board.tsx';
import { Climber } from './ledge-art.tsx';
import { LedgeBoard, LedgeRules } from './ledge-board.tsx';
import { ColorDie } from './quintet-art.tsx';
import { QuintetBoard, QuintetRules } from './quintet-board.tsx';
import { RegroupBoard, RegroupRules } from './regroup-board.tsx';
import { RiverBoard, RiverRules } from './river-board.tsx';
import { SpadesBoard, SpadesRules } from './spades-board.tsx';
import { WaybackBoard, WaybackRules } from './wayback-board.tsx';
import { useNickname } from './nickname.ts';
import { useRoom, type Act } from './use-room.ts';

const boards = { chess: ChessBoard, 'last-card': LastCardBoard, hexstead: HexsteadBoard, river: RiverBoard, spades: SpadesBoard, ledge: LedgeBoard, quintet: QuintetBoard, wayback: WaybackBoard, regroup: RegroupBoard, dibs: DibsBoard };
const rules = { hexstead: HexsteadRules, river: RiverRules, spades: SpadesRules, ledge: LedgeRules, quintet: QuintetRules, wayback: WaybackRules, regroup: RegroupRules, dibs: DibsRules };

export function RoomScreen({ code, accountName }: { code: string; accountName: string | null }) {
  const router = useRouter();
  const { room, status, error, busy, act } = useRoom(code);
  const [leaving, setLeaving] = useState(false);

  if (status === 'gone')
    return (
      <main className="notice"><h1>This room has closed</h1><p>Rooms are removed after a week without play.</p><Link className="btn primary" href="/">Start a new one</Link></main>
    );
  if (!room) return <main className="notice"><p className="muted">Opening room {code}…</p></main>;

  const game = catalog[room.game];
  const Board = boards[room.game];
  const leave = async () => {
    if (room.status === 'playing' && !leaving) return setLeaving(true);
    if (await act({ type: 'leave' })) router.push('/');
  };
  const away = room.status === 'playing' ? room.seats.filter((s) => s.removable) : [];

  return (
    <main className={`room room-${room.game}`}>
      <div className="room-bar">
        <h1>{game.name}</h1>
        <Invite code={code} />
        {status === 'connecting' && <span className="muted" role="status">Reconnecting…</span>}
        <span className="spacer" />
        {!room.you && room.status === 'playing' && <span className="muted">You’re watching</span>}
        {room.you && leaving && <span className="muted">{room.game === 'chess' ? 'Leaving forfeits the game.' : room.game === 'spades' ? 'Leave? A bot will take your seat.' : 'Leave mid-round?'}</span>}
        {room.you && leaving && <button className="btn small" onClick={() => setLeaving(false)}>Stay</button>}
        {room.you && <button className={leaving ? 'btn small danger' : 'btn small'} disabled={busy} onClick={leave}>Leave</button>}
      </div>
      <p className="toast" role="alert">{error}</p>
      {away.map((s) => (
        <p key={s.id} className="away-note">{s.name} has been away for over a minute.
          <button className="btn small" disabled={busy} onClick={() => act({ type: 'remove', seat: s.id })}>
            {room.game === 'chess' ? 'Claim the win' : room.game === 'spades' ? 'Let a bot take over' : 'Continue without them'}
          </button>
        </p>
      ))}
      {room.status === 'finished' && <ResultBanner room={room} act={act} busy={busy} />}
      {room.status === 'finished' && room.game === 'chess' && room.state && <ChessRating room={room} />}
      {room.status === 'finished' && room.game === 'hexstead' && room.state && <HexsteadStats room={room} />}
      {room.state && <Board room={room} act={act} busy={busy} />}
      {room.status !== 'playing' && <Lobby room={room} act={act} busy={busy} accountName={accountName} />}
    </main>
  );
}

function Invite({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = `${location.origin}/room/${code}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Game Night', url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Sharing was cancelled. The code stays visible to read out.
    }
  }
  return (
    <span className="invite"><span className="room-code" aria-label={`Room code ${code}`}>{code}</span>
      <button className="btn small" onClick={share}><span aria-live="polite">{copied ? 'Link copied' : 'Invite'}</span></button></span>
  );
}

function ResultBanner({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const ready = room.you === room.host && room.seats.filter((s) => !s.left).length >= catalog[room.game].min;
  const winner = room.result?.winners[0];
  const name = winner === room.you ? 'You' : room.seats.find((s) => s.id === winner)?.name ?? 'Winner';
  const reason = room.result?.reason ?? '';
  const tied = (room.result?.winners ?? []).map((id) => (id === room.you ? 'You' : room.seats.find((s) => s.id === id)?.name ?? 'Someone')).sort((a, b) => Number(b === 'You') - Number(a === 'You'));
  return (
    <div className="result" role="status">
      <strong>{!winner ? 'It’s a draw' : tied.length > 1 ? `${new Intl.ListFormat('en').format(tied)} win` : winner === room.you ? 'You win!' : `${name} wins`}</strong>
      <span>{!winner ? reason : tied.length > 1 ? reason.replace(/^./, (c) => c.toUpperCase()) : room.game === 'chess' ? reason.replace(/^wins,? ?/, '').replace(/^./, (c) => c.toUpperCase()) : `${name} ${name === 'You' ? reason.replace('their', 'your').replace(/^is/, 'are') : reason}`}</span>
      {room.game === 'hexstead' && room.state?.turnNo > 0 && <span>{gameLength(room.state)}</span>}
      {ready && <button className="btn primary" disabled={busy} onClick={() => act({ type: 'start' })}>Play again</button>}
    </div>
  );
}

function Lobby({ room, act, busy, accountName }: { room: RoomView; act: Act; busy: boolean; accountName: string | null }) {
  const { min, max } = catalog[room.game];
  const [name, setName] = useNickname(accountName);
  const seats = room.seats.filter((s) => !s.left);
  const host = seats.find((s) => s.id === room.host);
  const isHost = room.you === room.host;
  const missing = min - seats.length;
  const [level, setLevel] = useState(DEFAULT_LEVEL);
  const levels = 'levels' in catalog[room.game], canAddBot = isHost && 'bots' in catalog[room.game] && seats.length < max;
  const Rules = room.game in rules ? rules[room.game as keyof typeof rules] : null;
  const join = (e: FormEvent) => {
    e.preventDefault();
    void act({ type: 'join', name });
  };
  return (
    <section className="lobby">
      <h2>Players <span className="muted">{seats.length} of {max}</span></h2>
      <ul className="players">
        {seats.map((s) => (
          <li key={s.id}>
            <i className={s.online ? 'presence on' : 'presence'} />{s.color && <i className={`swab c-${s.color}`} title={s.color} />}<b>{s.name}</b>
            <span className="muted">{[s.id === room.you && 'you', s.id === room.host && 'host', room.partner && room.partner !== s.id && s.id !== room.host && 'other team', s.id === room.partner && (isHost ? 'your partner' : `${host?.name}’s partner`), s.bot && (s.level && !isHost ? `bot rated ${s.level}` : 'bot'), !s.online && 'away'].filter(Boolean).join(', ')}</span>
            {s.level && isHost && <LevelSelect label={`${s.name}’s rating`} value={s.level} disabled={busy} onChange={(next) => act({ type: 'bot-level', seat: s.id, level: next })} />}
            {s.removable && <button className="btn small" disabled={busy} onClick={() => act({ type: 'remove', seat: s.id })}>Remove</button>}
          </li>
        ))}
      </ul>
      {room.top && <TopPicker top={room.top} players={seats.length} busy={busy} onPick={isHost ? (top) => act({ type: 'top', top }) : null} />}
      {room.turnTime !== null && <TurnTimePicker seconds={room.turnTime} busy={busy} onPick={isHost ? (seconds) => act({ type: 'turn-time', seconds }) : null} />}
      {room.goal && <SpadesSetup room={room} busy={busy} act={isHost ? act : null} />}
      {!room.you ? (
        seats.length >= max ? <p className="muted">This room is full. You can stay and watch.</p> : (
          <form className="joined" onSubmit={join}>
            <input aria-label="Your nickname" placeholder="Nickname" value={name} maxLength={16} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
            <button className="btn primary" disabled={busy || !name.trim()}>Join game</button>
          </form>
        )
      ) : missing > 0 ? (
        <p>Use Invite to send a friend the link. You need {missing} more {missing === 1 ? 'player' : 'players'} to start{canAddBot && levels ? ', or play a bot' : canAddBot && min > 2 ? ', or add bots' : ''}.</p>
      ) : isHost ? !room.round && (
        <button className="btn primary" disabled={busy} onClick={() => act({ type: 'start' })}>Start game</button>
      ) : <p className="muted">Waiting for {host?.name} to start.</p>}
      {room.you && 'colors' in catalog[room.game] && (
        <fieldset className="colors">
          <legend>Your color</legend>
          <div>
            {COLORS.map((color) => {
              const holder = seats.find((s) => s.color === color), mine = holder?.id === room.you, taken = !!holder && !mine && !holder.bot;
              const label = color[0].toUpperCase() + color.slice(1) + (taken ? `, taken by ${holder.name}` : '');
              return (
                <button key={color} className={`color c-${color}${taken ? ' taken' : ''}`} aria-label={label} title={label} aria-pressed={mine}
                  disabled={busy || taken} onClick={() => !mine && act({ type: 'color', color })}>
                  {room.game === 'ledge' ? <svg viewBox="-19 -35 38 38" aria-hidden="true"><Climber /></svg> : room.game === 'quintet' ? <svg viewBox="-17 -17 34 34" aria-hidden="true"><ColorDie /></svg> : <svg viewBox="-17 -18 34 33" aria-hidden="true"><House /></svg>}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {canAddBot && (
        <div className="add-bot">
          {levels && <LevelSelect label="Bot rating" value={level} disabled={busy} onChange={setLevel} />}
          <button className="btn" disabled={busy} onClick={() => act({ type: 'add-bot', ...(levels && { level }) })}>Add a bot</button>
        </div>
      )}
      {room.side && isHost && <SidePicker value={room.side} busy={busy} onPick={(side) => act({ type: 'side', side })} />}
      {room.time && (isHost ? <TimePicker value={room.time} busy={busy} onPick={(time) => act({ type: 'time', time })} />
        : <p className="muted">{TIMES[room.time].group ? `${TIMES[room.time].group}, ${TIMES[room.time].label}` : 'No time limit'}</p>)}
      {Rules && !room.round && <details className="how" open><summary>How to play</summary><Rules /></details>}
    </section>
  );
}

function LevelSelect({ label, value, disabled, onChange }: { label: string; value: number; disabled: boolean; onChange: (level: number) => void }) {
  return (
    <select className="level" aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
      {LEVELS.map((n) => <option key={n} value={n}>{n} rating</option>)}
    </select>
  );
}

/** How far the rounds climb before coming back down. Only the host can change it. */
function TopPicker({ top, players, busy, onPick }: { top: number; players: number; busy: boolean; onPick: ((top: number) => void) | null }) {
  const limit = topLimit(players);
  return (
    <div className="top-pick">
      <div>
        <b id="top-label">Go up to</b>
        {onPick ? (
          <select className="level" aria-labelledby="top-label" value={top} disabled={busy} onChange={(e) => onPick(Number(e.target.value))}>
            {Array.from({ length: limit - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n} cards</option>)}
          </select>
        ) : <span>{top} cards</span>}
      </div>
      <p className="muted">{top * 2 - 1} rounds: 1 card up to {top}, then back down to 1.{onPick && ` ${Math.max(players, 2)} players can go up to ${limit}.`}</p>
    </div>
  );
}

const turnLength = (seconds: number) => (!seconds ? 'No limit' : seconds === 60 ? '1 minute' : `${seconds / 60} minutes`);
/** How long each turn may take. Only the host can change it. */
function TurnTimePicker({ seconds, busy, onPick }: { seconds: number; busy: boolean; onPick: ((seconds: number) => void) | null }) {
  return (
    <div className="top-pick">
      <div>
        <b id="turn-label">Time per turn</b>
        {onPick ? (
          <select className="level" aria-labelledby="turn-label" value={seconds} disabled={busy} onChange={(e) => onPick(Number(e.target.value))}>
            {TURN_TIMES.map((n) => <option key={n} value={n}>{turnLength(n)}</option>)}
          </select>
        ) : <span>{turnLength(seconds)}</span>}
      </div>
    </div>
  );
}

/** Teams and the score to play to. Only the host can change them. */
function SpadesSetup({ room, busy, act }: { room: RoomView; busy: boolean; act: Act | null }) {
  const others = room.seats.filter((s) => !s.left && s.id !== room.host);
  return (
    <div className="top-pick">
      {act && others.length > 1 && (
        <div>
          <b id="partner-label">Your partner</b>
          <select className="level" aria-labelledby="partner-label" value={room.partner ?? ''} disabled={busy} onChange={(e) => act({ type: 'partner', seat: e.target.value })}>
            {others.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      )}
      <div>
        <b id="goal-label">Play to</b>
        {act ? (
          <select className="level" aria-labelledby="goal-label" value={room.goal!} disabled={busy} onChange={(e) => act({ type: 'goal', goal: Number(e.target.value) })}>
            {GOALS.map((n) => <option key={n} value={n}>{n} points</option>)}
          </select>
        ) : <span>{room.goal} points</span>}
      </div>
    </div>
  );
}

function SidePicker({ value, busy, onPick }: { value: Side; busy: boolean; onPick: (side: Side) => void }) {
  return (
    <fieldset className="times sides">
      <legend>Play as</legend>
      <div>
        {(Object.keys(SIDES) as Side[]).map((id) => (
          <button key={id} className="btn small" aria-pressed={id === value} disabled={busy} onClick={() => id !== value && onPick(id)}>{SIDES[id]}</button>
        ))}
      </div>
    </fieldset>
  );
}

function TimePicker({ value, busy, onPick }: { value: TimeId; busy: boolean; onPick: (time: TimeId) => void }) {
  const ids = Object.keys(TIMES) as TimeId[];
  return (
    <fieldset className="times">
      <legend>Time per player</legend>
      {[null, 'Bullet', 'Blitz', 'Rapid'].map((group) => (
        <div key={group ?? 'none'}>
          {group && <span className="muted">{group}</span>}
          {ids.filter((id) => TIMES[id].group === group).map((id) => {
            const { label, minutes, add } = TIMES[id];
            return (
              <button key={id} className="btn small" aria-pressed={id === value} disabled={busy} onClick={() => id !== value && onPick(id)}
                aria-label={add ? `${minutes} minutes plus ${add} seconds a move` : undefined}>{label}</button>
            );
          })}
        </div>
      ))}
    </fieldset>
  );
}

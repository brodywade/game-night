'use client';
import { useEffect, useRef, useState, type PointerEvent as TilePointer } from 'react';
import { COLORS, faceOf, isJoker, JOKER_PENALTY, LATE_PENALTY, OPENING, rackValue, readSet, type LogEntry, type RegroupView } from '@/lib/games/regroup.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Shape } from './card-face.tsx';
import type { Act } from './use-room.ts';

const tileName = (id: number) => {
  const face = faceOf(id);
  return face ? `${face.color} ${face.num}` : 'joker';
};

export function TileFace({ id }: { id: number }) {
  const face = faceOf(id);
  return (
    <svg className={`rg-face ${face?.color ?? 'joker'}`} viewBox="0 0 40 54" aria-hidden="true">
      <rect x="1" y="1" width="38" height="52" rx="7" />
      {face ? <><text x="20" y="31">{face.num}</text><Shape color={face.color} x={14.5} y={37} size={11} /></>
        : <path d="M20 9L23.800 20.500L36 20.700L26.200 28L29.800 39.700L20 32.700L10.200 39.700L13.800 28L4 20.700L16.200 20.500Z" />}
    </svg>
  );
}

const byColor = (a: number, b: number) => rankOf(a, true) - rankOf(b, true);
const byNumber = (a: number, b: number) => rankOf(a, false) - rankOf(b, false);
function rankOf(id: number, colorFirst: boolean) {
  const face = faceOf(id);
  if (!face) return 10_000;
  const color = COLORS.indexOf(face.color);
  return colorFirst ? color * 100 + face.num : face.num * 100 + color;
}

/** Puts a set in reading order, finished or not. */
const tidy = (set: number[]) => readSet(set)?.tiles ?? [...set].sort(new Set(set.map((id) => faceOf(id)?.num)).size > 2 ? byColor : byNumber);

/** Adds tiles to a set. When a second copy of a number lands in the middle of a run, the run splits around it. */
function join(set: number[], ids: number[]): number[][] {
  const all = [...set, ...ids];
  if (readSet(all) || all.some(isJoker)) return [tidy(all)];
  const low: number[] = [], high: number[] = [];
  for (const id of [...all].sort(byColor)) {
    const twin = low.some((x) => faceOf(x)!.num === faceOf(id)!.num);
    if (twin || high.length) high.push(id);
    else low.push(id);
  }
  // Tiles above the doubled number all belong to the second run.
  return readSet(low) && readSet(high) ? [readSet(low)!.tiles, readSet(high)!.tiles] : [tidy(all)];
}

type Target = number | 'new' | 'rack';
type Drag = { ids: number[]; x: number; y: number };

export function RegroupBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as RegroupView, me = room.you && s.order.includes(room.you) ? room.you : null;
  const over = room.turn === null, myTurn = me !== null && room.turn === me, opened = me !== null && s.opened.includes(me);
  /** Every arrangement tried this turn, latest last. Empty until something moves. */
  const [drafts, setDrafts] = useState<number[][][]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [sort, setSort] = useState<'color' | 'number'>('color');
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragged = useRef(false);
  const moment = `${s.gameNo}:${s.turnNo}`;
  const [seen, setSeen] = useState(moment);
  if (moment !== seen) {
    setSeen(moment);
    setDrafts([]);
    setSelected([]);
    setDrag(null);
  }

  const table = (myTurn && drafts.at(-1)) || s.table;
  const fixed = new Set(s.table.flat()), onTable = new Set(table.flat());
  const rack = s.rack.filter((id) => !onTable.has(id)).sort(sort === 'color' ? byColor : byNumber);
  const placed = table.flat().filter((id) => !fixed.has(id));
  const readings = table.map(readSet), broken = readings.filter((r) => !r).length;
  const openingPoints = readings.reduce((n, r) => n + (r && r.tiles.every((id) => !fixed.has(id)) ? r.points : 0), 0);
  const changed = drafts.length > 0, ready = myTurn && placed.length > 0 && !broken && (opened || openingPoints >= OPENING);
  /** Sets already on the table can't be touched before your first play. */
  const canTouch = (id: number) => myTurn && (opened || !fixed.has(id));
  const locked = (i: number) => !opened && table[i].some((id) => fixed.has(id));
  const nameOf = (id: string) => (id === room.you ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Someone');
  const move = (m: Record<string, unknown>) => act({ type: 'move', move: m });

  function show(next: number[][][]) {
    // The first change of a turn is announced, because running out of time then costs more.
    if (next.length > 0 !== changed) void move({ type: 'moving', on: next.length > 0 });
    setDrafts(next);
    setSelected([]);
  }
  function drop(ids: number[], target: Target) {
    const going = target === 'rack' ? ids.filter((id) => !fixed.has(id)) : ids;
    if (!myTurn || !going.length || (typeof target === 'number' && (locked(target) || going.every((id) => table[target].includes(id))))) return;
    if (target === 'rack' && going.every((id) => !onTable.has(id))) return;
    const next = table.flatMap((set, i) => {
      const rest = set.filter((id) => !going.includes(id));
      if (i === target) return join(rest, going);
      // Taking tiles out of the middle of a run leaves two pieces.
      const run = readings[i]?.kind === 'run' && rest.length < set.length && rest.length > 0;
      if (!run) return [rest];
      const pieces: number[][] = [[]];
      for (const id of set) if (going.includes(id)) pieces.push([]); else pieces.at(-1)!.push(id);
      return pieces;
    });
    if (target === 'new') next.push(tidy(going));
    show([...drafts, next.filter((set) => set.length)]);
  }

  function grab(e: TilePointer, id: number) {
    dragged.current = false;
    // On a phone, table tiles are tapped, so a swipe there still scrolls.
    if (!canTouch(id) || e.button !== 0 || (e.pointerType !== 'mouse' && onTable.has(id))) return;
    const x = e.clientX, y = e.clientY, pointer = e.pointerId, ids = selected.includes(id) ? selected : [id];
    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== pointer || (!dragged.current && Math.hypot(m.clientX - x, m.clientY - y) < 7)) return;
      dragged.current = true;
      setDrag({ ids, x: m.clientX, y: m.clientY });
    };
    const stop = (m: PointerEvent) => {
      if (m.pointerId !== pointer) return;
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', stop);
      removeEventListener('pointercancel', stop);
      setDrag(null);
      if (!dragged.current || m.type === 'pointercancel') return;
      const to = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>('[data-drop]')?.dataset.drop;
      if (to) latest.current(ids, to === 'new' || to === 'rack' ? to : Number(to));
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
  }
  // A drag can outlive a render, so it drops onto whatever the table is by then.
  const latest = useRef(drop);
  useEffect(() => void (latest.current = drop));

  const pick = (id: number) => {
    if (dragged.current) return void (dragged.current = false);
    setSelected((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  };
  const tile = (id: number) => {
    const drawn = s.drawn.includes(id) && !onTable.has(id), name = drawn ? `${tileName(id)}, just drawn` : tileName(id);
    const face = <><TileFace id={id} />{drawn && <em aria-hidden="true">New</em>}</>;
    const className = ['rg-tile', selected.includes(id) && 'picked', drag?.ids.includes(id) && 'lifted', drawn && 'drawn',
      onTable.has(id) && (changed ? !fixed.has(id) : s.fresh.includes(id)) && 'fresh'].filter(Boolean).join(' ');
    return canTouch(id) ? (
      <button key={id} className={className} aria-label={name} aria-pressed={selected.includes(id)} onPointerDown={(e) => grab(e, id)} onClick={() => pick(id)}>{face}</button>
    ) : <span key={id} className={className} role="img" aria-label={name}>{face}</span>;
  };

  const submit = () => move({ type: 'play', table });
  // A finished arrangement still counts when the clock is about to run out.
  const lastCall = () => { if (ready) void submit(); };

  const latestLog = s.log.at(-1);
  let line = '', note = latestLog ? describe(latestLog, nameOf) : '';
  // Only you get told which tile it was.
  if (latestLog?.type === 'draw' && latestLog.player === me && s.drawn.length) note = `You drew ${s.drawn.map((id) => (isJoker(id) ? 'a joker' : `the ${tileName(id)}`)).join(' and ')}.`;
  if (!myTurn) {
    line = `${nameOf(room.turn ?? '')}’s turn`;
    if (s.moving) note = `${nameOf(room.turn!)} is moving tiles…`;
  } else {
    line = 'Your turn';
    if (selected.length) note = `${selected.length} picked. Tap a + to put ${selected.length === 1 ? 'it' : 'them'} there.`;
    else if (changed && broken) note = `${broken === 1 ? 'One set isn’t' : `${broken} sets aren’t`} finished yet.`;
    else if (!opened) note = changed ? `${openingPoints} of the ${OPENING} points you need to open.` : `Open with ${OPENING} points or more from your rack, or draw.`;
    else if (changed && !placed.length) note = 'Now add at least one tile from your rack.';
    else if (changed) note = 'Every set works. Play when you’re ready.';
  }
  const returnable = selected.some((id) => onTable.has(id) && !fixed.has(id));

  return (
    <div className="rg">
      <ul className="rg-players" aria-label="Players in turn order">
        {s.order.map((id) => {
          const seat = room.seats.find((p) => p.id === id), total = s.totals[id], count = s.counts[id];
          return (
            <li key={id} className={room.turn === id ? 'seat active' : 'seat'}>
              <span className="seat-name">{nameOf(id)}</span>
              <span className={count <= 3 && !over ? 'seat-count last' : 'seat-count'}>{count} {count === 1 ? 'tile' : 'tiles'}{seat && !seat.online ? ', away' : !s.opened.includes(id) && !over ? ', not open yet' : ''}</span>
              {s.gameNo > 1 && <span className="seat-count">{total.score} points, {total.wins} won</span>}
            </li>
          );
        })}
      </ul>

      {s.end && s.racks && <Scores s={s} nameOf={nameOf} />}

      <div className="rg-table" data-drop="new" aria-label="Table">
        {!table.length && !myTurn && <p className="rg-empty">No sets on the table yet</p>}
        {table.map((set, i) => (
          <div key={set[0]} className={`rg-set${readings[i] ? '' : ' broken'}${myTurn && locked(i) ? ' locked' : ''}`} data-drop={i} role="group" aria-label={readings[i] ? readings[i]!.kind : 'Unfinished set'}>
            {set.map(tile)}
            {myTurn && !locked(i) && <button className="rg-slot" disabled={!selected.length} aria-label={`Add to set ${i + 1}`} onClick={() => drop(selected, i)}>+</button>}
          </div>
        ))}
        {myTurn && <button className="rg-new" disabled={!selected.length} onClick={() => drop(selected, 'new')}>{selected.length ? '+ New set here' : table.length ? 'New set' : 'Drag tiles here, or tap them and then tap here'}</button>}
      </div>

      {!over && <div className="rg-dock">
        <div className="rg-status">
          <div>
            <p className="turn-line" aria-live="polite">{line}</p>
            <p className="log-line">{note}</p>
          </div>
          <span className="rg-pool"><b>{s.poolCount}</b> to draw</span>
          {room.timeLeft !== null && <TurnClock key={moment} left={room.timeLeft} version={room} limit={s.limit} onLastCall={myTurn ? lastCall : null} />}
        </div>
        {me && (
          <>
            <div className="rg-rack" data-drop="rack" aria-label={`Your rack, ${rack.length} tiles`}>{rack.map(tile)}</div>
            <div className="rg-actions">
              <button className="btn small" onClick={() => setSort(sort === 'color' ? 'number' : 'color')}>Sort by {sort === 'color' ? 'number' : 'color'}</button>
              {returnable && <button className="btn small" onClick={() => drop(selected, 'rack')}>Back to rack</button>}
              {changed && <button className="btn small" onClick={() => show(drafts.slice(0, -1))}>Undo</button>}
              {drafts.length > 1 && <button className="btn small" onClick={() => show([])}>Reset</button>}
              <span className="spacer" />
              {myTurn && (changed ? <button className="btn primary" disabled={busy || !ready} onClick={submit}>Play {placed.length > 0 && `${placed.length} ${placed.length === 1 ? 'tile' : 'tiles'}`}</button>
                : <button className="btn primary" disabled={busy} onClick={() => move({ type: 'draw' })}>{s.poolCount ? 'Draw a tile' : 'Pass'}</button>)}
            </div>
          </>
        )}
      </div>}
      {drag && <div className="rg-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">{drag.ids.map((id) => <span key={id} className="rg-tile"><TileFace id={id} /></span>)}</div>}
    </div>
  );
}

/** Counts down by itself between updates. `left` was right when `version` arrived. */
function TurnClock({ left, version, limit, onLastCall }: { left: number; version: unknown; limit: number; onLastCall: (() => void) | null }) {
  const [now, setNow] = useState(left);
  const call = useRef(onLastCall), called = useRef(false);
  useEffect(() => void (call.current = onLastCall));
  useEffect(() => {
    const ends = performance.now() + left;
    const tick = () => {
      const rest = Math.max(0, ends - performance.now());
      setNow(rest);
      if (rest < 900 && !called.current) {
        called.current = true;
        call.current?.();
      }
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [left, version]);
  const seconds = Math.ceil(now / 1000), text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <span className={seconds <= 10 ? 'rg-clock low' : 'rg-clock'} role="timer" aria-label={`${text} left`}>
      {text}<i style={{ width: `${Math.min(100, now / limit / 10)}%` }} />
    </span>
  );
}

/** What this game did to everyone's score, with the racks they were left with. */
function Scores({ s, nameOf }: { s: RegroupView; nameOf: (id: string) => string }) {
  const sign = (n: number) => (n > 0 ? `+${n}` : String(n).replace('-', '−'));
  return (
    <div className="rg-scores">
      <table>
        <thead><tr><th scope="col">Player</th><th scope="col">Left over</th><th scope="col">Game</th><th scope="col">Total</th><th scope="col">Won</th></tr></thead>
        <tbody>
          {[...s.order].sort((a, b) => s.totals[b].wins - s.totals[a].wins || s.totals[b].score - s.totals[a].score).map((p) => (
            <tr key={p}>
              <th scope="row">{nameOf(p)}</th>
              <td><span className="rg-left">{[...s.racks![p]].sort(byColor).map((id) => <span key={id} className="rg-tile" role="img" aria-label={tileName(id)}><TileFace id={id} /></span>)}{s.racks![p].length > 0 && <b>{rackValue(s.racks![p])}</b>}</span></td>
              <td>{sign(s.end!.points[p] ?? 0)}</td><td>{sign(s.totals[p].score)}</td><td>{s.totals[p].wins}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function describe(e: LogEntry, nameOf: (id: string) => string): string {
  const who = nameOf(e.player), tiles = e.count === 1 ? 'a tile' : `${e.count} tiles`;
  switch (e.type) {
    case 'first': return `${who} drew the highest tile (${e.count}) and ${who === 'You' ? 'go' : 'goes'} first.`;
    case 'open': return `${who} opened with ${tiles}.`;
    case 'play': return `${who} played ${tiles}.`;
    case 'draw': return `${who} drew a tile.`;
    case 'pass': return `${who} passed.`;
    case 'late': return `${who} ran out of time${e.count ? ' and drew a tile' : ''}.`;
    case 'penalty': return `${who} ran out of time mid-move${e.count ? ` and drew ${tiles}` : ''}.`;
    case 'leave': return `${who} left.`;
  }
}

export function RegroupRules() {
  return (
    <div className="rules">
      <p>Be the first to <b>play every tile</b> on your rack. There are 106 tiles: 1 to 13 in four colors, two of each, plus two jokers. Everyone starts with 14.</p>
      <p>Tiles are played in sets of 3 or more. A <b>group</b> is 3 or 4 of the same number in different colors. A <b>run</b> is 3 or more numbers in a row in one color. A 1 is always low and can’t follow a 13.</p>
      <p><b>Opening:</b> your first play has to add up to <b>{OPENING} points</b> or more, using only tiles from your rack. Each tile is worth its number. You can’t use or add to sets on the table until the turn after.</p>
      <p>After that, each turn play <b>at least one tile</b> from your rack. Add to sets, split them, or take the whole table apart, as long as every tile ends up in a finished set. If you can’t play, or would rather not, <b>draw a tile</b> and your turn ends.</p>
      <p><b>Jokers</b> stand for any tile. You can free one from the table by filling its place or rearranging its set, but you have to use it again in the same turn.</p>
      <p><b>Time:</b> if your turn runs out, you draw a tile. If you were partway through a move, the tiles go back and you draw {LATE_PENALTY}. A finished arrangement is played for you.</p>
      <p><b>Scoring:</b> when someone goes out, the others lose the total of their racks, with {JOKER_PENALTY} for a joker, and the winner gains all of it. If the tiles run out and nobody can play, the lowest rack wins and the others lose the difference. Scores carry over when you play again.</p>
    </div>
  );
}

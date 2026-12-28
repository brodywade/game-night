'use client';
import { useState } from 'react';
import { dateText, eraOf, GOAL, spotText } from '@/lib/games/wayback-dates.ts';
import type { WaybackView } from '@/lib/games/wayback.ts';
import type { RoomView } from '@/lib/rooms.ts';
import type { Act } from './use-room.ts';

export function WaybackBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as WaybackView, me = room.you && s.order.includes(room.you) ? room.you : null;
  const [spot, setSpot] = useState<number | null>(null);
  const [looking, setLooking] = useState<string | null>(null);
  // Every new event or turn starts with nothing picked, looking at your own timeline.
  const moment = `${room.round}:${s.drawn}:${s.tries.length}:${s.last?.n ?? 0}`;
  const [seen, setSeen] = useState(moment);
  const over = room.turn === null, myTurn = me !== null && room.turn === me, placing = myTurn && !!s.event;
  if (moment !== seen) {
    setSeen(moment);
    setSpot(null);
    if (myTurn) setLooking(null);
  }

  const nameOf = (id: string) => (id === room.you ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Someone');
  const list = (ids: string[]) => new Intl.ListFormat('en').format(ids.map(nameOf));
  // Without a seat of your own, you follow whoever is playing.
  const shown = looking && s.order.includes(looking) ? looking : me ?? room.turn ?? s.winners[0] ?? s.order[0];
  const line = s.lines[shown], canPlace = placing && shown === me;
  const gap = (at: number) => spotText(line[at - 1]?.year ?? null, line[at]?.year ?? null);
  const move = (m: Record<string, unknown>) => act({ type: 'move', move: m });
  const last = s.last, card = s.event ?? last?.event ?? null;

  let title = '', note = '';
  if (over) title = 'Game over';
  else if (s.event) title = myTurn ? (s.tries.length ? 'Your chance to steal it' : 'Where does this go?') : `${nameOf(room.turn!)} is ${s.tries.length ? 'trying to steal it' : 'placing it'}`;
  else title = myTurn ? 'Your turn. Draw an event' : `${nameOf(room.turn!)}’s turn to draw`;
  if (s.event) {
    const miss = s.tries.at(-1);
    if (miss) note = `Not ${spotText(miss.after, miss.before)}: ${nameOf(miss.player)} missed.`;
    else if (placing) note = 'Pick a spot on your timeline.';
  } else if (last) {
    const missed = last.misses.length ? `${list(last.misses)} missed` : '';
    note = last.player ? `${nameOf(last.player)} ${last.misses.length ? 'stole it' : 'got it right'}.${missed ? ` ${missed}.` : ''}` : `${missed}. Back in the box.`;
  }

  return (
    <div className="wb">
      <ul className="wb-seats">
        {s.order.map((p) => {
          const seat = room.seats.find((x) => x.id === p), count = s.lines[p].length;
          return (
            <li key={p}>
              <button className={`seat${room.turn === p ? ' active' : ''}`} aria-pressed={shown === p} onClick={() => setLooking(p === me ? null : p)}
                aria-label={`${nameOf(p)}, ${count} of ${GOAL} events${room.turn === p ? ', playing now' : ''}. Show timeline`}>
                <span className="seat-name">{nameOf(p)}</span>
                <span className="seat-count">{count} of {GOAL}{seat && !seat.online ? ', away' : s.tries.some((t) => t.player === p) ? ', missed' : ''}</span>
                <span className="wb-bar"><i style={{ width: `${(count / GOAL) * 100}%` }} /></span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="wb-play">
        <div className="wb-status">
          <p className="turn-line" aria-live="polite">{title}</p>
          <p className="log-line" aria-live="polite">{note}</p>
        </div>
        <div key={`${s.drawn}${s.event ? '' : 'r'}`} className={`wb-event${s.event || !last ? '' : last.player ? ' right' : ' wrong'}`}>
          {card ? <><b>{s.event ? '?' : dateText(last!.event)}</b><p>{card.text}</p></> : <><b>10,000 BC to today</b><p>Draw the first event to begin.</p></>}
        </div>
        {me && !over && (
          s.event ? (
            <button className="btn primary" disabled={busy || !canPlace || spot === null} onClick={() => spot !== null && move({ type: 'place', at: spot })}>
              {!myTurn ? 'Wait for your turn' : spot === null || !canPlace ? 'Pick a spot' : `Place it ${gap(spot)}`}
            </button>
          ) : <button className="btn primary" disabled={busy || !myTurn} onClick={() => move({ type: 'draw' })}>{myTurn ? 'Draw an event' : 'Wait for your turn'}</button>
        )}
      </div>
      <section className="wb-mine">
        <h2>{shown === me ? 'Your timeline' : `${nameOf(shown)}’s timeline`}
          {shown !== me && me && <button className="btn small" onClick={() => setLooking(null)}>Back to yours</button>}</h2>
        <ol className={`wb-line${canPlace ? ' placing' : ''}`}>
          {Array.from({ length: line.length * 2 + 1 }, (_, i) => {
            const at = i >> 1, e = line[at];
            if (i % 2 === 0) return (
              <li key={`s${at}`} className="wb-spot">
                {canPlace && <button aria-pressed={spot === at} aria-label={`Place it ${gap(at)}`} disabled={busy} onClick={() => setSpot(spot === at ? null : at)}><span>{spot === at ? '?' : '+'}</span></button>}
              </li>
            );
            return (
              <li key={e.text} className={`wb-card era-${eraOf(e.year)}${!s.event && last?.player === shown && last.event.text === e.text ? ' fresh' : ''}`}>
                <b>{dateText(e)}</b><p>{e.text}</p>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

/** The homepage picture: a short timeline with a card waiting to be placed. */
export const WaybackArt = () => (
  <div className="art-wayback">
    {[[-2560, 'The Great Pyramid'], [1066, 'Battle of Hastings'], [null, 'The Mona Lisa'], [1969, 'First Moon walk']].map(([year, text]) => (
      <div key={text} className={`wb-card ${year === null ? 'unknown' : `era-${eraOf(year as number)}`}`}><b>{year === null ? '?' : dateText({ year: year as number, about: false })}</b><p>{text}</p></div>
    ))}
  </div>
);

export function WaybackRules() {
  return (
    <div className="rules">
      <p>Be the first to line up <b>{GOAL} events</b> in the order they happened. The deck has 1,000, from about 10,000 BC to 2026.</p>
      <p>Everyone starts with one event, date showing. On your turn, <b>draw a new one</b> and decide where it goes on your timeline: before, after or between the dates you have.</p>
      <p><b>If you’re right,</b> it stays on your timeline.</p>
      <p><b>If you’re wrong,</b> the next player can steal it by placing it on their own timeline, and so on around the table. If everyone misses, it goes back in the box. Then the player after you draws.</p>
      <p><b>With two players</b> there’s no stealing: a miss goes straight back in the box.</p>
      <p>Two events from the same year can go in either order. Dates marked “about” are historians’ best estimates, and the game goes by the date on the card.</p>
    </div>
  );
}

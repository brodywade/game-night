'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { ChessView } from '@/lib/games/chess.ts';
import { label, LABELS, type Label, type Reviewed } from '@/lib/games/chess-review.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Plate, Squares } from './chess-parts.tsx';
import './chess-review.css';

/** Lets the page respond. Unlike a timer, it isn't slowed down when the tab is in the background. */
const pause = () => new Promise<void>((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(null);
});

/** Labels the moves here in the browser. They appear one by one as they are worked out. */
function useLabels(moves: string) {
  const [labels, setLabels] = useState<Reviewed[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stopped = false;
    setLabels([]);
    setFailed(false);
    (async () => {
      let since = performance.now();
      for (const done of label(moves ? moves.split(' ') : [])) {
        if (done) setLabels((all) => [...all, done]);
        if (performance.now() - since < 12) continue;
        await pause();
        if (stopped) return;
        since = performance.now();
      }
    })().catch((error) => {
      console.error(error);
      if (!stopped) setFailed(true);
    });
    return () => { stopped = true; };
  }, [moves]);
  return { labels, failed };
}

const Mark = ({ of, small }: { of: Label; small?: boolean }) =>
  <i className={`mark-${of} move-mark${small ? ' small' : ''}`} aria-hidden="true">{LABELS[of].mark}</i>;

function Arrow({ from, to, flipped }: { from: string; to: string; flipped: boolean }) {
  const at = (sq: string) => {
    const x = 'abcdefgh'.indexOf(sq[0]) + 0.5, y = 8.5 - Number(sq[1]);
    return flipped ? [8 - x, 8 - y] : [x, y];
  };
  const [x1, y1] = at(from), [x2, y2] = at(to), long = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / long, uy = (y2 - y1) / long;
  const point = (along: number, across: number) => `${x1 + ux * along - uy * across},${y1 + uy * along + ux * across}`;
  return (
    <svg className="best-arrow" viewBox="0 0 8 8" aria-hidden="true">
      <polygon points={[point(0.2, 0.09), point(long - 0.38, 0.09), point(long - 0.38, 0.25), point(long, 0), point(long - 0.38, -0.25), point(long - 0.38, -0.09), point(0.2, -0.09)].join(' ')} />
    </svg>
  );
}

const percent = (chance: number) => `${Math.round(chance * 100)}%`;

/** The next few moves the engine expects, numbered from the move being shown. */
function Line({ of, ply }: { of: string[]; ply: number }) {
  if (of.length < 2) return null;
  const text = of.slice(0, 5).map((san, i) => ((ply + i) % 2 || !i ? `${Math.ceil((ply + i) / 2)}${(ply + i) % 2 ? '.' : '…'} ` : '') + san).join(' ');
  return <p className="muted">Likely to go on: {text}</p>;
}

export default function ChessReview({ room }: { room: RoomView }) {
  const s = room.state as ChessView, total = s.moves.length, line = s.moves.join(' ');
  const { labels, failed } = useLabels(line);
  // How many moves have been played on the board being shown.
  const [at, setAt] = useState(total);
  const [started, setStarted] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const flipped = room.you === s.black;

  const positions = useMemo(() => {
    const game = new Chess(), all = [{ fen: game.fen(), check: false }];
    for (const san of line ? line.split(' ') : []) {
      game.move(san);
      all.push({ fen: game.fen(), check: game.isCheck() });
    }
    return all;
  }, [line]);

  const go = (to: number) => {
    setStarted(true);
    setAt(Math.max(0, Math.min(total, to)));
  };
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest?.('input, select, textarea')) return;
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      setStarted(true);
      setAt((now) => Math.max(0, Math.min(total, now + step)));
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, [total]);
  // Keep the current move in sight without moving the page.
  useEffect(() => {
    const box = list.current, on = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box) return;
    if (!on) return void box.scrollTo({ top: 0, left: 0 });
    const a = box.getBoundingClientRect(), b = on.getBoundingClientRect();
    box.scrollBy({ top: b.top - a.top - (a.height - b.height) / 2, left: b.left - a.left - (a.width - b.width) / 2 });
  }, [at]);

  const shown = at ? labels[at - 1] : undefined, san = s.moves[at - 1];
  const number = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'}`;
  const isBest = !!shown && shown.best.san === san;
  const move = (ply: number) => {
    const text = s.moves[ply - 1], found = labels[ply - 1];
    return text && (
      <button aria-current={ply === at || undefined} aria-label={`${number(ply)} ${text}${found ? `, ${LABELS[found.label].name}` : ''}`} onClick={() => go(ply)}>
        {text}{found && <Mark of={found.label} small />}
      </button>
    );
  };
  const nameOf = (id: string) => (id === room.you ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Player');
  // Yours first.
  const sides = flipped ? [1, 0] : [0, 1];
  const count = (kind: Label, side: number) => labels.filter((l, i) => l.label === kind && i % 2 === side).length;

  return (
    <div className="chess chess-review">
      <div className="board-side">
        <Plate room={room} color={flipped ? 'White' : 'Black'} />
        <div className="board-wrap">
          <Squares fen={positions[at].fen} check={positions[at].check} flipped={flipped} last={shown?.played ?? (at === total ? s.last : null)}
            pin={shown && { square: shown.played.to, node: <Mark of={shown.label} /> }} />
          {shown && !isBest && <Arrow {...shown.best} flipped={flipped} />}
        </div>
        <Plate room={room} color={flipped ? 'Black' : 'White'} />
      </div>

      <aside className="chess-panel">
        <h2>Walkthrough</h2>
        <div className="steps">
          <button className="btn" aria-label="Start of the game" disabled={!at} onClick={() => go(0)}>«</button>
          <button className="btn" aria-label="Previous move" disabled={!at} onClick={() => go(at - 1)}>‹</button>
          <button className="btn" aria-label="Next move" disabled={at === total} onClick={() => go(at + 1)}>›</button>
          <button className="btn" aria-label="End of the game" disabled={at === total} onClick={() => go(total)}>»</button>
        </div>
        {!started && total > 0 && <button className="btn primary" onClick={() => go(1)}>Walk through the game</button>}
        <div className="verdict" aria-live="polite">
          {!at ? <p className="muted">{total ? 'The start of the game. Press › to see the first move.' : 'No moves were played.'}</p> : (
            <>
              <h3>{shown && <Mark of={shown.label} />}<span>{number(at)} {san}</span>{shown && <b className={`mark-${shown.label}`}>{LABELS[shown.label].name}</b>}</h3>
              {shown ? (
                <>
                  {shown.opening && <p className="muted">{shown.opening}</p>}
                  <p>{shown.why}</p>
                  {isBest ? <Line of={shown.line} ply={at} /> : (
                    <div className="better">
                      <p>Best move: <strong>{shown.best.san}</strong> <span className="muted">(green arrow)</span></p>
                      {shown.bestWhy && <p>{shown.bestWhy}</p>}
                      <Line of={shown.bestLine} ply={at} />
                    </div>
                  )}
                  <p className="muted">{at % 2 ? 'White' : 'Black'}’s winning chances: {isBest || percent(shown.top) === percent(shown.left) ? `about ${percent(shown.left)}` : `about ${percent(shown.left)}, or ${percent(shown.top)} with the best move`}</p>
                </>
              ) : <p className="muted">{failed ? 'This move couldn’t be reviewed.' : 'Still looking at this move…'}</p>}
            </>
          )}
        </div>
        {!failed && labels.length < total && (
          <label className="labelling muted">Reviewing move {Math.min(total, labels.length + 1)} of {total}<progress value={labels.length} max={total} /></label>
        )}
        {total > 0 && (
          <ol className="moves" ref={list} aria-label="Moves">
            {Array.from({ length: Math.ceil(total / 2) }, (_, i) => <li key={i}><span>{i + 1}.</span>{move(i * 2 + 1)}{move(i * 2 + 2)}</li>)}
          </ol>
        )}
        {total > 0 && (
          <table className="tally">
            <thead><tr><th scope="col">Moves</th>{sides.map((side) => <th key={side} scope="col">{nameOf(side ? s.black : s.white)}</th>)}</tr></thead>
            <tbody>
              {(Object.keys(LABELS) as Label[]).map((kind) => (
                <tr key={kind} title={LABELS[kind].means}>
                  <th scope="row"><Mark of={kind} small />{LABELS[kind].name}</th>
                  {sides.map((side) => { const n = count(kind, side); return <td key={side} className={n ? '' : 'muted'}>{n}</td>; })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </aside>
    </div>
  );
}

'use client';
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { RES, TARGET, total, type HexsteadView } from '@/lib/games/hexstead.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Chip } from './hexstead-art.tsx';

type Shown = NonNullable<HexsteadView['stats']>;
type Who = { id: string; name: string; color: string; points: number; rangers: number; trail: number };
const tabs = { standings: 'Standings', dice: 'Dice', cards: 'Cards', timeline: 'Timeline' };
const parts = { towns: 'Settlements', cities: 'Cities', trail: 'Longest trail', guard: 'Most rangers', landmarks: 'Landmarks' };
const gains = { rolls: 'Rolls', trades: 'Players', bank: 'Bank', steals: 'Stolen', cards: 'Development cards' };
const losses = { steals: 'to the bandit', discards: 'discarded on a 7', corner: 'to Corner the Market' };
const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "The game took 68 turns, 17 rounds" */
export function gameLength(s: HexsteadView) {
  const rounds = s.stats && Math.max(...Object.values(s.stats.players).map((p) => p.turns));
  return `The game took ${plural(s.turnNo, 'turn')}${rounds ? `, ${plural(rounds, 'round')}` : ''}`;
}

export function HexsteadStats({ room }: { room: RoomView }) {
  const s = room.state as HexsteadView, st = s.stats;
  const [tab, setTab] = useState<keyof typeof tabs>('standings');
  if (!st || !s.turnNo) return null;
  const winner = room.result?.winners[0];
  const people: Who[] = s.order.map((id) => {
    const seat = room.seats.find((x) => x.id === id);
    return { id, name: id === room.you ? 'You' : seat?.name ?? 'Someone', color: seat?.color ?? 'none', ...s.players[id] };
  }).sort((a, b) => Number(b.id === winner) - Number(a.id === winner) || b.points - a.points);
  const arrows = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, all = keysOf(tabs);
    if (!step) return;
    const next = all[(all.indexOf(tab) + step + all.length) % all.length];
    setTab(next);
    document.getElementById(`gs-${next}`)?.focus();
  };
  return (
    <section className="gs" aria-label="Game stats">
      <div className="gs-tabs" role="tablist" onKeyDown={arrows}>
        {keysOf(tabs).map((k) => (
          <button key={k} id={`gs-${k}`} role="tab" aria-selected={tab === k} aria-controls="gs-body" tabIndex={tab === k ? 0 : -1} onClick={() => setTab(k)}>{tabs[k]}</button>
        ))}
      </div>
      <div className="gs-body" id="gs-body" role="tabpanel" aria-labelledby={`gs-${tab}`}>
        {tab === 'standings' && <Standings people={people} st={st} />}
        {tab === 'dice' && <Dice rolls={st.rolls} />}
        {tab === 'cards' && <CardFlow people={people} st={st} />}
        {tab === 'timeline' && <Timeline people={people} st={st} end={s.turnNo} />}
      </div>
    </section>
  );
}

const Name = ({ of }: { of: Who }) => <><i className={`swab c-${of.color}`} /><b>{of.name}</b></>;

function Standings({ people, st }: { people: Who[]; st: Shown }) {
  return (
    <ol className="gs-list">
      {people.map((p) => {
        const own = st.parts[p.id];
        return (
          <li key={p.id}>
            <div className="gs-head"><Name of={p} /><strong>{p.points} <small>points</small></strong></div>
            {/* Every bar shares one scale, so lengths compare between players. */}
            <div className="gs-bar" aria-hidden="true" style={{ width: `${(p.points / Math.max(TARGET, ...people.map((x) => x.points))) * 100}%` }}>
              {keysOf(parts).map((k) => own[k] > 0 && <i key={k} className={`p-${k}`} title={`${parts[k]}: ${own[k]}`} style={{ flex: own[k] }} />)}
            </div>
            <div className="gs-facts">{keysOf(parts).map((k) => <span key={k} className={own[k] ? '' : 'zero'}><i className={`p-${k}`} />{parts[k]} <b>{own[k]}</b></span>)}</div>
          </li>
        );
      })}
    </ol>
  );
}

function Dice({ rolls }: { rolls: number[] }) {
  const count = rolls.reduce((a, b) => a + b, 0);
  const usual = (n: number) => (count * (6 - Math.abs(7 - n))) / 36;
  const top = Math.max(1, usual(7), ...rolls) * 1.15;
  return (
    <>
      <div className="gs-key"><span><i className="bar-key" />Times rolled</span><span><i className="line-key" />Expected by chance</span><em>{plural(count, 'roll')}</em></div>
      <ol className="gs-dice">
        {rolls.slice(2).map((n, i) => {
          const sum = i + 2, label = `${sum} rolled ${plural(n, 'time')}, ${usual(sum).toFixed(1)} expected`;
          return (
            <li key={sum} title={label} aria-label={label}>
              <div><i style={{ height: `${(n / top) * 100}%` }} /><u style={{ bottom: `${(usual(sum) / top) * 100}%` }} /><b style={{ bottom: `${(Math.max(n, Math.abs(usual(sum) - n) / top < 0.1 ? usual(sum) : 0) / top) * 100}%` }}>{n}</b></div>
              <span>{sum}</span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function CardFlow({ people, st }: { people: Who[]; st: Shown }) {
  const most = Math.max(1, ...people.map((p) => total(st.players[p.id].gained)));
  return (
    <ul className="gs-list">
      {people.map((p) => {
        const own = st.players[p.id], sum = total(own.gained), lost = keysOf(losses).filter((k) => own.lost[k]);
        return (
          <li key={p.id}>
            <div className="gs-head"><Name of={p} /><strong>{sum} <small>cards gained</small></strong></div>
            <div className="gs-bar" aria-hidden="true" style={{ width: `${(sum / most) * 100}%` }}>
              {RES.map((k) => own.gained[k] > 0 && <i key={k} className={`r-${k}`} title={`${k}: ${own.gained[k]}`} style={{ flex: own.gained[k] }} />)}
            </div>
            <div className="gs-facts">{RES.map((k) => <span key={k} className={own.gained[k] ? '' : 'zero'} role="img" aria-label={`${own.gained[k]} ${k}`}><Chip kind={k} /><b>{own.gained[k]}</b></span>)}</div>
            <div className="gs-facts"><span>From:</span>{keysOf(gains).filter((k) => own.from[k]).map((k) => <span key={k}>{gains[k]} <b>{own.from[k]}</b></span>)}</div>
            <div className="gs-facts"><span>Lost:</span>{lost.length ? lost.map((k) => <span key={k}><b>{own.lost[k]}</b> {losses[k]}</span>) : <span>nothing</span>}</div>
          </li>
        );
      })}
    </ul>
  );
}

function Timeline({ people, st, end }: { people: Who[]; st: Shown; end: number }) {
  const [at, setAt] = useState<number | null>(null);
  const { history } = st, first = history[0]?.[0] ?? 0, top = Math.max(TARGET, ...people.map((p) => p.points));
  const x = (turn: number) => ((turn - first) / Math.max(1, end - first)) * 100, y = (n: number) => 98 - (n / top) * 94;
  const shown = history[at ?? history.length - 1];
  const hover = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), to = ((e.clientX - box.left) / box.width) * 100;
    setAt(history.reduce((best, [turn], i) => (Math.abs(x(turn) - to) < Math.abs(x(history[best][0]) - to) ? i : best), 0));
  };
  const keys = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step) setAt(Math.min(history.length - 1, Math.max(0, (at ?? history.length - 1) + step)));
  };
  return (
    <>
      <div className="gs-key" aria-live="polite">
        {people.map((p) => <span key={p.id}><Name of={p} />{shown?.[1][p.id] ?? 0}</span>)}
        <em>{at === null || at === history.length - 1 ? 'Final points' : `Turn ${shown[0]}`}</em>
      </div>
      <div className="gs-plot">
        <div className="axis" aria-hidden="true">{[0, 5, 10].map((n) => <span key={n} style={{ top: `${y(n)}%` }}>{n}</span>)}</div>
        <svg className="gs-time" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" tabIndex={0} aria-label="Points over time. Use the arrow keys to step through turns."
          onPointerMove={hover} onPointerDown={hover} onPointerLeave={() => setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}>
          {[0, 5, 10].map((n) => <line key={n} x1="0" x2="100" y1={y(n)} y2={y(n)} />)}
          {at !== null && <line className="cross" x1={x(shown[0])} x2={x(shown[0])} y1="0" y2="100" />}
          {/* The winner's line goes on top. */}
          {people.toReversed().map((p) => <path key={p.id} className={`c-${p.color}`} d={`M${history.map(([turn, n]) => `${x(turn)} ${y(n[p.id] ?? 0)}`).join('L')}`} />)}
        </svg>
        <div className="ends" aria-hidden="true"><span>Turn {first}</span><span>Turn {end}</span></div>
      </div>
      <p>Points at the start of each round. Landmarks stay secret, so they only count at the end.</p>
      <div className="gs-scroll">
        <table className="gs-table">
          <thead><tr><th>Player</th><th>Rangers</th><th>Trail</th><th title="Development cards bought">Bought</th><th>Trades</th><th title="Cards stolen from them">Robbed</th><th title="Cards the bandit kept them from getting">Blocked</th></tr></thead>
          <tbody>{people.map((p) => {
            const own = st.players[p.id];
            return <tr key={p.id}><th scope="row"><Name of={p} /></th><td>{p.rangers}</td><td>{p.trail}</td><td>{own.bought}</td><td>{own.trades}</td><td>{own.lost.steals}</td><td>{own.blocked}</td></tr>;
          })}</tbody>
        </table>
      </div>
    </>
  );
}

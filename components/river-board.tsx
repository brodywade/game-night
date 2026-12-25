'use client';
import { useEffect, useState } from 'react';
import { cardsIn, roundCount, type Card, type RiverView, type RoundScore } from '@/lib/games/river.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Pip, PlayingCard, playingCardName } from './playing-card.tsx';
import type { Act } from './use-room.ts';

/** Where the other players sit, in percent of the table, clockwise from your left. You sit at the bottom. */
const PLACES: Record<number, [number, number][]> = {
  1: [[50, 12]],
  2: [[15, 30], [85, 30]],
  3: [[14, 46], [50, 12], [86, 46]],
  4: [[14, 58], [24, 13], [76, 13], [86, 58]],
  5: [[14, 62], [15, 27], [50, 11], [85, 27], [86, 62]],
};
const TRICK_MS = 1600, SCORE_MS = 4000;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** Alternates colors where it can, with trumps at the right. */
const handOrder = ['clubs', 'diamonds', 'hearts', 'spades'];
const sorted = (hand: Card[]) => [...hand].sort((a, b) => handOrder.indexOf(a.suit) - handOrder.indexOf(b.suit) || a.rank - b.rank);

export function RiverBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as RiverView, me = room.you, over = s.phase === 'over';
  // A finished trick stays on the table for a moment, and a finished round shows its scores, before the game moves on.
  const tricks = s.last?.n ?? 0;
  const [seen, setSeen] = useState(tricks);
  const [stage, setStage] = useState<'trick' | 'score' | null>(null);
  if (tricks !== seen) {
    setSeen(tricks);
    setStage(tricks > seen ? 'trick' : null);
  }
  const endsRound = !!s.last?.endsRound;
  useEffect(() => {
    if (!stage) return;
    const timer = setTimeout(() => setStage(stage === 'trick' && endsRound && !over ? 'score' : null), stage === 'trick' ? TRICK_MS : SCORE_MS);
    return () => clearTimeout(timer);
  }, [stage, tricks, endsRound, over]);

  // While looking back at a finished round, the whole table shows that round.
  const past: RoundScore | undefined = (stage && endsRound) || over ? s.history.at(-1) : undefined;
  const round = past ?? { round: s.round, cards: s.cards, dealer: s.dealer };
  const looking = !!past && !over;
  const between = !s.trick.length && s.phase !== 'bid' && s.last?.round === s.round;
  const showLast = s.last && (stage === 'trick' || (!stage && between));
  const plays = stage === 'score' ? [] : showLast ? s.last!.plays : s.trick;

  const nameOf = (id: string) => (id === me ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Someone');
  const mine = me ? s.order.indexOf(me) : -1, seated = mine >= 0;
  const around = [...s.order.slice(Math.max(mine, 0)), ...s.order.slice(0, Math.max(mine, 0))];
  const places: [number, number][] = [[50, 88], ...(PLACES[around.length - 1] ?? [])];
  const myTurn = seated && room.turn === me && !looking;
  const bidOf = (p: string) => (past ? past.results[p]?.bid : s.bids[p]), wonOf = (p: string) => (past ? past.results[p]?.won : s.won[p]) ?? 0;
  const bidding = s.phase === 'bid' && !past;
  const total = s.order.reduce((sum, p) => sum + (bidOf(p) ?? 0), 0), gap = total - round.cards;
  const move = (m: Record<string, unknown>) => act({ type: 'move', move: m });
  const led = s.trick[0]?.card.suit;

  let line = '';
  if (over) line = 'Game over';
  else if (stage === 'trick') line = `${nameOf(s.last!.winner)} took the trick`;
  else if (looking) line = `Round ${round.round + 1} is done`;
  else if (bidding) line = myTurn ? 'Your bid: how many tricks will you take?' : `${nameOf(room.turn!)} ${room.turn === me ? 'are' : 'is'} bidding`;
  else if (myTurn) line = led ? `Your turn: ${s.hand.some((c) => c.suit === led) ? `follow ${led}` : `you have no ${led}, play anything`}` : 'You lead: play any card';
  else line = `${nameOf(room.turn!)}’s turn`;

  return (
    <div className="rv">
      <div className="rv-top">
        <River top={s.top} round={round.round} />
        <p>
          <b>Round {round.round + 1} of {roundCount(s.top)}</b><span>{plural(round.cards, 'card')} each</span>
          <span className="trump"><svg viewBox="0 0 20 20" aria-hidden="true"><Pip suit="spades" /></svg>Spades are trump</span>
          <span className={gap > 0 ? 'gap gap-over' : gap < 0 && !bidding ? 'gap gap-under' : 'gap'}>
            {total} bid for {plural(round.cards, 'trick')}{(!bidding || gap > 0) && `, ${gap ? `${Math.abs(gap)} ${gap > 0 ? 'over' : 'under'}` : 'even'}`}
          </span>
        </p>
      </div>

      <div className="rv-table">
        <div className="felt" />
        {around.map((id, i) => {
          const [x, y] = places[i], seat = room.seats.find((p) => p.id === id), bid = bidOf(id), won = wonOf(id);
          const state = bid === undefined || bidding ? '' : won === bid ? ' exact' : won > bid ? ' bust' : '';
          return (
            <div key={id} className={`rv-seat${room.turn === id && !stage ? ' active' : ''}${state}`} style={{ left: `${x}%`, top: `${y}%` }}>
              <span className="seat-name">{nameOf(id)}</span>
              <span className="tally">{bid === undefined ? <span className="muted">No bid yet</span> : bidding ? <>Bid <b>{bid}</b></> : <><b>{won}</b> of <b>{bid}</b></>}</span>
              <span className="seat-count">{plural(s.scores[id], 'pt')}{seat && !seat.online && ', away'}</span>
              {round.dealer === id && <i className="dealer" title="Dealer" role="img" aria-label="Dealer">D</i>}
            </div>
          );
        })}
        {plays.map(({ player, card }) => {
          const at = around.indexOf(player);
          if (at < 0) return null;
          const [x, y] = places[at], won = showLast && s.last!.winner === player;
          return (
            <div key={card.id} className={`rv-play${won ? ' won' : showLast ? ' lost' : ''}`} role="img" aria-label={`${nameOf(player)} played: ${playingCardName(card)}`}
              style={{ left: `${50 + (x - 50) * 0.42}%`, top: `${48 + (y - 48) * (x === 50 ? 0.4 : around.length === 6 ? 0.75 : 0.5)}%` }}>
              <PlayingCard card={card} />
            </div>
          );
        })}
        {myTurn && bidding && (
          <div className={`bids for-${s.order.length}`} role="group" aria-label="Your bid">
            {Array.from({ length: s.cards + 1 }, (_, n) => (
              <button key={n} className="btn" disabled={busy || n === s.barred} onClick={() => move({ type: 'bid', bid: n })} aria-label={`Bid ${n}`}>{n}</button>
            ))}
          </div>
        )}
        {stage === 'score' && past && (
          <div className="rv-score" role="status">
            <strong>Round {past.round + 1}</strong>
            <ul>
              {around.map((id) => {
                const r = past.results[id];
                return <li key={id} className={r.points ? 'made' : ''}><span>{nameOf(id)}</span><span className="muted">bid {r.bid}, took {r.won}</span><b>+{r.points}</b></li>;
              })}
            </ul>
            <button className="btn small" onClick={() => setStage(null)}>Next round</button>
          </div>
        )}
      </div>

      <div className="lc-info rv-info">
        <p className="turn-line" aria-live="polite">{line}</p>
        {s.redealt && bidding && <p className="log-line">{nameOf(s.redealt)} left, so this round was dealt again.</p>}
        {myTurn && s.barred !== null && <p className="log-line">You’re the dealer, so you can’t bid {s.barred}: the bids can’t add up to {s.cards}.</p>}
      </div>

      {seated && !over && (
        <div className={`hand rv-hand${s.hand.length > 14 ? ' many' : ''}`} aria-label={looking ? 'Waiting for the next cards' : `Your hand, ${plural(s.hand.length, 'card')}`}>
          {!looking && sorted(s.hand).map((card) => {
            const ok = s.playable.includes(card.id);
            return (
              <button key={card.id} aria-label={playingCardName(card)} disabled={!ok || busy || stage === 'trick'} onClick={() => move({ type: 'play', cardId: card.id })}
                className={`hand-card${ok || !myTurn || bidding ? ' playable' : ''}${ok ? ' ready' : ''}`}>
                <PlayingCard card={card} />
              </button>
            );
          })}
        </div>
      )}

      {s.history.length > 0 && <details className="how rv-sheet" open={over || undefined}><summary>Score sheet</summary><ScoreSheet s={s} nameOf={nameOf} /></details>}
    </div>
  );
}

/** One bar per round, up to the top and back down. */
function River({ top, round }: { top: number; round: number }) {
  return (
    <div className="river" aria-hidden="true">
      {Array.from({ length: roundCount(top) }, (_, i) => (
        <i key={i} className={i < round ? 'done' : i === round ? 'now' : ''} style={{ height: `${20 + (cardsIn(i, top) / top) * 80}%` }} />
      ))}
    </div>
  );
}

function ScoreSheet({ s, nameOf }: { s: RiverView; nameOf: (id: string) => string }) {
  return (
    <div className="sheet">
      <table>
        <thead><tr><th scope="col">Cards</th>{s.order.map((p) => <th key={p} scope="col">{nameOf(p)}</th>)}</tr></thead>
        <tbody>
          {s.history.map((h) => (
            <tr key={h.round}>
              <th scope="row">{h.cards}</th>
              {s.order.map((p) => {
                const r = h.results[p];
                return <td key={p} className={r.points ? 'made' : ''}><b>{r.points}</b> <span className="muted">{r.won} of {r.bid}</span></td>;
              })}
            </tr>
          ))}
        </tbody>
        <tfoot><tr><th scope="row">Total</th>{s.order.map((p) => <td key={p}><b>{s.scores[p]}</b></td>)}</tr></tfoot>
      </table>
    </div>
  );
}

export function RiverRules() {
  return (
    <div className="rules">
      <p>Round one deals <b>one card each</b>. Every round deals one more until you reach the top, then one fewer until you’re back to one card.</p>
      <p><b>Bid</b> how many tricks you’ll take. The player after the dealer bids first. The dealer bids last and can’t make the bids add up to the number of tricks, except in one-card rounds.</p>
      <p>The <b>highest bid leads</b>. If bids tie, whoever said it first leads. After that, whoever takes a trick leads the next one.</p>
      <p><b>Follow the suit that was led</b> if you can. If you can’t, play anything. Aces are high.</p>
      <p><b>Spades beat every other suit.</b> The two jokers are the top spades: the high joker beats everything, and the low joker beats all but the high one. If spades are led, a joker counts as a spade.</p>
      <p>Take <b>exactly</b> what you bid to score 10, plus your bid times itself. A made bid of 3 is worth 19. Miss by any amount and you score 0.</p>
    </div>
  );
}

'use client';
import { useEffect, useState } from 'react';
import type { Card } from '@/lib/games/river.ts';
import { teamOf, TRICKS, type HandScore, type SpadesView } from '@/lib/games/spades.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Pip, PlayingCard, playingCardName } from './playing-card.tsx';
import type { Act } from './use-room.ts';

/** Where each seat goes, in percent of the table: you at the bottom, then clockwise, so your partner is at the top. */
const PLACES = [[50, 88], [14, 46], [50, 12], [86, 46]] as const;
const TRICK_MS = 1600, SCORE_MS = 5000;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const minus = (n: number) => String(n).replace('-', '−');
const signed = (n: number) => (n > 0 ? `+${n}` : minus(n));
const bidName = (bid: number) => (bid ? String(bid) : 'Nil');
/** Alternates colors, with trumps at the right. */
const suitOrder = ['clubs', 'diamonds', 'hearts', 'spades'];
const sorted = (cards: Card[]) => [...cards].sort((a, b) => suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit) || a.rank - b.rank);

export function SpadesBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as SpadesView, over = s.phase === 'over', seated = s.seat >= 0, me = Math.max(s.seat, 0);
  // A finished trick stays on the table for a moment, and a finished hand shows its scores, before the game moves on.
  const tricks = s.last?.n ?? 0;
  const [seen, setSeen] = useState(tricks);
  const [stage, setStage] = useState<'trick' | 'score' | null>(null);
  if (tricks !== seen) {
    setSeen(tricks);
    setStage(tricks > seen ? 'trick' : null);
  }
  const endsHand = !!s.last?.endsHand;
  useEffect(() => {
    if (!stage) return;
    const timer = setTimeout(() => setStage(stage === 'trick' && endsHand && !over ? 'score' : null), stage === 'trick' ? TRICK_MS : SCORE_MS);
    return () => clearTimeout(timer);
  }, [stage, tricks, endsHand, over]);

  // While looking back at a finished hand, the whole table shows that hand.
  const past: HandScore | undefined = (stage && endsHand) || over ? s.history.at(-1) : undefined;
  const looking = !!past && !over, now = past ?? s;
  const between = !s.trick.length && s.phase !== 'bid' && s.last?.hand === s.hand;
  const showLast = !!s.last && (stage === 'trick' || (!stage && between));
  const plays = stage === 'score' ? [] : showLast ? s.last!.plays : s.trick;
  const bidding = s.phase === 'bid' && !past;
  const myTurn = seated && !over && s.turn === s.seat && !looking;
  // Scores wait for the last trick to be seen.
  const totals = stage === 'trick' && looking ? s.history.at(-2)?.totals ?? [0, 0] : s.scores;
  const bags = stage === 'trick' && looking ? s.history.at(-2)?.teams.map((t) => t.bags) ?? [0, 0] : s.bags;

  const personName = (id: string) => (id === room.you ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Someone');
  const nameOf = (seat: number) => personName(s.order[seat]);
  const teamName = (team: number) => {
    const [a, b] = team === teamOf(me) ? [me, (me + 2) % 4] : [(me + 1) % 4, (me + 3) % 4];
    return `${nameOf(a)} & ${nameOf(b)}`;
  };
  const teams = [teamOf(me), 1 - teamOf(me)];
  const move = (m: Record<string, unknown>) => act({ type: 'move', move: m });
  const led = s.trick[0]?.card.suit;

  let line = '';
  if (over) line = 'Game over';
  else if (stage === 'trick') line = `${nameOf(s.last!.winner)} took the trick`;
  else if (looking) line = `Hand ${past.hand + 1} is done`;
  else if (bidding) line = myTurn ? 'Your bid: how many tricks will you take?' : `${nameOf(s.turn)} is bidding`;
  else if (!myTurn) line = `${nameOf(s.turn)}’s turn`;
  else if (led) line = `Your turn: ${s.cards.some((c) => c.suit === led) ? `follow ${led}` : `you have no ${led}, play anything`}`;
  else line = s.broken || s.cards.every((c) => c.suit === 'spades') ? 'You lead: play any card' : 'You lead: play anything but a spade';

  return (
    <div className="rv sp">
      <div className="sp-teams">
        {teams.map((team, i) => {
          const members = [team, team + 2], bids = members.map((m) => now.bids[m]), contract = bids.reduce<number>((a, b) => a + (b ?? 0), 0);
          // Tricks taken by someone who bid nil don't count towards the team's bid.
          const took = members.reduce((a, m) => a + (now.bids[m] ? now.won[m] : 0), 0);
          return (
            <section key={team} className={i ? 'sp-team them' : 'sp-team us'}>
              <h2>{teamName(team)}</h2>
              <b className="sp-score">{minus(totals[team])}</b>
              <span>{bids.every((b) => b === null) ? 'No bid yet' : bidding ? `Bid ${contract}` : `Took ${took} of ${contract}`}</span>
              <span className={bags[team] >= 7 ? 'sp-bags high' : 'sp-bags'}>{plural(bags[team], 'bag')}</span>
            </section>
          );
        })}
      </div>
      <p className="sp-facts">
        <b>Hand {(past ?? s).hand + 1}</b><span>First to {s.goal}</span>
        <span className="trump"><svg viewBox="0 0 20 20" aria-hidden="true"><Pip suit="spades" /></svg>{bidding || looking ? 'Spades are trump' : s.broken ? 'Spades are broken' : 'Spades not broken yet'}</span>
      </p>

      <div className="rv-table">
        <div className="felt" />
        {PLACES.map(([x, y], i) => {
          const seat = (me + i) % 4, person = room.seats.find((p) => p.id === s.order[seat]), bid = now.bids[seat], won = now.won[seat];
          const state = bid === null || bidding ? '' : bid === 0 ? (won ? ' bust' : ' exact') : won >= bid ? ' exact' : '';
          return (
            <div key={seat} className={`rv-seat ${i % 2 ? 'them' : 'us'}${s.turn === seat && !stage && !over ? ' active' : ''}${state}`} style={{ left: `${x}%`, top: `${y}%` }}>
              <span className="seat-name">{nameOf(seat)}</span>
              <span className="tally">{bid === null ? <span className="muted">No bid yet</span> : bidding ? <>Bid <b>{bidName(bid)}</b></> : bid ? <><b>{won}</b> of <b>{bid}</b></> : <><b>Nil</b>{won > 0 && `, took ${won}`}</>}</span>
              {(i === 2 && seated || (person && !person.online)) && <span className="seat-count">{[i === 2 && seated && 'partner', person && !person.online && 'away'].filter(Boolean).join(', ')}</span>}
              {now.dealer === seat && <i className="dealer" title="Dealer" role="img" aria-label="Dealer">D</i>}
            </div>
          );
        })}
        {plays.map(({ seat, card }) => {
          const [x, y] = PLACES[(seat - me + 4) % 4], won = showLast && s.last!.winner === seat;
          return (
            <div key={card.id} className={`rv-play${won ? ' won' : showLast ? ' lost' : ''}`} role="img" aria-label={`${nameOf(seat)} played: ${playingCardName(card)}`}
              style={{ left: `${50 + (x - 50) * 0.42}%`, top: `${48 + (y - 48) * (x === 50 ? 0.4 : 0.5)}%` }}>
              <PlayingCard card={card} />
            </div>
          );
        })}
        {myTurn && bidding && (
          <div className="bids for-4" role="group" aria-label="Your bid">
            {Array.from({ length: TRICKS + 1 }, (_, n) => (
              <button key={n} className={n ? 'btn' : 'btn nil'} disabled={busy} onClick={() => move({ type: 'bid', bid: n })} aria-label={`Bid ${n || 'nil'}`}>{bidName(n)}</button>
            ))}
          </div>
        )}
        {stage === 'score' && past && (
          <div className="rv-score sp-result" role="status">
            <strong>Hand {past.hand + 1}</strong>
            <ul>
              {teams.map((team) => {
                const t = past.teams[team];
                return (
                  <li key={team} className={t.points > 0 ? 'made' : 'missed'}>
                    <span>{teamName(team)}</span><b>{signed(t.points)}</b>
                    <span className="muted">{explain(past, team, nameOf)}</span>
                  </li>
                );
              })}
            </ul>
            <button className="btn small" onClick={() => setStage(null)}>Next hand</button>
          </div>
        )}
      </div>

      <div className="lc-info rv-info">
        <p className="turn-line" aria-live="polite">{line}</p>
        {s.sub && !over && <p className="log-line">{personName(s.sub.from)} left, so {personName(s.sub.to)} the bot took over their hand.</p>}
      </div>

      {seated && !over && (
        <div className="hand rv-hand many" aria-label={looking ? 'Waiting for the next cards' : `Your hand, ${plural(s.cards.length, 'card')}`}>
          {!looking && sorted(s.cards).map((card) => {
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

      {s.history.length > 0 && !(stage === 'trick' && looking) && (
        <details className="how rv-sheet" open={over || undefined}><summary>Score sheet</summary>
          <div className="sheet">
            <table>
              <thead><tr><th scope="col">Hand</th>{teams.map((t) => <th key={t} scope="col">{teamName(t)}</th>)}</tr></thead>
              <tbody>
                {s.history.map((h) => (
                  <tr key={h.hand}>
                    <th scope="row">{h.hand + 1}</th>
                    {teams.map((t) => <td key={t} className={h.teams[t].points > 0 ? 'made' : ''}><b>{signed(h.teams[t].points)}</b> <span className="muted">{explain(h, t, nameOf)}</span></td>)}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row">Total</th>{teams.map((t) => <td key={t}><b>{minus(s.scores[t])}</b></td>)}</tr></tfoot>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

/** One line on how a team scored a hand. */
function explain(h: HandScore, team: number, nameOf: (seat: number) => string): string {
  const members = [team, team + 2], bidders = members.filter((m) => h.bids[m]);
  const contract = bidders.reduce((a, m) => a + h.bids[m], 0), took = bidders.reduce((a, m) => a + h.won[m], 0);
  const nils = members.filter((m) => !h.bids[m]).map((m) => `${nameOf(m)} ${h.won[m] ? 'missed' : 'made'} nil`);
  return [contract > 0 && `bid ${contract}, took ${took}`, ...nils, h.teams[team].penalty && '10 bags: −100'].filter(Boolean).join(', ');
}

export function SpadesRules() {
  return (
    <div className="rules">
      <p>Two teams of two. <b>Your partner sits across from you.</b> Everyone gets 13 cards, with aces high and no jokers.</p>
      <p><b>Bid</b> how many tricks you’ll take. Your bid and your partner’s add up to your team’s bid.</p>
      <p>The player after the dealer leads. <b>Follow the suit that was led</b> if you can. If you can’t, play anything. Whoever takes a trick leads the next one.</p>
      <p><b>Spades beat every other suit.</b> You can’t lead a spade until someone has played one on another suit, unless spades are all you have.</p>
      <p>Take <b>at least</b> your team’s bid to score 10 for each trick you bid. Fall short and you lose that many points instead.</p>
      <p>Each extra trick is a <b>bag</b>: worth 1 point, but every tenth bag costs your team 100.</p>
      <p><b>Nil</b> is a bid to take no tricks at all. It wins or loses 100 points on its own, and your partner still plays for their bid. Tricks you take after bidding nil don’t help your partner, and count as bags.</p>
      <p>The first team to the target score wins. A team that falls to −200 loses. If both teams get there together, the higher score wins.</p>
    </div>
  );
}

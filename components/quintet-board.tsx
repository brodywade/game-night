'use client';
import { useState } from 'react';
import { BOX_NAMES, choicesFor, DICE, earnsExtra, EXTRA_BONUS, isQuintet, isWild, LOWER, ROLLS, totals, UPPER, UPPER_BONUS, UPPER_GOAL, type Box, type QuintetView } from '@/lib/games/quintet.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Die } from './hexstead-art.tsx';
import type { Act } from './use-room.ts';

const HINTS: Record<Box, string> = {
  ones: 'Total of 1s', twos: 'Total of 2s', threes: 'Total of 3s', fours: 'Total of 4s', fives: 'Total of 5s', sixes: 'Total of 6s',
  three: 'Total of all dice', four: 'Total of all dice', house: '3 + 2 alike, 25', small: '4 in a row, 30', large: '5 in a row, 40', quintet: '5 alike, 50', chance: 'Total of all dice',
};
const NONE = Array<boolean>(DICE).fill(false);

export function QuintetBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as QuintetView, me = room.you && s.order.includes(room.you) ? room.you : null;
  const [keep, setKeep] = useState(s.kept);
  const [picked, setPicked] = useState<Box | null>(null);
  // A new roll or a new turn starts from what the server says was kept.
  const moment = `${s.rollNo}:${s.last?.n ?? 0}`;
  const [seen, setSeen] = useState(moment);
  if (moment !== seen) {
    setSeen(moment);
    setKeep(s.kept);
    setPicked(null);
  }

  const over = room.turn === null, myTurn = me !== null && room.turn === me;
  const nameOf = (id: string) => (id === room.you ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Someone');
  const color = (id: string) => room.seats.find((p) => p.id === id)?.color ?? 'none';
  // Your own card comes first, then everyone else in turn order.
  const at = me ? s.order.indexOf(me) : 0, players = [...s.order.slice(at), ...s.order.slice(0, at)];
  const card = room.turn ? s.sheets[room.turn].boxes : {}, choices = s.dice && room.turn ? choicesFor(card, s.dice) : {};
  const left = ROLLS - s.rolls, extra = !!s.dice && earnsExtra(card, s.dice), wild = !!s.dice && isWild(card, s.dice);
  const kept = myTurn ? keep : s.kept, allKept = kept.every(Boolean), canKeep = myTurn && !!s.dice && left > 0;
  // Between turns the dice that were just scored stay in view.
  const dice = s.dice ?? s.last?.dice ?? null;
  const move = (m: Record<string, unknown>) => act({ type: 'move', move: m });
  const select = (box: Box) => myTurn && choices[box] !== undefined && setPicked(box === picked ? null : box);

  let line = '', note = '';
  if (over) line = 'Game over';
  else if (s.dice && isQuintet(s.dice)) line = myTurn ? 'You rolled a Quintet!' : `${nameOf(room.turn!)} rolled a Quintet!`;
  else if (!myTurn) line = `${nameOf(room.turn!)}’s turn`;
  else if (!s.dice) line = 'Your turn. Roll the dice';
  else line = left ? 'Keep dice, or pick a box' : 'Pick a box to score';
  if (s.dice && !over) {
    if (picked) note = `${BOX_NAMES[picked]} for ${choices[picked]} points${extra ? `, plus ${EXTRA_BONUS} extra` : ''}.`;
    else if (wild && myTurn) {
      const only = Object.keys(choices) as Box[];
      note = (extra ? `That’s ${EXTRA_BONUS} extra points. ` : '') + (only.length === 1 ? `It has to go in ${BOX_NAMES[only[0]]}.` : only.some((b) => (LOWER as readonly Box[]).includes(b)) ? 'It counts as anything in the lower section.' : 'Only zeros are left for it.');
    } else if (canKeep && allKept) note = 'Tap a die to roll it again, or pick a box.';
    else if (canKeep) note = 'Tap the dice you want to keep.';
    else if (!myTurn) note = left ? `Roll ${s.rolls} of ${ROLLS}` : 'Choosing a box';
  } else if (s.last) note = `${nameOf(s.last.player)} scored ${s.last.points} in ${BOX_NAMES[s.last.box]}${s.last.extra ? `, plus ${EXTRA_BONUS} extra` : ''}.`;

  const row = (box: Box) => {
    const open = myTurn && choices[box] !== undefined;
    return (
      <tr key={box} className={`${open ? 'open' : ''}${picked === box ? ' picked' : ''}`} onClick={() => !busy && select(box)}>
        <th scope="row">{BOX_NAMES[box]}<small>{HINTS[box]}</small></th>
        {players.map((p) => {
          const points = s.sheets[p].boxes[box], fresh = s.last?.player === p && s.last.box === box;
          return (
            <td key={p} className={`c-${color(p)}${room.turn === p ? ' now' : ''}${fresh ? ' fresh' : ''}`}>
              {points ?? (open && p === me ? (
                <button className="qt-box" aria-pressed={picked === box} disabled={busy} aria-label={`${BOX_NAMES[box]}, ${choices[box]} points`}
                  onClick={(e) => { e.stopPropagation(); select(box); }}>{choices[box]}</button>
              ) : null)}
            </td>
          );
        })}
      </tr>
    );
  };
  const sums = players.map((p) => totals(s.sheets[p]));
  const total = (label: string, hint: string, value: (i: number) => React.ReactNode, className = 'sum') => (
    <tr className={className}><th scope="row">{label}{hint && <small>{hint}</small>}</th>{players.map((p, i) => <td key={p} className={`c-${color(p)}${room.turn === p ? ' now' : ''}`}>{value(i)}</td>)}</tr>
  );

  return (
    <div className={`qt c-${room.turn ? color(room.turn) : 'none'}`}>
      <div className="qt-scroll">
        <table className="qt-card">
          <caption className="qt-hidden">Scorecards</caption>
          <thead>
            <tr>
              <th scope="col"><span className="qt-hidden">Box</span></th>
              {players.map((p) => {
                const seat = room.seats.find((x) => x.id === p);
                return <th key={p} scope="col" className={`c-${color(p)}${room.turn === p ? ' now' : ''}`}><i className="swab" /><span>{nameOf(p)}</span>{seat && !seat.online && <small>away</small>}</th>;
              })}
            </tr>
          </thead>
          <tbody>
            {UPPER.map(row)}
            {total('Bonus', `${UPPER_BONUS} for ${UPPER_GOAL} or more`, (i) => (sums[i].bonus ? `+${sums[i].bonus}` : <span className="muted">{sums[i].upper}/{UPPER_GOAL}</span>))}
          </tbody>
          <tbody>
            {LOWER.map(row)}
            {sums.some((x) => x.extra) && total('Extra Quintets', `${EXTRA_BONUS} each`, (i) => (sums[i].extra ? `+${sums[i].extra}` : ''))}
            {total('Total', '', (i) => sums[i].total, 'sum grand')}
          </tbody>
        </table>
      </div>
      <div className="qt-play">
        <div className="qt-status">
          <p className="turn-line" aria-live="polite">{line}</p>
          <p className="log-line">{note}</p>
        </div>
        <div className={`qt-dice${s.dice ? '' : ' old'}`} role="group" aria-label={dice ? `Dice: ${dice.join(', ')}` : 'No dice rolled yet'}>
          {(dice ?? NONE).map((d, i) => {
            if (typeof d === 'boolean') return <i key={i} />;
            const held = !!s.dice && kept[i];
            // Only the dice that were rolled tumble.
            const die = <span key={s.rollNo} className={s.kept[i] || !s.dice ? 'still' : ''}><Die value={d} /></span>;
            return canKeep ? (
              <button key={i} className={held ? 'held' : ''} aria-pressed={held} aria-label={`Keep the ${d}`} disabled={busy} onClick={() => setKeep((now) => now.map((k, j) => (j === i ? !k : k)))}>{die}<small>{held ? 'Kept' : ''}</small></button>
            ) : <div key={i} className={held ? 'held' : ''}>{die}<small>{held ? 'Kept' : ''}</small></div>;
          })}
        </div>
        {me && !over && (
          <div className="qt-actions">
            <button className={`btn${picked ? '' : ' primary'}`} disabled={busy || !myTurn || !left || (!!s.dice && allKept)}
              onClick={() => move({ type: 'roll', keep: keep.flatMap((k, i) => (k ? [i] : [])) })}>
              {!myTurn || !s.dice ? 'Roll dice' : left ? `Roll again (${left} left)` : 'No rolls left'}
            </button>
            <button className={`btn${picked ? ' primary' : ''}`} disabled={busy || !picked} onClick={() => picked && move({ type: 'score', box: picked })}>
              {picked ? `Score ${choices[picked]! + (extra ? EXTRA_BONUS : 0)}` : 'Score'}
              {picked && <span className="qt-hidden"> in {BOX_NAMES[picked]}</span>}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function QuintetRules() {
  return (
    <div className="rules">
      <p>Fill all <b>13 boxes</b> on your scorecard, one each turn. The highest total wins.</p>
      <p>On your turn, roll five dice up to <b>three times</b>. Between rolls, keep any dice you like and roll the rest. You can change your mind about dice you kept earlier.</p>
      <p>Then <b>pick one empty box</b> to score. You have to fill one every turn, even if it’s worth 0.</p>
      <p><b>Upper section:</b> each box scores the total of the dice showing that number. Reach {UPPER_GOAL} across the six boxes, which is three of each, for a {UPPER_BONUS}-point bonus.</p>
      <p><b>Lower section:</b> three or four of a kind and chance score the total of all five dice. A full house (three of one number and two of another) is 25, a small straight (four in a row) 30, a large straight (five in a row) 40, and a <b>Quintet</b> (five of a kind) 50.</p>
      <p><b>Extra Quintets:</b> once you’ve scored 50 in the Quintet box, each further one earns {EXTRA_BONUS} more points. You still fill a box: the upper one for that number if it’s empty, or else any lower box, where it counts in full even as a full house or straight. If those are all taken, put a 0 in an upper box. A 0 in the Quintet box means no {EXTRA_BONUS}-point bonuses, but the rest still applies.</p>
    </div>
  );
}

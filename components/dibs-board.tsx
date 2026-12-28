'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CARDS, costOf, KINDS, rulesOf, SLOTS, isNextFight } from '@/lib/games/dibs-cards.ts';
import { beats, canTable, canUse, critterOf, ESCAPE_ON, escapeBonus, foeStrength, handLimit, jobOf, pawnPrice, quirkOf, roomFor, STEAL_ON, strengthOf, TOP_RANK, WINDOW_MS, type DibsView, type Trade } from '@/lib/games/dibs.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { CardBack, CritterArt, cardLabel, DibsCard, Icon, UnitDoor } from './dibs-art.tsx';
import type { Act } from './use-room.ts';
import './dibs.css';

const money = (n: number) => `$${n.toLocaleString('en')}`;
const order = ['job', 'quirk', 'gear', 'rank', 'swipe', 'haul', 'boost', 'exit', 'twist', 'company', 'critter', 'mishap'];

export function DibsBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as DibsView, me = room.you && s.people[room.you] ? room.you : null, mine = me ? s.people[me] : null;
  const [open, setOpen] = useState<number | null>(null);
  const [marked, setMarked] = useState<number[]>([]);
  const [pawning, setPawning] = useState(false);
  const [looking, setLooking] = useState<string | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  const [trading, setTrading] = useState<string | null>(null);
  const active = s.order[s.turn], over = s.winner !== null, myTurn = me === active && !over && s.phase !== 'setup', f = s.fight;
  const setup = s.phase === 'setup' && !over, peaceful = !over && !setup && s.phase !== 'fight' && s.phase !== 'run', calm = myTurn && peaceful;
  /** Before the first turn, everyone can put on what they were dealt. */
  const dressing = setup && !!me && !s.ready.includes(me), canDress = calm || dressing;
  const spare = mine && myTurn && s.phase === 'end' ? Math.max(0, s.hand.length - handLimit(mine)) : 0;

  // Picks don't carry over when the moment they were made for has passed.
  const moment = `${s.turnNo}:${s.phase}`;
  const [seen, setSeen] = useState(moment);
  if (moment !== seen) {
    setSeen(moment);
    setMarked([]);
    setPawning(false);
  }
  const tabled = (id: number) => !!mine && (mine.gear.includes(id) || mine.stash.includes(id));
  const held = open !== null && (s.hand.includes(open) || tabled(open)) ? open : null;
  const marks = marked.filter((id) => s.hand.includes(id) || (pawning && tabled(id)));

  const nameOf = (id: string) => (id === room.you ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Someone');
  const move = async (m: Record<string, unknown>) => {
    if (await act({ type: 'move', move: m })) setOpen(null);
  };
  const button = (label: ReactNode, m: Record<string, unknown>, kind = '', disabled = false) =>
    <button key={String(label) + JSON.stringify(m)} className={`btn ${kind}`} disabled={busy || disabled} onClick={() => move(m)}>{label}</button>;

  const toggle = (id: number) => setMarked(marks.includes(id) ? marks.filter((x) => x !== id) : [...marks, id]);
  // Tapping always shows the card. While pawning it also picks it.
  const tap = (id: number) => {
    setOpen(open === id && !pawning ? null : id);
    if (pawning && costOf(id)) toggle(id);
  };

  const waiting = !!me && !over && !!f?.closing && me !== active && !f.passed.includes(me);
  const asked = !!me && f?.offer?.to === me;
  const chase = s.chases[0], running = !!me && chase?.player === me && !over;

  let headline = '';
  if (over) headline = 'Game over';
  else if (setup) headline = dressing ? 'Get ready' : 'Waiting for everyone to get ready';
  else if (s.phase === 'run') headline = running ? 'Run!' : `${nameOf(chase.player)} is making a run for it`;
  else if (s.phase === 'fight') headline = myTurn ? 'Your fight' : `${nameOf(active)} ${nameOf(active) === 'You' ? 'are' : 'is'} in a fight`;
  else if (myTurn) headline = s.phase === 'open' ? 'Your turn' : s.phase === 'choose' ? 'No fight in there' : spare ? `Let go of ${spare} ${spare === 1 ? 'card' : 'cards'}` : 'Pack up';
  else headline = `${nameOf(active)}’s turn`;

  /** What the picked card can do right now. */
  const choices = (id: number): ReactNode[] => {
    const c = CARDS[id], others = s.order.filter((x) => x !== me), fighting = s.phase === 'fight' && !!f;
    if (!mine || over) return [];
    if (mine.gear.includes(id)) return canDress ? [button('Set it aside', { type: 'stow', card: id }), ...(calm ? [button('Throw it away', { type: 'bin', card: id })] : [])] : [];
    const list: ReactNode[] = [];
    const full = !roomFor(mine, id);
    if (c.type === 'job' || c.type === 'quirk') { if (canDress) list.push(button(mine[c.type] === null ? `Take this ${c.type}` : `Swap your ${c.type}`, { type: 'play', card: id }, 'primary')); }
    else if (c.type === 'gear') { if (canDress) list.push(button(!canUse(mine, c) ? 'You can’t use this' : full ? 'One bulky item only' : 'Use it', { type: 'play', card: id }, 'primary', !canUse(mine, c) || full)); }
    else if (c.type === 'rank' || c.type === 'haul') { if (calm) list.push(button('Play it', { type: 'play', card: id }, 'primary', c.type === 'rank' && mine.rank >= TOP_RANK - 1)); }
    else if (c.type === 'swipe') { if (calm) list.push(...others.map((x) => button(`From ${nameOf(x)}`, { type: 'play', card: id, target: x }, '', s.people[x].rank < 2 || mine.rank >= TOP_RANK - 1))); }
    else if (c.type === 'mishap') { if (!setup && s.phase !== 'run') list.push(...others.map((x) => { const busyFighting = !!f && isNextFight(c) && (x === active || x === f.helper); return button(`On ${nameOf(x)}${busyFighting ? ' (in a fight)' : ''}`, { type: 'play', card: id, target: x }, '', busyFighting); })); }
    else if (c.type === 'boost') { if (fighting) list.push(button(myTurn ? 'For you' : `For ${nameOf(active)}`, { type: 'play', card: id, side: 'hero' }, myTurn ? 'primary' : ''), button('For the critter', { type: 'play', card: id, side: 'foe' })); }
    else if (c.type === 'twist') { if (fighting) list.push(...f.foes.map((x, i) => button(`On ${CARDS[x.card].name}`, { type: 'play', card: id, foe: i }))); }
    else if (c.type === 'company') { if (fighting) list.push(...s.hand.filter((x) => CARDS[x].type === 'critter').map((x) => button(`Add ${CARDS[x].name}`, { type: 'play', card: id, critter: x }))); }
    else if (c.type === 'exit') { if (running) list.push(button('Use it', { type: 'play', card: id }, 'primary')); }
    else if (c.type === 'critter' && myTurn && s.phase === 'choose') list.push(button('Pick a fight with it', { type: 'pick', card: id }, 'primary'));
    if (myTurn && fighting && quirkOf(mine) === 'scrappy' && f.throws < 2 && s.hand.includes(id)) list.push(button('Throw it for +2', { type: 'throw', card: id }));
    if (calm && s.hand.includes(id) && canTable(id)) list.push(button('Put on the table', { type: 'place', cards: [id] }, '', full));
    if (calm && mine.stash.includes(id)) list.push(button('Throw it away', { type: 'bin', card: id }));
    if (spare && s.hand.includes(id)) {
      const on = marks.includes(id);
      list.push(<button key="mark" className={on ? 'btn pressed' : 'btn'} aria-pressed={on} disabled={!on && marks.length >= spare} onClick={() => toggle(id)}>{on ? 'Keep it after all' : 'Let go of this one'}</button>);
    }
    return list;
  };

  const hand = [...s.hand].sort((a, b) => order.indexOf(CARDS[a].type) - order.indexOf(CARDS[b].type) || a - b);
  const total = marks.reduce((n, id) => n + costOf(id), 0), price = mine ? pawnPrice(mine) : 1000;
  const shown = looking && s.people[looking] ? looking : null;
  const wearable = (id: number) => { const c = CARDS[id]; return c.type === 'job' || c.type === 'quirk' || (c.type === 'gear' && !!mine && canUse(mine, c)); };
  const slot = (id: number) => (
    <button key={id} className={`db-hold${held === id && !pawning ? ' open' : ''}${marks.includes(id) ? ' marked' : ''}${(pawning && !costOf(id)) || (dressing && s.hand.includes(id) && !wearable(id)) ? ' dim' : ''}`}
      aria-label={cardLabel(id)} aria-pressed={pawning ? marks.includes(id) : held === id} onClick={() => tap(id)}>
      <DibsCard id={id} />{!pawning && marks.includes(id) && <span className="db-cost">Letting go</span>}{pawning && costOf(id) > 0 && <span className="db-cost">{money(costOf(id))}</span>}
    </button>
  );

  const worn = (id: string) => [s.people[id].job, s.people[id].quirk, ...s.people[id].gear].filter((x) => x !== null);
  const robbing = calm && !!shown && shown !== me && jobOf(mine!) === 'magpie' && !s.stole;
  const peekSlot = (id: number) => (
    <button key={id} className={`db-hold${reading === id ? ' open' : ''}`} aria-label={`${cardLabel(id)}. Read it`} aria-pressed={reading === id} onClick={() => setReading(reading === id ? null : id)}><DibsCard id={id} /></button>
  );
  const offers = s.trades.filter((t) => t.to === me), sent = s.trades.find((t) => t.from === me);

  return (
    <div className="db"><div className="db-main">
      <ul className="db-seats">
        {s.order.map((id) => {
          const p = s.people[id], job = jobOf(p), quirk = quirkOf(p), seat = room.seats.find((x) => x.id === id);
          return (
            <li key={id}>
              <button className={`seat${(setup ? !s.ready.includes(id) : id === active && !over) ? ' active' : ''}`} aria-pressed={shown === id} onClick={() => setLooking(shown === id ? null : id)}
                aria-label={`${nameOf(id)}, rank ${p.rank}, strength ${strengthOf(p)}, ${p.count} cards. Show gear`}>
                <span className="db-rank">{p.rank}</span>
                <span className="seat-name">{nameOf(id)}</span>
                <span className="seat-count wraps">{[job && CARDS[p.job!].name, quirk && CARDS[p.quirk!].name].filter(Boolean).join(', ') || 'No job yet'}{setup && (s.ready.includes(id) ? ', ready' : ', getting ready')}</span>
                <span className="seat-count wraps">Strength {strengthOf(p)}, {p.count} {p.count === 1 ? 'card' : 'cards'}{p.stash.length > 0 && `, ${p.stash.length} aside`}{seat && !seat.online ? ', away' : ''}</span>
                <span className="db-track" aria-hidden="true">{Array.from({ length: TOP_RANK }, (_, i) => <i key={i} className={i < p.rank ? 'on' : ''} />)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {shown && (
        <section className="db-peek db-mine">
          <h2 className="db-whose">{nameOf(shown) === 'You' ? 'Your' : `${nameOf(shown)}’s`} cards<span className="spacer" />{me && shown !== me && peaceful && <button className="btn small" onClick={() => { setTrading(shown); setLooking(null); }}>Trade</button>}<button className="btn small" onClick={() => setLooking(null)}>Close</button></h2>
          <h2>Hand <span className="muted">{s.people[shown].count}, face down</span></h2>
          <div className="db-row db-backs" role="img" aria-label={`${s.people[shown].count} face-down cards`}>{Array.from({ length: s.people[shown].count }, (_, i) => <CardBack key={i} />)}{!s.people[shown].count && <p className="muted">Nothing.</p>}</div>
          <h2>Set aside on the table {robbing && <span className="muted">tap a card to steal it</span>}</h2>
          <div className="db-row">{s.people[shown].stash.map(peekSlot)}{!s.people[shown].stash.length && <p className="muted">Nothing yet.</p>}</div>
          <h2>In use <span className="muted">strength {strengthOf(s.people[shown])}</span></h2>
          <div className="db-row">{worn(shown).map(peekSlot)}{!worn(shown).length && <p className="muted">No gear yet.</p>}</div>
          {reading !== null && (worn(shown).includes(reading) || s.people[shown].stash.includes(reading)) && (
            <div className="db-picked"><Detail id={reading} />
              <div>{robbing && s.people[shown].stash.includes(reading) && button(`Steal it, ${STEAL_ON} or more`, { type: 'steal', target: shown, card: reading }, 'primary', !roomFor(mine!, reading))}<button className="btn" onClick={() => setReading(null)}>Close</button></div></div>
          )}
        </section>
      )}

      <section className={`db-stage${f ? ' fighting' : ''}`}>
        <div className="db-head"><p className="turn-line" aria-live="polite">{headline}</p>
          {room.timeLeft !== null && f?.closing && <Countdown key={`${s.log.at(-1)?.n}`} left={room.timeLeft} version={room.version} />}</div>
        {f ? (
          <>
            <div className={`db-versus${f.shown.length || f.foes.length > 1 ? ' tight' : ''}`}>
              <div className="db-foes">
                {f.foes.map((x) => {
                  const c = critterOf(x.card);
                  return (
                    <article key={x.card} className="db-foe">
                      <CritterArt critter={c} />
                      <div>
                        <h3>{c.name}</h3>
                        <p className="db-tags"><b>Strength {foeStrength(x)}</b><span>{c.tag}</span></p>
                        <ul>{rulesOf(c).map((r) => <li key={r}>{r}</li>)}</ul>
                        <p className="db-flavor">{c.text}</p>
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="db-score" aria-label={`${nameOf(active)} ${f.hero}, critters ${f.foe}`}>
                <div className={f.hero > f.foe ? 'ahead' : ''}><span>{nameOf(active)}{f.helper && ` + ${nameOf(f.helper)}`}</span><b>{f.hero}</b></div>
                <i>vs</i>
                <div className={f.hero > f.foe ? '' : 'ahead'}><span>{f.foes.length > 1 ? 'Critters' : 'Critter'}</span><b>{f.foe}</b></div>
              </div>
            </div>
            {(f.shown.length > 0 || f.jinx > 0) && (
              <div className="db-laid">
                {(['hero', 'foe'] as const).map((side) => {
                  const cards = f.shown.filter((x) => x.side === side);
                  return (
                    <section key={side} className={side}>
                      <h3>{side === 'foe' ? (f.foes.length > 1 ? 'On the critters' : 'On the critter') : nameOf(active) === 'You' ? 'On your side' : `On ${nameOf(active)}’s side`}{side === 'hero' && f.jinx > 0 && <span> −{f.jinx} jinx</span>}</h3>
                      <ul className="db-minis">{cards.map((x) => (
                        <li key={`${x.card}-${x.by}`}><button aria-label={`${cardLabel(x.card)}, played by ${nameOf(x.by)}. Read it`} aria-pressed={reading === x.card} onClick={() => setReading(reading === x.card ? null : x.card)}><DibsCard id={x.card} /></button><span>{nameOf(x.by)}</span></li>
                      ))}{!cards.length && <li className="muted">No cards</li>}</ul>
                    </section>
                  );
                })}
                {reading !== null && f.shown.some((x) => x.card === reading) && <Detail id={reading} />}
              </div>
            )}
            <p className="muted db-prize">{f.prize} loot for winning{f.helper ? `, ${Math.min(f.share, f.prize)} promised to ${nameOf(f.helper) === 'You' ? 'you' : nameOf(f.helper)}` : ''}</p>
          </>
        ) : (
          <div className="db-unit"><UnitDoor number={100 + s.turnNo} lifted={s.phase !== 'open' && !setup} />
            {s.opened !== null && <Detail id={s.opened} note="In the unit" />}</div>
        )}
        {s.roll && !f?.closing && (!f || s.phase === 'run') && (
          <p key={s.roll.n} className={`db-roll ${s.roll.ok ? 'ok' : 'bad'}`}><b>{s.roll.die}</b>{s.roll.total !== s.roll.die && ` with bonuses: ${s.roll.total}.`} {nameOf(s.roll.player)} {s.roll.steal ? (s.roll.ok ? 'stole it' : 'got caught stealing') : s.roll.ok ? 'got away' : 'got caught'}</p>
        )}

        <div className="db-actions">
          {setup && (dressing ? <><span className="muted">{s.hand.some(wearable) ? 'Tap a job, quirk or gear in your hand to put it on.' : 'Nothing left in your hand can go on right now.'} The first turn starts when everyone is ready.</span>{button('I’m ready', { type: 'ready' }, 'primary')}</>
            : <span className="muted">Still getting ready: {new Intl.ListFormat('en').format(s.order.filter((x) => !s.ready.includes(x)).map(nameOf))}.</span>)}
          {myTurn && s.phase === 'open' && button('Open the next unit', { type: 'open' }, 'primary')}
          {myTurn && s.phase === 'choose' && <>{button('Rummage', { type: 'rummage' }, 'primary')}<span className="muted">Take a face-down card, or tap a critter in your hand to fight it.</span></>}
          {myTurn && s.phase === 'end' && button(spare ? `Let go of ${marks.length} of ${spare}` : 'End turn', { type: 'done', spare: pawning ? [] : marks }, 'primary', pawning || marks.length !== spare)}
          {spare > 0 && !pawning && <span className="muted">Tap a card to read it, then let it go or put it on the table. What you let go goes to the lowest rank.</span>}
          {calm && mine!.rank < TOP_RANK - 1 && (pawning ? <>
            {button(total >= price ? `Pawn for ${Math.min(Math.floor(total / price), TOP_RANK - 1 - mine!.rank)} rank${total >= price * 2 ? 's' : ''}` : `${money(total)} of ${money(price)}`, { type: 'pawn', cards: marks }, 'loud', total < price)}
            <button className="btn" onClick={() => { setPawning(false); setMarked([]); }}>Cancel</button>
          </> : <button className="btn" onClick={() => { setPawning(true); setMarked([]); setOpen(null); }}>Pawn things</button>)}
          {myTurn && f && s.phase === 'fight' && (f.closing ? <span className="muted">Seeing if anyone objects…</span> : f.offer ? <>
            <span className="muted">Waiting for {nameOf(f.offer.to)} to answer…</span>{button('Never mind', { type: 'unask' })}
          </> : beats(s.people, active, f) ? button('Win the fight', { type: 'go' }, 'primary') : button('Run away', { type: 'run' }, 'danger'))}
          {waiting && <><span>{nameOf(active)} is about to win. Play a card to interfere, or</span>{button('Let it go', { type: 'pass' }, 'primary')}</>}
          {asked && <><span>{nameOf(active)} wants your help, for <b>{f!.offer!.share} loot</b>.</span>{button('Help', { type: 'answer', yes: true }, 'primary')}{button('No thanks', { type: 'answer', yes: false })}</>}
          {running && <>{button('Roll to escape', { type: 'run' }, 'primary')}<span className="muted">{CARDS[chase.foe.card].name}: you need {Math.max(1, ESCAPE_ON - escapeBonus(mine!, chase.foe))} or more.</span></>}
        </div>
        {myTurn && f && s.phase === 'fight' && !f.closing && !f.offer && !f.helper && !f.foes.some((x) => critterOf(x.card).rule === 'alone') && s.order.length > 1 && <AskForHelp key={s.turnNo} s={s} me={me!} nameOf={nameOf} busy={busy} onAsk={(target, share) => move({ type: 'ask', target, share })} />}
      </section>

      {offers.map((t) => (
        <section key={`${t.from}${t.give}/${t.want}`} className="db-trade incoming">
          <h2>{nameOf(t.from)} wants to trade</h2>
          <div className="db-sides"><div><h3>You get</h3><Lines ids={t.give} /></div><div><h3>You give</h3><Lines ids={t.want} /></div></div>
          <div className="db-actions">{button('Accept', { type: 'trade', from: t.from, give: t.give, want: t.want, yes: true }, 'primary', !peaceful)}{button('No thanks', { type: 'trade', from: t.from, give: t.give, want: t.want, yes: false })}{!peaceful && <span className="muted">You can accept once the fight is over.</span>}</div>
        </section>
      ))}
      {sent && <p className="db-sent">You offered {nameOf(sent.to)} {sent.give.map((id) => CARDS[id].name).join(', ') || 'nothing'} for {sent.want.map((id) => CARDS[id].name).join(', ') || 'nothing'}. {button('Take it back', { type: 'withdraw' }, 'small')}</p>}
      {mine && trading && peaceful && s.people[trading] && <TradeForm key={trading} s={s} me={me!} to={trading} nameOf={nameOf} busy={busy} onPick={setTrading} onClose={() => setTrading(null)}
        onSend={async (give, want) => { if (await act({ type: 'move', move: { type: 'offer', target: trading, give, want } })) setTrading(null); }} />}

      {mine && (
        <>
          {held !== null && (
            <div className="db-picked"><Detail id={held} />
              <div>{pawning ? <span className="muted">{!costOf(held) ? 'Nobody will buy this.' : marks.includes(held) ? 'Picked to pawn.' : 'Not picked.'}</span> : choices(held).length ? choices(held) : <span className="muted">{whenText(CARDS[held].type)}</span>}<button className="btn" onClick={() => setOpen(null)}>Close</button></div></div>
          )}
          <section className="db-mine">
            <h2>Your hand <span className="muted">{hand.length}, keep {handLimit(mine)}</span></h2>
            <div className="db-row">{hand.map(slot)}{!hand.length && <p className="muted">Nothing. {mine.out ? 'You get a fresh hand next turn.' : ''}</p>}</div>
            <h2>Set aside on the table <span className="muted">doesn’t count toward your hand, but a Magpie can steal it</span>
              {peaceful && s.order.length > 1 && !trading && <button className="btn small" onClick={() => setTrading(s.order.find((x) => x !== me)!)}>Trade with someone</button>}</h2>
            <div className="db-row">{mine.stash.map(slot)}{!mine.stash.length && <p className="muted">Nothing yet. Any card with a price can go here on your turn.</p>}</div>
            <h2>In use <span className="muted">strength {strengthOf(mine)}{mine.jinx > 0 && `, −${mine.jinx} next fight`}</span></h2>
            <div className="db-row">{mine.gear.map(slot)}{!mine.gear.length && <p className="muted">No gear yet.</p>}</div>
          </section>
        </>
      )}
      </div>
      <GameLog you={room.you} log={s.log} nameOf={nameOf} />
    </div>
  );
}

/** The game's story in a window of its own at the side. Keeps to the newest line unless you've scrolled up to read. */
function GameLog({ log, you, nameOf }: { log: DibsView['log']; you: string | null; nameOf: (id: string) => string }) {
  const box = useRef<HTMLDivElement>(null), [following, setFollowing] = useState(true), [open, setOpen] = useState(false), last = log.at(-1)?.n ?? 0;
  const bottom = () => box.current?.scrollTo({ top: box.current.scrollHeight });
  useEffect(() => { if (following) bottom(); }, [last, following, open]);
  // Names stand out from cards, and both from the rest.
  const line = (text: string) => text.split(/(\{\w+\}|\[[^\]]+\])/).map((part, i, parts) => {
    if (part[0] === '{') { const name = nameOf(part.slice(1, -1)); return <b key={i}>{name === 'You' && text.slice(0, text.indexOf(part)).trim() ? 'you' : name}</b>; }
    if (part[0] === '[') return <em key={i}>{part.slice(1, -1)}</em>;
    return i === 2 && parts[0] === '' && parts[1] === `{${you}}` ? part.replace(/^ is /, ' are ') : part;
  });
  const turns: { id: number; title: string | null; lines: DibsView['log'] }[] = [];
  for (const e of log) {
    if (e.turn || !turns.length) turns.push({ id: e.n, title: e.turn ? e.text : null, lines: [] });
    if (!e.turn) turns.at(-1)!.lines.push(e);
  }
  return (
    <>
      <button className="btn small db-log-open" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close log' : 'Log'}</button>
      <aside className={open ? 'db-log open' : 'db-log'} aria-label="Game log">
        <h2>Game log</h2>
        <div ref={box} className="db-story" tabIndex={0} onScroll={(e) => { const b = e.currentTarget; setFollowing(b.scrollHeight - b.scrollTop - b.clientHeight < 40); }}>
          {turns.map((t) => <section key={t.id}>{t.title && <h3>{line(t.title)}</h3>}<ol>{t.lines.map((e) => <li key={e.n} className={e.n === last ? 'latest' : undefined}>{line(e.text)}</li>)}</ol></section>)}
        </div>
        {!following && <button className="btn small" onClick={bottom}>Jump to latest</button>}
        <p className="db-latest" aria-live="polite">{log.length > 0 && line(log.at(-1)!.text)}</p>
      </aside>
    </>
  );
}

function Line({ id }: { id: number }) {
  const c = CARDS[id];
  return <span className={`db-line k-${c.type}`}><span className="db-dot"><CardPic id={id} /></span><span><b>{c.name}</b><small>{rulesOf(c).join(' ')}{c.type === 'gear' && ` ${[SLOTS[c.slot], c.hands === 2 && 'two hands', c.bulky && 'bulky'].filter(Boolean).join(', ')}.`}{costOf(id) > 0 && ` Worth ${money(costOf(id))}.`}</small></span></span>;
}
const Lines = ({ ids }: { ids: Trade['give'] }) => (ids.length ? <ul>{ids.map((id) => <li key={id}><Line id={id} /></li>)}</ul> : <p className="muted">Nothing.</p>);

/** Building an offer: your things on one side, what they have out on the other. */
function TradeForm({ s, me, to, nameOf, busy, onPick, onClose, onSend }: { s: DibsView; me: string; to: string; nameOf: (id: string) => string; busy: boolean; onPick: (id: string) => void; onClose: () => void; onSend: (give: number[], want: number[]) => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const yours = [...s.people[me].gear, ...s.people[me].stash, ...s.hand.filter(canTable)], theirs = [...s.people[to].gear, ...s.people[to].stash];
  const give = yours.filter((id) => picked.includes(id)), want = theirs.filter((id) => picked.includes(id));
  const side = (title: string, ids: number[], none: string) => (
    <div><h3>{title}</h3>{ids.length ? <ul>{ids.map((id) => <li key={id}><button className="db-pick" aria-pressed={picked.includes(id)} onClick={() => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])}><Line id={id} /></button></li>)}</ul> : <p className="muted">{none}</p>}</div>
  );
  return (
    <section className="db-trade">
      <h2>Trade with
        <select className="level" aria-label="Who to trade with" value={to} onChange={(e) => onPick(e.target.value)}>{s.order.filter((x) => x !== me).map((x) => <option key={x} value={x}>{nameOf(x)}</option>)}</select></h2>
      <div className="db-sides">{side('You give', yours, 'You have nothing with a price.')}{side('You get', theirs, `${nameOf(to)} has nothing out.`)}</div>
      <div className="db-actions"><button className="btn primary" disabled={busy || !give.length && !want.length} onClick={() => onSend(give, want)}>Send offer</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </section>
  );
}

const CardPic = ({ id }: { id: number }) => { const c = CARDS[id]; return c.type === 'critter' ? <CritterArt critter={c} /> : <Icon name={c.icon} />; };
function Detail({ id, note }: { id: number; note?: string }) {
  const c = CARDS[id];
  const facts = c.type === 'gear' ? [SLOTS[c.slot], c.hands === 2 && 'two hands', c.bulky && 'bulky', money(c.cost)] : c.type === 'critter' ? [`strength ${c.str}`, c.tag] : [costOf(id) > 0 && money(costOf(id))];
  return (
    <div className={`db-detail k-${c.type}`}>
      <span className="db-pic"><CardPic id={id} /></span>
      <div>
        <p className="db-facts">{[note, KINDS[c.type], ...facts].filter(Boolean).join(', ')}</p>
        <h3>{c.name}</h3>
        {rulesOf(c).map((r) => <p key={r}>{r}</p>)}
        <p className="db-flavor">{c.text}</p>
      </div>
    </div>
  );
}
function whenText(type: string): string {
  if (type === 'boost' || type === 'twist') return 'Play this during a fight, yours or anyone’s.';
  if (type === 'company') return 'Play this during a fight, with a critter from your hand.';
  if (type === 'exit') return 'Play this when you’re running away.';
  if (type === 'critter') return 'Fight it on your turn, if the unit you open has no fight in it.';
  if (type === 'job' || type === 'quirk') return 'Take this on your turn, outside a fight.';
  if (type === 'gear') return 'You can use this on your turn, outside a fight.';
  if (type === 'mishap') return 'Wait until everyone has stopped running.';
  return 'Play this on your turn, outside a fight.';
}

function AskForHelp({ s, me, nameOf, busy, onAsk }: { s: DibsView; me: string; nameOf: (id: string) => string; busy: boolean; onAsk: (target: string, share: number) => void }) {
  const f = s.fight!, others = s.order.filter((x) => x !== me);
  const [share, setShare] = useState(Math.min(1, f.prize));
  if (beats(s.people, me, f)) return null;
  return (
    <div className="db-ask">
      <label>Offer <select className="level" value={Math.min(share, f.prize)} onChange={(e) => setShare(Number(e.target.value))}>{Array.from({ length: f.prize + 1 }, (_, i) => <option key={i} value={i}>{i} loot</option>)}</select> to</label>
      {others.map((x) => <button key={x} className="btn small" disabled={busy || f.declined.includes(x)} onClick={() => onAsk(x, Math.min(share, f.prize))}>{nameOf(x)} <span className="muted">{f.declined.includes(x) ? 'said no' : `+${strengthOf(s.people[x])}`}</span></button>)}
    </div>
  );
}

/** Counts down from what the server last said, so clocks that disagree don't matter. */
function Countdown({ left, version }: { left: number; version: number }) {
  const [now, setNow] = useState(left);
  useEffect(() => {
    const end = Date.now() + left;
    setNow(left);
    const timer = setInterval(() => setNow(Math.max(0, end - Date.now())), 250);
    return () => clearInterval(timer);
  }, [left, version]);
  return <span className="db-clock"><i style={{ width: `${Math.min(100, (now / WINDOW_MS) * 100)}%` }} /><span>{Math.ceil(now / 1000)}s</span></span>;
}

export function DibsRules() {
  return (
    <div className="rules">
      <p>You’re scavengers in a storage facility that never seems to end. Be the first to reach <b>rank {TOP_RANK}</b>. The last rank has to come from winning a fight.</p>
      <p><b>Before the first turn,</b> everyone puts on any gear they can use and picks a job and a quirk from their starting hand. Play begins when everyone is ready.</p>
      <p><b>On your turn, open a unit.</b> A critter means a fight. A mishap hits you right away. Anything else goes in your hand. If there was no fight, pick one with a critter from your hand, or rummage for a face-down card.</p>
      <p><b>To win a fight,</b> your rank plus your gear has to beat the critter’s strength. A tie isn’t enough. Winning pays ranks and loot cards.</p>
      <p><b>Not strong enough?</b> Play one-shots, or ask one player for help and offer them a cut of the loot. Or run: roll {ESCAPE_ON} or more on one die to get away. If you don’t, the critter does what its card says.</p>
      <p><b>Everyone else can get involved.</b> Before you win, the others have {WINDOW_MS / 1000} seconds to strengthen the critter or send in another one. Mishaps can be played on anyone, on any turn, except that ones about the next fight can’t hit someone who’s already in one.</p>
      <p><b>Gear:</b> one thing each on your head, body and feet, two hands’ worth, and one bulky item. Extras are unlimited. You can have one job and one quirk.</p>
      <p><b>The table:</b> on your turn, any card with a price can be set aside on the table. It doesn’t count toward your hand, and you can still use, pawn or trade it, but it can’t go back in your hand. Mishaps can hit it, and a <b>Magpie</b> can steal it. What you’re using is safe from Magpies.</p>
      <p><b>Trade</b> with anyone, on any turn, as long as nobody is fighting. Offer things with a price for what they have out.</p>
      <p><b>Pawn</b> cards worth $1,000 in total for a rank. At the end of your turn, keep 5 cards and hand the rest down to whoever has the lowest rank.</p>
    </div>
  );
}

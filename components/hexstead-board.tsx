'use client';
import { useEffect, useRef, useState } from 'react';
import { EDGES, SPOTS, TILES } from '@/lib/games/hex-map.ts';
import {
  bag, COST, covers, HAND_LIMIT, RES, TARGET, total, type Bag, type DevKind, type HexsteadView, type LogEntry, type Res,
} from '@/lib/games/hexstead.ts';
import type { RoomView } from '@/lib/rooms.ts';
import { Bandit, Chip, CityHall, Die, HexCard, hexPoints, House, Land, NumberToken, px, resName, TileClip } from './hexstead-art.tsx';
import type { Act } from './use-room.ts';

type Move = (m: Record<string, unknown>) => Promise<boolean>;
type Build = 'road' | 'town' | 'city';
const devInfo: Record<DevKind, { name: string; text: string }> = {
  ranger: { name: 'Ranger', text: 'Move the bandit and steal a card from someone next to it.' },
  landmark: { name: 'Landmark', text: 'Worth 1 point. It stays secret and counts by itself.' },
  crew: { name: 'Road Crew', text: 'Build 2 roads for free.' },
  windfall: { name: 'Windfall', text: 'Take any 2 cards from the bank.' },
  corner: { name: 'Corner the Market', text: 'Name a resource. Everyone hands you all of theirs.' },
};

const Cards = ({ of }: { of: Bag }) => (
  <span className="cards" role="img" aria-label={RES.filter((k) => of[k]).map((k) => `${of[k]} ${k}`).join(', ')}>
    {RES.filter((k) => of[k]).map((k) => <span key={k}>{of[k] > 1 && of[k]}<Chip kind={k} /></span>)}
  </span>
);

export function HexsteadBoard({ room, act, busy }: { room: RoomView; act: Act; busy: boolean }) {
  const s = room.state as HexsteadView;
  const me = room.you && s.hand ? room.you : null;
  const [chosen, setChosen] = useState<Build | null>(null);
  const [panel, setPanel] = useState<'trade' | DevKind | null>(null);
  const [deal, setDeal] = useState<Deal>({ give: bag(), want: bag() });
  const myTurn = me !== null && room.turn === me;
  const main = myTurn && s.phase === 'main' && !s.freeRoads;
  useEffect(() => {
    setChosen(null);
    setPanel(null);
  }, [room.turn, s.phase]);

  const nameOf = (id: string) => (id === room.you ? 'You' : room.seats.find((p) => p.id === id)?.name ?? 'Someone');
  const color = (id: string) => room.seats.find((p) => p.id === id)?.color ?? 'none';
  const move: Move = (m) => act({ type: 'move', move: m });
  const mode: Build | null = !myTurn ? null : s.phase === 'first-town' ? 'town' : s.phase === 'first-road' || s.freeRoads ? 'road'
    : chosen && s.spots[chosen].length ? chosen : null;
  const build = async (at: number) => {
    if (await move({ type: mode, at })) setChosen(null);
  };
  const toggle = (what: Build) => {
    setPanel(null);
    setChosen(chosen === what ? null : what);
  };
  const openTrade = (k?: Res) => {
    const from = panel === 'trade' ? deal : { give: bag(), want: bag() };
    setChosen(null);
    setPanel('trade');
    setDeal(k ? { give: { ...from.give, [k]: Math.min(from.give[k] + 1, s.hand![k]) }, want: { ...from.want, [k]: 0 } } : from);
  };
  const offering = main && panel === 'trade';
  const over = me !== null && total(s.hand!) > HAND_LIMIT;
  const owed = me ? s.discards[me] : 0;
  const late = Object.keys(s.discards);

  const prompt = !room.turn ? 'Round over'
    : owed ? `Discard ${owed} cards`
    : s.phase === 'discard' ? `Waiting for ${late.map(nameOf).join(' and ')} to discard`
    : !myTurn ? `${nameOf(room.turn)}’s turn`
    : s.phase === 'first-town' ? 'Place a settlement' : s.phase === 'first-road' ? 'Place a road next to it'
    : s.phase === 'bandit' ? 'Pick a tile for the bandit' : s.phase === 'steal' ? 'Pick who to steal from'
    : s.freeRoads ? `Place ${s.freeRoads} free ${s.freeRoads === 1 ? 'road' : 'roads'}`
    : s.phase === 'roll' ? 'Your turn. Roll the dice'
    : mode ? `Pick where to build your ${mode === 'town' ? 'settlement' : mode}` : 'Your turn';

  return (
    <div className={`hs c-${room.turn ? color(room.turn) : 'none'}`}>
      <ul className="hs-players" aria-label="Players in turn order">
        {s.order.map((id) => {
          const p = s.players[id], seat = room.seats.find((x) => x.id === id);
          return (
            <li key={id} className={`seat c-${color(id)}${room.turn === id ? ' active' : ''}`}>
              <i className={`hs-badge c-${color(id)}`}><svg viewBox="-20 -20 40 40" aria-hidden="true"><House /></svg></i>
              <span className="seat-name">{nameOf(id)}{seat && !seat.online && <small> away</small>}</span>
              <b className="hs-points" aria-label={`${p.points} of ${TARGET} points`}>{p.points}</b>
              <span className="hs-stats">
                <span title="Cards in hand" className={p.cards > HAND_LIMIT ? 'warn' : ''}><i className="mini-card" /><span className="sr">Cards </span>{p.cards}</span>
                <span title="Development cards"><i className="mini-card dev" /><span className="sr">Development cards </span>{p.devs}</span>
                <span title="Rangers played. The most, from 3 up, earns 2 points" className={p.hasGuard ? 'best' : ''}><Mark kind="ranger" /><span className="sr">Rangers </span>{p.rangers}</span>
                <span title="Longest trail. The longest, from 5 up, earns 2 points" className={p.hasTrail ? 'best' : ''}><Mark kind="crew" /><span className="sr">Trail </span>{p.trail}</span>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="hs-stage">
        <p className="turn-line" aria-live="polite">{prompt}</p>
        <Island s={s} nameOf={nameOf} color={color} mode={mode} busy={busy} onBuild={build}
          onBandit={myTurn && s.phase === 'bandit' ? (tile) => void move({ type: 'bandit', tile }) : null} />

        {s.dice && (
          <div className={myTurn && s.phase === 'roll' ? 'dice stale' : 'dice'} key={`${s.turnNo}-${s.rolled}`} role="img" aria-label={`Rolled ${s.dice[0] + s.dice[1]}`}>
            <Die value={s.dice[0]} /><Die value={s.dice[1]} />
          </div>
        )}

        {s.offer && room.turn && <OfferCard s={s} me={me} from={room.turn} nameOf={nameOf} color={color} busy={busy} move={move} />}
        {s.victims.length > 0 && (
          <div className="hs-panel" role="dialog" aria-label="Pick who to steal from">
            <div className="hs-row">{s.victims.map((p) => <button key={p} className="btn" disabled={busy} onClick={() => move({ type: 'steal', from: p })}><i className={`swab c-${color(p)}`} />{nameOf(p)}</button>)}</div>
          </div>
        )}
        {owed > 0 && <Discard key={owed} hand={s.hand!} owed={owed} busy={busy} move={move} />}
        {main && panel === 'trade' && <Trade s={s} deal={deal} onDeal={setDeal} busy={busy} move={move} onClose={() => setPanel(null)} />}
        {me && panel && panel !== 'trade' && <DevPanel key={panel} kind={panel} s={s} busy={busy} move={move} onClose={() => setPanel(null)} />}
      </div>

      {me && (
        <div className="hs-bar">
          <div className={over ? 'hs-hand over' : 'hs-hand'} role="group" aria-label={`Your hand, ${total(s.hand!)} cards${over ? `, over the limit of ${HAND_LIMIT}` : ''}`}>
            {RES.map((k) => (
              <button key={k} className={`hs-card res ${s.hand![k] ? `n${Math.min(s.hand![k], 3)}` : 'none'}${offering && deal.give[k] ? ' offered' : ''}`}
                disabled={!main || !s.hand![k]} aria-label={`${s.hand![k]} ${k}${main && s.hand![k] ? '. Add one to a trade' : ''}`}
                title={over ? `Over the limit. A 7 makes you discard half` : main && s.hand![k] ? `Trade ${k}` : undefined} onClick={() => openTrade(k)}>
                <HexCard kind={k} /><b>{s.hand![k]}</b>
              </button>
            ))}
            {(Object.keys(devInfo) as DevKind[]).map((kind) => {
              const held = s.devs.filter((d) => d.kind === kind);
              return held.length > 0 && (
                <button key={kind} className={`hs-card n${Math.min(held.length, 3)}${held.some((d) => d.playable) ? ' ready' : ''}`}
                  aria-label={`${devInfo[kind].name}, ${held.length}`} title={devInfo[kind].name} onClick={() => setPanel(panel === kind ? null : kind)}>
                  <HexCard kind={kind} />{held.length > 1 && <b>{held.length}</b>}
                </button>
              );
            })}
          </div>
          <div className="hs-actions">
            <button className={panel === 'trade' ? 'hs-act on' : 'hs-act'} disabled={!main} aria-expanded={panel === 'trade'}
              onClick={() => (panel === 'trade' ? setPanel(null) : openTrade())}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h16M14 3l5 5-5 5M21 16H5M10 11l-5 5 5 5" /></svg><span>Trade</span>
            </button>
            <button className="hs-act" disabled={!s.canDev || busy} onClick={() => { setChosen(null); setPanel(null); void move({ type: 'dev' }); }}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2.500" width="14" height="19" rx="3" /><path d="M12 8v8M8 12h8" /></svg><span>Card</span><Price of={COST.dev} />
            </button>
            {(['road', 'town', 'city'] as const).map((what) => (
              <button key={what} className={mode === what && main ? `hs-act on c-${color(me)}` : `hs-act c-${color(me)}`} aria-pressed={mode === what}
                disabled={!main || !s.spots[what].length} onClick={() => toggle(what)}>
                <svg className="piece-icon" viewBox="-22 -20 44 40" aria-hidden="true">{what === 'town' ? <House /> : what === 'city' ? <CityHall /> : <RoadPiece a={{ x: -13, y: 9 }} b={{ x: 13, y: -9 }} />}</svg>
                <span>{what === 'town' ? 'Settle' : what === 'city' ? 'City' : 'Road'}</span><Price of={COST[what]} /><em title="Left to build">{s.left![what]}</em>
              </button>
            ))}
            {myTurn && s.phase === 'roll' && !s.rolled
              ? <button className="btn primary hs-go" disabled={busy} onClick={() => move({ type: 'roll' })}>Roll dice</button>
              : <button className="btn primary hs-go" disabled={busy || !main} onClick={() => move({ type: 'end' })}>End turn</button>}
          </div>
        </div>
      )}

      <div className="hs-side">
        <div className="hs-bank" aria-label="Cards left in the bank">
          {RES.map((k) => <span key={k} title={`${resName[k]} left in the bank`}><Chip kind={k} />{s.bank[k]}</span>)}
          <span title="Development cards left"><i className="mini-card dev" />{s.devLeft}</span>
        </div>
        <Log entries={s.log} nameOf={nameOf} color={color} />
      </div>
    </div>
  );
}

const Price = ({ of }: { of: Bag }) => (
  <span className="price" role="img" aria-label={`Costs ${RES.filter((k) => of[k]).map((k) => `${of[k]} ${k}`).join(', ')}`}>
    {RES.flatMap((k) => Array.from({ length: of[k] }, (_, i) => <i key={k + i} className={`r-${k}`} />))}
  </span>
);
/** Card symbol used on its own as a small icon. */
const Mark = ({ kind }: { kind: DevKind }) => <span className="mark"><Chip kind={kind} /></span>;

function RoadPiece({ a, b }: { a: { x: number; y: number }; b: { x: number; y: number } }) {
  const at = { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  return <g className="road"><line {...at} className="road-edge" /><line {...at} className="road-fill" /></g>;
}
/** Where a road is drawn: along its edge, stopping short of both corners. */
function roadEnds(edge: number, trim = 0.2) {
  const a = px(SPOTS[EDGES[edge].a]), b = px(SPOTS[EDGES[edge].b]);
  const mix = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return { a: mix(trim), b: mix(1 - trim) };
}

/** Makes a drawn shape work as a button for mouse, touch and keyboard. */
const clickable = (label: string, onClick: () => void) => ({
  role: 'button', tabIndex: 0, 'aria-label': label, onClick,
  onKeyDown: (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onClick();
  },
});

function Island({ s, nameOf, color, mode, busy, onBuild, onBandit }: {
  s: HexsteadView; nameOf: (id: string) => string; color: (id: string) => string; mode: Build | null; busy: boolean; onBuild: (at: number) => void; onBandit: ((tile: number) => void) | null;
}) {
  const sum = s.dice && s.rolled ? s.dice[0] + s.dice[1] : 0;
  const describe = (spot: number) => SPOTS[spot].tiles.map((t) => `${s.tiles[t].kind} ${s.tiles[t].num ?? ''}`.trim()).join(', ');
  return (
    <svg className="island" viewBox="-322 -290 644 580" role="group" aria-label="The island">
      <TileClip />
      {TILES.map((t, i) => <polygon key={i} className="shore wide" points={hexPoints()} transform={`translate(${t.x * 52} ${t.y * 30})`} />)}
      {TILES.map((t, i) => <polygon key={i} className="shore" points={hexPoints()} transform={`translate(${t.x * 52} ${t.y * 30})`} />)}
      {s.ports.map((p) => {
        const a = px(SPOTS[EDGES[p.edge].a]), b = px(SPOTS[EDGES[p.edge].b]), land = px(TILES[EDGES[p.edge].tiles[0]]);
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, out = { x: m.x + (m.x - land.x) * 0.78, y: m.y + (m.y - land.y) * 0.78 };
        return (
          <g key={p.edge} className="port" role="img" aria-label={`Port near ${describe(EDGES[p.edge].a)}: ${p.kind === 'any' ? '3 of anything for 1' : `2 ${p.kind} for 1`}`}>
            <path d={`M${a.x} ${a.y}L${out.x} ${out.y}L${b.x} ${b.y}`} />
            <g transform={`translate(${out.x} ${out.y})`}>
              <circle r="22" className="disc" />
              {p.kind === 'any' ? <text y="5.500" className="big">3:1</text> : <><g transform="translate(-10 -18)"><Chip kind={p.kind} size={20} /></g><text y="14.500">2:1</text></>}
            </g>
          </g>
        );
      })}
      {s.tiles.map((t, i) => (
        <g key={i} transform={`translate(${TILES[i].x * 52} ${TILES[i].y * 30})`} role="img" aria-label={`${t.kind} ${t.num ?? ''}${s.bandit === i ? ', bandit' : ''}`}
          className={t.num === sum && i !== s.bandit ? 'tile-group paid' : 'tile-group'}>
          <Land kind={t.kind} />
          {t.num && <g transform="translate(0 19)" className={s.bandit === i ? 'blocked' : ''}><NumberToken num={t.num} /></g>}
        </g>
      ))}
      {Object.entries(s.roads).map(([e, owner]) => <g key={e} className={`c-${color(owner)} pop`}><RoadPiece {...roadEnds(Number(e))} /></g>)}
      <g className="bandit-at" style={{ transform: `translate(${TILES[s.bandit].x * 52}px, ${TILES[s.bandit].y * 30 + (s.tiles[s.bandit].num ? -14 : 8)}px)` }}><Bandit /></g>
      {Object.entries(s.buildings).map(([v, b]) => {
        const { x, y } = px(SPOTS[Number(v)]);
        return (
          <g key={v} transform={`translate(${x} ${y - 2})`} role="img" aria-label={`${nameOf(b.owner)}, ${b.city ? 'city' : 'settlement'} by ${describe(Number(v))}`}>
            <g key={String(b.city)} className={`building pop c-${color(b.owner)}`}>{b.city ? <CityHall /> : <House />}</g>
          </g>
        );
      })}
      {!busy && mode === 'road' && s.spots.road.map((e) => {
        const { a, b } = roadEnds(e, 0.24);
        return <g key={e} className="spot" {...clickable(`Build a road by ${describe(EDGES[e].a)}`, () => onBuild(e))}>
          <line className="hit" x1={a.x} y1={a.y} x2={b.x} y2={b.y} /><line className="hint" x1={a.x} y1={a.y} x2={b.x} y2={b.y} /></g>;
      })}
      {!busy && (mode === 'town' || mode === 'city') && s.spots[mode].map((v) => {
        const { x, y } = px(SPOTS[v]);
        return <g key={v} className="spot" transform={`translate(${x} ${y})`} {...clickable(`Build by ${describe(v)}`, () => onBuild(v))}>
          <circle className="hit" r="25" /><circle className={mode === 'city' ? 'hint ring' : 'hint'} r={mode === 'city' ? 24 : 11} /></g>;
      })}
      {!busy && onBandit && TILES.map((t, i) => i !== s.bandit && (
        <g key={i} className="spot tile-pick" transform={`translate(${t.x * 52} ${t.y * 30})`} {...clickable(`Move the bandit to ${s.tiles[i].kind} ${s.tiles[i].num ?? ''}`, () => onBandit(i))}>
          <polygon points={hexPoints(5)} />
        </g>
      ))}
    </svg>
  );
}

/** Tap a card to add one, tap the minus to take it back. */
function Picker({ label, value, max, limit = 19, note, onChange }: {
  label: string; value: Bag; max: Bag; limit?: number; note?: (k: Res) => string; onChange: (b: Bag) => void;
}) {
  return (
    <div className="picker-row" role="group" aria-label={label}>
      <span>{label}</span>
      {RES.map((k) => (
        <span key={k} className="pick">
          <button aria-label={`Add ${k}, ${value[k]} picked`} disabled={value[k] >= max[k] || total(value) >= limit} onClick={() => onChange({ ...value, [k]: value[k] + 1 })}>
            <Chip kind={k} />{value[k] > 0 && <b>{value[k]}</b>}
          </button>
          {value[k] > 0 ? <button className="less" aria-label={`Remove ${k}`} onClick={() => onChange({ ...value, [k]: value[k] - 1 })}>−</button> : <small>{note?.(k)}</small>}
        </span>
      ))}
    </div>
  );
}

function Discard({ hand, owed, busy, move }: { hand: Bag; owed: number; busy: boolean; move: Move }) {
  const [cards, setCards] = useState(bag());
  return (
    <div className="hs-panel" role="dialog" aria-label={`Discard ${owed} cards`}>
      <p>A 7 was rolled and you hold more than {HAND_LIMIT} cards.</p>
      <Picker label="Discard" value={cards} max={hand} limit={owed} note={(k) => `of ${hand[k]}`} onChange={setCards} />
      <button className="btn primary" disabled={busy || total(cards) !== owed} onClick={() => move({ type: 'discard', cards })}>Discard {total(cards)} of {owed}</button>
    </div>
  );
}

type Deal = { give: Bag; want: Bag };

function Trade({ s, deal, onDeal, busy, move, onClose }: {
  s: HexsteadView; deal: Deal; onDeal: (d: Deal) => void; busy: boolean; move: Move; onClose: () => void;
}) {
  const { give, want } = deal;
  const rate = s.rates!, hand = s.hand!;
  const without = (b: Bag, other: Bag) => Object.fromEntries(RES.map((k) => [k, other[k] ? 0 : b[k]])) as Bag;
  const even = RES.every((k) => give[k] % rate[k] === 0) && RES.reduce((n, k) => n + give[k] / rate[k], 0) === total(want);
  const ready = total(give) > 0 && total(want) > 0 && covers(hand, give);
  const bank = async () => {
    if (await move({ type: 'bank', give, want })) onClose();
  };
  const ask = async () => {
    if (await move({ type: 'offer', give, want })) onClose();
  };
  return (
    <div className="hs-panel" role="dialog" aria-label="Trade">
      <Picker label="You give" value={give} max={without(hand, want)} note={(k) => `${rate[k]}:1`} onChange={(b) => onDeal({ give: b, want })} />
      <Picker label="You get" value={want} max={without(bag(19, 19, 19, 19, 19), give)} onChange={(b) => onDeal({ give, want: b })} />
      <div className="hs-row">
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn" disabled={busy || !ready || !even || !covers(s.bank, want)} onClick={bank}>Trade with bank</button>
        <button className="btn primary" disabled={busy || !ready} onClick={ask}>Ask players</button>
      </div>
    </div>
  );
}

function DevPanel({ kind, s, busy, move, onClose }: { kind: DevKind; s: HexsteadView; busy: boolean; move: Move; onClose: () => void }) {
  const [cards, setCards] = useState(bag());
  const [res, setRes] = useState<Res | null>(null);
  const playable = s.devs.some((d) => d.kind === kind && d.playable);
  const ready = playable && (kind !== 'windfall' || total(cards) === 2) && (kind !== 'corner' || res);
  const play = async () => {
    if (await move({ type: 'play', kind, cards, res })) onClose();
  };
  return (
    <div className="hs-panel" role="dialog" aria-label={devInfo[kind].name}>
      <h2>{devInfo[kind].name}</h2>
      <p>{devInfo[kind].text}</p>
      {playable && kind === 'windfall' && <Picker label="Take" value={cards} max={s.bank} limit={2} onChange={setCards} />}
      {playable && kind === 'corner' && (
        <div className="picker-row"><span>Name one</span>
          {RES.map((k) => <span key={k} className="pick"><button aria-pressed={res === k} aria-label={resName[k]} onClick={() => setRes(k)}><Chip kind={k} /></button></span>)}
        </div>
      )}
      <div className="hs-row">
        <button className="btn" onClick={onClose}>Close</button>
        {kind !== 'landmark' && <button className="btn primary" disabled={busy || !ready} onClick={play}>{playable ? 'Play card' : 'Not playable now'}</button>}
      </div>
    </div>
  );
}

function OfferCard({ s, me, from, nameOf, color, busy, move }: {
  s: HexsteadView; me: string | null; from: string; nameOf: (id: string) => string; color: (id: string) => string; busy: boolean; move: Move;
}) {
  const offer = s.offer!, mine = me === from, reply = me ? offer.replies[me] : undefined;
  return (
    <div className="hs-offer" role="status">
      <p><i className={`swab c-${color(from)}`} /><span>{nameOf(from)} {mine ? 'give' : 'gives'}</span> <Cards of={offer.give} /> <span>for</span> <Cards of={offer.want} /></p>
      {mine ? (
        <div className="hs-row">
          {s.order.filter((p) => p !== me).map((p) => offer.replies[p] === 'yes'
            ? <button key={p} className="btn small primary" disabled={busy} onClick={() => move({ type: 'trade', id: offer.id, with: p })}>Trade with {nameOf(p)}</button>
            : <span key={p} className="muted">{nameOf(p)} {offer.replies[p] ? 'said no' : 'is thinking'}</span>)}
          <button className="btn small" disabled={busy} onClick={() => move({ type: 'cancel' })}>Cancel</button>
        </div>
      ) : me && (
        <div className="hs-row">
          <button className={reply === 'no' ? 'btn small pressed' : 'btn small'} disabled={busy} onClick={() => move({ type: 'reply', id: offer.id, yes: false })}>{reply === 'no' ? 'Declined' : 'Decline'}</button>
          <button className={reply === 'yes' ? 'btn small pressed' : 'btn small primary'} disabled={busy || !covers(s.hand!, offer.want)} onClick={() => move({ type: 'reply', id: offer.id, yes: true })}>{reply === 'yes' ? 'Accepted' : 'Accept'}</button>
        </div>
      )}
    </div>
  );
}

function Log({ entries, nameOf, color }: { entries: LogEntry[]; nameOf: (id: string) => string; color: (id: string) => string }) {
  const box = useRef<HTMLOListElement>(null);
  const last = entries.at(-1)?.n;
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [last]);
  return (
    <ol className="hs-log" ref={box} tabIndex={0} aria-label="What happened">
      {!entries.length && <li className="muted">The game log appears here.</li>}
      {entries.map((e) => <li key={e.n} className={e.type === 'roll' ? 'turn-mark' : ''}><b className={`c-${color(e.player)}`}>{nameOf(e.player)}</b> {describe(e, nameOf)}</li>)}
    </ol>
  );
}

function describe(e: LogEntry, nameOf: (id: string) => string): React.ReactNode {
  const other = e.other && nameOf(e.other).replace(/^You$/, 'you');
  switch (e.type) {
    case 'roll': return <>rolled <strong>{e.dice![0] + e.dice![1]}</strong></>;
    case 'gather': return <>got <Cards of={e.got!} /></>;
    case 'road': return 'built a road';
    case 'town': return 'built a settlement';
    case 'city': return 'built a city';
    case 'dev': return 'bought a development card';
    case 'discard': return `discarded ${e.count}`;
    case 'bandit': return 'moved the bandit';
    case 'steal': return <>stole {e.secret ? <Cards of={{ ...bag(), [e.secret]: 1 }} /> : 'a card'} from {other}</>;
    case 'play': return <>played {devInfo[e.dev!].name}{e.got && <> for <Cards of={e.got} /></>}{e.res && <> and took {e.count} {e.res}</>}</>;
    case 'bank': return <>gave the bank <Cards of={e.give!} /> for <Cards of={e.got!} /></>;
    case 'trade': return <>gave {other} <Cards of={e.give!} /> for <Cards of={e.got!} /></>;
    case 'leave': return 'left';
    default: return '';
  }
}

export function HexsteadRules() {
  return (
    <ol className="rules">
      <li><b>Goal.</b> Reach {TARGET} points on your turn. Settlements are worth 1 and cities 2.</li>
      <li><b>Start.</b> Everyone places two settlements, each with a road. The second one hands you a card from each tile it touches.</li>
      <li><b>Roll.</b> Tiles with that number pay a card to every settlement on their corners, and two to every city.</li>
      <li><b>On a 7,</b> anyone holding more than {HAND_LIMIT} cards discards half. The roller moves the bandit, which blocks a tile, and steals a card from someone next to it.</li>
      <li><b>Trade.</b> Make offers to the table, or swap 4 matching cards for 1 at the bank. Tap the cards in your hand to start one. Ports lower that to 3 or 2.</li>
      <li><b>Build.</b> Roads connect everything. Settlements must be at least two edges apart, and a city replaces a settlement.</li>
      <li><b>Bonuses.</b> The longest trail of 5 or more roads earns 2 points. So do the most rangers, from 3 up.</li>
    </ol>
  );
}

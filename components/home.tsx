'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { CATEGORIES, catalog, type CategoryId, type GameId } from '@/lib/games/catalog.ts';
import { CardFace } from './card-face.tsx';
import { Piece } from './chess-pieces.tsx';
import { DibsArt } from './dibs-art.tsx';
import { CityHall, House, Land, NumberToken, TileClip } from './hexstead-art.tsx';
import { LedgeArt } from './ledge-art.tsx';
import { PlayingCard } from './playing-card.tsx';
import { QuintetArt } from './quintet-art.tsx';
import { TileFace } from './regroup-board.tsx';
import { WaybackArt } from './wayback-board.tsx';
import { useNickname } from './nickname.ts';
import './dibs.css';

/** The middle three rows of a real board: the numbers follow the game's spiral, with the badlands out of view. */
const land = [['rock', 9], ['wood', 5], ['wheat', 4], ['wool', 3], ['brick', 12], ['wheat', 6], ['wool', 11], ['rock', 9], ['wood', 11], ['wool', 3], ['brick', 10], ['wood', 2]] as const;
const roads = [
  { color: 'red', x1: -26, y1: -16, x2: -26, y2: 18 },
  { color: 'blue', x1: 78, y1: -16, x2: 78, y2: 18 },
  { color: 'purple', x1: -88, y1: 54, x2: -120, y2: 36 },
];

const art: Record<GameId, React.ReactNode> = {
  'last-card': (
    <div className="art-cards">
      <CardFace card={{ id: 1, color: 'blue', kind: '7' }} /><CardFace card={{ id: 2, color: 'red', kind: 'reverse' }} />
      <CardFace card={{ id: 3, color: null, kind: 'wild' }} /><CardFace card={{ id: 4, color: 'yellow', kind: '4' }} />
    </div>
  ),
  chess: (
    <div className="art-chess">
      {['br', '', 'bk', '', 'bn', 'wp', '', '', '', 'wq', '', 'wn', '', 'wk', '', 'bp', '', ''].map((p, i) => (
        <span key={i} className={(i + Math.floor(i / 6)) % 2 ? 'sq-dark' : 'sq-light'}>{p && <Piece code={p} />}</span>
      ))}
    </div>
  ),
  hexstead: (
    <svg className="art-hexstead" viewBox="-190 -118 380 236" preserveAspectRatio="xMidYMid slice">
      <TileClip />
      {land.map(([kind, num], i) => {
        const row = Math.floor(i / 4) - 1;
        return <g key={i} transform={`translate(${((i % 4) - 1.5) * 104 + (row ? 52 : 0) - 26} ${row * 90})`}><Land kind={kind} /><g transform="translate(0 19)"><NumberToken num={num} /></g></g>;
      })}
      {roads.map(({ color, ...at }) => <g key={color} className={`c-${color} road`}><line {...at} className="road-edge" /><line {...at} className="road-fill" /></g>)}
      <g className="building c-red" transform="translate(-26 -32)"><House /></g><g className="building c-blue" transform="translate(78 -32)"><CityHall /></g><g className="building c-purple" transform="translate(-78 58)"><House /></g>
    </svg>
  ),
  river: (
    <div className="art-cards">
      <PlayingCard card={{ id: 1, suit: 'hearts', rank: 13 }} /><PlayingCard card={{ id: 2, suit: 'spades', rank: 14 }} />
      <PlayingCard card={{ id: 3, suit: 'spades', rank: 15 }} /><PlayingCard card={{ id: 4, suit: 'spades', rank: 16 }} />
    </div>
  ),
  spades: (
    <div className="art-cards">
      {[11, 12, 13, 14].map((rank) => <PlayingCard key={rank} card={{ id: rank, suit: 'spades', rank }} />)}
    </div>
  ),
  ledge: <LedgeArt />,
  quintet: <QuintetArt />,
  wayback: <WaybackArt />,
  dibs: <DibsArt />,
  regroup: (
    <div className="art-regroup">
      {[[6, 19, 32, 45], [21, 22, 104, 24, 25]].map((set) => <div key={set[0]}>{set.map((id) => <TileFace key={id} id={id} />)}</div>)}
    </div>
  ),
};

const allGames = Object.keys(catalog) as GameId[];
const allCategories = Object.keys(CATEGORIES) as CategoryId[];
/** Games that belong to every one of these categories. */
const inAll = (picked: CategoryId[]) => allGames.filter((id) => picked.every((c) => (catalog[id].categories as readonly CategoryId[]).includes(c)));

export function Home({ accountName }: { accountName: string | null }) {
  const router = useRouter();
  const [name, setName] = useNickname(accountName);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState<GameId | null>(null);
  const [picked, setPicked] = useState<CategoryId[]>([]);
  const shown = inAll(picked);
  const nameInput = useRef<HTMLInputElement>(null);

  async function create(game: GameId) {
    if (!name.trim()) {
      setError('Enter a nickname first, so friends know who you are.');
      nameInput.current?.focus();
      return;
    }
    setCreating(game);
    setError('');
    try {
      const response = await fetch('/api/rooms', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game, name }),
      });
      const data = await response.json();
      if (response.ok) return router.push(`/room/${data.code}`);
      setError(data.error);
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    }
    setCreating(null);
  }

  function join(e: FormEvent) {
    e.preventDefault();
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 5) return setError('Room codes have 5 characters.');
    router.push(`/room/${clean}`);
  }

  return (
    <main className="home">
      <h1>Pick a game, send the link, play.</h1>
      <div className="home-bar">
        <label className="field">
          <span>Your nickname</span>
          <input ref={nameInput} value={name} maxLength={16} autoComplete="nickname" placeholder="Nickname" onChange={(e) => setName(e.target.value)} />
        </label>
        <form className="field" onSubmit={join}>
          <label htmlFor="code">Have a room code?</label>
          <div className="joined">
            <input id="code" className="code-input" value={code} maxLength={5} autoComplete="off" autoCapitalize="characters" spellCheck={false}
              placeholder="ABCDE" onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button className="btn">Join</button>
          </div>
        </form>
      </div>
      <p className="form-error" role="alert">{error}</p>
      <div className="filters" role="group" aria-label="Filter games by category">
        <button className="btn small" aria-pressed={!picked.length} onClick={() => setPicked([])}>All games</button>
        {allCategories.map((c) => {
          const on = picked.includes(c), next = on ? picked.filter((p) => p !== c) : [...picked, c];
          // A category that would leave nothing to show can't be added.
          return <button key={c} className="btn small" aria-pressed={on} disabled={!inAll(next).length} onClick={() => setPicked(next)}>{CATEGORIES[c]}</button>;
        })}
        <span className="muted" role="status">{picked.length > 0 && `${shown.length} of ${allGames.length} games`}</span>
      </div>
      <div className="games">
        {shown.map((id) => (
          <section key={id} className={`game-tile tile-${id}`}>
            <div className="tile-art" aria-hidden="true">{art[id]}</div>
            <div className="tile-body">
              <h2>{catalog[id].name}</h2>
              <ul className="tags" aria-label="Categories">{catalog[id].categories.map((c) => <li key={c}>{CATEGORIES[c]}</li>)}</ul>
              <p>{catalog[id].blurb}</p>
              <div className="tile-foot">
                <span>{catalog[id].players}</span>
                <button className="btn primary" disabled={creating !== null} onClick={() => create(id)}>
                  {creating === id ? 'Creating…' : 'Create room'}
                </button>
              </div>
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}

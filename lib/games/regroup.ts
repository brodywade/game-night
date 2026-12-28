import { DEFAULT_TURN_TIME } from './catalog.ts';
import { GameError, type GameDef, type Rng } from './types.ts';

export const COLORS = ['red', 'blue', 'green', 'yellow'] as const;
export type Color = (typeof COLORS)[number];
/** Two of every number in every color, then two jokers. A tile is just its number in this list. */
export const TILES = 106, HIGHEST = 13;
export const RACK_SIZE = 14, OPENING = 30, JOKER_PENALTY = 30, LATE_PENALTY = 3;

export type Tile = { num: number; color: Color };
/** What a tile shows, or null for a joker. */
export const faceOf = (id: number): Tile | null => (id >= 104 ? null : { num: (id % HIGHEST) + 1, color: COLORS[Math.floor(id / HIGHEST) % 4] });
export const isJoker = (id: number) => id >= 104;
/** What a tile left on a rack costs at the end. */
export const costOf = (id: number) => faceOf(id)?.num ?? JOKER_PENALTY;
export const rackValue = (rack: number[]) => rack.reduce((n, id) => n + costOf(id), 0);

/** A finished set in reading order. `points` counts jokers as the tiles they stand for. */
export type Reading = { kind: 'group' | 'run'; tiles: number[]; points: number };

/** Reads tiles as a group or a run, in whatever order they come, or returns null if they are neither. */
export function readSet(ids: number[]): Reading | null {
  if (ids.length < 3 || ids.length > HIGHEST) return null;
  const jokers = ids.filter(isJoker), real = ids.filter((id) => !isJoker(id)).sort((a, b) => faceOf(a)!.num - faceOf(b)!.num);
  if (!real.length) return null;
  const faces = real.map((id) => faceOf(id)!), found: Reading[] = [];

  if (ids.length <= 4 && faces.every((f) => f.num === faces[0].num) && new Set(faces.map((f) => f.color)).size === faces.length) {
    const tiles = [...real].sort((a, b) => COLORS.indexOf(faceOf(a)!.color) - COLORS.indexOf(faceOf(b)!.color));
    found.push({ kind: 'group', tiles: [...tiles, ...jokers], points: faces[0].num * ids.length });
  }
  if (faces.every((f, i) => f.color === faces[0].color && (!i || f.num > faces[i - 1].num))) {
    const span = faces.at(-1)!.num - faces[0].num + 1;
    if (span <= ids.length) {
      // Jokers fill the gaps first. Any left over go on the high end while there's room.
      const first = Math.min(faces[0].num, HIGHEST - ids.length + 1), spare = [...jokers];
      const tiles = Array.from({ length: ids.length }, (_, i) => real.find((id) => faceOf(id)!.num === first + i) ?? spare.pop()!);
      found.push({ kind: 'run', tiles, points: ids.reduce((n, _, i) => n + first + i, 0) });
    }
  }
  return found.sort((a, b) => b.points - a.points)[0] ?? null;
}

export type LogEntry = { n: number; player: string; type: 'first' | 'open' | 'play' | 'draw' | 'pass' | 'late' | 'penalty' | 'leave'; count: number };
export type Total = { score: number; wins: number };
export type End = { winners: string[]; reason: string; points: Record<string, number> };

type State = {
  order: string[];
  turn: number;
  /** Goes up with every turn, so a browser knows when to drop an unfinished arrangement. */
  turnNo: number;
  racks: Record<string, number[]>;
  pool: number[];
  table: number[][];
  /** Who has made their first play. */
  opened: string[];
  /** The player to move has started moving tiles, which makes running out of time cost more. */
  moving: boolean;
  /** Turns in a row without a play since the pool ran out. */
  passes: number;
  /** Seconds each turn may take, or 0 for no limit. */
  limit: number;
  /** When the turn runs out. */
  ends: number | null;
  /** Tiles that came off a rack in the latest play. */
  fresh: number[];
  /** What each player picked up the last time they drew, until they play. Missing from games that began before this existed. */
  drawn?: Record<string, number[]>;
  log: LogEntry[];
  /** Carried from game to game for as long as people stay. */
  totals: Record<string, Total>;
  gameNo: number;
  end: End | null;
};

export type RegroupView = Omit<State, 'racks' | 'pool' | 'passes' | 'ends' | 'drawn'> & {
  counts: Record<string, number>; rack: number[]; poolCount: number;
  /** The tiles you drew last. Nobody else sees them. */
  drawn: number[];
  /** Everyone's rack, once the game is over. */
  racks: Record<string, number[]> | null;
};

function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const log = (s: State, player: string, type: LogEntry['type'], count = 0) => {
  s.log = [...s.log, { n: (s.log.at(-1)?.n ?? 0) + 1, player, type, count }].slice(-8);
};

function startTurn(s: State, turn: number) {
  s.turn = turn % s.order.length;
  s.turnNo += 1;
  s.moving = false;
  s.ends = s.limit ? Date.now() + s.limit * 1000 : null;
}

function finish(s: State, winners: string[], reason: string, points: Record<string, number>) {
  s.end = { winners, reason, points };
  s.ends = null;
  s.moving = false;
  for (const p of s.order) {
    s.totals[p].score += points[p] ?? 0;
    if (winners.includes(p)) s.totals[p].wins += 1;
  }
}

/** Ends the turn by taking up to `count` tiles. With none left it counts as a pass, and a full round of those ends the game. */
function drawAndEnd(s: State, player: string, count: number, type: 'draw' | 'late' | 'penalty') {
  const got = s.pool.splice(-count);
  s.racks[player].push(...got);
  s.drawn = { ...s.drawn, [player]: got };
  log(s, player, got.length || type !== 'draw' ? type : 'pass', got.length);
  s.passes = got.length ? 0 : s.passes + 1;
  if (s.passes < s.order.length) return startTurn(s, s.turn + 1);

  const values = Object.fromEntries(s.order.map((p) => [p, rackValue(s.racks[p])])), low = Math.min(...Object.values(values));
  const winners = s.order.filter((p) => values[p] === low), pot = Object.values(values).reduce((n, v) => n + v - low, 0);
  const points = Object.fromEntries(s.order.map((p) => [p, winners.includes(p) ? Math.floor(pot / winners.length) : low - values[p]]));
  finish(s, winners, `had the lowest rack when the tiles ran out, for ${points[winners[0]]} points`, points);
}

const timeLeft = (s: State) => (s.end || s.ends === null ? null : s.ends - Date.now());

function expire(prev: State): State {
  const s = structuredClone(prev), late = s.order[s.turn];
  if (s.moving) drawAndEnd(s, late, LATE_PENALTY, 'penalty');
  else drawAndEnd(s, late, 1, 'late');
  return s;
}

/** Checks a finished arrangement and returns its sets in reading order, plus the rack tiles it uses. */
export function checkPlay(before: { table: number[][]; rack: number[]; opened: boolean }, table: unknown): { table: number[][]; used: number[] } {
  if (!Array.isArray(table) || table.some((set) => !Array.isArray(set) || set.some((id) => !Number.isInteger(id)))) throw new GameError('Unknown move.');
  const ids: number[] = table.flat(), old = before.table.flat();
  if (new Set(ids).size !== ids.length) throw new GameError('A tile can only be in one place.');
  if (old.some((id) => !ids.includes(id))) throw new GameError('Every tile that was on the table has to stay there.');
  const used = ids.filter((id) => !old.includes(id));
  if (used.some((id) => !before.rack.includes(id))) throw new GameError('That tile is not on your rack.');
  if (!used.length) throw new GameError('Play at least one tile from your rack, or draw.');
  const sets = (table as number[][]).map(readSet);
  if (sets.some((set) => !set)) throw new GameError('Every set needs to be a finished group or run of 3 or more.');
  if (!before.opened) {
    const own = sets.filter((set) => set!.tiles.every((id) => used.includes(id)));
    const same = (a: number[], b: number[]) => a.length === b.length && a.every((id) => b.includes(id));
    if (own.length + before.table.length !== sets.length || !before.table.every((a) => sets.some((b) => same(a, b!.tiles))))
      throw new GameError('Your first play can only use tiles from your rack. Leave the table as it is.');
    const points = own.reduce((n, set) => n + set!.points, 0);
    if (points < OPENING) throw new GameError(`Your first play needs ${OPENING} points or more. That’s ${points}.`);
  }
  return { table: sets.map((set) => set!.tiles), used };
}

export const regroup: GameDef<State> = {
  id: 'regroup',

  setup(players, rng, previous, options) {
    // Everyone draws a tile and the highest number goes first. Ties draw again.
    let first = [...players], high = 0;
    while (first.length > 1) {
      const drawn = shuffle(Array.from({ length: 104 }, (_, i) => i), rng).slice(0, first.length).map((id) => faceOf(id)!.num);
      high = Math.max(...drawn);
      first = first.filter((_, i) => drawn[i] === high);
    }
    const pool = shuffle(Array.from({ length: TILES }, (_, i) => i), rng);
    const s: State = {
      order: [...players], turn: 0, turnNo: 0, racks: Object.fromEntries(players.map((p) => [p, pool.splice(-RACK_SIZE)])), pool,
      table: [], opened: [], moving: false, passes: 0, limit: options?.turnTime ?? DEFAULT_TURN_TIME, ends: null, fresh: [], log: [],
      totals: Object.fromEntries(players.map((p) => [p, previous?.totals[p] ?? { score: 0, wins: 0 }])), gameNo: (previous?.gameNo ?? 0) + 1, end: null,
    };
    log(s, first[0], 'first', high);
    startTurn(s, players.indexOf(first[0]));
    return s;
  },

  act(prev, player, action) {
    if (prev.end) throw new GameError('This game is over.');
    if (!prev.order.includes(player)) throw new GameError('You are not in this game.');
    const mine = prev.order[prev.turn] === player;
    // A late note about moving tiles isn't worth an error.
    if (action?.type === 'moving' && !mine) return prev;
    if (!mine) throw new GameError('Wait for your turn.');
    if ((timeLeft(prev) ?? 1) <= 0) return expire(prev);

    const s = structuredClone(prev);
    switch (action?.type) {
      case 'moving':
        s.moving = action.on === true;
        return s;
      case 'draw':
      case 'end':
        drawAndEnd(s, player, 1, 'draw');
        return s;
      case 'play': {
        const opened = s.opened.includes(player), { table, used } = checkPlay({ table: s.table, rack: s.racks[player], opened }, action.table);
        s.table = table;
        s.fresh = used;
        s.drawn = { ...s.drawn, [player]: [] };
        s.racks[player] = s.racks[player].filter((id) => !used.includes(id));
        s.passes = 0;
        if (!opened) s.opened.push(player);
        log(s, player, opened ? 'play' : 'open', used.length);
        if (s.racks[player].length) startTurn(s, s.turn + 1);
        else {
          const points = Object.fromEntries(s.order.map((p) => [p, -rackValue(s.racks[p])]));
          points[player] = -Object.values(points).reduce((a, b) => a + b, 0);
          finish(s, [player], `played every tile, for ${points[player]} points`, points);
        }
        return s;
      }
      default:
        throw new GameError('Unknown move.');
    }
  },

  leave(prev, player, rng) {
    const s = structuredClone(prev), index = s.order.indexOf(player);
    if (index < 0 || s.end) return s;
    s.pool = shuffle([...s.pool, ...s.racks[player]], rng);
    s.passes = 0;
    s.order.splice(index, 1);
    s.opened = s.opened.filter((p) => p !== player);
    delete s.racks[player];
    delete s.totals[player];
    log(s, player, 'leave');
    if (s.order.length === 1) finish(s, [...s.order], 'is the last one at the table', {});
    else if (index === s.turn) startTurn(s, index);
    else if (index < s.turn) s.turn -= 1;
    return s;
  },

  view({ racks, pool, passes: _passes, ends: _ends, drawn, ...s }, viewer): RegroupView {
    return {
      ...s, counts: Object.fromEntries(s.order.map((p) => [p, racks[p].length])), rack: (viewer && racks[viewer]) || [], drawn: (viewer && drawn?.[viewer]) || [], poolCount: pool.length,
      racks: s.end ? racks : null,
    };
  },

  timeLeft,
  expire,
  turn: (s) => (s.end ? null : s.order[s.turn]),
  result: (s) => (s.end ? { winners: s.end.winners, reason: s.end.reason } : null),
};

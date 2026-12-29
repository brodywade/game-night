import { GameError, type GameDef } from './types.ts';

/** Spaces in each column, by the number two dice add up to. The likelier the number, the longer the climb. */
export const HEIGHT: Record<number, number> = { 2: 3, 3: 5, 4: 7, 5: 9, 6: 11, 7: 13, 8: 11, 9: 9, 10: 7, 11: 5, 12: 3 };
export const COLUMNS = Object.keys(HEIGHT).map(Number);
export const CLIMBERS = 3, TO_WIN = 3;

/** Spaces climbed, by column. Columns nobody has started are left out. */
export type Climb = Record<number, number>;
/** One way to split the dice in two pairs. `moves` lists what it allows, as the columns that go up one space each. */
export type Pairing = { dice: [number, number, number, number]; sums: [number, number]; moves: number[][] };
export type TurnEnd = { n: number; kind: 'bust' | 'stop'; player: string; dice: number[]; climbers: Climb; topped: number[] };

type State = {
  order: string[];
  /** Index of the player whose turn it is. */
  turn: number;
  /** In 'roll' you roll, or stop if you have moved. In 'pick' you choose a pairing. */
  phase: 'roll' | 'pick' | 'over';
  /** Progress each player has saved. */
  camps: Record<string, Climb>;
  /** Who got to the top of each finished column. */
  owners: Record<number, string>;
  /** This turn's climbers, at most three. Lost on a bust. */
  climbers: Climb;
  dice: number[] | null;
  /** Rolls made in the whole game. */
  rolls: number;
  /** The move just made with these dice. */
  picked: number[];
  last: TurnEnd | null;
  winners: string[];
  reason: string;
};
export type LedgeView = State & { pairings: Pairing[] };

type Position = Pick<State, 'owners' | 'climbers'> & { camp: Climb };

const heightOf = (p: Position, col: number) => p.climbers[col] ?? p.camp[col] ?? 0;
const canClimb = (p: Position, col: number) =>
  !(col in p.owners) && heightOf(p, col) < HEIGHT[col] && (col in p.climbers || Object.keys(p.climbers).length < CLIMBERS);

/** The climbers after going up one space in each of `cols`. */
export function climb(p: Position, cols: number[]): Climb {
  const climbers = { ...p.climbers };
  for (const col of cols) climbers[col] = (climbers[col] ?? p.camp[col] ?? 0) + 1;
  return climbers;
}

/** What a pair of sums allows. You move for both if you can, and choose one only when either fits but not both. */
export function movesFor(p: Position, a: number, b: number): number[][] {
  const first = canClimb(p, a), second = canClimb(p, b);
  if (first && canClimb({ ...p, climbers: climb(p, [a]) }, b)) return [[a, b]];
  if (a === b) return first ? [[a]] : [];
  return [...(first ? [[a]] : []), ...(second ? [[b]] : [])];
}

/** The different ways to pair four dice, three at most. */
export function pairingsOf(p: Position, d: number[]): Pairing[] {
  const seen = new Set<number>();
  return ([[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]] as const).flatMap(([i, j, k, l]) => {
    const low = d[i] + d[j] <= d[k] + d[l], dice: Pairing['dice'] = low ? [d[i], d[j], d[k], d[l]] : [d[k], d[l], d[i], d[j]];
    const sums: Pairing['sums'] = [dice[0] + dice[1], dice[2] + dice[3]];
    // The dice always add up to the same total, so one sum gives away the other.
    if (seen.has(sums[0])) return [];
    seen.add(sums[0]);
    return [{ dice, sums, moves: movesFor(p, ...sums) }];
  });
}

export const columnsOf = (owners: State['owners'], player: string) => COLUMNS.filter((c) => owners[c] === player);
const toppedIn = (climbers: Climb) => Object.keys(climbers).map(Number).filter((c) => climbers[c] === HEIGHT[c]);
/** Whether these climbers bring the player to the columns they need. That ends the game on the spot. */
export const wins = (owners: State['owners'], climbers: Climb, player: string) => columnsOf(owners, player).length + toppedIn(climbers).length >= TO_WIN;
export const positionOf = (s: Pick<State, 'order' | 'turn' | 'camps' | 'owners' | 'climbers'>): Position =>
  ({ owners: s.owners, climbers: s.climbers, camp: s.camps[s.order[s.turn]] });

const endTurn = (s: State, kind: TurnEnd['kind'], topped: number[]) => {
  s.last = { n: (s.last?.n ?? 0) + 1, kind, player: s.order[s.turn], dice: s.dice!, climbers: s.climbers, topped };
  s.climbers = {};
  s.dice = null;
  s.picked = [];
  s.phase = 'roll';
  s.turn = (s.turn + 1) % s.order.length;
};

/** Saves the climb, closes the columns it finished, and ends the game if that makes enough of them. */
const bank = (s: State, player: string) => {
  const topped = toppedIn(s.climbers), won = wins(s.owners, s.climbers, player);
  Object.assign(s.camps[player], s.climbers);
  for (const col of topped) {
    s.owners[col] = player;
    for (const camp of Object.values(s.camps)) delete camp[col];
  }
  endTurn(s, 'stop', topped);
  if (won) Object.assign(s, { phase: 'over', winners: [player], reason: `reached the top of ${columnsOf(s.owners, player).length} columns` });
};

export const ledge: GameDef<State> = {
  id: 'ledge',

  setup: (players, rng) => ({
    order: [...players], turn: rng(players.length), phase: 'roll', camps: Object.fromEntries(players.map((p) => [p, {}])), owners: {},
    climbers: {}, dice: null, rolls: 0, picked: [], last: null, winners: [], reason: '',
  }),

  act(prev, player, action, rng) {
    const s = structuredClone(prev);
    if (s.phase === 'over') throw new GameError('This game is over.');
    if (!s.order.includes(player)) throw new GameError('You are not in this game.');
    if (s.order[s.turn] !== player) throw new GameError('Wait for your turn.');

    if (action?.type === 'roll') {
      if (s.phase !== 'roll') throw new GameError('Choose a pairing first.');
      s.dice = Array.from({ length: 4 }, () => rng(6) + 1);
      s.rolls += 1;
      s.picked = [];
      if (pairingsOf(positionOf(s), s.dice).some((p) => p.moves.length)) s.phase = 'pick';
      else endTurn(s, 'bust', []);
      return s;
    }
    if (action?.type === 'pick') {
      if (s.phase !== 'pick') throw new GameError('Roll the dice first.');
      const move = pairingsOf(positionOf(s), s.dice!).flatMap((p) => p.moves).find((m) => String(m) === String(action.cols));
      if (!move) throw new GameError('These dice don’t allow that move.');
      s.climbers = climb(positionOf(s), move);
      s.picked = move;
      s.phase = 'roll';
      if (wins(s.owners, s.climbers, player)) bank(s, player);
      return s;
    }
    if (action?.type !== 'stop') throw new GameError('Unknown move.');
    if (s.phase !== 'roll') throw new GameError('Choose a pairing first.');
    if (!Object.keys(s.climbers).length) throw new GameError('Roll at least once.');
    bank(s, player);
    return s;
  },

  leave(prev, player) {
    const s = structuredClone(prev), index = s.order.indexOf(player);
    if (index < 0 || s.phase === 'over') return s;
    if (index === s.turn) Object.assign(s, { climbers: {}, dice: null, picked: [], phase: 'roll' });
    s.order.splice(index, 1);
    if (index < s.turn) s.turn -= 1;
    s.turn %= s.order.length;
    // Columns they had finished open up again for everyone else.
    delete s.camps[player];
    for (const col of columnsOf(s.owners, player)) delete s.owners[col];
    if (s.last?.player === player) s.last = { ...s.last, kind: 'stop', topped: [] };
    if (s.order.length === 1) Object.assign(s, { phase: 'over', winners: [...s.order], reason: 'is the last one at the table' });
    return s;
  },

  view: (s) => ({ ...s, pairings: s.phase === 'pick' ? pairingsOf(positionOf(s), s.dice!) : [] }) satisfies LedgeView,
  turn: (s) => (s.phase === 'over' ? null : s.order[s.turn]),
  result: (s) => (s.phase === 'over' ? { winners: s.winners, reason: s.reason } : null),
};

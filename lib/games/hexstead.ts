import { EDGES, SHORE, SPOTS, spiral, TILES } from './hex-map.ts';
import { GameError, type GameDef, type Rng } from './types.ts';

// Hexstead: roll, gather, trade and build. The name, artwork, card names and wording are our own.

export const RES = ['wood', 'brick', 'wool', 'wheat', 'rock'] as const;
export type Res = (typeof RES)[number];
export type Bag = Record<Res, number>;
export type DevKind = 'ranger' | 'landmark' | 'crew' | 'windfall' | 'corner';
export type Port = { edge: number; kind: Res | 'any' };
export type Tile = { kind: Res | 'badlands'; num: number | null };
export type Building = { owner: string; city: boolean };
export type Offer = { id: number; give: Bag; want: Bag; replies: Record<string, 'yes' | 'no'> };
export type Phase = 'first-town' | 'first-road' | 'roll' | 'discard' | 'bandit' | 'steal' | 'main';
export type LogEntry = {
  n: number; player: string; type: string; dice?: [number, number]; got?: Bag; give?: Bag; other?: string;
  count?: number; dev?: DevKind; res?: Res; /** Stolen card, only sent to the two players involved. */ secret?: Res;
};

export type GainFrom = 'rolls' | 'trades' | 'bank' | 'steals' | 'cards';
export type LossTo = 'steals' | 'discards' | 'corner';
export type PlayerStats = {
  turns: number; gained: Bag; from: Record<GainFrom, number>; lost: Record<LossTo, number>;
  /** Cards the bandit kept this player from getting. */ blocked: number;
  trades: number; bought: number;
};
export type Stats = {
  /** Times each total came up, by total. */ rolls: number[];
  players: Record<string, PlayerStats>;
  /** Turn number and everyone's points, at the start of each round and at the end. */ history: [number, Record<string, number>][];
};
/** Where a player's final points came from. */
export type PointParts = Record<'towns' | 'cities' | 'trail' | 'guard' | 'landmarks', number>;

export type State = {
  order: string[];
  /** Fixed number per player, for piece colors. */
  seat: Record<string, number>;
  tiles: Tile[]; ports: Port[]; bandit: number;
  buildings: Record<number, Building>; roads: Record<number, string>;
  hands: Record<string, Bag>; bank: Bag;
  devs: Record<string, { kind: DevKind; turn: number }[]>; devDeck: DevKind[];
  rangers: Record<string, number>;
  trail: string | null; guard: string | null;
  placing: string[]; lastTown: number | null;
  turn: number; turnNo: number; phase: Phase; rolled: boolean; dice: [number, number] | null;
  discards: Record<string, number>; freeRoads: number; devPlayed: boolean;
  offer: Offer | null; offers: number; /** Turn of the latest offer, so bots ask once a turn. */ askedOn: number;
  winner: string | null; reason: string; log: LogEntry[];
  /** Missing from rounds that began before stats were kept. */ stats?: Stats;
};

export const TARGET = 10;
export const HAND_LIMIT = 7;
/** Laid in a spiral, this order keeps 6s and 8s apart wherever the badlands land. */
export const NUMBER_ORDER = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11];
export const LIMITS = { road: 15, town: 5, city: 4 };
export const bag = (wood = 0, brick = 0, wool = 0, wheat = 0, rock = 0): Bag => ({ wood, brick, wool, wheat, rock });
export const COST = { road: bag(1, 1), town: bag(1, 1, 1, 1), city: bag(0, 0, 0, 2, 3), dev: bag(0, 0, 1, 1, 1) };

export const total = (b: Bag) => RES.reduce((n, k) => n + b[k], 0);
export const covers = (have: Bag, cost: Bag) => RES.every((k) => have[k] >= cost[k]);
const shift = (b: Bag, change: Bag, sign: 1 | -1) => RES.forEach((k) => (b[k] += sign * change[k]));
/** Moves goods between a player and the bank, so the 19 of each always add up. */
const pay = (s: State, player: string, cost: Bag) => { shift(s.hands[player], cost, -1); shift(s.bank, cost, 1); };
const gain = (s: State, player: string, goods: Bag) => { shift(s.hands[player], goods, 1); shift(s.bank, goods, -1); };

const newStats = (): PlayerStats => ({
  turns: 0, gained: bag(), from: { rolls: 0, trades: 0, bank: 0, steals: 0, cards: 0 }, lost: { steals: 0, discards: 0, corner: 0 }, blocked: 0, trades: 0, bought: 0,
});
/** Adds to the end-of-game stats. Never affects play. */
function track(s: State, player: string, change: (own: PlayerStats) => void) {
  const own = s.stats?.players[player];
  if (own) change(own);
}
const trackGain = (s: State, player: string, from: GainFrom, goods: Bag) =>
  track(s, player, (own) => { shift(own.gained, goods, 1); own.from[from] += total(goods); });
function trackPoints(s: State, of: (s: State, player: string) => number) {
  if (!s.stats) return;
  const now: Stats['history'][number] = [s.turnNo, Object.fromEntries(s.order.map((p) => [p, of(s, p)]))];
  s.stats.history = [...s.stats.history.filter(([turn]) => turn !== s.turnNo), now];
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const times = <T>(n: number, v: T): T[] => Array<T>(n).fill(v);

function buildIsland(rng: Rng): Pick<State, 'tiles' | 'ports' | 'bandit'> {
  const kinds = shuffle<Tile['kind']>([...times(4, 'wood' as const), ...times(4, 'wheat' as const), ...times(4, 'wool' as const),
    ...times(3, 'brick' as const), ...times(3, 'rock' as const), 'badlands'], rng);
  const bandit = kinds.indexOf('badlands');
  // Numbers always go down in the same order. Only the corner the spiral starts from changes.
  const nums = [...NUMBER_ORDER], tiles: Tile[] = kinds.map((kind) => ({ kind, num: null }));
  for (const i of spiral(rng(6))) if (i !== bandit) tiles[i].num = nums.shift()!;
  const spin = rng(SHORE.length);
  const portKinds = shuffle<Port['kind']>([...RES, 'any', 'any', 'any', 'any'], rng);
  const ports = [0, 3, 6, 10, 13, 16, 20, 23, 26].map((at, i) => ({ edge: SHORE[(at + spin) % SHORE.length], kind: portKinds[i] }));
  return { tiles, ports, bandit };
}

const count = (s: State, player: string, city: boolean) =>
  Object.values(s.buildings).filter((b) => b.owner === player && b.city === city).length;
const roadCount = (s: State, player: string) => Object.values(s.roads).filter((o) => o === player).length;

/** Everything the table can see. Landmarks stay secret until the end. */
export function openPoints(s: State, player: string): number {
  return count(s, player, false) + 2 * count(s, player, true) + (s.trail === player ? 2 : 0) + (s.guard === player ? 2 : 0);
}
export const points = (s: State, player: string) =>
  openPoints(s, player) + s.devs[player].filter((d) => d.kind === 'landmark').length;

/** Longest unbroken run of a player's roads. Another player's building cuts it. */
export function trailLength(s: Pick<State, 'roads' | 'buildings'>, player: string): number {
  const mine = Object.keys(s.roads).map(Number).filter((e) => s.roads[e] === player);
  const used = new Set<number>();
  const walk = (spot: number): number => {
    let best = 0;
    if (s.buildings[spot] && s.buildings[spot].owner !== player && used.size) return 0;
    for (const e of SPOTS[spot].edges) {
      if (s.roads[e] !== player || used.has(e)) continue;
      used.add(e);
      best = Math.max(best, 1 + walk(EDGES[e].a === spot ? EDGES[e].b : EDGES[e].a));
      used.delete(e);
    }
    return best;
  };
  return Math.max(0, ...mine.flatMap((e) => [walk(EDGES[e].a), walk(EDGES[e].b)]));
}

function updateTrail(s: State) {
  const length = Object.fromEntries(s.order.map((p) => [p, trailLength(s, p)]));
  const best = Math.max(...Object.values(length));
  if (s.trail && length[s.trail] === best && best >= 5) return;
  const leaders = s.order.filter((p) => length[p] === best);
  s.trail = best >= 5 && leaders.length === 1 ? leaders[0] : null;
}
function updateGuard(s: State) {
  const best = Math.max(...s.order.map((p) => s.rangers[p]));
  if (s.guard && s.rangers[s.guard] === best && best >= 3) return;
  const leaders = s.order.filter((p) => s.rangers[p] === best);
  s.guard = best >= 3 && leaders.length === 1 ? leaders[0] : null;
}

const roomy = (s: State, spot: number) => !s.buildings[spot] && SPOTS[spot].next.every((n) => !s.buildings[n]);

export function townSpots(s: State, player: string): number[] {
  if (s.phase !== 'first-town' && count(s, player, false) >= LIMITS.town) return [];
  return SPOTS.flatMap((v, i) => (roomy(s, i) && (s.phase === 'first-town' || v.edges.some((e) => s.roads[e] === player)) ? [i] : []));
}
export function citySpots(s: State, player: string): number[] {
  if (count(s, player, true) >= LIMITS.city) return [];
  return Object.keys(s.buildings).map(Number).filter((i) => s.buildings[i].owner === player && !s.buildings[i].city);
}
export function roadSpots(s: State, player: string): number[] {
  if (s.phase === 'first-road') return SPOTS[s.lastTown!].edges.filter((e) => !s.roads[e]);
  if (roadCount(s, player) >= LIMITS.road) return [];
  const reaches = (spot: number) =>
    s.buildings[spot] ? s.buildings[spot].owner === player : SPOTS[spot].edges.some((e) => s.roads[e] === player);
  return EDGES.flatMap((e, i) => (!s.roads[i] && (reaches(e.a) || reaches(e.b)) ? [i] : []));
}

/** How many of each resource the bank wants for one of another. */
export function rates(s: Pick<State, 'ports' | 'buildings'>, player: string): Bag {
  const mine = s.ports.filter((p) => [EDGES[p.edge].a, EDGES[p.edge].b].some((v) => s.buildings[v]?.owner === player)).map((p) => p.kind);
  const base = mine.includes('any') ? 3 : 4;
  return Object.fromEntries(RES.map((k) => [k, mine.includes(k) ? 2 : base])) as Bag;
}

function log(s: State, entry: Omit<LogEntry, 'n'>) {
  s.log = [...s.log, { n: (s.log.at(-1)?.n ?? 0) + 1, ...entry }].slice(-60);
}

function produce(s: State, roll: number) {
  const due = Object.fromEntries(s.order.map((p) => [p, bag()]));
  s.tiles.forEach((t, i) => {
    if (t.num !== roll || t.kind === 'badlands') return;
    if (i === s.bandit) {
      for (const c of TILES[i].corners) if (s.buildings[c]) track(s, s.buildings[c].owner, (own) => { own.blocked += s.buildings[c].city ? 2 : 1; });
      return;
    }
    for (const c of TILES[i].corners) if (s.buildings[c]) due[s.buildings[c].owner][t.kind] += s.buildings[c].city ? 2 : 1;
  });
  for (const k of RES) {
    const owed = s.order.filter((p) => due[p][k]);
    if (owed.reduce((n, p) => n + due[p][k], 0) <= s.bank[k]) continue;
    // Too few left for everyone: nobody gets any, unless only one player is owed.
    for (const p of owed) due[p][k] = owed.length === 1 ? s.bank[k] : 0;
  }
  for (const p of s.order) {
    if (!total(due[p])) continue;
    gain(s, p, due[p]);
    trackGain(s, p, 'rolls', due[p]);
    log(s, { player: p, type: 'gather', got: due[p] });
  }
}

const victims = (s: State, player: string) =>
  [...new Set(TILES[s.bandit].corners.flatMap((c) => s.buildings[c]?.owner ?? []))].filter((p) => p !== player && total(s.hands[p]));

function steal(s: State, player: string, from: string, rng: Rng) {
  const cards = RES.flatMap((k) => times(s.hands[from][k], k));
  const res = cards[rng(cards.length)];
  s.hands[from][res] -= 1;
  s.hands[player][res] += 1;
  trackGain(s, player, 'steals', { ...bag(), [res]: 1 });
  track(s, from, (own) => { own.lost.steals += 1; });
  log(s, { player, type: 'steal', other: from, secret: res });
  s.phase = s.rolled ? 'main' : 'roll';
}

function checkWin(s: State) {
  const player = s.order[s.turn];
  if (s.winner || s.placing.length || points(s, player) < TARGET) return;
  s.winner = player;
  s.reason = `reached ${points(s, player)} points`;
  trackPoints(s, points);
  s.offer = null;
}

function nextTurn(s: State) {
  s.turnNo += 1;
  s.phase = 'roll';
  s.rolled = false;
  s.devPlayed = false;
  s.freeRoads = 0;
  s.discards = {};
  s.offer = null;
  track(s, s.order[s.turn], (own) => { own.turns += 1; });
  if (s.turn === 0) trackPoints(s, openPoints);
}

/** Reads a set of cards sent by a browser, rejecting anything but small whole numbers. */
function readBag(value: any): Bag {
  const out = bag();
  for (const k of RES) {
    const n = value?.[k] ?? 0;
    if (!Number.isInteger(n) || n < 0 || n > 19) throw new GameError('Those cards are not valid.');
    out[k] = n;
  }
  return out;
}
const isRes = (v: unknown): v is Res => RES.includes(v as Res);
const active = (s: State) => (s.placing.length ? s.placing[0] : s.order[s.turn]);
const afford = (s: State, player: string, what: keyof typeof COST, name: string) => {
  if (!covers(s.hands[player], COST[what])) throw new GameError(`You don’t have the cards for ${name}.`);
};

export const hexstead: GameDef<State> = {
  id: 'hexstead',

  setup(players, rng) {
    const order = shuffle(players, rng);
    const each = <T>(make: () => T) => Object.fromEntries(order.map((p) => [p, make()]));
    return {
      order, seat: Object.fromEntries(order.map((p, i) => [p, i])), ...buildIsland(rng),
      buildings: {}, roads: {}, hands: each(() => bag()), bank: bag(19, 19, 19, 19, 19),
      devs: each(() => []), rangers: each(() => 0),
      devDeck: shuffle<DevKind>([...times(14, 'ranger' as const), ...times(5, 'landmark' as const),
        ...times(2, 'crew' as const), ...times(2, 'windfall' as const), ...times(2, 'corner' as const)], rng),
      trail: null, guard: null, placing: [...order, ...order.toReversed()], lastTown: null,
      turn: 0, turnNo: 0, phase: 'first-town', rolled: false, dice: null, discards: {}, freeRoads: 0, devPlayed: false,
      offer: null, offers: 0, askedOn: -1, winner: null, reason: '', log: [],
      stats: { rolls: times(13, 0), players: each(newStats), history: [] },
    };
  },

  act(prev, player, action, rng) {
    const s = structuredClone(prev);
    if (s.winner) throw new GameError('This round is over.');
    if (!s.order.includes(player)) throw new GameError('You are not in this round.');
    const hand = s.hands[player];

    if (action?.type === 'discard') {
      const owed = s.phase === 'discard' ? s.discards[player] : 0;
      if (!owed) throw new GameError('You have nothing to discard.');
      const cards = readBag(action.cards);
      if (!covers(hand, cards)) throw new GameError('You don’t have those cards.');
      if (total(cards) !== owed) throw new GameError(`Pick exactly ${owed} cards.`);
      pay(s, player, cards);
      delete s.discards[player];
      track(s, player, (own) => { own.lost.discards += owed; });
      log(s, { player, type: 'discard', count: owed });
      if (!Object.keys(s.discards).length) s.phase = 'bandit';
      return s;
    }
    if (action?.type === 'reply') {
      // The id makes sure nobody answers an offer that changed under their finger.
      if (!s.offer || s.offer.id !== action.id) throw new GameError('That offer is gone.');
      if (player === active(s)) throw new GameError('That is your own offer.');
      if (action.yes === true && !covers(hand, s.offer.want)) throw new GameError('You don’t have the cards for that.');
      s.offer.replies[player] = action.yes === true ? 'yes' : 'no';
      return s;
    }

    if (active(s) !== player) throw new GameError('Wait for your turn.');

    if (action?.type === 'town' && s.phase === 'first-town') {
      if (!townSpots(s, player).includes(action.at)) throw new GameError('You can’t build there.');
      s.buildings[action.at] = { owner: player, city: false };
      s.lastTown = action.at;
      s.phase = 'first-road';
      log(s, { player, type: 'town' });
      if (count(s, player, false) === 2) {
        const got = bag();
        for (const t of SPOTS[action.at].tiles) if (s.tiles[t].kind !== 'badlands') got[s.tiles[t].kind as Res] += 1;
        if (total(got)) {
          gain(s, player, got);
          trackGain(s, player, 'rolls', got);
          log(s, { player, type: 'gather', got });
        }
      }
      return s;
    }
    if (action?.type === 'road' && s.phase === 'first-road') {
      if (!roadSpots(s, player).includes(action.at)) throw new GameError('The road has to touch the settlement you just placed.');
      s.roads[action.at] = player;
      s.placing.shift();
      s.lastTown = null;
      if (s.placing.length) s.phase = 'first-town';
      else nextTurn(s);
      return s;
    }

    if (s.phase === 'bandit') {
      if (action?.type !== 'bandit') throw new GameError('Move the bandit first.');
      if (!Number.isInteger(action.tile) || !s.tiles[action.tile] || action.tile === s.bandit) throw new GameError('Move the bandit to a different tile.');
      s.bandit = action.tile;
      log(s, { player, type: 'bandit' });
      const targets = victims(s, player);
      if (targets.length > 1) s.phase = 'steal';
      else if (targets.length) steal(s, player, targets[0], rng);
      else s.phase = s.rolled ? 'main' : 'roll';
      return s;
    }
    if (s.phase === 'steal') {
      if (action?.type !== 'steal' || !victims(s, player).includes(action.from)) throw new GameError('Pick who to steal from.');
      steal(s, player, action.from, rng);
      return s;
    }
    if (s.phase !== 'roll' && s.phase !== 'main') throw new GameError(s.phase === 'discard' ? 'Waiting for players to discard.' : 'Finish placing first.');

    if (action?.type === 'road' && s.freeRoads) {
      if (!roadSpots(s, player).includes(action.at)) throw new GameError('You can’t build a road there.');
      s.roads[action.at] = player;
      s.freeRoads -= 1;
      log(s, { player, type: 'road' });
      updateTrail(s);
      if (!roadSpots(s, player).length) s.freeRoads = 0;
      checkWin(s);
      return s;
    }
    if (s.freeRoads) throw new GameError('Place your free roads first.');

    if (action?.type === 'play') {
      if (s.devPlayed) throw new GameError('You already played a development card this turn.');
      const mine = s.devs[player], kind = action.kind as DevKind;
      if (kind === 'landmark') throw new GameError('Landmarks count on their own.');
      const index = mine.findIndex((d) => d.kind === kind && d.turn < s.turnNo);
      if (index < 0) throw new GameError('You can’t play that card this turn.');
      if (kind === 'windfall') {
        const got = readBag(action.cards);
        if (total(got) !== 2) throw new GameError('Pick 2 cards.');
        if (!covers(s.bank, got)) throw new GameError('The bank doesn’t have those.');
        gain(s, player, got);
        trackGain(s, player, 'cards', got);
        log(s, { player, type: 'play', dev: kind, got });
      } else if (kind === 'corner') {
        if (!isRes(action.res)) throw new GameError('Pick a resource.');
        let taken = 0;
        for (const p of s.order) {
          if (p === player) continue;
          const held = s.hands[p][action.res as Res];
          taken += held;
          track(s, p, (own) => { own.lost.corner += held; });
          s.hands[p][action.res as Res] = 0;
        }
        hand[action.res as Res] += taken;
        trackGain(s, player, 'cards', { ...bag(), [action.res]: taken });
        log(s, { player, type: 'play', dev: kind, res: action.res, count: taken });
      } else if (kind === 'crew') {
        if (!roadSpots(s, player).length) throw new GameError('You have nowhere to build a road.');
        s.freeRoads = Math.min(2, LIMITS.road - roadCount(s, player));
        log(s, { player, type: 'play', dev: kind });
      } else {
        s.rangers[player] += 1;
        s.phase = 'bandit';
        log(s, { player, type: 'play', dev: kind });
        updateGuard(s);
      }
      mine.splice(index, 1);
      s.devPlayed = true;
      s.offer = null;
      checkWin(s);
      return s;
    }

    if (action?.type === 'roll') {
      if (s.rolled) throw new GameError('You already rolled.');
      s.dice = [rng(6) + 1, rng(6) + 1];
      s.rolled = true;
      const sum = s.dice[0] + s.dice[1];
      if (s.stats) s.stats.rolls[sum] += 1;
      log(s, { player, type: 'roll', dice: s.dice });
      if (sum === 7) {
        for (const p of s.order) if (total(s.hands[p]) > HAND_LIMIT) s.discards[p] = Math.floor(total(s.hands[p]) / 2);
        s.phase = Object.keys(s.discards).length ? 'discard' : 'bandit';
      } else {
        s.phase = 'main';
        produce(s, sum);
      }
      return s;
    }
    if (s.phase === 'roll') throw new GameError('Roll the dice first.');

    switch (action?.type) {
      case 'road':
        afford(s, player, 'road', 'a road');
        if (!roadSpots(s, player).includes(action.at)) throw new GameError('You can’t build a road there.');
        pay(s, player, COST.road);
        s.roads[action.at] = player;
        updateTrail(s);
        break;
      case 'town':
        afford(s, player, 'town', 'a settlement');
        if (!townSpots(s, player).includes(action.at)) throw new GameError('You can’t build there.');
        pay(s, player, COST.town);
        s.buildings[action.at] = { owner: player, city: false };
        updateTrail(s);
        break;
      case 'city':
        afford(s, player, 'city', 'a city');
        if (!citySpots(s, player).includes(action.at)) throw new GameError('Pick one of your settlements.');
        pay(s, player, COST.city);
        s.buildings[action.at].city = true;
        break;
      case 'dev':
        afford(s, player, 'dev', 'a development card');
        if (!s.devDeck.length) throw new GameError('There are no development cards left.');
        pay(s, player, COST.dev);
        s.devs[player].push({ kind: s.devDeck.pop()!, turn: s.turnNo });
        track(s, player, (own) => { own.bought += 1; });
        break;
      case 'bank': {
        const give = readBag(action.give), want = readBag(action.want), rate = rates(s, player);
        if (!covers(hand, give)) throw new GameError('You don’t have those cards.');
        if (!total(want) || RES.some((k) => give[k] % rate[k] || (give[k] && want[k]))
          || RES.reduce((n, k) => n + give[k] / rate[k], 0) !== total(want)) throw new GameError('The bank won’t take that trade.');
        if (!covers(s.bank, want)) throw new GameError('The bank doesn’t have those cards.');
        pay(s, player, give);
        gain(s, player, want);
        trackGain(s, player, 'bank', want);
        track(s, player, (own) => { own.trades += 1; });
        s.offer = null;
        log(s, { player, type: 'bank', give, got: want });
        return s;
      }
      case 'offer': {
        const give = readBag(action.give), want = readBag(action.want);
        if (!total(give) || !total(want)) throw new GameError('Offer something and ask for something.');
        if (RES.some((k) => give[k] && want[k])) throw new GameError('Ask for something different from what you give.');
        if (!covers(hand, give)) throw new GameError('You don’t have those cards.');
        s.offers += 1;
        s.askedOn = s.turnNo;
        s.offer = { id: s.offers, give, want, replies: {} };
        return s;
      }
      case 'trade': {
        const offer = s.offer, other = action.with;
        if (!offer || offer.id !== action.id) throw new GameError('That offer is gone.');
        if (!s.order.includes(other) || offer.replies[other] !== 'yes') throw new GameError('They haven’t accepted.');
        if (!covers(hand, offer.give) || !covers(s.hands[other], offer.want)) throw new GameError('Someone no longer has the cards.');
        shift(hand, offer.give, -1); shift(hand, offer.want, 1);
        shift(s.hands[other], offer.want, -1); shift(s.hands[other], offer.give, 1);
        trackGain(s, player, 'trades', offer.want);
        trackGain(s, other, 'trades', offer.give);
        for (const p of [player, other]) track(s, p, (own) => { own.trades += 1; });
        s.offer = null;
        log(s, { player, type: 'trade', other, give: offer.give, got: offer.want });
        return s;
      }
      case 'cancel':
        s.offer = null;
        return s;
      case 'end':
        s.turn = (s.turn + 1) % s.order.length;
        nextTurn(s);
        // Someone can reach the target on another player's turn, and wins when their own begins.
        checkWin(s);
        return s;
      default:
        throw new GameError('Unknown move.');
    }
    s.offer = null;
    log(s, { player, type: action.type });
    checkWin(s);
    return s;
  },

  leave(prev, player) {
    const s = structuredClone(prev);
    const index = s.order.indexOf(player);
    if (index < 0 || s.winner) return s;
    const wasActive = active(s) === player, starting = s.placing.length > 0;
    s.order.splice(index, 1);
    shift(s.bank, s.hands[player], 1);
    delete s.hands[player]; delete s.devs[player]; delete s.rangers[player]; delete s.discards[player];
    // Their land opens up again.
    for (const i of Object.keys(s.buildings).map(Number)) if (s.buildings[i].owner === player) delete s.buildings[i];
    for (const i of Object.keys(s.roads).map(Number)) if (s.roads[i] === player) delete s.roads[i];
    if (index < s.turn) s.turn -= 1;
    s.turn %= s.order.length || 1;
    if (wasActive) s.offer = null;
    else if (s.offer) delete s.offer.replies[player];
    log(s, { player, type: 'leave' });
    if (s.order.length === 1) {
      s.winner = s.order[0];
      s.reason = 'is the last one on the island';
      trackPoints(s, points);
      s.offer = null;
      return s;
    }
    if (s.trail === player) s.trail = null;
    if (s.guard === player) s.guard = null;
    updateTrail(s);
    updateGuard(s);
    if (starting) {
      s.placing = s.placing.filter((p) => p !== player);
      if (wasActive) { s.lastTown = null; s.phase = 'first-town'; }
      if (!s.placing.length) nextTurn(s);
    } else if (wasActive) nextTurn(s);
    else if (s.phase === 'discard' && !Object.keys(s.discards).length) s.phase = 'bandit';
    else if (s.phase === 'steal' && !victims(s, s.order[s.turn]).length) s.phase = s.rolled ? 'main' : 'roll';
    checkWin(s);
    return s;
  },

  view(s, viewer) {
    const me = viewer !== null && s.order.includes(viewer) ? viewer : null;
    const myTurn = !s.winner && me !== null && active(s) === me;
    const hand = me ? s.hands[me] : null;
    const building = myTurn && s.phase === 'main' && !s.freeRoads;
    const can = (what: keyof typeof COST) => building && covers(hand!, COST[what]);
    return {
      order: s.order, seat: s.seat, tiles: s.tiles, ports: s.ports, bandit: s.bandit, buildings: s.buildings, roads: s.roads,
      phase: s.phase, rolled: s.rolled, dice: s.dice, turnNo: s.turnNo, bank: s.bank, devLeft: s.devDeck.length,
      players: Object.fromEntries(s.order.map((p) => [p, {
        points: s.winner || p === me ? points(s, p) : openPoints(s, p), cards: total(s.hands[p]), devs: s.devs[p].length,
        rangers: s.rangers[p], trail: trailLength(s, p), hasTrail: s.trail === p, hasGuard: s.guard === p,
      }])),
      hand, rates: me ? rates(s, me) : null,
      devs: me ? s.devs[me].map((d) => ({
        kind: d.kind, playable: myTurn && !s.devPlayed && !s.freeRoads && (s.phase === 'roll' || s.phase === 'main') && d.kind !== 'landmark' && d.turn < s.turnNo,
      })) : [],
      left: me ? { road: LIMITS.road - roadCount(s, me), town: LIMITS.town - count(s, me, false), city: LIMITS.city - count(s, me, true) } : null,
      discards: s.discards, freeRoads: s.freeRoads, offer: s.offer, asked: s.askedOn === s.turnNo,
      victims: myTurn && s.phase === 'steal' ? victims(s, me!) : [],
      spots: {
        road: myTurn && (s.phase === 'first-road' || s.freeRoads || can('road')) ? roadSpots(s, me!) : [],
        town: myTurn && (s.phase === 'first-town' || can('town')) ? townSpots(s, me!) : [],
        city: can('city') ? citySpots(s, me!) : [],
      },
      // Stats give away hands, so they stay on the server until the end.
      stats: s.winner && s.stats ? { ...s.stats, parts: Object.fromEntries(s.order.map((p): [string, PointParts] => [p, {
        towns: count(s, p, false), cities: 2 * count(s, p, true), trail: s.trail === p ? 2 : 0, guard: s.guard === p ? 2 : 0,
        landmarks: s.devs[p].filter((d) => d.kind === 'landmark').length,
      }])) } : null,
      canDev: can('dev') && s.devDeck.length > 0,
      log: s.log.map(({ secret, ...e }) => (secret && me && (e.player === me || e.other === me) ? { ...e, secret } : e)),
    };
  },

  turn: (s) => (s.winner ? null : active(s)),
  result: (s) => (s.winner ? { winners: [s.winner], reason: s.reason } : null),
};

export type HexsteadView = Pick<State, 'order' | 'seat' | 'tiles' | 'ports' | 'bandit' | 'buildings' | 'roads' | 'phase' | 'rolled'
  | 'dice' | 'turnNo' | 'bank' | 'discards' | 'freeRoads' | 'offer' | 'log'> & {
  devLeft: number; hand: Bag | null; rates: Bag | null; devs: { kind: DevKind; playable: boolean }[];
  players: Record<string, { points: number; cards: number; devs: number; rangers: number; trail: number; hasTrail: boolean; hasGuard: boolean }>;
  left: { road: number; town: number; city: number } | null; victims: string[];
  spots: { road: number[]; town: number[]; city: number[] }; canDev: boolean; asked: boolean;
  /** Only once the round is over. */ stats: (Stats & { parts: Record<string, PointParts> }) | null;
};

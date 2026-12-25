import { EDGES, SPOTS, TILES } from './hex-map.ts';
import { bag, COST, covers, HAND_LIMIT, RES, TARGET, total, type Bag, type HexsteadView, type Res } from './hexstead.ts';
import type { Rng } from './types.ts';

// A computer player. It only gets the same view a person in its seat would,
// so it never knows hidden cards or what comes next in the deck.

type Goal = { kind: 'town' | 'city' | 'dev' | 'road'; at: number; cost: Bag; score: number; roads: number };

const WORTH: Bag = { wood: 1, brick: 1, wool: 0.85, wheat: 1.15, rock: 1.1 };
/** How many of the 36 dice results pay this tile. */
const pips = (v: HexsteadView, tile: number) => (v.tiles[tile].num ? 6 - Math.abs(7 - v.tiles[tile].num!) : 0);
const add = (a: Bag, b: Bag, times = 1) => Object.fromEntries(RES.map((k) => [k, a[k] + b[k] * times])) as Bag;
const missing = (hand: Bag, cost: Bag) => Object.fromEntries(RES.map((k) => [k, Math.max(0, cost[k] - hand[k])])) as Bag;
const top = <T>(items: T[], score: (item: T) => number): T | undefined => {
  let best: T | undefined, high = -Infinity;
  for (const item of items) {
    const n = score(item);
    if (n > high) [best, high] = [item, n];
  }
  return best;
};

function income(v: HexsteadView, player: string): Bag {
  const out = bag();
  for (const [spot, b] of Object.entries(v.buildings)) {
    if (b.owner !== player) continue;
    for (const t of SPOTS[Number(spot)].tiles) if (v.tiles[t].kind !== 'badlands') out[v.tiles[t].kind as Res] += pips(v, t) * (b.city ? 2 : 1);
  }
  return out;
}

/** How good a corner is to own, given what the player already gathers. */
function spotValue(v: HexsteadView, spot: number, have: Bag): number {
  const gives = bag();
  for (const t of SPOTS[spot].tiles) if (v.tiles[t].kind !== 'badlands') gives[v.tiles[t].kind as Res] += pips(v, t);
  let value = RES.reduce((n, k) => n + gives[k] * WORTH[k] + (gives[k] && !have[k] ? 2 : 0), 0);
  const port = v.ports.find((p) => EDGES[p.edge].a === spot || EDGES[p.edge].b === spot);
  if (port) value += port.kind === 'any' ? 1.5 : Math.min(4, (have[port.kind] + gives[port.kind]) * 0.4);
  return value;
}

const roomy = (v: HexsteadView, spot: number) => !v.buildings[spot] && SPOTS[spot].next.every((n) => !v.buildings[n]);

/** Corners the player could settle, with the roads still needed and the first of them. */
function reachable(v: HexsteadView, me: string, limit = 4) {
  const seen = new Map<number, { roads: number; first: number }>(), queue: number[] = [];
  const blocked = (spot: number) => v.buildings[spot] && v.buildings[spot].owner !== me;
  const start = (spot: number) => {
    if (seen.has(spot)) return;
    seen.set(spot, { roads: 0, first: -1 });
    queue.push(spot);
  };
  for (const [spot, b] of Object.entries(v.buildings)) if (b.owner === me) start(Number(spot));
  for (const [e, owner] of Object.entries(v.roads)) if (owner === me) { start(EDGES[Number(e)].a); start(EDGES[Number(e)].b); }
  for (let i = 0; i < queue.length; i++) {
    const from = seen.get(queue[i])!;
    if (from.roads >= limit || blocked(queue[i])) continue;
    for (const e of SPOTS[queue[i]].edges) {
      const to = EDGES[e].a === queue[i] ? EDGES[e].b : EDGES[e].a;
      if (v.roads[e] || seen.has(to)) continue;
      seen.set(to, { roads: from.roads + 1, first: from.first < 0 ? e : from.first });
      queue.push(to);
    }
  }
  return [...seen].map(([spot, way]) => ({ spot, ...way })).filter((x) => roomy(v, x.spot));
}

/** Rough number of rolls until the player can pay for something. */
function wait(v: HexsteadView, hand: Bag, cost: Bag, gather: Bag): number {
  const lack = missing(hand, cost);
  if (!total(lack)) return 0;
  let spare = RES.reduce((n, k) => n + Math.max(0, hand[k] - cost[k]) / v.rates![k], 0), longest = 0, sum = 0;
  const swaps = RES.reduce((n, k) => n + gather[k] / v.rates![k], 0);
  for (const k of RES) {
    const short = Math.max(0, lack[k] - spare);
    spare = Math.max(0, spare - lack[k]);
    const rolls = (short * 36) / Math.max(1, gather[k] + swaps * 0.5);
    longest = Math.max(longest, rolls);
    sum += rolls;
  }
  return longest * 0.7 + sum * 0.3;
}

function goals(v: HexsteadView, me: string, hand: Bag, gather: Bag): Goal[] {
  const list: Goal[] = [], left = v.left!, mine = v.players[me], others = v.order.filter((p) => p !== me);
  const consider = (kind: Goal['kind'], at: number, cost: Bag, points: number, growth: number, roads = 0) => {
    // Growing matters early, points matter late.
    const late = mine.points / TARGET;
    const gain = points * (1 + 2 * late) + growth * 0.16 * (1 - late) + (mine.points + points >= TARGET ? 6 : 0);
    list.push({ kind, at, cost, roads, score: gain / (5 + wait(v, hand, cost, gather)) });
  };
  if (left.city) for (const [spot, b] of Object.entries(v.buildings))
    if (b.owner === me && !b.city) consider('city', Number(spot), COST.city, 1, spotValue(v, Number(spot), gather));
  if (left.town) for (const { spot, roads, first } of reachable(v, me)) {
    if (roads > left.road) continue;
    const value = spotValue(v, spot, gather) * 0.85 ** roads;
    consider(roads ? 'road' : 'town', roads ? first : spot, add(COST.town, COST.road, roads), 0.85 ** roads, value, roads);
  }
  if (v.devLeft) {
    const rival = Math.max(2, ...others.map((p) => v.players[p].rangers));
    const near = !mine.hasGuard && mine.rangers + v.devs.filter((d) => d.kind === 'ranger').length >= rival;
    consider('dev', -1, COST.dev, near ? 0.75 : 0.45, 3);
  }
  const best = Math.max(4, ...others.map((p) => v.players[p].trail));
  if (left.road && !mine.hasTrail && mine.trail >= 3 && best - mine.trail <= 2) {
    const need = best + 1 - mine.trail, edge = trailEdge(v, me);
    if (edge !== undefined && need <= left.road) consider('road', edge, add(bag(), COST.road, need), 1.7, 0, need);
  }
  return list.sort((a, b) => b.score - a.score);
}

const joins = (v: HexsteadView, me: string, spot: number) =>
  v.buildings[spot] ? v.buildings[spot].owner === me : SPOTS[spot].edges.some((e) => v.roads[e] === me);
const openEdges = (v: HexsteadView, me: string) =>
  EDGES.flatMap((e, i) => (!v.roads[i] && (joins(v, me, e.a) || joins(v, me, e.b)) ? [i] : []));

/** The free edge that makes this player's longest run of roads the longest. */
function trailEdge(v: HexsteadView, me: string): number | undefined {
  const walk = (roads: Set<number>, spot: number, used: Set<number>): number => {
    if (used.size && v.buildings[spot] && v.buildings[spot].owner !== me) return 0;
    let best = 0;
    for (const e of SPOTS[spot].edges) {
      if (!roads.has(e) || used.has(e)) continue;
      used.add(e);
      best = Math.max(best, 1 + walk(roads, EDGES[e].a === spot ? EDGES[e].b : EDGES[e].a, used));
      used.delete(e);
    }
    return best;
  };
  const mine = Object.keys(v.roads).map(Number).filter((e) => v.roads[e] === me);
  return top(openEdges(v, me), (e) => {
    const roads = new Set([...mine, e]), used = new Set([e]);
    // Longest run through the new edge: the best way on from each end.
    return walk(roads, EDGES[e].a, used) + walk(roads, EDGES[e].b, used);
  });
}

/** Where to put a road that costs nothing. */
function freeRoad(v: HexsteadView, me: string, gather: Bag): number {
  const spots = v.left!.town ? reachable(v, me).filter((x) => x.roads > 0) : [];
  const target = top(spots, (x) => spotValue(v, x.spot, gather) * 0.75 ** x.roads);
  const edge = target?.first ?? trailEdge(v, me);
  return edge !== undefined && v.spots.road.includes(edge) ? edge : v.spots.road[0];
}

function firstRoad(v: HexsteadView, me: string, gather: Bag): number {
  return top(v.spots.road, (e) => {
    const home = [EDGES[e].a, EDGES[e].b].find((s) => v.buildings[s]?.owner === me)!, end = EDGES[e].a === home ? EDGES[e].b : EDGES[e].a;
    return Math.max(0, ...SPOTS[end].next.filter((s) => s !== home && roomy(v, s)).map((s) => spotValue(v, s, gather)));
  })!;
}

/** What each rival probably holds of a resource, judging by what they gather. */
function guess(v: HexsteadView, me: string, res: Res): number {
  return v.order.filter((p) => p !== me).reduce((n, p) => {
    const g = income(v, p);
    return n + (v.players[p].cards * g[res]) / Math.max(1, total(g));
  }, 0);
}

function chooseBandit(v: HexsteadView, me: string): number {
  return top(v.tiles.map((_, i) => i).filter((i) => i !== v.bandit), (tile) => {
    let score = 0;
    for (const c of TILES[tile].corners) {
      const b = v.buildings[c];
      if (!b) continue;
      const size = pips(v, tile) * (b.city ? 2 : 1);
      score += b.owner === me ? -3 * size - 2 : size * (1 + v.players[b.owner].points / 5) + (v.players[b.owner].cards ? 1.5 : 0);
    }
    return score;
  })!;
}

function discard(v: HexsteadView, count: number, goal: Goal | undefined): Bag {
  const keep = { ...v.hand! }, out = bag(), cost = goal?.cost ?? COST.city;
  for (let i = 0; i < count; i++) {
    const k = top(RES.filter((r) => keep[r] > 0), (r) => (keep[r] - cost[r]) * 2 - WORTH[r])!;
    keep[k] -= 1;
    out[k] += 1;
  }
  return out;
}

function playCard(v: HexsteadView, me: string, goal: Goal | undefined): any {
  const can = (kind: string) => v.devs.some((d) => d.kind === kind && d.playable), mine = v.players[me], hand = v.hand!;
  if (can('ranger')) {
    const rival = Math.max(2, ...v.order.filter((p) => p !== me).map((p) => v.players[p].rangers));
    const stuck = TILES[v.bandit].corners.some((c) => v.buildings[c]?.owner === me);
    if (stuck || v.rolled || (!mine.hasGuard && mine.rangers + 1 > rival)) return { type: 'play', kind: 'ranger' };
  }
  if (!v.rolled || !goal) return null;
  const lack = missing(hand, goal.cost);
  if (can('windfall') && total(lack) > 0 && total(lack) <= 2 && covers(v.bank, lack)) {
    const cards = { ...lack };
    const extra = total(cards) < 2 && top(RES.filter((k) => v.bank[k] > cards[k]), (k) => WORTH[k] - hand[k] * 0.3);
    if (extra) cards[extra] += 1;
    if (total(cards) === 2) return { type: 'play', kind: 'windfall', cards };
  }
  if (can('corner')) {
    const res = top([...RES], (k) => guess(v, me, k) + Math.min(lack[k], 2))!;
    if (guess(v, me, res) >= 3) return { type: 'play', kind: 'corner', res };
  }
  if (can('crew') && v.left!.road >= 2 && goal.kind === 'road' && openEdges(v, me).length) return { type: 'play', kind: 'crew' };
  return null;
}

/** Bank swaps that complete a purchase, one step at a time. */
function bankSwap(v: HexsteadView, cost: Bag): any {
  const hand = v.hand!, rate = v.rates!, lack = missing(hand, cost);
  const offers = RES.flatMap((k) => Array<Res>(Math.floor(Math.max(0, hand[k] - cost[k]) / rate[k])).fill(k));
  if (!total(lack) || total(lack) > offers.length || !covers(v.bank, lack)) return null;
  const want = RES.find((k) => lack[k])!, give = top(offers, (k) => hand[k] - cost[k] - rate[k])!;
  return { type: 'bank', give: { [give]: rate[give] }, want: { [want]: 1 } };
}

function build(goal: Goal): any {
  return goal.kind === 'dev' ? { type: 'dev' } : { type: goal.kind, at: goal.at };
}

function mainMove(v: HexsteadView, me: string, gather: Bag): any {
  const hand = v.hand!, plans = goals(v, me, hand, gather), goal = plans[0];
  const priceNow = (g: Goal) => (g.kind === 'road' ? COST.road : g.cost);

  if (v.offer) {
    const yes = v.order.filter((p) => v.offer!.replies[p] === 'yes' && v.players[p].points < TARGET - 2);
    const partner = top(yes, (p) => -v.players[p].points);
    return partner && covers(hand, v.offer.give) ? { type: 'trade', id: v.offer.id, with: partner } : { type: 'cancel' };
  }
  const card = playCard(v, me, goal);
  if (card) return card;
  if (!goal) return { type: 'end' };
  if (covers(hand, priceNow(goal))) return build(goal);

  const lack = missing(hand, goal.cost);
  if (!v.asked && total(lack) <= 2) {
    const want = top(RES.filter((k) => lack[k]), (k) => guess(v, me, k));
    const give = top(RES.filter((k) => hand[k] > goal.cost[k]), (k) => hand[k] - goal.cost[k] - WORTH[k]);
    if (want && give) return { type: 'offer', give: { [give]: 1 }, want: { [want]: 1 } };
  }
  const swap = bankSwap(v, goal.cost);
  if (swap) return swap;

  // Anything else worth having that doesn't eat into the plan, or any use at all before a 7 takes the cards.
  const crowded = total(hand) > HAND_LIMIT;
  for (const other of plans.slice(1, 8)) {
    const cost = priceNow(other), after = add(hand, cost, -1);
    if (!covers(hand, cost)) continue;
    if (crowded || total(missing(after, goal.cost)) === total(lack)) return build(other);
  }
  if (crowded) for (const other of plans.slice(1, 5)) {
    const swapped = bankSwap(v, priceNow(other));
    if (swapped) return swapped;
  }
  return { type: 'end' };
}

function answer(v: HexsteadView, me: string, from: string, gather: Bag): any {
  const { id, give, want } = v.offer!, hand = v.hand!;
  const no = { type: 'reply', id, yes: false };
  if (!covers(hand, want) || v.players[from].points >= TARGET - 2) return no;
  const after = add(add(hand, want, -1), give);
  const now = goals(v, me, hand, gather)[0]?.score ?? 0, then = goals(v, me, after, gather)[0]?.score ?? 0;
  return { type: 'reply', id, yes: then > now * 1.05 || (then >= now && total(give) > total(want)) };
}

export const hexsteadBot = {
  /** Milliseconds to think before moving, or null when there is nothing for this player to do. */
  wait(v: HexsteadView, me: string, turn: string | null): number | null {
    if (!turn || !v.order.includes(me)) return null;
    if (v.discards[me]) return 700;
    if (v.phase === 'discard') return null;
    if (v.offer && turn !== me) return v.offer.replies[me] ? null : 600;
    if (turn !== me) return null;
    // Give people time to answer before taking an offer back.
    if (v.offer && v.order.some((p) => p !== me && !v.offer!.replies[p])) return 15_000;
    return v.phase === 'roll' ? 1000 : 900;
  },
  move(v: HexsteadView, me: string, turn: string, _rng: Rng): any {
    const gather = income(v, me);
    if (v.discards[me]) return { type: 'discard', cards: discard(v, v.discards[me], goals(v, me, v.hand!, gather)[0]) };
    if (v.offer && turn !== me) return answer(v, me, turn, gather);
    switch (v.phase) {
      case 'first-town': return { type: 'town', at: top(v.spots.town, (s) => spotValue(v, s, gather)) };
      case 'first-road': return { type: 'road', at: firstRoad(v, me, gather) };
      case 'bandit': return { type: 'bandit', tile: chooseBandit(v, me) };
      case 'steal': return { type: 'steal', from: top(v.victims, (p) => v.players[p].points * 2 + v.players[p].cards) };
    }
    if (v.freeRoads) return { type: 'road', at: freeRoad(v, me, gather) };
    if (v.phase === 'roll') return playCard(v, me, undefined) ?? { type: 'roll' };
    return mainMove(v, me, gather);
  },
};

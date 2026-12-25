import test from 'node:test';
import assert from 'node:assert/strict';
import { hexsteadBot as bot } from '../lib/games/hexstead-bot.ts';
import { bag, hexstead, RES, type HexsteadView, type State } from '../lib/games/hexstead.ts';

function seeded(seed: number) {
  let x = seed;
  return (max: number) => ((x = (x * 1103515245 + 12345) % 2147483648), Math.floor((x / 2147483648) * max));
}
const look = (s: State, p: string) => hexstead.view(s, p) as HexsteadView;

/** Picks any allowed move, as a yardstick for the real bot. */
function careless(v: HexsteadView, me: string, turn: string, r: (n: number) => number): any {
  const any = <T>(list: T[]) => list[r(list.length)];
  if (v.phase === 'discard' || (v.offer && turn !== me) || v.phase === 'steal') return bot.move(v, me, turn, r);
  if (v.phase === 'bandit') return { type: 'bandit', tile: (v.bandit + 1 + r(18)) % 19 };
  if (v.phase === 'roll') return { type: 'roll' };
  const moves = [...v.spots.town.map((at) => ({ type: 'town', at })), ...v.spots.city.map((at) => ({ type: 'city', at })), ...v.spots.road.map((at) => ({ type: 'road', at }))];
  return moves.length && (v.phase !== 'main' || v.freeRoads || r(4)) ? any(moves) : v.canDev ? { type: 'dev' } : { type: 'end' };
}

function play(count: number, seed: number, smart: number) {
  const r = seeded(seed * 7919), names = ['a', 'b', 'c', 'd'].slice(0, count);
  let s = hexstead.setup(names, r, null), trades = 0;
  for (let moves = 0; !s.winner; moves++) {
    if (moves > 8000 || s.turnNo > 900) return { s, trades };
    const turn = hexstead.turn(s)!;
    // Shortest wait goes first, as on the server.
    const next = names.map((p) => ({ p, wait: bot.wait(look(s, p), p, turn) })).filter((x) => x.wait !== null).sort((x, y) => x.wait! - y.wait!)[0];
    assert.ok(next, `someone can always move (${s.phase})`);
    const v = look(s, next.p), move = names.indexOf(next.p) < smart ? bot.move(v, next.p, turn, r) : careless(v, next.p, turn, r);
    if (move.type === 'trade') trades++;
    // Any move the rules refuse throws here and fails the test.
    s = hexstead.act(s, next.p, move, r);
    for (const k of RES) assert.equal(s.bank[k] + s.order.reduce((n, x) => n + s.hands[x][k], 0), 19);
  }
  return { s, trades };
}

test('bots always make allowed moves, trade, and finish their games', (t) => {
  for (const count of [2, 3, 4]) {
    const games = Array.from({ length: 25 }, (_, i) => play(count, i + 1, count));
    const rounds = games.map((g) => g.s.turnNo / count).sort((a, b) => a - b);
    assert.ok(games.every((g) => g.s.winner), 'every game ends');
    if (count > 2) assert.ok(games.some((g) => g.trades), 'bots trade with each other');
    t.diagnostic(`${count} bots: median ${rounds[12].toFixed(0)} rounds, longest ${rounds[24].toFixed(0)}, ${games.reduce((n, g) => n + g.trades, 0)} trades`);
  }
});
test('one bot beats three careless players most of the time', (t) => {
  const wins = Array.from({ length: 40 }, (_, i) => play(4, i + 100, 1)).filter((g) => g.s.winner === 'a').length;
  t.diagnostic(`won ${wins} of 40`);
  assert.ok(wins >= 30);
});
test('bots only wait when there is something to do', () => {
  const s = hexstead.setup(['a', 'b'], seeded(1), null), [x, y] = s.order;
  assert.equal(bot.wait(look(s, x), x, x), 900);
  assert.equal(bot.wait(look(s, y), y, x), null);
  Object.assign(s, { placing: [], phase: 'main', rolled: true, turnNo: 3 });
  s.hands[x] = bag(2);
  const offered = hexstead.act(s, x, { type: 'offer', give: { wood: 1 }, want: { rock: 1 } }, seeded(1));
  assert.equal(bot.wait(look(offered, y), y, x), 600);
  assert.equal(bot.wait(look(offered, x), x, x), 15_000, 'people get time to answer');
  assert.equal(bot.move(look(offered, y), y, x, seeded(1)).yes, false, 'it cannot give what it lacks');
});

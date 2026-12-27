import test from 'node:test';
import assert from 'node:assert/strict';
import { lastCardBot } from '../lib/games/last-card-bot.ts';
import { lastCard, type Card, type LastCardView, type State } from '../lib/games/last-card.ts';

function seeded(seed: number) {
  let x = seed;
  return (max: number) => ((x = (x * 1103515245 + 12345) % 2147483648), Math.floor((x / 2147483648) * max));
}
const view = (s: State, p: string) => lastCard.view(s, p) as LastCardView;
const c = (id: number, color: Card['color'], kind: string): Card => ({ id, color, kind });
function table(hand: Card[], next: number, over: Partial<State> = {}): State {
  return {
    order: ['a', 'b', 'c'], hands: { a: hand, b: Array.from({ length: next }, (_, i) => c(900 + i, 'blue', '9')), c: [c(950, 'blue', '9'), c(951, 'blue', '8'), c(952, 'blue', '7')] },
    deck: Array.from({ length: 20 }, (_, i) => c(800 + i, 'green', '1')), discard: [c(500, 'red', '5')],
    color: 'red', dir: 1, turn: 0, drawn: null, exposed: null, winner: null, reason: '', log: [], ...over,
  };
}
const choose = (s: State) => lastCardBot.move(view(s, 'a'), 'a', 'a', seeded(3)) as any;

test('keeps wilds, stops a player who is nearly out, and picks its best color', () => {
  const hand = [c(1, null, 'wild'), c(2, 'red', '3'), c(3, 'red', 'draw2'), c(4, 'blue', '5'), c(5, 'blue', '2'), c(6, 'blue', '1')];
  assert.notEqual(choose(table(hand, 6)).cardId, 1);
  assert.equal(choose(table(hand, 1)).cardId, 3);
  const wild = choose(table([hand[0], c(7, 'green', '2'), c(8, 'green', '4'), c(9, 'yellow', '1')], 6));
  assert.deepEqual([wild.cardId, wild.color], [1, 'green']);
  assert.equal(choose(table([c(10, 'green', '2')], 6)).type, 'draw');
});

test('nobody is caught by a bot in the first two seconds, and people get a chance to catch bots', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  let caught = 0, missed = 0;
  for (let n = 1; n <= 40; n++) {
    const s = table([c(1, 'red', '1'), c(2, 'red', '2')], 1, { exposed: 'b', exposedAt: Date.now(), log: [{ n, player: 'b', type: 'play' }] });
    for (const bot of ['a', 'b', 'c']) {
      const wait = lastCardBot.wait(view(s, bot), bot, 'a');
      if (wait === null) continue;
      assert.ok(wait >= 2700, `${bot} acts after ${wait} ms`);
    }
    assert.equal((lastCardBot.move(view(s, 'b'), 'b', 'a', seeded(n)) as any).type, 'call');
    (lastCardBot.move(view(s, 'a'), 'a', 'a', seeded(n)) as any).type === 'catch' ? caught++ : missed++;
  }
  assert.ok(caught > 10 && missed > 5, `${caught} caught, ${missed} missed`);
});

/** Plays like the room does: whichever bot is ready first goes, after its wait. */
function playOut(t: any, n: number, seed: number, random: string[] = []) {
  const rng = seeded(seed), seen = new Set<string>();
  let s = lastCard.setup(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].slice(0, n), rng, null), steps = 0;
  while (!lastCard.result(s)) {
    assert.ok(++steps < 5000, 'the game ends');
    const turn = lastCard.turn(s);
    const ready = s.order.map((id) => ({ id, wait: lastCardBot.wait(view(s, id), id, turn) })).filter((b) => b.wait !== null).sort((a, b) => a.wait! - b.wait!);
    assert.ok(ready.length, 'somebody always moves');
    t.mock.timers.tick(ready[0].wait!);
    const { id } = ready[0], v = view(s, id);
    let move = lastCardBot.move(v, id, turn, rng) as any;
    if (random.includes(id) && move.type === 'play') move = { ...move, cardId: v.playable[rng(v.playable.length)], color: 'red' };
    seen.add(move.type);
    s = lastCard.act(s, id, move, rng);
  }
  return { winner: lastCard.result(s)!.winners[0], seen };
}

test('bots finish legal games with 2 to 8 players, calling and catching along the way', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const seen = new Set<string>();
  for (let n = 2; n <= 8; n++) for (let seed = 1; seed <= 25; seed++) playOut(t, n, seed * 97 + n).seen.forEach((x) => seen.add(x));
  assert.deepEqual([...seen].sort(), ['call', 'catch', 'draw', 'play']);
});

test('the bot beats someone playing random cards', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  let won = 0;
  for (let seed = 1; seed <= 1000; seed++) if (playOut(t, 2, seed * 101, ['b']).winner === 'a') won++;
  t.diagnostic(`won ${won} of 1000`);
  assert.ok(won > 530, `won ${won} of 1000`);
});

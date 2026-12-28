import test from 'node:test';
import assert from 'node:assert/strict';
import { dibsBot } from '../lib/games/dibs-bot.ts';
import { CARDS, LOCKER, LOOT, rulesOf } from '../lib/games/dibs-cards.ts';
import { dibs, type DibsView, type Person, type State } from '../lib/games/dibs.ts';

function seeded(seed: number) {
  let x = seed;
  return (max: number) => ((x = (x * 1103515245 + 12345) % 2147483648), Math.floor((x / 2147483648) * max));
}
const rng = seeded(5);
const id = (key: string) => {
  const n = CARDS.findIndex((c) => c.key === key);
  assert.ok(n >= 0, `no card called ${key}`);
  return n;
};
const ids = (...keys: string[]) => keys.map(id);
const person = (over: Partial<Person> = {}): Person => ({ rank: 1, job: null, quirk: null, gear: [], stash: [], hand: [], jinx: 0, out: false, ...over });
/** Seat a is always the active player. The top of each deck is its last card. */
function table(people: Record<string, Partial<Person>>, over: Partial<State> = {}): State {
  return {
    order: Object.keys(people), people: Object.fromEntries(Object.entries(people).map(([k, p]) => [k, person(p)])), turn: 0, turnNo: 1, phase: 'open', ready: [], fight: null, chases: [], luckUsed: [],
    locker: [], loot: ids('glitter', 'soda', 'marbles', 'airhorn', 'pep', 'energy', 'foam'), lockerOut: [], lootOut: [], opened: null, roll: null, trades: [], stole: false, offered: false, winner: null, reason: '', log: [], ...over,
  };
}
const move = (s: State, player: string, type: string, more: object = {}, dice = rng) => dibs.act(s, player, { type, ...more }, dice);
const view = (s: State, p: string | null) => dibs.view(s, p) as DibsView;
const meet = (key: string, people: Record<string, Partial<Person>>, over: Partial<State> = {}) => move(table(people, { locker: ids(key), ...over }), 'a', 'open');
const die = (n: number) => () => n - 1;

test('every card has its own key, name rules and a deck to live in', () => {
  assert.equal(new Set(CARDS.map((c) => c.key)).size, CARDS.length);
  assert.equal(LOCKER.length + LOOT.length, CARDS.length);
  for (const c of CARDS) assert.ok(c.text && rulesOf(c).length && rulesOf(c).every((x) => !x.includes('undefined')), c.key);
});

test('everyone gets dressed at once before the first turn', () => {
  let s = table({ a: { hand: ids('waders', 'glitter', 'coupon', 'lateFee') }, b: { hand: ids('gavel', 'auctioneer1', 'nosy1') }, c: {} }, { phase: 'setup', turnNo: 0 });
  assert.equal(dibs.turn(s), null);
  assert.throws(() => move(s, 'b', 'play', { card: id('gavel') }), /right job/);
  s = move(move(move(s, 'b', 'play', { card: id('auctioneer1') }), 'b', 'play', { card: id('gavel') }), 'b', 'play', { card: id('nosy1') });
  s = move(s, 'a', 'play', { card: id('waders') });
  assert.deepEqual([s.people.a.gear, s.people.b.gear, s.people.b.job, s.people.b.quirk], [ids('waders'), ids('gavel'), id('auctioneer1'), id('nosy1')]);
  for (const [type, more] of [['open', {}], ['play', { card: id('coupon') }], ['play', { card: id('lateFee'), target: 'b' }], ['place', { cards: ids('glitter') }], ['offer', { target: 'b', give: ids('glitter'), want: [] }]] as const) assert.throws(() => move(s, 'a', type, more), /ready/, type);
  s = move(move(s, 'a', 'ready'), 'b', 'ready');
  assert.throws(() => move(s, 'b', 'stow', { card: id('gavel') }), /ready/);
  assert.equal(dibs.leave(s, 'c', rng).phase, 'open', 'someone leaving does not hold up the rest');
  s = move(s, 'c', 'ready');
  assert.deepEqual([s.phase, s.turnNo, dibs.turn(s)], ['open', 1, 'a']);
});

test('next-fight cards cannot be played on someone who is in a fight', () => {
  const fight = { foes: [{ card: id('lamp'), twists: [] }], plays: [], throws: 0, jinx: 0, helper: 'c', share: 0, offer: null, declined: [], closes: null, passed: [] };
  const s = table({ a: {}, b: { hand: ids('hiccups', 'flat') }, c: {}, d: {} }, { phase: 'fight', fight });
  for (const card of ids('hiccups', 'flat')) for (const target of ['a', 'c']) assert.throws(() => move(s, 'b', 'play', { card, target }), /in a fight already/);
  assert.equal(move(s, 'b', 'play', { card: id('hiccups'), target: 'd' }).people.d.jinx, 3, 'someone watching is fair game');
  assert.equal(move(table({ a: {}, b: { hand: ids('hiccups') } }), 'b', 'play', { card: id('hiccups'), target: 'a' }).people.a.jinx, 3);
  // A critter's own penalty counts next time too, not in the fight it just ended.
  const caught = move(move(table({ a: {}, b: {}, c: {} }, { phase: 'fight', fight: { ...fight, helper: null } }), 'a', 'run'), 'a', 'run', {}, () => 0);
  assert.equal(caught.people.a.jinx, 3);
});

test('winning takes more strength than the critter, and pays ranks and loot once nobody objects', () => {
  let s = meet('cables', { a: { rank: 3, gear: ids('colander') }, b: {} });
  assert.throws(() => move(s, 'a', 'go'), /strong enough/, 'a tie is not a win');
  s = meet('cables', { a: { rank: 4, gear: ids('colander') }, b: {}, c: {} });
  assert.throws(() => move(s, 'a', 'run'), /winning/);
  s = move(s, 'a', 'go');
  assert.equal(s.people.a.rank, 4, 'not before the others have had their say');
  assert.throws(() => move(s, 'a', 'pass'));
  s = move(move(s, 'b', 'pass'), 'c', 'pass');
  assert.equal(s.phase, 'end');
  assert.deepEqual([s.people.a.rank, s.people.a.hand.length], [5, 2]);
});

test('running out of time counts as letting it go', () => {
  let s = move(meet('sock', { a: { rank: 4 }, b: {} }), 'a', 'go');
  assert.ok(dibs.timeLeft!(s)! > 15_000);
  s = dibs.expire!(s);
  assert.equal(s.people.a.rank, 5);
  assert.equal(dibs.timeLeft!(s), null);
});

test('others can interfere, which gives the fight back to its owner', () => {
  let s = move(meet('sock', { a: { rank: 3, hand: ids('energy') }, b: { hand: ids('hotsauce', 'growth') } }), 'a', 'go');
  s = move(s, 'b', 'play', { card: id('growth'), foe: 0 });
  assert.equal(s.fight!.closes, null);
  assert.deepEqual([view(s, 'a').fight!.hero, view(s, 'a').fight!.foe, view(s, 'a').fight!.prize], [3, 6, 2]);
  s = move(s, 'a', 'play', { card: id('energy'), side: 'hero' });
  assert.deepEqual(view(s, null).fight!.shown, [{ card: id('growth'), by: 'b', side: 'foe' }, { card: id('energy'), by: 'a', side: 'hero' }], 'everyone sees the cards on the table');
  s = move(move(s, 'a', 'go'), 'b', 'play', { card: id('hotsauce'), side: 'foe' });
  assert.throws(() => move(s, 'a', 'go'), /strong enough/);
});

test('a helper adds their strength and takes the loot they were promised', () => {
  let s = meet('raccoons', { a: { rank: 3 }, b: { rank: 5 }, c: { rank: 5 } });
  assert.throws(() => move(s, 'a', 'ask', { target: 'b', share: 3 }), /between 0 and 2/);
  s = move(s, 'a', 'ask', { target: 'b', share: 1 });
  assert.throws(() => move(s, 'c', 'answer', { yes: true }));
  s = move(s, 'b', 'answer', { yes: true });
  assert.equal(view(s, 'a').fight!.hero, 8);
  s = move(move(move(s, 'a', 'go'), 'b', 'pass'), 'c', 'pass');
  assert.deepEqual([s.people.a.rank, s.people.b.rank, s.people.a.hand.length, s.people.b.hand.length], [4, 5, 1, 1]);
});

test('some critters have house rules', () => {
  assert.throws(() => move(meet('alarms', { a: {}, b: { rank: 9 } }), 'a', 'ask', { target: 'b', share: 1 }), /Nobody can help/);
  assert.equal(view(meet('clown', { a: { rank: 6, gear: ids('waders') }, b: {} }), 'a').fight!.hero, 2, 'rank does not count');
  assert.equal(view(meet('checkout', { a: { rank: 6, gear: ids('waders') }, b: {} }), 'a').fight!.hero, 6, 'gear does not count');
  assert.equal(view(meet('pigeon', { a: {}, b: {} }), 'a').fight!.foe, 7, 'stronger against the jobless');
  assert.equal(view(meet('pigeon', { a: { job: id('exterminator1') }, b: {} }), 'a').fight!.hero, 5, 'the right job helps');
  const s = move(meet('manager', { a: { rank: 4 }, b: {} }), 'a', 'run');
  assert.equal(s.phase, 'end', 'it ignores low ranks');
});

test('running takes a 5, and getting caught hurts', () => {
  const start = move(meet('spider', { a: { rank: 5 }, b: {} }), 'a', 'run');
  assert.equal(start.phase, 'run');
  assert.equal(move(start, 'a', 'run', {}, die(5)).people.a.rank, 5);
  assert.equal(move(start, 'a', 'run', {}, die(4)).people.a.rank, 3);
  const caught = move(start, 'a', 'run', {}, die(4));
  assert.equal(caught.roll!.die, 4);
  assert.equal(move(caught, 'a', 'done').roll, null, 'an old roll is not shown on the next turn');
  const jumpy = move(meet('printer', { a: { quirk: id('jumpy1'), rank: 2 }, b: {} }), 'a', 'run');
  assert.equal(move(jumpy, 'a', 'run', {}, die(3)).people.a.rank, 2);
  const intern = move(meet('spider', { a: { rank: 5, gear: ids('intern') }, b: {} }), 'a', 'run');
  const after = move(intern, 'a', 'run', {}, die(1));
  assert.deepEqual([after.people.a.rank, after.people.a.gear], [5, []], 'the intern takes the fall');
  const exit = move(meet('spider', { a: { rank: 5, hand: ids('phone') }, b: {} }), 'a', 'run');
  assert.equal(move(exit, 'a', 'play', { card: id('phone') }).phase, 'end');
});

test('being cleaned out costs everything but rank, job and quirk, and the others help themselves', () => {
  let s = move(meet('boiler', { a: { rank: 6, job: id('mover1'), gear: ids('waders', 'canoe'), hand: ids('glitter', 'coupon') }, b: {}, c: {} }, { loot: [...LOOT].slice(20), locker: [...LOCKER.slice(40), id('boiler')] }), 'a', 'run');
  s = move(s, 'a', 'run', {}, die(1));
  assert.deepEqual([s.people.a.rank, s.people.a.gear, s.people.a.hand, s.people.b.hand.length, s.people.c.hand.length], [6, [], [], 1, 1]);
  assert.equal(s.people.a.job, id('mover1'));
  s = move(s, 'a', 'done');
  s = { ...s, phase: 'end' };
  s = move({ ...move(s, 'b', 'done'), phase: 'end' }, 'c', 'done');
  assert.equal(s.people.a.hand.length, 8, 'a fresh hand next turn');
});

test('gear needs a free spot and the right owner', () => {
  let s = table({ a: { gear: ids('traffic', 'spatula', 'potlid'), hand: ids('lampshade', 'umbrella', 'leafblower', 'canoe', 'vacuum', 'gavel') }, b: {} });
  assert.throws(() => move(s, 'a', 'play', { card: id('gavel') }), /right job/);
  assert.throws(() => move(s, 'b', 'play', { card: id('canoe') }), /don’t have/);
  s = move(s, 'a', 'play', { card: id('lampshade') });
  assert.ok(s.people.a.stash.includes(id('traffic')), 'one thing per head');
  s = move(s, 'a', 'play', { card: id('umbrella') });
  assert.ok(s.people.a.stash.includes(id('spatula')) && s.people.a.gear.includes(id('potlid')), 'the weaker one is put down');
  s = move(s, 'a', 'play', { card: id('leafblower') });
  assert.deepEqual([...s.people.a.gear].sort(), ids('lampshade', 'leafblower').sort());
  s = move(s, 'a', 'play', { card: id('vacuum') });
  assert.throws(() => move(s, 'a', 'play', { card: id('canoe') }), /one bulky item/);
  assert.throws(() => move(s, 'a', 'place', { cards: ids('canoe') }), /one bulky item/, 'even set aside');
  assert.ok(move(move(s, 'a', 'bin', { card: id('vacuum') }), 'a', 'play', { card: id('canoe') }).people.a.gear.includes(id('canoe')));
  s.people.a.job = id('mover1');
  s = move(s, 'a', 'play', { card: id('canoe') });
  assert.ok(s.people.a.gear.includes(id('vacuum')), 'unless you are a mover');
});

test('losing a job sets aside what only that job could use, and a second bulky item is gone', () => {
  const s = move(table({ a: { hand: ids('layoff') }, b: { job: id('exterminator1'), gear: ids('fumigation', 'waders') } }), 'a', 'play', { card: id('layoff'), target: 'b' });
  assert.equal(s.people.b.job, null);
  assert.deepEqual([s.people.b.gear, s.people.b.stash], [ids('waders'), ids('fumigation')]);
  const mover = move(table({ a: { hand: ids('layoff') }, b: { job: id('mover1'), gear: ids('filing', 'canoe', 'vacuum') } }), 'a', 'play', { card: id('layoff'), target: 'b' });
  assert.deepEqual([mover.people.b.gear, mover.people.b.stash, mover.people.b.hand], [ids('vacuum'), [], []]);
});

test('a warranty cancels one mishap', () => {
  const s = move(table({ a: { hand: ids('lateFee') }, b: { rank: 5, gear: ids('warranty') } }), 'a', 'play', { card: id('lateFee'), target: 'b' });
  assert.deepEqual([s.people.b.rank, s.people.b.gear], [5, []]);
});

test('ranks can be bought and taken, but the last one has to be won', () => {
  let s = table({ a: { rank: 8, hand: ids('vacuum', 'filing', 'floorlamp', 'coupon', 'credit') }, b: { rank: 4 } });
  assert.throws(() => move(s, 'a', 'pawn', { cards: ids('vacuum') }), /costs \$1,000/);
  s = move(s, 'a', 'pawn', { cards: ids('vacuum', 'filing', 'floorlamp') });
  assert.equal(s.people.a.rank, 9);
  assert.throws(() => move(s, 'a', 'play', { card: id('coupon') }), /win a fight/);
  assert.throws(() => move(s, 'a', 'play', { card: id('credit'), target: 'b' }), /win a fight/);
  s = move(move({ ...s, phase: 'choose', people: { ...s.people, a: person({ rank: 9, hand: ids('sock') }) } }, 'a', 'pick', { card: id('sock') }), 'a', 'go');
  s = move(s, 'b', 'pass');
  assert.deepEqual(dibs.result(s), { winners: ['a'], reason: 'reached rank 10' });
});

test('extra cards go to whoever is furthest behind', () => {
  const s = table({ a: { rank: 3, hand: ids('glitter', 'soda', 'marbles', 'airhorn', 'pep', 'energy', 'foam') }, b: { rank: 2 }, c: { rank: 5 } }, { phase: 'end' });
  assert.throws(() => move(s, 'a', 'done'), /Pick 2 cards/);
  const next = move(s, 'a', 'done', { spare: ids('glitter', 'soda') });
  assert.deepEqual([next.people.a.hand.length, next.people.b.hand.length, dibs.turn(next)], [5, 2, 'b']);
});

test('loot with a price can wait on the table, out of the hand limit but not back in hand', () => {
  let s = table({ a: { rank: 3, hand: ids('glitter', 'vacuum', 'gavel', 'coupon', 'yardSale', 'sock', 'growth', 'lateFee') }, b: {} }, { phase: 'end' });
  for (const key of ['coupon', 'yardSale', 'sock', 'growth', 'lateFee']) assert.throws(() => move(s, 'a', 'place', { cards: ids(key) }), /with a price/, key);
  assert.throws(() => move(s, 'b', 'place', { cards: ids('glitter') }), /Wait for your turn/);
  s = move(s, 'a', 'place', { cards: ids('glitter', 'vacuum', 'gavel') });
  assert.deepEqual([s.people.a.stash, s.people.a.hand.length], [ids('glitter', 'vacuum', 'gavel'), 5]);
  assert.equal(view(s, 'b').people.a.stash.length, 3, 'everyone can see it');
  assert.equal(view(s, 'a').fight, null);
  s = move(s, 'a', 'done');
  assert.equal(dibs.turn(s), 'b');
  const fight = move(meet('lamp', { a: { rank: 2, stash: ids('energy', 'canoe') }, b: {} }), 'a', 'play', { card: id('energy'), side: 'hero' });
  assert.deepEqual([view(fight, 'a').fight!.hero, fight.people.a.stash], [7, ids('canoe')], 'one-shots work from the table, and gear set aside adds nothing');
  const hit = move(table({ a: { hand: ids('donation') }, b: { gear: ids('spatula'), stash: ids('waders') } }), 'a', 'play', { card: id('donation'), target: 'b' });
  assert.deepEqual([hit.people.b.gear, hit.people.b.stash], [ids('spatula'), []], 'mishaps reach the whole table');
});

test('a Magpie gets one try a turn at what is set aside', () => {
  const s = table({ a: { job: id('magpie1'), hand: ids('soda') }, b: { gear: ids('waders'), stash: ids('umbrella', 'energy') } });
  assert.throws(() => move(s, 'a', 'steal', { target: 'b', card: id('waders') }), /set aside/, 'not what is in use');
  assert.throws(() => move(table({ a: {}, b: { stash: ids('energy') } }), 'a', 'steal', { target: 'b', card: id('energy') }), /Magpie/);
  const won = move(s, 'a', 'steal', { target: 'b', card: id('umbrella') }, die(4));
  assert.deepEqual([won.people.a.stash, won.people.b.stash], [ids('umbrella'), ids('energy')]);
  assert.throws(() => move(won, 'a', 'steal', { target: 'b', card: id('energy') }), /already tried/);
  const lost = move(s, 'a', 'steal', { target: 'b', card: id('umbrella') }, (max) => (max === 6 ? 2 : 0));
  assert.deepEqual([lost.people.a.hand, lost.people.b.stash.length], [[], 2]);
});

test('players trade what they have, once both agree', () => {
  let s = table({ a: { hand: ids('umbrella', 'coupon') }, b: { gear: ids('waders'), stash: ids('energy'), hand: ids('soda') }, c: {} });
  assert.throws(() => move(s, 'a', 'offer', { target: 'b', give: ids('coupon'), want: [] }), /with a price/);
  assert.throws(() => move(s, 'a', 'offer', { target: 'b', give: [], want: ids('soda') }), /in use or on the table/);
  assert.throws(() => move(s, 'a', 'offer', { target: 'b', give: ids('lanyard'), want: [] }), /don’t have/);
  const deal = { give: ids('umbrella'), want: ids('waders') };
  s = move(s, 'a', 'offer', { target: 'b', ...deal });
  assert.deepEqual([view(s, 'b').trades.length, view(s, 'c').trades.length], [1, 0], 'it is between the two of them');
  assert.throws(() => move(s, 'c', 'trade', { from: 'a', ...deal, yes: true }), /gone/);
  assert.throws(() => move(s, 'b', 'trade', { from: 'a', give: [], want: ids('waders'), yes: true }), /changed the offer/);
  assert.equal(move(s, 'b', 'trade', { from: 'a', ...deal, yes: false }).people.b.gear.length, 1);
  assert.equal(move(s, 'a', 'withdraw').trades.length, 0);
  const done = move(s, 'b', 'trade', { from: 'a', ...deal, yes: true });
  assert.deepEqual([done.people.a.stash, done.people.b.stash, done.people.b.gear, done.trades], [ids('waders'), ids('energy', 'umbrella'), [], []]);
  assert.equal(move(s, 'a', 'play', { card: id('umbrella') }).trades.length, 1, 'still theirs to give');
  assert.equal(move(s, 'b', 'offer', { target: 'c', give: ids('waders'), want: [] }).trades.length, 2);
  const fight = meet('sock', { a: { hand: ids('umbrella') }, b: { stash: ids('energy') } });
  assert.throws(() => move(fight, 'a', 'offer', { target: 'b', give: ids('umbrella'), want: [] }), /fight is over/);
  const bulky = move(table({ a: { stash: ids('canoe') }, b: { gear: ids('vacuum') } }), 'a', 'offer', { target: 'b', give: ids('canoe'), want: [] });
  assert.throws(() => move(bulky, 'b', 'trade', { from: 'a', give: ids('canoe'), want: [], yes: true }), /two bulky/);
});

test('hands and decks stay secret', () => {
  const s = dibs.setup(['a', 'b', 'c'], seeded(1), null), seen = view(s, 'a') as any;
  assert.deepEqual(seen.hand, s.people.a.hand);
  assert.equal(seen.people.b.hand, undefined);
  assert.equal(seen.people.b.count, 8);
  assert.ok(Array.isArray(s.locker) && seen.locker === undefined && seen.loot === undefined);
  assert.deepEqual(view(s, null).hand, []);
});

const census = (s: State) => [...s.locker, ...s.loot, ...s.lockerOut, ...s.lootOut, ...Object.values(s.people).flatMap((p) => [...p.hand, ...p.gear, ...p.stash, ...[p.job, p.quirk].filter((x) => x !== null)]),
  ...(s.fight ? [...s.fight.foes.flatMap((f) => [f.card, ...f.twists]), ...s.fight.plays.map((p) => p.card)] : [])].sort((a, b) => a - b);
const everything = CARDS.map((_, i) => i);

/** Plays like the room does: whichever bot is ready first goes. */
function playOut(t: any, n: number, seed: number, quitAt = -1) {
  const dice = seeded(seed), seen = new Set<string>();
  let s = dibs.setup(['a', 'b', 'c', 'd', 'e', 'f'].slice(0, n), dice, null), steps = 0;
  while (!dibs.result(s)) {
    assert.ok(++steps < 6000, `game ${n}/${seed} ends`);
    if (steps === quitAt) { s = dibs.leave(s, s.order[dice(s.order.length)], dice); assert.deepEqual(census(s), everything); continue; }
    const turn = dibs.turn(s);
    const ready = s.order.map((p) => ({ p, wait: dibsBot.wait(view(s, p), p, turn) })).filter((b) => b.wait !== null).sort((a, b) => a.wait! - b.wait!);
    assert.ok(ready.length, `somebody always moves (${n}/${seed}, ${s.phase})`);
    t.mock.timers.tick(ready[0].wait!);
    const m = dibsBot.move(view(s, ready[0].p), ready[0].p);
    seen.add(m.type);
    s = dibs.act(s, ready[0].p, m, dice);
    assert.deepEqual(census(s), everything, `no card is lost or copied by ${m.type}`);
  }
  assert.equal(s.log[0].n, 1, 'the log goes back to the start');
  return { seen, turns: s.turnNo, steps };
}

test('bots finish legal games with 3 to 6 players, even when someone leaves', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const seen = new Set<string>();
  for (let n = 3; n <= 6; n++) {
    let turns = 0, most = 0, steps = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = playOut(t, n, seed * 97 + n, seed % 4 ? -1 : seed * 3);
      g.seen.forEach((x) => seen.add(x));
      turns += g.turns; steps += g.steps; most = Math.max(most, g.turns);
    }
    t.diagnostic(`${n} players: ${(turns / 40 / n).toFixed(1)} turns each on average, ${(most / n).toFixed(1)} at most, ${Math.round(steps / 40)} moves`);
  }
  for (const type of ['open', 'pick', 'rummage', 'play', 'pawn', 'ask', 'answer', 'ready', 'go', 'pass', 'run', 'done', 'place', 'steal', 'offer', 'trade']) assert.ok(seen.has(type), `bots never ${type}`);
});

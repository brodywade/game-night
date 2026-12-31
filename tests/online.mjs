// Plays real rounds over HTTP with several separate players.
// Needs the site running: npm run test:online [address]
import assert from 'node:assert/strict';

const base = process.argv[2] ?? 'http://localhost:3000';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

class Player {
  cookies = new Map(); room = null; updates = 0;
  constructor(name) { this.name = name; }
  async post(path, body) {
    const res = await fetch(base + path, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Origin: base, Cookie: this.cookie() },
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';'), at = pair.indexOf('=');
      this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return { status: res.status, data: await res.json().catch(() => null) };
  }
  cookie() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '); }
  act(code, action) { return this.post(`/api/rooms/${code}`, action); }
  move(code, move) { return this.act(code, { type: 'move', move }); }
  async listen(code) {
    this.stop = new AbortController();
    const res = await fetch(`${base}/api/rooms/${code}/stream`, { headers: { Cookie: this.cookie() }, signal: this.stop.signal });
    assert.equal(res.status, 200);
    (async () => {
      let text = '';
      for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
        text += chunk;
        let end;
        while ((end = text.indexOf('\n\n')) >= 0) {
          const line = text.slice(0, end);
          text = text.slice(end + 2);
          if (line.startsWith('data: ')) { this.room = JSON.parse(line.slice(6)); this.updates++; }
        }
      }
    })().catch(() => {});
  }
  async until(check, what) {
    for (let i = 0; i < 100; i++) {
      if (this.room && check(this.room)) return this.room;
      await wait(50);
    }
    assert.fail(`${this.name} never saw: ${what}`);
  }
}
async function table(game, names) {
  const players = names.map((n) => new Player(n));
  const { data } = await players[0].post('/api/rooms', { game, name: names[0] });
  assert.match(data.code, /^[A-Z2-9]{5}$/);
  for (const p of players.slice(1)) assert.equal((await p.act(data.code, { type: 'join', name: p.name })).status, 200);
  await Promise.all(players.map((p) => p.listen(data.code)));
  return [data.code, players];
}
const done = (players) => players.forEach((p) => p.stop?.abort());

async function chess() {
  const [code, [a, b]] = await table('chess', ['Ann', 'Ann']);
  const watcher = new Player('Watcher');
  await watcher.listen(code);
  const joined = await a.until((r) => r.seats.length === 2 && r.seats.every((s) => s.online), 'both online');
  assert.deepEqual(joined.seats.map((s) => s.name), ['Ann', 'Ann 2'], 'duplicate names are told apart');
  assert.equal((await b.act(code, { type: 'start' })).status, 400, 'only the host starts');
  assert.equal((await a.act(code, { type: 'side', side: 'white' })).status, 400, 'two people take turns');
  assert.equal((await watcher.act(code, { type: 'join', name: 'W' })).status, 400, 'full room');
  await a.act(code, { type: 'start' });
  await Promise.all([a, b].map((p) => p.until((r) => r.status === 'playing', 'the start')));
  const white = a.room.state.white === a.room.you ? a : b, black = white === a ? b : a;
  assert.equal((await black.move(code, { type: 'move', from: 'e7', to: 'e5' })).status, 400);
  assert.equal((await black.act(code, { type: 'undo' })).data.error, 'You can only undo moves against bots.');
  assert.equal((await watcher.move(code, { type: 'move', from: 'e2', to: 'e4' })).status, 400);
  // The same move sent twice at once must only count once.
  const twice = await Promise.all([1, 2].map(() => white.move(code, { type: 'move', from: 'f2', to: 'f3' })));
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 400]);
  const lag = [];
  for (const [p, from, to] of [[black, 'e7', 'e5'], [white, 'g2', 'g4'], [black, 'd8', 'h4']]) {
    const other = p === white ? black : white, start = performance.now(), n = other.room.state.moves.length;
    assert.equal((await p.move(code, { type: 'move', from, to })).status, 200);
    await other.until((r) => r.state.moves.length > n || r.version > p.room.version, 'the move');
    lag.push(Math.round(performance.now() - start));
  }
  const end = await watcher.until((r) => r.status === 'finished', 'checkmate');
  assert.equal(end.result.winners[0], black.room.you);
  await a.act(code, { type: 'start' });
  const again = await b.until((r) => r.round === 2, 'the rematch');
  assert.equal(again.state.white, black.room.you, 'colors swap');
  await b.act(code, { type: 'leave' });
  const forfeit = await a.until((r) => r.status === 'finished' && r.round === 2, 'the forfeit');
  assert.equal(forfeit.result.winners[0], a.room.you);
  done([a, b, watcher]);
  return `chess, moves seen by the opponent in ${lag.join(', ')} ms`;
}

async function cards(count) {
  const [code, players] = await table('last-card', Array.from({ length: count }, (_, i) => `P${i + 1}`));
  await players[0].act(code, { type: 'start' });
  await Promise.all(players.map((p) => p.until((r) => r.status === 'playing', 'the start')));
  const owned = players.map((p) => p.room.state.hand.map((c) => c.id));
  assert.equal(new Set(owned.flat()).size, 7 * count, 'nobody shares a card');
  assert.ok(!('hands' in players[0].room.state) && !('deck' in players[0].room.state), 'hidden cards stay on the server');
  let moves = 0;
  const seen = new Map(players.map((p) => [p.room.you, p]));
  let room = players[0].room;
  const budget = Date.now() + 40_000;
  while (room.status === 'playing' && Date.now() < budget) {
    const p = seen.get(room.turn);
    const mine = await p.until((r) => r.version >= room.version, 'its turn');
    const s = mine.state;
    const res = await p.move(code, s.playable.length
      ? { type: 'play', cardId: s.playable[0], color: 'red', call: true }
      : { type: s.drawn === null ? 'draw' : 'pass' });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    room = res.data;
    moves++;
  }
  assert.equal(room.status, 'finished', 'the round ends');
  await Promise.all(players.map((p) => p.until((r) => r.status === 'finished', 'the result')));
  done(players);
  return `last card with ${count} players, ${moves} moves`;
}

async function cardBots() {
  const [code, [p]] = await table('last-card', ['Solo']);
  for (let i = 0; i < 7; i++) assert.equal((await p.act(code, { type: 'add-bot' })).status, 200);
  assert.equal((await p.act(code, { type: 'add-bot' })).status, 400, 'full room');
  const full = await p.until((r) => r.seats.length === 8, 'seven bots');
  assert.equal(new Set(full.seats.map((s) => s.name)).size, 8, 'every bot has its own name');
  for (const bot of full.seats.filter((s) => s.bot).slice(2)) await p.act(code, { type: 'remove', seat: bot.id });
  // A second tab must not make the bots move twice.
  const tab = new Player('Tab');
  await tab.listen(code);
  await p.act(code, { type: 'start' });
  await p.until((r) => r.status === 'playing', 'the start');
  const end = Date.now() + 50_000, moved = new Set();
  let turns = 0;
  while (p.room.status === 'playing' && !(turns >= 4 && moved.size === 2) && Date.now() < end) {
    await wait(40);
    const { state: s, turn, you, status } = p.room;
    for (const e of s.log) if (e.player !== you) moved.add(e.player);
    if (status !== 'playing' || turn !== you) continue;
    const res = await p.move(code, s.playable.length ? { type: 'play', cardId: s.playable[0], color: 'red', call: true } : { type: s.drawn === null ? 'draw' : 'pass' });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    if (res.data.turn !== you) turns++;
    await p.until((r) => r.version >= res.data.version, 'its own move');
  }
  assert.equal(moved.size, 2, 'both bots played');
  assert.ok(turns >= 4 || p.room.status === 'finished', `${turns} turns`);
  done([p, tab]);
  return `last card alone with 2 bots, ${turns} turns`;
}

async function island(count) {
  const [code, players] = await table('hexstead', Array.from({ length: count }, (_, i) => `H${i + 1}`));
  assert.equal((await players[0].act(code, { type: 'color', color: 'black' })).status, 200);
  assert.equal((await players[1].act(code, { type: 'color', color: 'black' })).status, 400, 'a person keeps their color');
  assert.equal((await players[1].act(code, { type: 'color', color: 'plaid' })).status, 400);
  await players[0].act(code, { type: 'start' });
  await Promise.all(players.map((p) => p.until((r) => r.status === 'playing', 'the start')));
  assert.equal((await players[0].act(code, { type: 'color', color: 'gold' })).status, 400, 'no changes mid-round');
  assert.equal(players[1].room.seats[0].color, 'black');
  const seen = new Map(players.map((p) => [p.room.you, p])), kinds = ['wood', 'brick', 'wool', 'wheat', 'rock'];
  let room = players[0].room, moves = 0, traded = false;
  const send = async (p, m) => {
    const res = await p.move(code, m);
    assert.equal(res.status, 200, JSON.stringify([m, res.data]));
    room = res.data;
    moves++;
  };
  const budget = Date.now() + 25_000;
  // A whole game takes hundreds of moves, so play a good stretch, then let everyone but one leave.
  while (room.status === 'playing' && moves < 250 && Date.now() < budget) {
    const p = seen.get(Object.keys(room.state.discards)[0] ?? room.turn);
    const s = (await p.until((r) => r.version >= room.version, 'its turn')).state, pick = (list) => list[moves % list.length];
    if (s.discards[p.room.you]) {
      const cards = Object.fromEntries(kinds.map((k) => [k, 0]));
      for (let n = s.discards[p.room.you]; n; n--) cards[kinds.find((k) => s.hand[k] > cards[k])]++;
      await send(p, { type: 'discard', cards });
    } else if (s.phase === 'first-town') await send(p, { type: 'town', at: pick(s.spots.town) });
    else if (s.phase === 'first-road') await send(p, { type: 'road', at: pick(s.spots.road) });
    else if (s.phase === 'bandit') await send(p, { type: 'bandit', tile: (s.bandit + 1) % 19 });
    else if (s.phase === 'steal') await send(p, { type: 'steal', from: s.victims[0] });
    else if (s.phase === 'roll') await send(p, { type: 'roll' });
    else {
      const q = players.find((x) => x !== p);
      await q.until((r) => r.version >= room.version, 'the same table');
      const mine = kinds.find((k) => s.hand[k]), theirs = kinds.find((k) => k !== mine && q.room.state.hand[k]);
      if (!traded && mine && theirs) {
        await send(p, { type: 'offer', give: { [mine]: 1 }, want: { [theirs]: 1 } });
        await send(q, { type: 'reply', id: room.state.offer.id, yes: true });
        await send(p, { type: 'trade', id: room.state.offer.id, with: q.room.you });
        traded = true;
      } else if (s.spots.city.length) await send(p, { type: 'city', at: pick(s.spots.city) });
      else if (s.spots.town.length) await send(p, { type: 'town', at: pick(s.spots.town) });
      else if (s.canDev) await send(p, { type: 'dev' });
      else if (s.spots.road.length) await send(p, { type: 'road', at: pick(s.spots.road) });
      else await send(p, { type: 'end' });
    }
    for (const k of ['hands', 'devDeck']) assert.ok(!(k in room.state), 'hidden cards stay on the server');
  }
  assert.ok(traded, 'players traded');
  if (room.status === 'playing') for (const p of players.slice(1)) await p.act(code, { type: 'leave' });
  await Promise.all(players.map((p) => p.until((r) => r.status === 'finished', 'the result')));
  done(players);
  return `hexstead with ${count} players, ${moves} moves`;
}

async function solo() {
  const [code, [p]] = await table('hexstead', ['Solo']);
  assert.equal((await p.act(code, { type: 'start' })).status, 400, 'one player is not enough');
  for (let i = 0; i < 3; i++) assert.equal((await p.act(code, { type: 'add-bot' })).status, 200);
  assert.equal((await p.act(code, { type: 'add-bot' })).status, 400, 'full room');
  await p.until((r) => r.seats.length === 4, 'three bots');
  const bots = p.room.seats.filter((s) => s.bot), before = p.room.seats[0].color;
  const picked = (await p.act(code, { type: 'color', color: bots[0].color })).data.seats;
  assert.deepEqual([picked[0].color, picked[1].color], [bots[0].color, before], 'a bot swaps colors');
  assert.equal(new Set(picked.map((s) => s.color)).size, 4);
  // A second tab must not make the bots move twice.
  const tab = new Player('Tab');
  await tab.listen(code);
  await p.act(code, { type: 'start' });
  const started = Date.now(), end = started + 40_000, seen = new Set();
  while (Date.now() < end && !(seen.size === 3 && p.room.state?.turnNo > 5)) {
    await wait(60);
    const { state: s, turn, you, status } = p.room;
    if (status !== 'playing') continue;
    if (turn !== you && s.phase === 'main') seen.add(turn);
    const kinds = ['wood', 'brick', 'wool', 'wheat', 'rock'];
    let m = null;
    if (s.discards[you]) {
      const cards = Object.fromEntries(kinds.map((k) => [k, 0]));
      for (let n = s.discards[you]; n; n--) cards[kinds.find((k) => s.hand[k] > cards[k])]++;
      m = { type: 'discard', cards };
    } else if (turn !== you) m = s.offer && !s.offer.replies[you] ? { type: 'reply', id: s.offer.id, yes: false } : null;
    else m = { 'first-town': { type: 'town', at: s.spots.town[0] }, 'first-road': { type: 'road', at: s.spots.road[0] }, roll: { type: 'roll' },
      bandit: { type: 'bandit', tile: (s.bandit + 1) % 19 }, steal: { type: 'steal', from: s.victims[0] }, main: { type: 'end' } }[s.phase];
    if (!m) continue;
    const res = await p.move(code, m);
    if (res.status === 200) await p.until((r) => r.version >= res.data.version, 'its own move');
  }
  assert.equal(seen.size, 3, 'every bot took a turn');
  const took = Math.round((Date.now() - started) / 1000);
  assert.ok(bots.every((b) => p.room.seats.find((s) => s.id === b.id).online));
  assert.equal((await p.act(code, { type: 'leave' })).status, 200);
  await tab.until((r) => r.status === 'lobby', 'the bots stopping');
  assert.equal((await p.act(code, { type: 'join', name: 'Solo' })).data.host, (await tab.until((r) => r.seats.length === 4, 'the return')).seats.find((s) => !s.bot).id);
  done([p, tab]);
  return `hexstead alone with 3 bots, two rounds in ${took} s`;
}

async function trickTaking() {
  const [code, [a, b]] = await table('river', ['Ann', 'Ben']);
  assert.equal((await b.act(code, { type: 'top', top: 3 })).status, 400, 'only the host picks');
  assert.equal((await a.act(code, { type: 'top', top: 28 })).status, 400, 'too many cards');
  assert.equal((await a.act(code, { type: 'top', top: 27 })).data.top, 27);
  await a.act(code, { type: 'add-bot' });
  assert.equal((await a.act(code, { type: 'add-bot' })).data.top, 13, 'four players run out of cards sooner');
  await a.act(code, { type: 'top', top: 3 });
  await a.act(code, { type: 'start' });
  await Promise.all([a, b].map((p) => p.until((r) => r.status === 'playing', 'the start')));
  assert.ok(!('hands' in a.room.state), 'hidden cards stay on the server');
  assert.equal((await a.act(code, { type: 'top', top: 2 })).status, 400, 'no changes mid-game');
  const end = Date.now() + 150_000;
  while (a.room.status === 'playing' && Date.now() < end) {
    await wait(40);
    const p = [a, b].find((x) => x.room.turn === x.room.you && x.room.status === 'playing');
    if (!p) continue;
    const { state: s } = p.room;
    // Ann wants a trick and Ben doesn't, so rounds aren't dealt again for having no bids.
    const want = p === a ? 1 : 0;
    const res = await p.move(code, s.phase === 'bid' ? { type: 'bid', bid: want === s.barred ? 1 - want : want } : { type: 'play', cardId: s.playable[0] });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    await p.until((r) => r.version >= res.data.version, 'its own move');
  }
  assert.equal(a.room.status, 'finished', 'the game ends');
  assert.deepEqual(a.room.state.history.map((h) => h.cards), [1, 2, 3, 2, 1]);
  assert.ok(a.room.result.winners.length >= 1);
  done([a, b]);
  return 'up and down the river, 2 people and 2 bots, up to 3 cards and back';
}

async function partners() {
  const [code, [a, b]] = await table('spades', ['Ann', 'Ben']);
  assert.equal((await a.act(code, { type: 'start' })).status, 400, 'four players or nothing');
  await a.act(code, { type: 'add-bot' });
  const { data: full } = await a.act(code, { type: 'add-bot' });
  assert.equal(full.partner, b.room.you, 'people are partners unless the host says otherwise');
  const [bot] = full.seats.filter((s) => s.bot);
  assert.equal((await b.act(code, { type: 'partner', seat: bot.id })).status, 400, 'only the host picks teams');
  assert.equal((await a.act(code, { type: 'partner', seat: 'nobody' })).status, 400);
  assert.equal((await a.act(code, { type: 'partner', seat: bot.id })).data.partner, bot.id);
  assert.equal((await a.act(code, { type: 'goal', goal: 250 })).status, 400, 'an unknown score');
  assert.equal((await a.act(code, { type: 'goal', goal: 200 })).data.goal, 200);
  await a.act(code, { type: 'start' });
  await Promise.all([a, b].map((p) => p.until((r) => r.status === 'playing', 'the start')));
  const { order, goal } = a.room.state;
  assert.equal((order.indexOf(a.room.you) + 2) % 4, order.indexOf(bot.id), 'partners sit across');
  assert.equal(goal, 200);
  assert.equal(a.room.partner, bot.id, 'teams carry over to the next game');
  assert.ok(!('hands' in a.room.state), 'hidden cards stay on the server');
  const play = async (people, enough) => {
    const end = Date.now() + 70_000;
    while (!enough(a.room) && Date.now() < end) {
      await wait(40);
      const p = people.find((x) => x.room.turn === x.room.you && x.room.status === 'playing');
      if (!p) continue;
      const { state: s } = p.room;
      const res = await p.move(code, s.phase === 'bid' ? { type: 'bid', bid: 3 } : { type: 'play', cardId: s.playable[0] });
      assert.equal(res.status, 200, JSON.stringify(res.data));
      await p.until((r) => r.version >= res.data.version, 'its own move');
    }
    assert.ok(enough(a.room), 'the game keeps moving');
  };
  await play([a, b], (r) => r.state.last?.n >= 4);
  // Ben leaves partway through, and a bot plays the rest of his cards.
  await b.act(code, { type: 'leave' });
  const after = await a.until((r) => r.state.sub, 'a bot taking over');
  assert.equal(after.seats.filter((s) => !s.left).length, 4);
  assert.equal(after.state.order.indexOf(after.state.sub.to), order.indexOf(after.state.sub.from));
  await play([a], (r) => r.state.history.length === 1);
  assert.equal(a.room.state.history[0].won.reduce((x, y) => x + y), 13);
  await a.act(code, { type: 'leave' });
  const { data: back } = await a.act(code, { type: 'join', name: 'Ann' });
  assert.deepEqual([back.status, back.seats.length], ['lobby', 4], 'there is room to come back');
  done([a, b]);
  return 'spades, 2 people and 2 bots, a bot takes over when one leaves';
}

async function climbing() {
  const [code, [a, b]] = await table('ledge', ['Ann', 'Ben']);
  await a.act(code, { type: 'add-bot' });
  await a.act(code, { type: 'start' });
  await Promise.all([a, b].map((p) => p.until((r) => r.status === 'playing', 'the start')));
  const [idle, bot] = [[a, b].find((p) => p.room.turn !== p.room.you), a.room.seats.find((s) => s.bot).id];
  assert.equal((await idle.move(code, { type: 'roll' })).status, 400, 'only on your turn');
  const end = Date.now() + 60_000;
  let turns = 0, bots = 0;
  while (!(turns >= 6 && bots >= 2) && Date.now() < end) {
    await wait(40);
    const { state: s, turn } = a.room, p = [a, b].find((x) => x.room.you === turn && x.room.version >= a.room.version);
    if (turn === bot && a.at !== s.last?.n) { a.at = s.last?.n; bots++; }
    if (!p || p.room.turn !== p.room.you) continue;
    // One move a turn, then save it.
    const res = await p.move(code, p.room.state.phase === 'pick' ? { type: 'pick', cols: p.room.state.pairings.find((x) => x.moves.length).moves[0] }
      : { type: Object.keys(p.room.state.climbers).length ? 'stop' : 'roll' });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    if (res.data.turn !== p.room.you) turns++;
    await Promise.all([a, b].map((x) => x.until((r) => r.version >= res.data.version, 'the move')));
  }
  assert.ok(turns >= 6 && bots >= 2, `${turns} turns by people, ${bots} by the bot`);
  assert.ok(Object.values(a.room.state.camps).some((c) => Object.keys(c).length), 'climbs are saved');
  await b.act(code, { type: 'leave' });
  await a.until((r) => r.status === 'playing' && r.state.order.length === 2, 'the game going on without Ben');
  done([a, b]);
  return `one more ledge, 2 people and a bot, ${turns + bots} turns`;
}

async function scorecards() {
  const [code, [a, b]] = await table('quintet', ['Ann', 'Ben']);
  await a.act(code, { type: 'add-bot' });
  await a.act(code, { type: 'start' });
  await Promise.all([a, b].map((p) => p.until((r) => r.status === 'playing', 'the start')));
  const idle = [a, b].find((p) => p.room.turn !== p.room.you), bot = a.room.seats.find((s) => s.bot).id;
  assert.equal((await idle.move(code, { type: 'roll' })).status, 400, 'only on your turn');
  const boxes = ['chance', 'ones', 'twos', 'threes', 'fours', 'fives', 'sixes', 'three', 'four', 'house', 'small', 'large', 'quintet'];
  const end = Date.now() + 150_000;
  while (a.room.status === 'playing' && Date.now() < end) {
    await wait(40);
    const p = [a, b].find((x) => x.room.turn === x.room.you && x.room.status === 'playing');
    if (!p) continue;
    const { state: s, you } = p.room;
    let res;
    // A second roll keeps the first two dice. An extra quintet may refuse the first empty box.
    if (s.rolls < 2) res = await p.move(code, { type: 'roll', keep: s.dice ? [0, 1] : [] });
    else for (const box of boxes.filter((x) => s.sheets[you].boxes[x] === undefined)) if ((res = await p.move(code, { type: 'score', box })).status === 200) break;
    assert.equal(res.status, 200, JSON.stringify(res.data));
    if (s.rolls === 1) assert.deepEqual(res.data.state.dice.slice(0, 2), s.dice.slice(0, 2), 'kept dice stay put');
    await Promise.all([a, b].map((x) => x.until((r) => r.version >= res.data.version, 'the move')));
  }
  assert.equal(a.room.status, 'finished', 'the game ends');
  assert.ok([a.room.you, b.room.you, bot].every((id) => Object.keys(a.room.state.sheets[id].boxes).length === 13), 'every card is full');
  assert.ok(a.room.result.winners.length >= 1);
  done([a, b]);
  return 'quintet, 2 people and a bot, a full game';
}

async function tiles() {
  const [code, [a, b]] = await table('regroup', ['Ann', 'Ben']);
  await a.act(code, { type: 'add-bot' });
  assert.equal((await b.act(code, { type: 'turn-time', seconds: 0 })).status, 400, 'only the host sets the time');
  assert.equal((await a.act(code, { type: 'turn-time', seconds: 7 })).status, 400);
  await a.act(code, { type: 'start' });
  await Promise.all([a, b].map((p) => p.until((r) => r.status === 'playing', 'the start')));
  const bot = a.room.seats.find((s) => s.bot).id, watcher = new Player('Watcher');
  await watcher.listen(code);
  await watcher.until((r) => r.state, 'the table');
  assert.equal(watcher.room.state.rack.length, 0);
  assert.equal(a.room.state.racks, null, 'racks stay on the server');
  assert.ok(!a.room.state.rack.some((id) => b.room.state.rack.includes(id)));
  assert.ok(a.room.timeLeft > 0 && a.room.timeLeft <= 60_000);
  const end = Date.now() + 60_000;
  let turns = 0, botTurns = 0, seen = 0;
  while (turns < 8 && Date.now() < end) {
    await wait(40);
    const s = a.room.state;
    for (const e of s.log) if (e.n > seen) { seen = e.n; if (e.player === bot && e.type !== 'first') botTurns++; }
    const p = [a, b].find((x) => x.room.turn === x.room.you);
    if (!p || p.room.version < a.room.version) continue;
    if (!turns) assert.equal((await p.move(code, { type: 'play', table: [p.room.state.rack.slice(0, 2)] })).status, 400, 'not a set');
    const res = await p.move(code, { type: 'draw' });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    turns++;
    await Promise.all([a, b].map((x) => x.until((r) => r.version >= res.data.version, 'the draw')));
  }
  assert.ok(turns >= 8 && botTurns >= 3, `${turns} turns, ${botTurns} by the bot`);
  done([a, b, watcher]);
  return `regroup, 2 people and a bot, ${turns + botTurns} turns`;
}

async function timelines() {
  const [code, [a, b]] = await table('wayback', ['Ann', 'Ben']);
  await a.act(code, { type: 'add-bot' });
  await a.act(code, { type: 'start' });
  await Promise.all([a, b].map((p) => p.until((r) => r.status === 'playing', 'the start')));
  const idle = [a, b].find((p) => p.room.turn !== p.room.you);
  assert.equal((await idle.move(code, { type: 'draw' })).status, 400, 'only on your turn');
  const end = Date.now() + 40_000;
  while (a.room.status === 'playing' && a.room.state.drawn < 5 && Date.now() < end) {
    await wait(40);
    const p = [a, b].find((x) => x.room.turn === x.room.you && x.room.status === 'playing');
    if (!p) continue;
    const { state: s, you } = p.room;
    if (s.event) assert.deepEqual(Object.keys(s.event), ['text'], 'the date stays secret');
    const res = await p.move(code, s.event ? { type: 'place', at: s.lines[you].length } : { type: 'draw' });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    assert.equal(res.data.state.box, undefined);
    await Promise.all([a, b].map((x) => x.until((r) => r.version >= res.data.version, 'the move')));
  }
  assert.ok(a.room.state.drawn >= 5, 'people and the bot take turns');
  done([a, b]);
  return 'way back when, 2 people and a bot, dates kept secret';
}

/** Plays the first allowed move until `enough`. */
async function shuffle(p, code, enough) {
  while (!enough(p.room)) {
    await wait(40);
    const { state: s, turn, you, status } = p.room;
    if (status !== 'playing') return;
    if (turn !== you) continue;
    const res = await p.move(code, { type: 'move', from: s.legal[0].from, to: s.legal[0].to, promotion: 'q' });
    if (res.status === 200) await p.until((r) => r.version >= res.data.version, 'its own move');
  }
}

async function chessBots() {
  const [code, [p]] = await table('chess', ['Solo']);
  assert.equal((await p.act(code, { type: 'add-bot', level: 150 })).status, 400, 'an unknown rating');
  assert.equal((await p.act(code, { type: 'time', time: '9+9' })).status, 400, 'an unknown time');
  await p.act(code, { type: 'add-bot', level: 100 });
  const [, bot] = (await p.until((r) => r.seats.length === 2, 'the bot')).seats;
  assert.equal(bot.level, 100);
  await p.act(code, { type: 'bot-level', seat: bot.id, level: 2000 });
  await p.act(code, { type: 'time', time: '3+2' });
  assert.equal((await p.act(code, { type: 'side', side: 'green' })).status, 400, 'an unknown color');
  await p.act(code, { type: 'side', side: 'black' });
  await p.until((r) => r.side === 'black' && r.time === '3+2' && r.seats[1].level === 2000, 'the settings');
  // A second tab must not make the bot move twice.
  const tab = new Player('Tab');
  await tab.listen(code);
  await p.act(code, { type: 'start' });
  await p.until((r) => r.status === 'playing', 'the start');
  assert.equal(p.room.state.black, p.room.you, 'the color we picked');
  assert.equal((await p.act(code, { type: 'time', time: 'none' })).status, 400, 'no changes during a game');
  await shuffle(p, code, (r) => r.state.moves.length >= 9);
  const { clock, moves, fen } = p.room.state;
  assert.ok(fen && moves.length >= 9 && clock.running && clock.white > 170_000 && clock.black > 170_000, JSON.stringify(clock));
  // It is our turn, so undo takes back the bot's move and ours, and the bot stays put.
  await p.until((r) => r.turn === r.you, 'our turn');
  const before = p.room.state.moves;
  assert.equal((await p.act(code, { type: 'undo' })).status, 200);
  await wait(1500);
  assert.deepEqual(p.room.state.moves, before.slice(0, -2), 'undo');
  const { version } = p.room;
  await p.move(code, { type: 'offer_draw' });
  await p.until((r) => r.version > version + 1 && !r.state.drawOffer, 'an answer to the draw offer');
  await p.move(code, { type: 'resign' });
  await tab.until((r) => r.status === 'finished', 'the end');
  await p.act(code, { type: 'side', side: 'white' });
  await p.act(code, { type: 'start' });
  await p.until((r) => r.status === 'playing', 'the rematch');
  assert.equal(p.room.state.white, p.room.you, 'the other color next time');
  await p.move(code, { type: 'resign' });
  done([p, tab]);
  return `chess against a bot, ${moves.length} half-moves on the clock`;
}

async function flagged() {
  const [code, [a, b]] = await table('chess', ['Slow', 'Quick']);
  await a.act(code, { type: 'time', time: '1+0' });
  await a.act(code, { type: 'start' });
  await Promise.all([a, b].map((p) => p.until((r) => r.status === 'playing', 'the start')));
  const [white, black] = a.room.state.white === a.room.you ? [a, b] : [b, a];
  await white.move(code, { type: 'move', from: 'e2', to: 'e4' });
  await black.move(code, { type: 'move', from: 'e7', to: 'e5' });
  const start = Date.now();
  await wait(58_000);
  assert.equal(black.room.status, 'playing', 'the clock is not early');
  await black.until((r) => r.status === 'finished', 'time running out');
  const took = Date.now() - start;
  assert.ok(took > 59_500 && took < 61_500, `ended after ${took} ms`);
  assert.deepEqual(black.room.result, { winners: [black.room.you], reason: 'wins on time' });
  done([a, b]);
  return 'chess ends by itself when a minute runs out';
}

async function accounts() {
  const [code, [a, b]] = await table('chess', ['Guest', 'Friend']);
  await a.act(code, { type: 'start' });
  // Signing up mid-game must still credit the result to the new account.
  const email = `test-${Date.now()}@example.test`;
  const signUp = await b.post('/api/auth/sign-up/email', { email, password: `pw-${Math.random()}-x`, name: 'Friend' });
  assert.equal(signUp.status, 200, JSON.stringify(signUp.data));
  await b.move(code, { type: 'offer_draw' });
  await a.move(code, { type: 'resign' });
  await b.until((r) => r.status === 'finished', 'the result');
  const record = async (row) => {
    const page = await (await fetch(`${base}/account`, { headers: { Cookie: b.cookie() } })).text();
    return page.replaceAll('<!-- -->', '').match(new RegExp(`(?:aria-label="${row}"[^>]*>vs bots|<th scope="row">${row})</th><td>(\\d+)</td><td>(\\d+)</td><td>(\\d+)</td>`))?.slice(1).join('-');
  };
  assert.equal(await record('Chess'), '1-0-0');
  assert.equal(await record('Chess vs bots'), '0-0-0');
  // A game with a bot goes in its own row and leaves the record against people alone.
  const { data } = await b.post('/api/rooms', { game: 'chess', name: 'Friend' });
  await b.act(data.code, { type: 'add-bot', level: 100 });
  await b.act(data.code, { type: 'start' });
  assert.equal((await b.move(data.code, { type: 'resign' })).data.status, 'finished');
  assert.equal(await record('Chess'), '1-0-0');
  assert.equal(await record('Chess vs bots'), '0-1-0');
  done([a, b]);
  return 'account created mid-game keeps its win, and bot games count separately';
}

async function scavengers() {
  const [code, [a, b]] = await table('dibs', ['Ann', 'Ben']);
  assert.equal((await a.act(code, { type: 'start' })).status, 400, 'two is not enough');
  await a.act(code, { type: 'add-bot' });
  await a.act(code, { type: 'start' });
  await Promise.all([a, b].map((p) => p.until((r) => r.status === 'playing', 'the start')));
  const end = Date.now() + 45_000;
  while (a.room.status === 'playing' && a.room.state.turnNo < 6 && Date.now() < end) {
    await wait(40);
    for (const p of [a, b]) {
      const { state: s, you, turn, status } = p.room, f = s.fight;
      if (status !== 'playing') break;
      assert.equal(s.hand.length, s.people[you].count);
      assert.ok(Object.values(s.people).every((x) => x.hand === undefined), 'hands stay secret');
      let move = null;
      if (s.phase === 'setup') { if (!s.ready.includes(you)) move = { type: 'ready' }; } else if (f?.offer?.to === you) move = { type: 'answer', yes: false };
      else if (f?.closing && s.order[s.turn] !== you && !f.passed.includes(you)) move = { type: 'pass' };
      else if (turn === you && !f?.closing) move = { open: { type: 'open' }, choose: { type: 'rummage' }, run: { type: 'run' }, fight: { type: f && f.hero > f.foe ? 'go' : 'run' }, end: { type: 'done', spare: s.hand.slice(s.people[you].quirk === null ? 5 : 7) } }[s.phase];
      if (!move) continue;
      const res = await p.move(code, move);
      // The other player or the bot may have moved first, which is fine.
      if (res.status === 200) await Promise.all([a, b].map((x) => x.until((r) => r.version >= res.data.version, 'the move')));
    }
  }
  assert.ok(a.room.state.turnNo >= 6 || a.room.status === 'finished', 'people and the bot take turns');
  done([a, b]);
  return 'dibs, 2 people and a bot, hands kept secret';
}

// Accounts are only tested locally, so a live site never collects fake users.
const local = new URL(base).hostname === 'localhost';
const lines = await Promise.all([chess(), cards(2), cards(4), cards(8), cardBots(), island(2), island(4), solo(), trickTaking(), partners(), climbing(), scorecards(), timelines(), tiles(), scavengers(), chessBots(), flagged(), ...(local ? [accounts()] : [])]);
lines.forEach((l) => console.log('ok  ' + l));
const missing = await fetch(`${base}/api/rooms/ZZZZZ/stream`);
assert.equal(missing.status, 404);
console.log('ok  unknown rooms are refused');
process.exit(0);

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
  assert.equal((await watcher.act(code, { type: 'join', name: 'W' })).status, 400, 'full room');
  await a.act(code, { type: 'start' });
  await b.until((r) => r.status === 'playing', 'the start');
  const white = a.room.state.white === a.room.you ? a : b, black = white === a ? b : a;
  assert.equal((await black.move(code, { type: 'move', from: 'e7', to: 'e5' })).status, 400);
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
  const page = await (await fetch(`${base}/account`, { headers: { Cookie: b.cookie() } })).text();
  assert.match(page.replaceAll('<!-- -->', ''), /Chess<\/th><td>1<\/td><td>0<\/td><td>0<\/td>/);
  done([a, b]);
  return 'account created mid-game keeps its win';
}

// Accounts are only tested locally, so a live site never collects fake users.
const local = new URL(base).hostname === 'localhost';
const lines = await Promise.all([chess(), cards(2), cards(4), cards(8), ...(local ? [accounts()] : [])]);
lines.forEach((l) => console.log('ok  ' + l));
const missing = await fetch(`${base}/api/rooms/ZZZZZ/stream`);
assert.equal(missing.status, 404);
console.log('ok  unknown rooms are refused');
process.exit(0);

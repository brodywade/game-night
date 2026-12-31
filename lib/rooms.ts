import { randomBytes, randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from './db.ts';
import type { Viewer } from './identity.ts';
import { catalog, COLORS, DEFAULT_GOAL, DEFAULT_LEVEL, DEFAULT_TOP, DEFAULT_TURN_TIME, GOALS, isGameId, isSide, isTimeId, LEVELS, topLimit, TURN_TIMES, type GameId, type PieceColor, type Side, type TimeId } from './games/catalog.ts';
import { games } from './games/index.ts';
import { GameError, type Options, type Result } from './games/types.ts';

type Seat = { id: string; name: string; guest: string; userId: string | null; left?: boolean; bot?: boolean; level?: number; color?: PieceColor };
type Room = {
  code: string; game: GameId; status: 'lobby' | 'playing' | 'finished'; seats: Seat[]; host: string;
  state: any; round: number; version: number; options: Options;
};

export type RoomView = {
  code: string; game: GameId; status: Room['status']; version: number; round: number; you: string | null; host: string;
  seats: { id: string; name: string; online: boolean; left: boolean; removable: boolean; bot: boolean; level: number | null; color: PieceColor | null }[];
  turn: string | null; result: Result | null; state: any;
  /** Milliseconds until a bot should move, or null when none is waiting to. */
  botIn: number | null;
  /** Milliseconds until the player to move runs out of time, in games with clocks. */
  timeLeft: number | null;
  /** The time control for the next round, in games with clocks. */
  time: TimeId | null;
  /** The color the only person here plays next, in chess against a bot. */
  side: Side | null;
  /** The most cards a round goes up to next game, in games that let the host pick. */
  top: number | null;
  /** The score the next game is played to, in games that let the host pick. */
  goal: number | null;
  /** Who plays with the host next game, in games with teams. The other two are partners. */
  partner: string | null;
  /** Seconds each turn may take next game, or 0 for no limit, in games that let the host pick. */
  turnTime: number | null;
};

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0 or 1
const ONLINE_SECONDS = 25;
const AWAY_SECONDS = 60;
const rng = (max: number) => randomInt(max);

export const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim() : '';
  if (!name) throw new GameError('Enter a nickname first.');
  return [...name].slice(0, 16).join('');
}

const seatOf = (room: Room, v: Viewer) =>
  room.seats.find((s) => v.guest && s.guest === v.guest) ?? room.seats.find((s) => v.userId && s.userId === v.userId);
const BOT_NAMES = ['Juniper', 'Otto', 'Marlow', 'Pip', 'Wren', 'Basil', 'Clover'];
const activeSeats = (room: Room) => room.seats.filter((s) => !s.left);

/** Gives everyone at the table a color of their own, keeping the ones already chosen. */
function dealColors(room: Pick<Room, 'game' | 'seats'>) {
  if (!('colors' in catalog[room.game])) return;
  const used = new Set<PieceColor>(), seats = room.seats.filter((s) => !s.left);
  for (const seat of seats) {
    if (seat.color && used.has(seat.color)) delete seat.color;
    if (seat.color) used.add(seat.color);
  }
  for (const seat of seats) if (!seat.color) used.add(seat.color = COLORS.find((c) => !used.has(c))!);
}

function newSeat(name: string, viewer: Viewer & { guest: string }): Seat {
  return { id: randomBytes(5).toString('hex'), name, guest: viewer.guest, userId: viewer.userId };
}

export async function createRoom(game: unknown, name: unknown, viewer: Viewer & { guest: string }): Promise<string> {
  if (!isGameId(game)) throw new GameError('Unknown game.');
  const seat = newSeat(cleanName(name), viewer);
  dealColors({ game, seats: [seat] });
  await pool.query(`delete from rooms where updated_at < now() - interval '7 days'`);
  for (;;) {
    const code = Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    const { rowCount } = await pool.query(
      `insert into rooms (code, game, seats, host) values ($1, $2, $3, $4) on conflict do nothing`,
      [code, game, JSON.stringify([seat]), seat.id],
    );
    if (rowCount) {
      await touch(code, seat.id);
      return code;
    }
  }
}

export async function getRoomInfo(code: string): Promise<{ game: GameId } | null> {
  const { rows } = await pool.query('select game from rooms where code = $1', [code]);
  return rows[0] ?? null;
}

/** The host's partner: whoever they picked, or else another person before a bot. */
function partnerOf(room: Room): string | null {
  if (!('teams' in catalog[room.game])) return null;
  const others = activeSeats(room).filter((s) => s.id !== room.host);
  return (others.find((s) => s.id === room.options.partner) ?? others.find((s) => !s.bot) ?? others[0])?.id ?? null;
}

function newBot(room: Room, level?: number): Seat {
  const taken = new Set(activeSeats(room).map((s) => s.name.toLowerCase()));
  const free = BOT_NAMES.filter((n) => !taken.has(n.toLowerCase()));
  const id = randomBytes(5).toString('hex');
  // Real guest ids are plain hashes, so nobody can ever match this one.
  return { id, name: free[rng(free.length)], guest: `bot:${id}`, userId: null, bot: true, level };
}

type Away = Map<string, number>;
async function loadPresence(db: Pick<PoolClient, 'query'>, code: string): Promise<Away> {
  const { rows } = await db.query(
    'select seat, extract(epoch from now() - seen_at)::float8 as away from presence where code = $1', [code]);
  return new Map(rows.map((r) => [r.seat, r.away]));
}
const awayFor = (away: Away, seat: string) => away.get(seat) ?? Infinity;

function canRemove(room: Room, me: Seat | undefined, target: Seat, away: Away): boolean {
  if (!me || me.left || target.left || me.id === target.id) return false;
  if (!target.bot && awayFor(away, target.id) > AWAY_SECONDS) return true;
  return room.host === me.id && room.status !== 'playing';
}

const people = (room: Room) => activeSeats(room).filter((s) => !s.bot);

/** The bot that should move next and how long it thinks first. */
function nextBot(room: Room): { id: string; wait: number } | null {
  const game = games[room.game];
  if (room.status !== 'playing' || !game.bot) return null;
  const turn = game.turn(room.state);
  let next: { id: string; wait: number } | null = null;
  for (const { id } of activeSeats(room).filter((s) => s.bot)) {
    const wait = game.bot.wait(game.view(room.state, id), id, turn);
    if (wait !== null && (!next || wait < next.wait)) next = { id, wait };
  }
  return next;
}

function present(room: Room, viewer: Viewer, away: Away): RoomView {
  const me = seatOf(room, viewer);
  const game = games[room.game];
  return {
    code: room.code, game: room.game, status: room.status, version: room.version, round: room.round, host: room.host,
    you: me && !me.left ? me.id : null,
    seats: room.seats.map((s, i) => ({
      id: s.id, name: s.name, color: 'colors' in catalog[room.game] ? s.color ?? COLORS[i] : null, left: !!s.left,
      online: !!s.bot || awayFor(away, s.id) < ONLINE_SECONDS, bot: !!s.bot, level: s.level ?? null,
      removable: canRemove(room, me, s, away),
    })),
    turn: room.state ? game.turn(room.state) : null,
    result: room.state ? game.result(room.state) : null,
    state: room.state ? game.view(room.state, me?.id ?? null) : null,
    botIn: nextBot(room)?.wait ?? null,
    timeLeft: room.status === 'playing' ? game.timeLeft?.(room.state) ?? null : null,
    time: 'times' in catalog[room.game] ? room.options.time ?? 'none' : null,
    side: picksSide(room) ? room.options.side ?? 'turns' : null,
    top: 'rounds' in catalog[room.game] ? Math.min(room.options.top ?? DEFAULT_TOP, topLimit(activeSeats(room).length)) : null,
    goal: 'teams' in catalog[room.game] ? room.options.goal ?? DEFAULT_GOAL : null,
    partner: partnerOf(room),
    turnTime: 'turnTimes' in catalog[room.game] ? room.options.turnTime ?? DEFAULT_TURN_TIME : null,
  };
}

export async function viewRoom(code: string, viewer: Viewer): Promise<RoomView | null> {
  const { rows } = await pool.query('select * from rooms where code = $1', [code]);
  return rows[0] ? present(rows[0], viewer, await loadPresence(pool, code)) : null;
}

/** Marks the viewer as connected. */
export async function touch(code: string, seat: string, db: Pick<PoolClient, 'query'> = pool) {
  await db.query(
    `insert into presence (code, seat) select code, $2 from rooms where code = $1
     on conflict (code, seat) do update set seen_at = now()`, [code, seat]);
}
export const notify = (code: string) => pool.query(`select pg_notify('rooms', $1)`, [code]);

/** Colors can be picked when one person plays a bot. Two people take turns. */
const picksSide = (room: Room) => room.game === 'chess' && people(room).length === 1 && activeSeats(room).some((s) => s.bot);

function dropSeat(room: Room, seat: Seat) {
  if (room.status === 'playing') {
    // Kept until the next round so the board can still show their name.
    seat.left = true;
    const game = games[room.game];
    if (game.replace && people(room).length) {
      const bot = newBot(room);
      room.seats.push(bot);
      if (room.options.partner === seat.id) room.options.partner = bot.id;
      room.state = game.replace(room.state, seat.id, bot.id);
    } else room.state = game.leave(room.state, seat.id, rng);
  } else if (room.status === 'finished') seat.left = true;
  else room.seats = room.seats.filter((s) => s !== seat);
  if (room.host === seat.id) room.host = people(room)[0]?.id ?? room.host;
  // Bots don't play on by themselves. The room goes back to waiting for someone to join.
  if (room.status === 'playing' && !people(room).length) {
    room.seats = activeSeats(room);
    room.state = null;
    room.status = 'lobby';
  }
}

function apply(room: Room, viewer: Viewer & { guest: string }, action: any, away: Away) {
  const { min, max, name: gameName } = catalog[room.game];
  const me = seatOf(room, viewer);

  if (action?.type === 'join') {
    if (me && !me.left) return;
    if (room.status === 'playing') throw new GameError('A round is in progress. You can join when it ends.');
    if (activeSeats(room).length >= max) throw new GameError(`This room is full. ${gameName} takes ${max} players.`);
    const wanted = cleanName(action.name);
    const taken = new Set(activeSeats(room).map((s) => s.name.toLowerCase()));
    let name = wanted;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${wanted} ${i}`;
    if (me) Object.assign(me, { name, left: false, userId: viewer.userId ?? me.userId });
    else room.seats.push(newSeat(name, viewer));
    dealColors(room);
    // The host may have left an otherwise empty room.
    if (!activeSeats(room).some((s) => s.id === room.host)) room.host = people(room)[0].id;
    return;
  }

  if (!me || me.left) throw new GameError('Join the room first.');
  // Signing in partway through links the seat, so the result still counts.
  if (viewer.userId && !me.userId && !room.seats.some((s) => s.userId === viewer.userId)) me.userId = viewer.userId;

  switch (action?.type) {
    case 'start': {
      if (room.host !== me.id) throw new GameError('Only the host can start.');
      if (room.status === 'playing') throw new GameError('The round has already started.');
      room.seats = activeSeats(room);
      dealColors(room);
      if (room.seats.length < min) throw new GameError(`You need at least ${min} players.`);
      const partner = partnerOf(room);
      if (partner) {
        // Partners sit across from each other.
        const [a, b] = room.seats.filter((s) => s.id !== me.id && s.id !== partner);
        room.seats = [me, a, room.seats.find((s) => s.id === partner)!, b];
        // The same teams play again unless the host changes them.
        room.options.partner = partner;
      }
      const side = picksSide(room) ? room.options.side ?? 'turns' : 'turns';
      const white = side === 'turns' ? undefined : room.seats.find((s) => !s.bot === (side === 'white'))!.id;
      room.state = games[room.game].setup(room.seats.map((s) => s.id), rng, room.state, { ...room.options, white });
      room.status = 'playing';
      room.round += 1;
      return;
    }
    case 'color': {
      if (!('colors' in catalog[room.game]) || !COLORS.includes(action.color)) throw new GameError('Pick one of the colors.');
      if (room.status === 'playing') throw new GameError('You can change color when the round ends.');
      const holder = activeSeats(room).find((s) => s.color === action.color);
      if (holder && holder !== me && !holder.bot) throw new GameError(`${holder.name} already has ${action.color}.`);
      // Bots don't mind trading colors.
      if (holder && holder !== me) holder.color = me.color;
      me.color = action.color;
      dealColors(room);
      return;
    }
    case 'time':
      if (!('times' in catalog[room.game]) || !isTimeId(action.time)) throw new GameError('Pick one of the time controls.');
      if (room.host !== me.id) throw new GameError('Only the host can change the time.');
      if (room.status === 'playing') throw new GameError('You can change the time when the game ends.');
      room.options.time = action.time;
      return;
    case 'side':
      if (!isSide(action.side)) throw new GameError('Pick white, black or taking turns.');
      if (room.host !== me.id) throw new GameError('Only the host can change the colors.');
      if (room.status === 'playing') throw new GameError('You can change color when the game ends.');
      if (!picksSide(room)) throw new GameError('You can only pick your color against a bot.');
      room.options.side = action.side;
      return;
    case 'top': {
      const limit = topLimit(activeSeats(room).length);
      if (!('rounds' in catalog[room.game]) || !Number.isInteger(action.top) || action.top < 2) throw new GameError('Pick how many cards to go up to.');
      if (room.host !== me.id) throw new GameError('Only the host can change the rounds.');
      if (room.status === 'playing') throw new GameError('You can change the rounds when the game ends.');
      if (action.top > limit) throw new GameError(`With this many players you can go up to ${limit} cards.`);
      room.options.top = action.top;
      return;
    }
    case 'goal':
      if (!('teams' in catalog[room.game]) || !GOALS.includes(action.goal)) throw new GameError('Pick one of the scores to play to.');
      if (room.host !== me.id) throw new GameError('Only the host can change the score to play to.');
      if (room.status === 'playing') throw new GameError('You can change this when the game ends.');
      room.options.goal = action.goal;
      return;
    case 'turn-time':
      if (!('turnTimes' in catalog[room.game]) || !TURN_TIMES.includes(action.seconds)) throw new GameError('Pick one of the turn lengths.');
      if (room.host !== me.id) throw new GameError('Only the host can change the turn length.');
      if (room.status === 'playing') throw new GameError('You can change the turn length when the game ends.');
      room.options.turnTime = action.seconds;
      return;
    case 'partner':
      if (!('teams' in catalog[room.game]) || action.seat === me.id || !activeSeats(room).some((s) => s.id === action.seat)) throw new GameError('Pick someone in the room.');
      if (room.host !== me.id) throw new GameError('Only the host can pick the teams.');
      if (room.status === 'playing') throw new GameError('You can change teams when the game ends.');
      room.options.partner = action.seat;
      return;
    case 'bot-level': {
      const target = activeSeats(room).find((s) => s.id === action.seat && s.level);
      if (!target || !LEVELS.includes(action.level)) throw new GameError('Pick one of the ratings.');
      if (room.host !== me.id) throw new GameError('Only the host can change the bot.');
      if (room.status === 'playing') throw new GameError('You can change the bot when the game ends.');
      target.level = action.level;
      return;
    }
    case 'add-bot': {
      if (!games[room.game].bot) throw new GameError(`${gameName} has no bots yet.`);
      if (room.host !== me.id) throw new GameError('Only the host can add bots.');
      if (room.status === 'playing') throw new GameError('You can add bots when the round ends.');
      if (activeSeats(room).length >= max) throw new GameError(`This room is full. ${gameName} takes ${max} players.`);
      const level = 'levels' in catalog[room.game] ? action.level ?? DEFAULT_LEVEL : undefined;
      if (level !== undefined && !LEVELS.includes(level)) throw new GameError('Pick one of the ratings.');
      room.seats.push(newBot(room, level));
      dealColors(room);
      return;
    }
    case 'leave':
      return dropSeat(room, me);
    case 'remove': {
      const target = room.seats.find((s) => s.id === action.seat);
      if (!target || !canRemove(room, me, target, away)) throw new GameError('That player cannot be removed right now.');
      return dropSeat(room, target);
    }
    case 'move':
      if (room.status !== 'playing') throw new GameError('The round has not started.');
      room.state = games[room.game].act(room.state, me.id, action.move, rng);
      return;
    case 'undo': {
      const { undo } = games[room.game];
      if (!undo) throw new GameError(`${gameName} has no undo.`);
      if (room.status !== 'playing') throw new GameError('The round is not being played.');
      if (people(room).length > 1) throw new GameError('You can only undo moves against bots.');
      room.state = undo(room.state, me.id);
      return;
    }
    default:
      throw new GameError('Unknown action.');
  }
}

/** Changes a room while it is locked, so simultaneous moves can't collide. Return false from `change` to leave it alone. */
async function withRoom(code: string, viewer: Viewer, change: (room: Room, away: Away) => boolean | void): Promise<RoomView | null> {
  const db = await pool.connect();
  try {
    await db.query('begin');
    const { rows } = await db.query('select * from rooms where code = $1 for update', [code]);
    const room: Room | undefined = rows[0];
    if (!room) {
      await db.query('rollback');
      return null;
    }
    const away = await loadPresence(db, code);
    if (change(room, away) === false) {
      await db.query('rollback');
      return null;
    }
    const me = seatOf(room, viewer);
    if (me && !me.left) {
      await touch(code, me.id, db);
      away.set(me.id, 0);
    }

    const result = room.status === 'playing' ? games[room.game].result(room.state) : null;
    if (result) {
      room.status = 'finished';
      // One bot at the table is enough to keep a game out of the record against people.
      const vsBots = room.seats.some((s) => s.bot);
      for (const seat of room.seats) {
        if (!seat.userId) continue;
        const outcome = !result.winners.length ? 'draw' : result.winners.includes(seat.id) ? 'win' : 'loss';
        await db.query(
          `insert into results (code, round, user_id, game, outcome, vs_bots) values ($1, $2, $3, $4, $5, $6) on conflict do nothing`,
          [code, room.round, seat.userId, room.game, outcome, vsBots]);
      }
    }
    room.version += 1;
    await db.query(
      `update rooms set status = $2, seats = $3, host = $4, state = $5, round = $6, version = $7, options = $8, updated_at = now() where code = $1`,
      [code, room.status, JSON.stringify(room.seats), room.host, JSON.stringify(room.state), room.round, room.version, JSON.stringify(room.options)]);
    await db.query(`select pg_notify('rooms', $1)`, [code]);
    await db.query('commit');
    return present(room, viewer, away);
  } catch (error) {
    await db.query('rollback').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

export const updateRoom = (code: string, viewer: Viewer & { guest: string }, action: unknown) =>
  withRoom(code, viewer, (room, away) => apply(room, viewer, action, away));

const SERVER: Viewer = { guest: null, userId: null };
const thinking = new Map<string, Promise<void>>();

/**
 * Makes one bot move. Every open browser's stream asks for it. Streams on the same
 * server share one answer, and the version check lets only the first one through.
 */
export function moveBot(code: string, version: number): Promise<void> {
  const key = `${code}:${version}`;
  let work = thinking.get(key);
  if (!work) thinking.set(key, work = playBot(code, version).finally(() => thinking.delete(key)));
  return work;
}

async function playBot(code: string, version: number) {
  const { rows: [now] } = await pool.query<Room>('select * from rooms where code = $1', [code]);
  const next = now?.version === version ? nextBot(now) : null;
  if (!next) return;
  // Thinking can take a while, so it happens before the room is locked.
  const game = games[now.game], turn = game.turn(now.state), level = now.seats.find((s) => s.id === next.id)?.level;
  const move = await game.bot!.move(game.view(now.state, next.id), next.id, turn, rng, level);
  await withRoom(code, SERVER, (room) => {
    if (room.version !== version) return false;
    try {
      room.state = game.act(room.state, next.id, move, rng);
    } catch (error) {
      if (!(error instanceof GameError) || turn !== next.id) throw error;
      // Never let one bad idea stall the table.
      console.error('A bot tried a move that is not allowed:', move, error.message);
      room.state = game.act(room.state, next.id, { type: 'end' }, rng);
    }
  });
}

/** Ends the game if the player to move has run out of time. */
export async function endOnTime(code: string) {
  await withRoom(code, SERVER, (room) => {
    const game = games[room.game];
    if (room.status !== 'playing' || (game.timeLeft?.(room.state) ?? 1) > 0) return false;
    room.state = game.expire!(room.state);
  });
}

export type Stats = { game: GameId; vsBots: boolean; wins: number; losses: number; draws: number };
export async function getStats(userId: string): Promise<Stats[]> {
  const { rows } = await pool.query(
    `select game, vs_bots as "vsBots", count(*) filter (where outcome = 'win')::int as wins, count(*) filter (where outcome = 'loss')::int as losses,
       count(*) filter (where outcome = 'draw')::int as draws from results where user_id = $1 group by game, vs_bots`, [userId]);
  return rows;
}

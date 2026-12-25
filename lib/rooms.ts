import { randomBytes, randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from './db.ts';
import type { Viewer } from './identity.ts';
import { catalog, isGameId, type GameId } from './games/catalog.ts';
import { games } from './games/index.ts';
import { GameError, type Result } from './games/types.ts';

type Seat = { id: string; name: string; guest: string; userId: string | null; left?: boolean };
type Room = {
  code: string; game: GameId; status: 'lobby' | 'playing' | 'finished'; seats: Seat[]; host: string;
  state: any; round: number; version: number;
};

export type RoomView = {
  code: string; game: GameId; status: Room['status']; version: number; round: number; you: string | null; host: string;
  seats: { id: string; name: string; online: boolean; left: boolean; removable: boolean }[];
  turn: string | null; result: Result | null; state: any;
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
const activeSeats = (room: Room) => room.seats.filter((s) => !s.left);

function newSeat(name: string, viewer: Viewer & { guest: string }): Seat {
  return { id: randomBytes(5).toString('hex'), name, guest: viewer.guest, userId: viewer.userId };
}

export async function createRoom(game: unknown, name: unknown, viewer: Viewer & { guest: string }): Promise<string> {
  if (!isGameId(game)) throw new GameError('Unknown game.');
  const seat = newSeat(cleanName(name), viewer);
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

type Away = Map<string, number>;
async function loadPresence(db: Pick<PoolClient, 'query'>, code: string): Promise<Away> {
  const { rows } = await db.query(
    'select seat, extract(epoch from now() - seen_at)::float8 as away from presence where code = $1', [code]);
  return new Map(rows.map((r) => [r.seat, r.away]));
}
const awayFor = (away: Away, seat: string) => away.get(seat) ?? Infinity;

function canRemove(room: Room, me: Seat | undefined, target: Seat, away: Away): boolean {
  if (!me || me.left || target.left || me.id === target.id) return false;
  if (awayFor(away, target.id) > AWAY_SECONDS) return true;
  return room.host === me.id && room.status !== 'playing';
}

function present(room: Room, viewer: Viewer, away: Away): RoomView {
  const me = seatOf(room, viewer);
  const game = games[room.game];
  return {
    code: room.code, game: room.game, status: room.status, version: room.version, round: room.round, host: room.host,
    you: me && !me.left ? me.id : null,
    seats: room.seats.map((s) => ({
      id: s.id, name: s.name, left: !!s.left,
      online: awayFor(away, s.id) < ONLINE_SECONDS,
      removable: canRemove(room, me, s, away),
    })),
    turn: room.state ? game.turn(room.state) : null,
    result: room.state ? game.result(room.state) : null,
    state: room.state ? game.view(room.state, me?.id ?? null) : null,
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

function dropSeat(room: Room, seat: Seat) {
  if (room.status === 'playing') {
    // Kept until the next round so the board can still show their name.
    seat.left = true;
    room.state = games[room.game].leave(room.state, seat.id);
  } else if (room.status === 'finished') seat.left = true;
  else room.seats = room.seats.filter((s) => s !== seat);
  if (room.host === seat.id) room.host = activeSeats(room)[0]?.id ?? room.host;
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
    // The host may have left an otherwise empty room.
    if (!activeSeats(room).some((s) => s.id === room.host)) room.host = activeSeats(room)[0].id;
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
      if (room.seats.length < min) throw new GameError(`You need at least ${min} players.`);
      room.state = games[room.game].setup(room.seats.map((s) => s.id), rng, room.state);
      room.status = 'playing';
      room.round += 1;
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
    default:
      throw new GameError('Unknown action.');
  }
}

/** Applies one action with the room locked, so simultaneous moves can't collide. */
export async function updateRoom(code: string, viewer: Viewer & { guest: string }, action: unknown): Promise<RoomView | null> {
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
    apply(room, viewer, action, away);
    const me = seatOf(room, viewer);
    if (me && !me.left) {
      await touch(code, me.id, db);
      away.set(me.id, 0);
    }

    const result = room.status === 'playing' ? games[room.game].result(room.state) : null;
    if (result) {
      room.status = 'finished';
      for (const seat of room.seats) {
        if (!seat.userId) continue;
        const outcome = !result.winners.length ? 'draw' : result.winners.includes(seat.id) ? 'win' : 'loss';
        await db.query(
          `insert into results (code, round, user_id, game, outcome) values ($1, $2, $3, $4, $5) on conflict do nothing`,
          [code, room.round, seat.userId, room.game, outcome]);
      }
    }
    room.version += 1;
    await db.query(
      `update rooms set status = $2, seats = $3, host = $4, state = $5, round = $6, version = $7, updated_at = now() where code = $1`,
      [code, room.status, JSON.stringify(room.seats), room.host, JSON.stringify(room.state), room.round, room.version]);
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

export type Stats = { game: GameId; wins: number; losses: number; draws: number };
export async function getStats(userId: string): Promise<Stats[]> {
  const { rows } = await pool.query(
    `select game, count(*) filter (where outcome = 'win')::int as wins, count(*) filter (where outcome = 'loss')::int as losses,
       count(*) filter (where outcome = 'draw')::int as draws from results where user_id = $1 group by game`, [userId]);
  return rows;
}

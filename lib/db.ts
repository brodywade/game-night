import { Pool } from 'pg';

/** Always verify the database's certificate, whatever newer drivers take "require" to mean. */
export const strictSsl = (url?: string) => url?.replace('sslmode=require', 'sslmode=verify-full');

const globals = globalThis as unknown as { pool?: Pool };

export const pool = (globals.pool ??= new Pool({ connectionString: strictSsl(process.env.DATABASE_URL), max: 5 }));
pool.removeAllListeners('error');
// Idle connections drop when the database sleeps. The pool replaces them.
pool.on('error', (error) => console.warn('Idle database connection closed:', error.message));

export const schema = `
  create table if not exists rooms (
    code text primary key,
    game text not null,
    status text not null default 'lobby',
    seats jsonb not null,
    host text not null,
    state jsonb,
    round int not null default 0,
    version int not null default 1,
    updated_at timestamptz not null default now()
  );
  alter table rooms add column if not exists options jsonb not null default '{}';
  create index if not exists rooms_updated_at on rooms (updated_at);
  create table if not exists presence (
    code text not null references rooms (code) on delete cascade,
    seat text not null,
    seen_at timestamptz not null default now(),
    primary key (code, seat)
  );
  create table if not exists results (
    code text not null,
    round int not null,
    user_id text not null,
    game text not null,
    outcome text not null check (outcome in ('win', 'loss', 'draw')),
    finished_at timestamptz not null default now(),
    primary key (code, round, user_id)
  );
  alter table results add column if not exists vs_bots boolean not null default false;
  create index if not exists results_user on results (user_id, game);
`;

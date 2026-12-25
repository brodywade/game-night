// Runs a private Postgres for development. Data lives in .local-db.
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';

const port = 5433;
const pg = new EmbeddedPostgres({
  databaseDir: '.local-db', port, user: 'postgres', password: 'local-only', persistent: true, autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=localhost'], onLog: () => {},
});
const fresh = !existsSync('.local-db/PG_VERSION');
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase('games');
if (!existsSync('.env.local')) {
  writeFileSync('.env.local',
    `DATABASE_URL=postgres://postgres:local-only@localhost:${port}/games\nBETTER_AUTH_SECRET=${randomBytes(32).toString('base64')}\n`,
    { mode: 0o600 });
}
execFileSync(process.execPath, ['scripts/setup-db.mjs'], { stdio: 'inherit' });
console.log(`Local database running on port ${port}. Press Ctrl+C to stop.`);
const stop = async () => { await pg.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);

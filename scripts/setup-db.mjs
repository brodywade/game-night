// Creates any missing tables. Safe to run repeatedly; runs before each Vercel build.
import { existsSync } from 'node:fs';
import { getMigrations } from 'better-auth/db/migration';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Connect a Neon database to this project, or run "npm run db" locally.');
  process.exit(1);
}
const { pool, schema } = await import('../lib/db.ts');
const { auth } = await import('../lib/auth.ts');
await pool.query(schema);
await (await getMigrations(auth.options)).runMigrations();
await pool.end();
console.log('Database is ready.');

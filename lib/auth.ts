import { betterAuth } from 'better-auth';
import { nextCookies } from 'better-auth/next-js';
import { pool } from './db.ts';

const { VERCEL_URL, VERCEL_BRANCH_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;

export const auth = betterAuth({
  appName: 'Game Night',
  // Vercel provides the production domain and the address of each preview.
  baseURL: {
    allowedHosts: ['localhost:*', VERCEL_URL, VERCEL_BRANCH_URL, VERCEL_PROJECT_PRODUCTION_URL].filter((h) => h !== undefined),
  },
  database: pool,
  emailAndPassword: { enabled: true },
  session: { cookieCache: { enabled: true, maxAge: 300 } },
  // Functions don't share memory, so login limits are counted in the database.
  rateLimit: { storage: 'database' },
  plugins: [nextCookies()],
});

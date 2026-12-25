import { createHash, randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { auth } from './auth.ts';

const COOKIE = 'gn_guest';

/** Who is asking. Guests are known by a random cookie, stored only as a hash. */
export type Viewer = { guest: string | null; userId: string | null };

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function getViewer(): Promise<Viewer> {
  const token = (await cookies()).get(COOKIE)?.value;
  const session = await auth.api.getSession({ headers: await headers() });
  return { guest: token ? hash(token) : null, userId: session?.user.id ?? null };
}

/** Same as getViewer, but gives first-time visitors their guest cookie. */
export async function ensureViewer(): Promise<Viewer & { guest: string }> {
  const viewer = await getViewer();
  if (viewer.guest) return { ...viewer, guest: viewer.guest };
  const token = randomBytes(24).toString('hex');
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365,
  });
  return { ...viewer, guest: hash(token) };
}

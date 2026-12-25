import { headers } from 'next/headers';
import { auth } from './auth.ts';

export async function getUser() {
  return (await auth.api.getSession({ headers: await headers() }))?.user ?? null;
}

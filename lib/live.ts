import { Client } from 'pg';
import { strictSsl } from './db.ts';

/**
 * One database listener per server instance, shared by every open room on it.
 * It needs a direct connection, because pooled ones don't support LISTEN.
 */
type Hub = { rooms: Map<string, Set<() => void>>; client: Client | null; connecting: boolean };
const globals = globalThis as unknown as { hub?: Hub };
const hub: Hub = (globals.hub ??= { rooms: new Map(), client: null, connecting: false });

async function connect() {
  if (hub.client || hub.connecting || !hub.rooms.size) return;
  hub.connecting = true;
  const client = new Client({ connectionString: strictSsl(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL) });
  const lost = () => {
    if (hub.client === client) hub.client = null;
    client.end().catch(() => {});
    setTimeout(connect, 1000);
  };
  client.on('error', lost);
  client.on('notification', (m) => hub.rooms.get(m.payload ?? '')?.forEach((wake) => wake()));
  try {
    await client.connect();
    await client.query('listen rooms');
    if (!hub.rooms.size) return void (await client.end()); // everyone left while connecting
    hub.client = client;
    // Catch up on anything that changed while disconnected.
    hub.rooms.forEach((wakes) => wakes.forEach((wake) => wake()));
  } catch (error) {
    console.warn('Live updates are reconnecting:', (error as Error).message);
    setTimeout(connect, 2000);
  } finally {
    hub.connecting = false;
  }
}

export function subscribe(code: string, wake: () => void): () => void {
  const wakes = hub.rooms.get(code) ?? new Set();
  hub.rooms.set(code, wakes.add(wake));
  void connect();
  return () => {
    wakes.delete(wake);
    if (!wakes.size && hub.rooms.get(code) === wakes) hub.rooms.delete(code);
    if (!hub.rooms.size && hub.client) {
      const idle = hub.client;
      hub.client = null;
      idle.end().catch(() => {});
    }
  };
}

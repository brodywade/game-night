import { handle } from '@/lib/api.ts';
import { ensureViewer } from '@/lib/identity.ts';
import { createRoom } from '@/lib/rooms.ts';

export const POST = (request: Request) =>
  handle(request, async (body) => Response.json({ code: await createRoom(body?.game, body?.name, await ensureViewer()) }));

import { handle } from '@/lib/api.ts';
import { ensureViewer } from '@/lib/identity.ts';
import { normalizeCode, updateRoom } from '@/lib/rooms.ts';

export const POST = (request: Request, { params }: { params: Promise<{ code: string }> }) =>
  handle(request, async (body) => {
    const room = await updateRoom(normalizeCode((await params).code), await ensureViewer(), body);
    return room ? Response.json(room) : Response.json({ error: 'This room no longer exists.' }, { status: 404 });
  });

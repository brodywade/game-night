import { getViewer } from '@/lib/identity.ts';
import { subscribe } from '@/lib/live.ts';
import { endOnTime, moveBot, normalizeCode, notify, touch, viewRoom } from '@/lib/rooms.ts';

export const maxDuration = 300;
/** End before the platform limit. The browser reconnects by itself. */
const LIFETIME = 280_000;
const TICK = 10_000;

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const viewer = await getViewer();
  const first = await viewRoom(code, viewer);
  if (!first) return Response.json({ error: 'This room no longer exists.' }, { status: 404 });

  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(controller) {
      let closed = false, busy = false, again = false, sent = '', seat = first.you;
      const write = (text: string) => !closed && controller.enqueue(encoder.encode(text));

      // Bots move while someone is watching. A new version of the room restarts the wait.
      let botTimer: ReturnType<typeof setTimeout> | undefined, botVersion = 0;
      const planBot = (version: number, wait: number | null) => {
        if (version === botVersion) return;
        botVersion = version;
        clearTimeout(botTimer);
        if (wait === null) return;
        botTimer = setTimeout(() => moveBot(code, version).catch((error) => {
          console.warn('Bot move failed:', (error as Error).message);
          botVersion = 0; // the next refresh tries again
        }), wait);
      };

      // Clocks run out on the server, so closing the tab doesn't stop yours.
      let clockTimer: ReturnType<typeof setTimeout> | undefined;
      const planClock = (left: number | null) => {
        clearTimeout(clockTimer);
        if (left !== null) clockTimer = setTimeout(() => endOnTime(code).catch((error) => console.warn('Clock check failed:', (error as Error).message)), Math.max(0, left) + 20);
      };

      // Wake-ups that arrive during a refresh are folded into one more refresh.
      const refresh = async () => {
        if (busy) return void (again = true);
        busy = true;
        try {
          do {
            again = false;
            const room = await viewRoom(code, viewer);
            if (closed) return;
            if (!room) {
              write('event: gone\ndata: {}\n\n');
              return stop();
            }
            planBot(room.version, room.botIn);
            planClock(room.timeLeft);
            if (room.you !== seat) {
              seat = room.you;
              if (seat) await touch(code, seat).then(() => notify(code));
            }
            const next = JSON.stringify(room);
            if (next !== sent) write(`data: ${(sent = next)}\n\n`);
          } while (again && !closed);
        } catch (error) {
          console.warn('Room refresh failed:', (error as Error).message);
        } finally {
          busy = false;
        }
      };

      const unsubscribe = subscribe(code, refresh);
      const tick = setInterval(async () => {
        write(': keep-alive\n\n');
        if (seat) await touch(code, seat).catch(() => {});
        void refresh();
      }, TICK);
      const end = setTimeout(() => stop(), LIFETIME);

      stop = () => {
        if (closed) return;
        closed = true;
        clearInterval(tick);
        clearTimeout(end);
        clearTimeout(botTimer);
        clearTimeout(clockTimer);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // The browser already closed it.
        }
      };
      request.signal.addEventListener('abort', () => stop());

      write('retry: 1000\n\n');
      if (seat) touch(code, seat).then(() => notify(code)).catch(() => {});
      void refresh();
    },
    cancel: () => stop(),
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' },
  });
}

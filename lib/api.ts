import { GameError } from './games/types.ts';

/** Turns rule violations into a 400 the player can read. Anything else is a bug and is logged. */
export async function handle(request: Request, run: (body: any) => Promise<Response>): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }
  try {
    return await run(body);
  } catch (error) {
    if (error instanceof GameError) return Response.json({ error: error.message }, { status: 400 });
    console.error(error);
    return Response.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}

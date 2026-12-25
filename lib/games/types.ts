/** A rule violation the player should see, as opposed to a bug. */
export class GameError extends Error {}

export type Result = { winners: string[]; reason: string };
/** Returns an integer in [0, max). Injected so tests can be deterministic. */
export type Rng = (max: number) => number;

/**
 * Everything the room system needs to know about a game. State is plain JSON
 * kept on the server; `view` decides what each player is allowed to see.
 */
export interface GameDef<S = any> {
  id: string;
  setup(players: string[], rng: Rng, previous: S | null): S;
  act(state: S, player: string, action: any, rng: Rng): S;
  leave(state: S, player: string): S;
  view(state: S, viewer: string | null): unknown;
  turn(state: S): string | null;
  result(state: S): Result | null;
}

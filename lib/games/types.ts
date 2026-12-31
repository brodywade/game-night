import type { Side, TimeId } from './catalog.ts';

/** A rule violation the player should see, as opposed to a bug. */
export class GameError extends Error {}

export type Result = { winners: string[]; reason: string };
/** Returns an integer in [0, max). Injected so tests can be deterministic. */
export type Rng = (max: number) => number;

/** What the host picked in the lobby. */
export type Options = { time?: TimeId; top?: number; goal?: number; partner?: string; turnTime?: number; side?: Side; /** Who gets white, when that was chosen. */ white?: string };

/**
 * Everything the room system needs to know about a game. State is plain JSON
 * kept on the server; `view` decides what each player is allowed to see.
 */
export interface GameDef<S = any> {
  id: string;
  setup(players: string[], rng: Rng, previous: S | null, options?: Options): S;
  act(state: S, player: string, action: any, rng: Rng): S;
  leave(state: S, player: string, rng: Rng): S;
  /** Takes back the player's last move and anything after it. Only offered when everyone else is a bot. */
  undo?(state: S, player: string): S;
  /** For games that need every seat filled: hands a leaving player's seat to a bot. Used instead of `leave` while other people are still playing. */
  replace?(state: S, player: string, substitute: string): S;
  view(state: S, viewer: string | null): unknown;
  turn(state: S): string | null;
  result(state: S): Result | null;
  /** For games with clocks: milliseconds until the player to move runs out, or null while no clock runs. */
  timeLeft?(state: S): number | null;
  /** Ends the game for a player whose time ran out. */
  expire?(state: S): S;
  /** Computer players, for games that have them. They see only what `view` shows that seat. */
  bot?: {
    /** Milliseconds to think before moving, or null when this seat has nothing to do. */
    wait(view: any, player: string, turn: string | null): number | null;
    /** `level` is the strength picked in the lobby, in games with levels. */
    move(view: any, player: string, turn: string | null, rng: Rng, level?: number): any | Promise<any>;
  };
}

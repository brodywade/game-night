import { GameError, type GameDef } from './types.ts';
import { GOAL } from './wayback-dates.ts';
import { EVENTS, type Event } from './wayback-events.ts';

/** A failed try: the event is not between these two years. Null means there was no card on that side. */
export type Try = { player: string; after: number | null; before: number | null };
/** How the latest event ended up. `player` is null when nobody placed it and it went back in the box. */
export type Settled = { n: number; event: Event; drawer: string; player: string | null; misses: string[] };

type State = {
  order: string[];
  /** Index of the player whose draw it is, or was. Others may get to try that card before the next draw. */
  drawer: number;
  /** Whoever has to draw or place next. */
  turn: string;
  /** The event being placed. Null when the next one has yet to be drawn. */
  event: Event | null;
  /** Who gets a try at this event next, if the player to move misses. */
  queue: string[];
  tries: Try[];
  /** Each player's cards, oldest first. */
  lines: Record<string, Event[]>;
  /** Indexes into EVENTS. Cards are drawn from the end, and missed ones go back in at the start. */
  box: number[];
  drawn: number;
  last: Settled | null;
  winners: string[];
  reason: string;
};
/** Everything but the box, and the date of the event being placed. */
export type WaybackView = Omit<State, 'box' | 'event'> & { event: { text: string } | null };

/** Enough for the longest game with a full table, so a rematch can carry on with the same box. */
const ENOUGH = 200;
const shuffled = (rng: (max: number) => number) => {
  const box = EVENTS.map((_, i) => i);
  for (let i = box.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [box[i], box[j]] = [box[j], box[i]];
  }
  return box;
};
const putBack = (s: State, event: Event) => {
  const i = EVENTS.findIndex((e) => e.text === event.text);
  if (i >= 0) s.box.unshift(i);
};

/** Finishes with the current event and moves on to the next player's draw. */
function settle(s: State, player: string | null, drawer: string) {
  if (!player) putBack(s, s.event!);
  s.last = { n: (s.last?.n ?? 0) + 1, event: s.event!, drawer, player, misses: s.tries.map((t) => t.player) };
  s.event = null;
  s.queue = [];
  s.tries = [];
  s.drawer = (s.drawer + 1) % s.order.length;
  s.turn = s.order[s.drawer];
}

export const wayback: GameDef<State> = {
  id: 'wayback',

  setup(players, rng, previous) {
    // A rematch keeps drawing from the same box, so events don't come round again too soon.
    const box = previous?.box && previous.box.length >= ENOUGH && previous.box.every((i) => i < EVENTS.length) ? [...previous.box] : shuffled(rng);
    const lines = Object.fromEntries(players.map((p) => [p, [EVENTS[box.pop()!]]])), drawer = rng(players.length);
    return { order: [...players], drawer, turn: players[drawer], event: null, queue: [], tries: [], lines, box, drawn: 0, last: null, winners: [], reason: '' };
  },

  act(prev, player, action) {
    const s = structuredClone(prev);
    if (s.winners.length) throw new GameError('This game is over.');
    if (!s.order.includes(player)) throw new GameError('You are not in this game.');
    if (s.turn !== player) throw new GameError('Wait for your turn.');

    if (action?.type === 'draw') {
      if (s.event) throw new GameError('Place the event you have first.');
      s.event = EVENTS[s.box.pop()!];
      s.drawn += 1;
      // With two players a miss goes straight back in the box.
      s.queue = s.order.length > 2 ? [...s.order.slice(s.drawer + 1), ...s.order.slice(0, s.drawer)] : [];
      return s;
    }
    if (action?.type !== 'place') throw new GameError('Unknown move.');
    if (!s.event) throw new GameError('Draw an event first.');
    const line = s.lines[player], at: unknown = action.at;
    if (typeof at !== 'number' || !Number.isInteger(at) || at < 0 || at > line.length) throw new GameError('Pick a spot on your timeline.');
    const { event } = s, before = line[at]?.year ?? null, after = line[at - 1]?.year ?? null, drawer = s.order[s.drawer];
    // Events from the same year can go either way round.
    if ((after === null || after <= event.year) && (before === null || event.year <= before)) {
      line.splice(at, 0, event);
      settle(s, player, drawer);
      if (line.length >= GOAL) Object.assign(s, { winners: [player], reason: `completed their timeline of ${GOAL} events` });
      return s;
    }
    s.tries.push({ player, after, before });
    const next = s.queue.shift();
    if (next) s.turn = next;
    else settle(s, null, drawer);
    return s;
  },

  leave(prev, player) {
    const s = structuredClone(prev), index = s.order.indexOf(player);
    if (index < 0 || s.winners.length) return s;
    const placing = s.event && s.turn === player, drawer = s.order[s.drawer];
    for (const event of s.lines[player]) putBack(s, event);
    delete s.lines[player];
    s.order.splice(index, 1);
    s.queue = s.queue.filter((p) => p !== player);
    if (s.order.length === 1) {
      if (s.event) putBack(s, s.event);
      return Object.assign(s, { event: null, queue: [], tries: [], drawer: 0, turn: s.order[0], winners: [...s.order], reason: 'is the last one at the table' });
    }
    // While others are still trying the leaver's card, the next draw belongs to whoever sat after them.
    if (index < s.drawer || (index === s.drawer && s.event)) s.drawer = (s.drawer - 1 + s.order.length) % s.order.length;
    s.drawer %= s.order.length;
    if (!s.event) s.turn = s.order[s.drawer];
    else if (placing) {
      const next = s.queue.shift();
      if (next) s.turn = next;
      else settle(s, null, drawer);
    }
    return s;
  },

  view: ({ box, event, ...rest }): WaybackView => ({ ...rest, event: event && { text: event.text } }),
  turn: (s) => (s.winners.length ? null : s.turn),
  result: (s) => (s.winners.length ? { winners: s.winners, reason: s.reason } : null),
};

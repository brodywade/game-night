import type { Rng } from './types.ts';
import type { WaybackView } from './wayback.ts';
import { EVENTS } from './wayback-events.ts';

const YEARS = new Map(EVENTS.map((e) => [e.text, e.year]));
const NOW = 2026;
/** How often a bot barely remembers an event, out of 100, and how much worse that makes its guess. */
const FOGGY = 40, FOG = 5;

/** A number that is usually near 0, spread like a bell curve with a deviation of 1. */
const wobble = (rng: Rng) => Array.from({ length: 12 }, () => rng(1000) / 999).reduce((a, b) => a + b, 0) - 6;

/** A bot knows roughly when things happened, like a person would: within a couple of decades lately, and a few centuries long ago. */
export function guessYear(text: string, rng: Rng): number {
  const year = YEARS.get(text) ?? 1500, spread = (14 + 0.16 * (NOW - year)) * (rng(100) < FOGGY ? FOG : 1);
  return Math.min(NOW, year + wobble(rng) * spread);
}

export function choosePlace(v: WaybackView, me: string, rng: Rng): number {
  let guess = guessYear(v.event!.text, rng);
  // It heard the others miss, so it thinks again rather than repeat their mistake.
  const ruledOut = (y: number) => v.tries.some((t) => (t.after === null || y > t.after) && (t.before === null || y < t.before));
  for (let i = 0; i < 8 && ruledOut(guess); i++) guess = guessYear(v.event!.text, rng);
  const at = v.lines[me].findIndex((e) => e.year > guess);
  return at < 0 ? v.lines[me].length : at;
}

export const waybackBot = {
  /** Leaves time to read how the last event turned out, and then the new one. */
  wait: (v: WaybackView, me: string, turn: string | null): number | null => (turn !== me ? null : v.event ? 2600 : v.last ? 3000 : 1200),
  move: (v: WaybackView, me: string, _turn: string | null, rng: Rng) => (v.event ? { type: 'place', at: choosePlace(v, me, rng) } : { type: 'draw' }),
};

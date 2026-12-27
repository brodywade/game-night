import { COLORS, type Card, type Color, type LastCardView } from './last-card.ts';
import type { Rng } from './types.ts';

/** How many times in 10 bots spot someone who hasn't called, and remember to call themselves. */
const SPOTS = 6, REMEMBERS = 8;

/** Whether the bots notice this time. Every server has to agree, so it comes from the table instead of chance. */
const spotted = (v: LastCardView) => ((v.log.at(-1)?.n ?? 0) * 7 + v.top.id * 13) % 10 < SPOTS;
/** Up to 600 ms that differs per bot, so it isn't always the same one that is quickest. */
const reaction = (v: LastCardView, me: string) => ([...me].reduce((sum, c) => sum * 31 + c.charCodeAt(0), v.top.id) % 7) * 100;

function favorite(hand: Card[], rng: Rng): Color {
  const count = (color: Color) => hand.filter((c) => c.color === color).length;
  const most = Math.max(...COLORS.map(count)), best = COLORS.filter((c) => count(c) === most);
  return best[rng(best.length)];
}

export function chooseCard(v: LastCardView, me: string, rng: Rng): { cardId: number; color?: Color } {
  const n = v.order.length, at = v.order.indexOf(me);
  // Someone close to going out matters most when they play next.
  const danger = v.counts[v.order[(at + v.dir + n) % n]] <= 2;
  const value = (card: Card) => {
    const rest = v.hand.filter((c) => c !== card);
    if (!card.color) return (card.kind === 'wild4' && danger ? 8 : -6) + (rest.length <= 1 ? 4 : 0); // worth saving
    // Staying in a color you have plenty of keeps the next turn open.
    let score = rest.filter((c) => c.color === card.color).length;
    if (card.kind === 'draw2') score += danger ? 8 : 1.5;
    else if (card.kind === 'skip' || (card.kind === 'reverse' && n === 2)) score += danger ? 6 : 1;
    else if (card.kind === 'reverse') score += danger ? 4 : 0.5;
    return score;
  };
  const options = v.hand.filter((c) => v.playable.includes(c.id)).map((card) => ({ card, value: value(card) }));
  const top = Math.max(...options.map((o) => o.value)), best = options.filter((o) => o.value === top);
  const { card } = best[rng(best.length)];
  return { cardId: card.id, ...(!card.color && { color: favorite(v.hand.filter((c) => c !== card), rng) }) };
}

export const lastCardBot = {
  wait(v: LastCardView, me: string, turn: string | null): number | null {
    if (!turn) return null;
    if (v.exposed) {
      // Time runs from when others may catch, so people get a fair go at it before any bot.
      if (v.exposed === me) return v.catchIn + 1400;
      if (spotted(v)) return v.catchIn + 700 + reaction(v, me);
      return turn === me ? v.catchIn + 1600 : null;
    }
    if (turn !== me) return null;
    return v.drawn !== null ? 1000 : 1400;
  },
  move(v: LastCardView, me: string, _turn: string | null, rng: Rng) {
    if (v.exposed === me) return { type: 'call' };
    if (v.exposed && spotted(v)) return { type: 'catch' };
    if (!v.playable.length) return { type: v.drawn === null ? 'draw' : 'pass' };
    return { type: 'play', ...chooseCard(v, me, rng), call: rng(10) < REMEMBERS };
  },
};

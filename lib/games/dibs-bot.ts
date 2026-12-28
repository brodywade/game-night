import { CARDS, costOf, type Card, type Gear, type Hurt, isNextFight } from './dibs-cards.ts';
import { beats, bulkyOut, canTable, canUse, clashes, critterOf, ESCAPE_ON, escapeBonus, gearOf, handLimit, jobOf, pawnPrice, prizeOf, quirkOf, ranksFor, roomFor, sidesOf, strengthOf, TOP_RANK, type DibsView, type Trade } from './dibs.ts';

type Move = { type: string; [key: string]: unknown };
/** From here a player is close enough to winning that the bots start getting in the way. */
const DANGER = 7;
const ASK_PATIENCE = 20_000;

/** The same number on every server, so they all agree on what a bot will do. */
const chance = (v: DibsView, me: string, salt: number) => [...me].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, v.turnNo * 37 + salt * 101) % 100;
/** Cards of a kind this bot can play, from its hand or the table. */
const of = <T extends Card['type']>(v: DibsView, me: string, type: T) => [...v.hand, ...v.people[me].stash].filter((id) => CARDS[id].type === type);
const worth = (g: Gear) => g.plus * 10 + (g.escape ?? 0) * 4 + (g.guard ? 14 : 0);

/** How much better off this gear would make someone, or 0 if they can't use it. */
function gainOf(v: DibsView, who: string, id: number): number {
  const c = CARDS[id], p = v.people[who];
  if (c.type !== 'gear' || p.gear.includes(id) || !canUse(p, c)) return 0;
  const off = new Set([...clashes(p, id), ...(roomFor(p, id) ? [] : bulkyOut(p, id))].filter((x) => p.gear.includes(x)));
  return Math.max(0, worth(c) - [...off].reduce((n, x) => n + worth(gearOf(x)), 0));
}
/** What a card is worth to someone in a trade: how much it helps them, plus what it would pawn for. */
function tradeValue(v: DibsView, who: string, id: number): number {
  const c = CARDS[id], using = v.people[who].gear.includes(id);
  return costOf(id) / 40 + (c.type === 'boost' ? c.plus * 2 : c.type === 'exit' ? 8 : c.type === 'gear' ? (using ? worth(c) : gainOf(v, who, id)) : 0);
}
function weigh(v: DibsView, me: string, t: Trade): Move {
  const sum = (ids: number[]) => ids.reduce((n, id) => n + tradeValue(v, me, id), 0);
  // Two bulky items would get the trade refused, so don't agree to it.
  const fits = (who: string, got: number[], gone: number[]) => { const p = v.people[who], after = { ...p, gear: p.gear.filter((x) => !gone.includes(x)), stash: [...p.stash.filter((x) => !gone.includes(x)), ...got] }; return got.every((id) => roomFor(after, id)); };
  const yes = fits(me, t.give, t.want) && fits(t.from, t.want, t.give) && sum(t.give) > sum(t.want) * (v.people[t.from].rank >= DANGER ? 1.6 : 1.1);
  return { type: 'trade', from: t.from, give: t.give, want: t.want, yes };
}
/** A swap that leaves both sides better equipped, if there is one. */
function pitch(v: DibsView, me: string): Move | null {
  const p = v.people[me], spare = [...v.hand, ...p.stash].filter((id) => CARDS[id].type === 'gear' && !gearOf(id).bulky && !gainOf(v, me, id));
  for (const to of v.order) if (to !== me && v.people[to].rank < DANGER) for (const want of v.people[to].stash) {
    if (CARDS[want].type !== 'gear' || gearOf(want).bulky || !gainOf(v, me, want) || gainOf(v, to, want)) continue;
    const give = spare.find((id) => tradeValue(v, to, id) > tradeValue(v, to, want) * 1.1 && gainOf(v, to, id));
    if (give !== undefined) return { type: 'offer', target: to, give: [give], want: [want] };
  }
  return null;
}
/** The best thing on anyone's table, if it's worth the risk. */
function heist(v: DibsView, me: string): Move | null {
  if (v.stole || jobOf(v.people[me]) !== 'magpie') return null;
  const best = v.order.filter((x) => x !== me).flatMap((target) => v.people[target].stash.filter((id) => roomFor(v.people[me], id)).map((id) => ({ target, card: id, value: tradeValue(v, me, id) }))).sort((a, b) => b.value - a.value)[0];
  return best && best.value >= 7 ? { type: 'steal', target: best.target, card: best.card } : null;
}

function painOf(hurts: Hurt[], v: DibsView, me: string): number {
  const p = v.people[me], total = p.gear.reduce((n, id) => n + gearOf(id).plus, 0);
  return hurts.reduce((sum, h) => {
    if (h.do === 'ranks') return sum + Math.min(h.n, p.rank - 1) * 4;
    if (h.do === 'cleaned-out') return sum + 4 + total * 1.5;
    if (h.do === 'lose' || h.do === 'hand-down') {
      const what = h.do === 'lose' ? h.what : 'best';
      const hit = p.gear.filter((id) => (what === 'best' || what === 'worst' ? true : what === 'bulky' ? gearOf(id).bulky : gearOf(id).slot === what)).map((id) => gearOf(id).plus);
      return sum + (!hit.length ? 0 : what === 'worst' ? Math.min(...hit) : what === 'best' || what === 'bulky' ? Math.max(...hit) : hit.reduce((a, b) => a + b, 0)) * 1.3;
    }
    if (h.do === 'jinx') return sum + h.n * 0.5;
    if (h.do === 'hand') return sum + Math.min(h.n, p.count);
    return sum + (p[h.do] === null ? 0 : 2);
  }, 0);
}

/** Puts on the best job, quirk and gear in hand. */
function dress(v: DibsView, me: string): Move | null {
  const p = v.people[me];
  for (const kind of ['job', 'quirk'] as const) if (p[kind] === null && of(v, me, kind).length) {
    // The one that unlocks the most gear already in hand.
    const best = of(v, me, kind).map((id) => ({ id, fit: v.hand.reduce((n, x) => { const c = CARDS[x]; return n + (c.type === 'gear' && c.only && canUse({ ...p, [kind]: id }, c) ? c.plus : 0); }, 0) })).sort((a, b) => b.fit - a.fit)[0];
    return { type: 'play', card: best.id };
  }
  const upgrade = of(v, me, 'gear').map((id) => ({ id, gain: gainOf(v, me, id) })).sort((a, b) => b.gain - a.gain)[0];
  // Something bulky that's in the way has to go first.
  if (upgrade?.gain > 0) return roomFor(p, upgrade.id) ? { type: 'play', card: upgrade.id } : { type: 'bin', card: bulkyOut(p, upgrade.id)[0] };
  return null;
}
/** Things to do between fights: get dressed, spend, and cash in. */
function tidy(v: DibsView, me: string): Move | null {
  const p = v.people[me], outfit = dress(v, me);
  if (outfit) return outfit;
  const haul = of(v, me, 'haul')[0];
  if (haul !== undefined) return { type: 'play', card: haul };
  if (p.rank >= TOP_RANK - 1) return null;
  const up = of(v, me, 'rank')[0];
  if (up !== undefined) return { type: 'play', card: up };
  const swipe = of(v, me, 'swipe')[0], target = v.order.filter((x) => x !== me && v.people[x].rank > 1).sort((a, b) => v.people[b].rank - v.people[a].rank)[0];
  if (swipe !== undefined && target) return { type: 'play', card: swipe, target };
  // Spare gear first. One-shots only go once they'd finish off a rank.
  const price = pawnPrice(p), spare = [...of(v, me, 'gear'), ...of(v, me, 'boost')].sort((a, b) => Number(CARDS[a].type === 'boost') - Number(CARDS[b].type === 'boost') || costOf(b) - costOf(a));
  const cards: number[] = [];
  let total = 0;
  for (const id of spare) if (total < price) { cards.push(id); total += costOf(id); }
  return total >= price ? { type: 'pawn', cards } : null;
}

const keepValue = (id: number, v: DibsView, me: string): number => {
  const c = CARDS[id], p = v.people[me];
  switch (c.type) {
    case 'boost': return 40 + c.plus * 4;
    case 'exit': return 50;
    case 'mishap': return 45;
    case 'twist': return c.plus > 0 ? 38 + c.plus : 42;
    case 'company': return of(v, me, 'critter').length ? 30 : 12;
    case 'critter': return c.str < strengthOf(p) ? 60 - c.str : 14;
    case 'gear': return 12 + c.cost / 40 + (canUse(p, c) ? 4 : 0);
    case 'job': case 'quirk': return 10;
    default: return 80;
  }
};

/** My own cards that would turn this fight around, cheapest first, or null if they can't. */
function boostsToWin(v: DibsView, me: string, active: string): number[] | null {
  const f = v.fight!, plays = [...f.plays], used: number[] = [];
  const mine = of(v, me, 'boost').sort((a, b) => (CARDS[a] as { plus: number }).plus - (CARDS[b] as { plus: number }).plus);
  // One card that is enough on its own beats several small ones.
  const enough = mine.find((id) => beats(v.people, active, { ...f, plays: [...plays, { by: '', card: id, side: 'hero', plus: (CARDS[id] as { plus: number }).plus }] }));
  if (enough !== undefined) return [enough];
  for (const id of mine.reverse()) {
    plays.push({ by: '', card: id, side: 'hero', plus: (CARDS[id] as { plus: number }).plus });
    used.push(id);
    if (beats(v.people, active, { ...f, plays })) return used;
  }
  return null;
}

function inMyFight(v: DibsView, me: string): Move | null {
  const f = v.fight!, p = v.people[me];
  if (f.closing) return null;
  if (f.offer) return f.offer.waited >= ASK_PATIENCE ? { type: 'unask' } : null;
  if (beats(v.people, me, f)) return { type: 'go' };
  const nap = of(v, me, 'twist').find((id) => (CARDS[id] as { plus: number }).plus < 0);
  if (nap !== undefined && beats(v.people, me, { ...f, foes: f.foes.map((x, i) => (i ? x : { ...x, twists: [...x.twists, nap] })) })) return { type: 'play', card: nap, foe: 0 };
  const pain = Math.max(...f.foes.map((x) => (p.rank > (critterOf(x.card).mercy ?? 0) ? painOf(critterOf(x.card).hurts, v, me) : 0)));
  const boosts = boostsToWin(v, me, me), winning = p.rank + ranksFor(f.foes) >= TOP_RANK;
  if (boosts && (boosts.length === 1 || winning || pain + f.prize * 2 >= boosts.length * 3)) return { type: 'play', card: boosts[0], side: 'hero' };
  if (!f.helper && !winning && !f.foes.some((x) => critterOf(x.card).rule === 'alone')) {
    const helper = v.order.filter((x) => x !== me && !f.declined.includes(x) && beats(v.people, me, { ...f, helper: x })).sort((a, b) => v.people[a].rank - v.people[b].rank)[0];
    if (helper) return { type: 'ask', target: helper, share: Math.max(1, Math.floor(f.prize / 2)) };
  }
  if (boosts) return { type: 'play', card: boosts[0], side: 'hero' };
  return { type: 'run' };
}

/** Whether to spoil somebody else's fight, and with what. */
function meddle(v: DibsView, me: string, active: string): Move | null {
  const f = v.fight!, rank = v.people[active].rank, after = rank + ranksFor(f.foes);
  if (f.helper === me || after < DANGER || (after < TOP_RANK && chance(v, me, f.plays.length) >= 45)) return null;
  const { hero, foe } = sidesOf(v.people, active, f);
  // Someone Stubborn wins ties, so stopping them takes one more.
  const gap = hero - foe + (quirkOf(v.people[active]) === 'stubborn' ? 1 : 0);
  const options: { move: Move; power: number }[] = [
    ...of(v, me, 'boost').map((id) => ({ move: { type: 'play', card: id, side: 'foe' }, power: (CARDS[id] as { plus: number }).plus })),
    ...of(v, me, 'twist').map((id) => ({ move: { type: 'play', card: id, foe: 0 }, power: (CARDS[id] as { plus: number }).plus })),
    ...of(v, me, 'company').slice(0, 1).flatMap((id) => of(v, me, 'critter').map((critter) => ({ move: { type: 'play', card: id, critter }, power: critterOf(critter).str }))),
    ...of(v, me, 'mishap').filter((id) => !isNextFight(CARDS[id])).map((id) => {
      const c = CARDS[id], ranks = c.type === 'mishap' ? c.hurts.reduce((n, h) => n + (h.do === 'ranks' ? h.n : 0), 0) : 0;
      const best = Math.max(0, ...v.people[active].gear.map((g) => gearOf(g).plus));
      const loses = c.type === 'mishap' && c.hurts.some((h) => h.do === 'hand-down' || (h.do === 'lose' && h.what === 'best'));
      return { move: { type: 'play', card: id, target: active }, power: ranks + (loses ? best : 0) };
    }),
  ].filter((o) => o.power > 0).sort((a, b) => a.power - b.power);
  const enough = options.find((o) => o.power >= gap);
  if (enough) return enough.move;
  // To stop the winning fight, spend everything if that adds up. Otherwise don't waste it.
  return options.length && after >= TOP_RANK && options.reduce((n, o) => n + o.power, 0) >= gap ? options.at(-1)!.move : null;
}

function answer(v: DibsView, me: string, active: string): Move {
  const f = v.fight!, wins = beats(v.people, active, { ...f, helper: me }), after = v.people[active].rank + ranksFor(f.foes);
  const yes = wins && after < TOP_RANK && f.offer!.share >= 1 && (after < TOP_RANK - 1 || v.people[me].rank >= v.people[active].rank);
  return { type: 'answer', yes };
}

/** What this seat wants to do right now, or null to wait. Depends only on the view, so every server comes to the same answer. */
export function plan(v: DibsView, me: string): Move | null {
  const active = v.order[v.turn], p = v.people[me];
  if (v.winner || !p) return null;
  if (v.phase === 'setup') {
    if (v.ready.includes(me)) return null;
    const next = dress(v, me);
    return next?.type === 'play' ? next : { type: 'ready' };
  }
  if (v.phase === 'run') {
    if (v.chases[0]?.player !== me) return null;
    const exit = of(v, me, 'exit')[0], mine = v.chases.filter((x) => x.player === me);
    const risk = mine.reduce((n, x) => n + painOf(critterOf(x.foe.card).hurts, v, me) * Math.min(1, Math.max(0, (ESCAPE_ON - 1 - escapeBonus(p, x.foe)) / 6)), 0);
    return exit !== undefined && risk >= 2 ? { type: 'play', card: exit } : { type: 'run' };
  }
  if (v.phase === 'fight' && v.fight) {
    if (me === active) return inMyFight(v, me);
    if (v.fight.offer?.to === me) return answer(v, me, active);
    if (!v.fight.closing || v.fight.passed.includes(me)) return null;
    return meddle(v, me, active) ?? { type: 'pass' };
  }
  const deal = v.trades.find((t) => t.to === me);
  if (deal) return weigh(v, me, deal);
  if (me !== active) return null;
  // Slow down whoever is about to win before taking a turn.
  const leader = v.order.filter((x) => x !== me).sort((a, b) => v.people[b].rank - v.people[a].rank)[0];
  const hex = of(v, me, 'mishap').map((id) => { const c = CARDS[id]; return { id, pain: c.type === 'mishap' ? painOf(c.hurts, v, leader) : 0 }; }).sort((a, b) => b.pain - a.pain)[0];
  if (hex && hex.pain >= 3 && v.phase === 'open' && (v.people[leader].rank >= DANGER || (v.people[leader].rank > p.rank && chance(v, me, 9) < 40))) return { type: 'play', card: hex.id, target: leader };
  const chore = tidy(v, me) ?? heist(v, me);
  if (chore) return chore;
  if (v.phase === 'open') return { type: 'open' };
  if (v.phase === 'choose') {
    const base = { plays: [], helper: null, jinx: p.jinx };
    const fight = of(v, me, 'critter').filter((id) => beats(v.people, me, { ...base, foes: [{ card: id, twists: [] }] })).sort((a, b) => prizeOf([{ card: b, twists: [] }]) - prizeOf([{ card: a, twists: [] }]))[0];
    return fight !== undefined ? { type: 'pick', card: fight } : { type: 'rummage' };
  }
  const over = Math.max(0, v.hand.length - handLimit(p));
  if (!v.offered) { const swap = pitch(v, me); if (swap) return swap; }
  // The table is riskier than a hand, but better than giving things away.
  let table = p;
  const aside = over ? v.hand.filter(canTable).sort((a, b) => keepValue(a, v, me) - keepValue(b, v, me)).filter((id) => { const ok = roomFor(table, id); if (ok) table = { ...table, stash: [...table.stash, id] }; return ok; }).slice(0, over) : [];
  if (aside.length) return { type: 'place', cards: aside };
  return { type: 'done', spare: [...v.hand].sort((a, b) => keepValue(a, v, me) - keepValue(b, v, me)).slice(0, over) };
}

export const dibsBot = {
  wait(v: DibsView, me: string, _turn: string | null): number | null {
    if (v.fight?.offer && v.order[v.turn] === me) return Math.max(0, ASK_PATIENCE - v.fight.offer.waited) + 50;
    const move = plan(v, me);
    if (!move) return null;
    // Everyone sets up at once, so nobody should have to sit and watch.
    if (v.phase === 'setup') return 500 + (chance(v, me, 3) % 4) * 60;
    // Long enough to read a new critter, quick when it's only saying no.
    const speed: Record<string, number> = { pass: 700, answer: 1800, go: 2000, run: 2200, open: 1600, ask: 2200, done: 1300, pick: 1800, trade: 2500, steal: 2000, offer: 1800 };
    return (speed[move.type] ?? 1300) + (chance(v, me, 3) % 4) * 100;
  },
  move: (v: DibsView, me: string): Move => (v.fight?.offer && v.order[v.turn] === me ? { type: 'unask' } : plan(v, me) ?? { type: 'pass' }),
};

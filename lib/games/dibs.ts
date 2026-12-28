import { CARDS, costOf, hurtsText, isLoot, LOCKER, LOOT, withA, type Card, type Critter, type Gear, type Hurt, type JobId, type QuirkId, isNextFight } from './dibs-cards.ts';
import { GameError, type GameDef, type Result, type Rng } from './types.ts';

export const TOP_RANK = 10;
export const HAND_LIMIT = 5;
/** How long the others get to interfere once someone goes for the win. */
export const WINDOW_MS = 20_000;
const START_EACH = 4, SCRAPPY_THROWS = 2;
/** Far more than a game ever reaches, so the whole story stays readable. */
const LOG_SIZE = 3000;
export const STEAL_ON = 4;

export type Person = { rank: number; job: number | null; quirk: number | null; gear: number[];
  /** Loot set out on the table: safe from the hand limit, but not from a Magpie. */
  stash: number[]; hand: number[]; jinx: number; out: boolean };
export type Foe = { card: number; twists: number[] };
export type Laid = { card: number; by: string; side: 'hero' | 'foe' };
export type Fight = {
  foes: Foe[];
  /** One-shots and thrown cards, with the side they were played on. */
  plays: { by: string; card: number; side: 'hero' | 'foe'; plus: number }[];
  /** Every card played on this fight, in order, for laying out on the table. Some of these are already in the discards. */
  shown?: Laid[];
  throws: number; jinx: number; helper: string | null;
  /** Loot promised to the helper. */
  share: number;
  offer: { to: string; share: number; at: number } | null;
  declined: string[];
  /** Set while the others decide whether to interfere. */
  closes: number | null; passed: string[];
};
export type Chase = { player: string; foe: Foe };
/** An offer waiting for an answer. Everyone can have one open at a time. */
export type Trade = { from: string; to: string; give: number[]; want: number[] };
export type LogEntry = { n: number; text: string; turn?: true };
export type State = {
  order: string[]; people: Record<string, Person>; turn: number; turnNo: number;
  /** setup: everyone gets dressed at once, before the first turn. open: before opening a unit. choose: no fight yet, so pick one or rummage. end: pack up. */
  phase: 'setup' | 'open' | 'choose' | 'fight' | 'run' | 'end';
  /** Who has finished setting up. */
  ready: string[];
  fight: Fight | null; chases: Chase[]; luckUsed: string[];
  locker: number[]; loot: number[]; lockerOut: number[]; lootOut: number[];
  opened: number | null; roll: { player: string; die: number; total: number; ok: boolean; n: number; steal?: true } | null;
  trades: Trade[];
  /** Whether the active player has tried to steal, and offered a trade, this turn. */
  stole: boolean; offered: boolean;
  winner: string | null; reason: string; log: LogEntry[];
};
export type DibsView = Omit<State, 'people' | 'locker' | 'loot' | 'fight'> & {
  people: Record<string, Omit<Person, 'hand'> & { count: number }>;
  hand: number[]; lockerLeft: number; lootLeft: number;
  fight: (Omit<Fight, 'offer' | 'closes' | 'shown'> & { shown: Laid[]; offer: { to: string; share: number; waited: number } | null; closing: boolean; hero: number; foe: number; prize: number }) | null;
};

const card = (id: number): Card => CARDS[id];
export const critterOf = (id: number) => CARDS[id] as Critter;
export const gearOf = (id: number) => CARDS[id] as Gear;
type Traits = Pick<Person, 'job' | 'quirk' | 'gear' | 'rank'>;
export const jobOf = (p: Pick<Person, 'job'>): JobId | null => { const c = p.job === null ? null : card(p.job); return c?.type === 'job' ? c.job : null; };
export const quirkOf = (p: Pick<Person, 'quirk'>): QuirkId | null => { const c = p.quirk === null ? null : card(p.quirk); return c?.type === 'quirk' ? c.quirk : null; };
export const canUse = (p: Traits, g: Gear) => !g.only || jobOf(p) === g.only || quirkOf(p) === g.only;
export const gearPlus = (p: Traits) => p.gear.reduce((sum, id) => sum + gearOf(id).plus + (gearOf(id).bulky && jobOf(p) === 'mover' ? 1 : 0), 0);
export const strengthOf = (p: Traits) => p.rank + gearPlus(p);
export const pawnPrice = (p: Traits) => (jobOf(p) === 'auctioneer' ? 700 : 1000);
export const handLimit = (p: Traits) => (quirkOf(p) === 'nosy' ? 7 : HAND_LIMIT);

/** What this person brings to a fight against these critters. */
function powerIn(p: Traits, foes: Foe[]): number {
  const cards = foes.map((f) => critterOf(f.card)), job = jobOf(p), meets = (tag: string) => cards.some((c) => c.tag === tag);
  const expert = (job === 'exterminator' && meets('pest')) || (job === 'ghostsitter' && meets('haunted')) || (job === 'repair' && meets('machine'));
  return (cards.some((c) => c.rule === 'rankless') ? 0 : p.rank) + (cards.some((c) => c.rule === 'gearless') ? 0 : gearPlus(p)) + (expert ? 4 : 0);
}
export const foeStrength = (foe: Foe) => Math.max(1, critterOf(foe.card).str + foe.twists.reduce((sum, id) => sum + (card(id) as { plus: number }).plus, 0));
/** Both sides of a fight. Works from what everyone can see, so the bots can use it to think ahead. */
export function sidesOf(people: Record<string, Traits>, active: string, f: Pick<Fight, 'foes' | 'plays' | 'helper' | 'jinx'>): { hero: number; foe: number } {
  const team = [active, ...(f.helper ? [f.helper] : [])].map((id) => people[id]);
  const played = (side: string) => f.plays.reduce((sum, x) => sum + (x.side === side ? x.plus : 0), 0);
  const grudges = f.foes.reduce((sum, { card: id }) => {
    const { foe } = critterOf(id);
    return sum + (foe && team.some((p) => (foe.who === 'jobless' ? p.job === null : jobOf(p) === foe.who || quirkOf(p) === foe.who)) ? foe.plus : 0);
  }, 0);
  return { hero: team.reduce((sum, p) => sum + powerIn(p, f.foes), 0) - f.jinx + played('hero'), foe: f.foes.reduce((sum, x) => sum + foeStrength(x), 0) + grudges + played('foe') };
}
export const beats = (people: Record<string, Traits>, active: string, f: Pick<Fight, 'foes' | 'plays' | 'helper' | 'jinx'>) => {
  const { hero, foe } = sidesOf(people, active, f);
  return hero > foe || (hero === foe && quirkOf(people[active]) === 'stubborn');
};
export const prizeOf = (foes: Foe[]) => foes.reduce((sum, f) => sum + critterOf(f.card).loot + f.twists.reduce((n, id) => n + (card(id) as { loot: number }).loot, 0), 0);
export const ranksFor = (foes: Foe[]) => foes.reduce((sum, f) => sum + critterOf(f.card).ranks, 0);
export const escapeBonus = (p: Traits, foe: Foe) => p.gear.reduce((sum, id) => sum + (gearOf(id).escape ?? 0), 0) + (quirkOf(p) === 'jumpy' ? 2 : 0) + (critterOf(foe.card).speed ?? 0);
export const ESCAPE_ON = 5;

/** Anything with a price can go on the table, used or set aside. Everything else stays in your hand. */
export const canTable = (id: number) => costOf(id) > 0;
const isBulky = (id: number) => { const c = card(id); return c.type === 'gear' && !!c.bulky; };
/** The bulky things someone has out, not counting this card. Only a Mover may have more than one. */
export const bulkyOut = (p: Pick<Person, 'gear' | 'stash'>, except?: number) => [...p.gear, ...p.stash].filter((id) => id !== except && isBulky(id));
export const roomFor = (p: Pick<Person, 'gear' | 'stash' | 'job'>, id: number) => !isBulky(id) || jobOf(p) === 'mover' || !bulkyOut(p, id).length;

/** What gets set aside when this goes on. */
export function clashes(p: Traits, id: number): number[] {
  const g = gearOf(id), off = new Set<number>();
  if (g.slot === 'hands') {
    let free = 2 - p.gear.filter((x) => !off.has(x)).reduce((sum, x) => sum + (gearOf(x).hands ?? 0), 0);
    // The weakest thing you're holding goes first.
    for (const x of p.gear.filter((y) => gearOf(y).hands && !off.has(y)).sort((a, b) => gearOf(a).plus - gearOf(b).plus)) {
      if (free >= g.hands!) break;
      off.add(x);
      free += gearOf(x).hands!;
    }
  } else if (g.slot !== 'extra') p.gear.filter((x) => gearOf(x).slot === g.slot).forEach((x) => off.add(x));
  return [...off];
}

function shuffle(cards: number[], rng: Rng): number[] {
  const a = [...cards];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const say = (s: State, text: string, turn?: true) => { s.log = [...s.log, { n: (s.log.at(-1)?.n ?? 0) + 1, text, ...(turn && { turn }) }].slice(-LOG_SIZE); };
const activeOf = (s: State) => s.order[s.turn];
const at = (id: string) => `{${id}}`;
const title = (id: number) => `[${card(id).name}]`;
const named = (id: number) => (card(id).type === 'job' ? withA(card(id).name).replace(card(id).name, title(id)) : title(id));
const list = (ids: number[]) => ids.map(title).join(', ') || 'nothing';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function toss(s: State, ...ids: number[]) {
  for (const id of ids) (isLoot(id) ? s.lootOut : s.lockerOut).push(id);
}
/** Takes a card from someone's hand or table, wherever it is. */
function spend(p: Person, id: number) { drop(p.stash.includes(id) ? p.stash : p.hand, id); }
/** Undefined when every card of that kind is in someone's hands. */
function draw(s: State, from: 'locker' | 'loot', rng: Rng): number | undefined {
  const pile = from === 'loot' ? 'lootOut' : 'lockerOut';
  if (!s[from].length) {
    s[from] = shuffle(s[pile], rng);
    s[pile] = [];
  }
  return s[from].pop();
}
function deal(s: State, player: string, from: 'locker' | 'loot', n: number, rng: Rng): number {
  let got = 0;
  for (; got < n; got++) {
    const id = draw(s, from, rng);
    if (id === undefined) break;
    s.people[player].hand.push(id);
  }
  return got;
}
function drop(list: number[], id: number) {
  const i = list.indexOf(id);
  if (i < 0) throw new GameError('You don’t have that card.');
  list.splice(i, 1);
}
/** Takes these cards off someone's table. */
function shed(p: Person, ids: number[]) {
  p.gear = p.gear.filter((id) => !ids.includes(id));
  p.stash = p.stash.filter((id) => !ids.includes(id));
}
/** Sets aside anything the wearer can no longer use, after losing a job or quirk. */
function refit(s: State, player: string) {
  const p = s.people[player];
  const off = p.gear.filter((id) => !canUse(p, gearOf(id)));
  p.gear = p.gear.filter((id) => !off.includes(id));
  p.stash.push(...off);
  if (jobOf(p) === 'mover') return;
  // Nobody else can hang on to a second bulky item. The best one they can still use stays.
  const extra = bulkyOut(p).sort((a, b) => Number(p.gear.includes(b)) - Number(p.gear.includes(a)) || byValue(a, b)).slice(1);
  if (!extra.length) return;
  shed(p, extra);
  toss(s, ...extra);
  say(s, `${at(player)} couldn’t carry ${list(extra)} without a Mover’s back.`);
}
const plusOf = (id: number) => (card(id).type === 'gear' ? gearOf(id).plus : 0);
const byValue = (a: number, b: number) => plusOf(b) - plusOf(a) || costOf(b) - costOf(a);

function suffer(s: State, player: string, hurts: Hurt[], rng: Rng) {
  const p = s.people[player];
  const loseGear = (ids: number[]) => {
    shed(p, ids);
    toss(s, ...ids);
    if (ids.length) say(s, `${at(player)} lost ${ids.map(title).join(' and ')}.`);
  };
  for (const h of hurts) {
    if (h.do === 'ranks') {
      const n = Math.min(h.n, p.rank - 1);
      p.rank -= n;
      if (n) say(s, `${at(player)} dropped to rank ${p.rank}.`);
    } else if (h.do === 'lose') {
      // Best, worst and bulky look at the whole table. The rest only at what's being worn or held.
      const sorted = [...p.gear].sort(byValue), all = [...p.gear, ...p.stash].sort(byValue);
      loseGear(h.what === 'best' ? all.slice(0, 1) : h.what === 'worst' ? all.slice(-1) : h.what === 'bulky' ? all.filter(isBulky).slice(0, 1) : sorted.filter((id) => gearOf(id).slot === h.what));
    } else if (h.do === 'hand') {
      const lost = shuffle(p.hand, rng).slice(0, h.n);
      p.hand = p.hand.filter((id) => !lost.includes(id));
      toss(s, ...lost);
      if (lost.length) say(s, `${at(player)} lost ${plural(lost.length, 'card')} from hand.`);
    } else if (h.do === 'job' || h.do === 'quirk') {
      const id = p[h.do];
      if (id === null) continue;
      p[h.do] = null;
      toss(s, id);
      say(s, `${at(player)} is no longer ${named(id)}.`);
      refit(s, player);
    } else if (h.do === 'jinx') {
      say(s, `${at(player)} got jinxed: −${h.n} strength next fight.`);
      p.jinx += h.n;
    } else if (h.do === 'hand-down') {
      const best = [...p.gear, ...p.stash].sort(byValue)[0], to = s.order.filter((x) => x !== player).sort((a, b) => s.people[a].rank - s.people[b].rank)[0];
      if (best === undefined) continue;
      shed(p, [best]);
      s.people[to].hand.push(best);
      say(s, `${at(player)} gave ${title(best)} to ${at(to)}.`);
    } else {
      // Everyone else grabs one thing on the way past, starting with whoever is furthest behind.
      const pile = shuffle([...p.gear, ...p.stash, ...p.hand], rng);
      p.gear = [];
      p.stash = [];
      p.hand = [];
      p.out = true;
      say(s, `${at(player)} got cleaned out.`);
      for (const x of s.order.filter((o) => o !== player).sort((a, b) => s.people[a].rank - s.people[b].rank)) {
        const id = pile.pop();
        if (id !== undefined) s.people[x].hand.push(id);
      }
      toss(s, ...pile);
    }
  }
}
/** A mishap lands on someone, unless their warranty covers it. */
function mishap(s: State, player: string, id: number, rng: Rng) {
  const c = card(id), p = s.people[player], cover = p.gear.find((g) => gearOf(g).guard === 'mishap');
  if (c.type !== 'mishap') return;
  toss(s, id);
  if (cover !== undefined) {
    p.gear = p.gear.filter((g) => g !== cover);
    toss(s, cover);
    return say(s, `${title(cover)} covered ${at(player)}. Nothing happened.`);
  }
  suffer(s, player, c.hurts, rng);
}

function gain(s: State, player: string, n: number, byFight: boolean) {
  const p = s.people[player];
  p.rank = Math.min(p.rank + n, byFight ? TOP_RANK : TOP_RANK - 1);
  if (p.rank < TOP_RANK) return;
  s.winner = player;
  s.reason = `reached rank ${TOP_RANK}`;
}
function startFight(s: State, id: number) {
  const me = s.people[activeOf(s)];
  s.phase = 'fight';
  s.fight = { foes: [{ card: id, twists: [] }], plays: [], throws: 0, jinx: me.jinx, helper: null, share: 0, offer: null, declined: [], closes: null, passed: [] };
  me.jinx = 0;
}
/** Anything that changes a fight hands the decision back to the player whose fight it is. */
const lay = (f: Fight, id: number, by: string, side: Laid['side']) => { f.shown = [...(f.shown ?? []), { card: id, by, side }]; };
const reopen = (f: Fight) => { f.closes = null; f.passed = []; };
function packFight(s: State) {
  const f = s.fight!;
  toss(s, ...f.foes.flatMap((x) => [x.card, ...x.twists]), ...f.plays.map((x) => x.card));
  s.fight = null;
}
function win(s: State, rng: Rng) {
  const f = s.fight!, me = activeOf(s), prize = prizeOf(f.foes), ranks = ranksFor(f.foes), { helper } = f;
  const names = f.foes.map((x) => title(x.card)).join(' and ');
  const share = helper ? Math.min(f.share, prize) : 0;
  packFight(s);
  s.phase = 'end';
  say(s, `${at(me)} beat ${names}${helper ? ` with help from ${at(helper)}` : ''}: ${plural(ranks, 'rank')}, ${prize} loot.`);
  gain(s, me, ranks, true);
  if (s.winner) return;
  deal(s, me, 'loot', prize - share, rng);
  if (helper) deal(s, helper, 'loot', share + (quirkOf(s.people[helper]) === 'neighborly' ? 1 : 0), rng);
}
function settle(s: State, rng: Rng) {
  if (beats(s.people, activeOf(s), s.fight!)) win(s, rng);
  else flee(s);
}
function flee(s: State) {
  const f = s.fight!, team = [activeOf(s), ...(f.helper ? [f.helper] : [])];
  s.chases = team.flatMap((player) => f.foes.filter((x) => s.people[player].rank > (critterOf(x.card).mercy ?? 0)).map((foe) => ({ player, foe })));
  say(s, `${team.map(at).join(' and ')} ran for it.${s.chases.length ? '' : ' Nothing gave chase.'}`);
  s.phase = 'run';
  s.luckUsed = [];
  s.roll = null;
  if (!s.chases.length) endRun(s);
}
function endRun(s: State) {
  s.chases = [];
  packFight(s);
  s.phase = 'end';
}
function runOnce(s: State, rng: Rng) {
  const { player, foe } = s.chases[0], p = s.people[player], c = critterOf(foe.card);
  const roll = () => {
    const die = rng(6) + 1, total = die + escapeBonus(p, foe);
    s.roll = { player, die, total, ok: total >= ESCAPE_ON, n: (s.roll?.n ?? 0) + 1 };
    return s.roll.ok;
  };
  let ok = roll();
  if (!ok && quirkOf(p) === 'lucky' && !s.luckUsed.includes(player)) {
    s.luckUsed.push(player);
    say(s, `${at(player)} got lucky and rolled again.`);
    ok = roll();
  }
  s.chases.shift();
  const cover = p.gear.find((g) => gearOf(g).guard === 'escape');
  if (ok) say(s, `${at(player)} rolled ${s.roll!.total} and got away from ${title(foe.card)}.`);
  else if (cover !== undefined) {
    p.gear = p.gear.filter((g) => g !== cover);
    toss(s, cover);
    say(s, `${title(foe.card)} caught ${title(cover)} instead of ${at(player)}.`);
  } else {
    say(s, `${at(player)} rolled ${s.roll!.total}. ${title(foe.card)} caught up. ${hurtsText(c.hurts)}`);
    suffer(s, player, c.hurts, rng);
    // There's nothing left to take from someone who's been cleaned out.
    if (p.out) s.chases = s.chases.filter((x) => x.player !== player);
  }
  if (!s.chases.length) endRun(s);
}

function beginTurn(s: State, rng: Rng) {
  const me = activeOf(s), p = s.people[me];
  s.phase = 'open';
  s.opened = null;
  s.roll = null;
  s.stole = false;
  s.offered = false;
  s.turnNo += 1;
  say(s, `Turn ${s.turnNo}: ${at(me)}`, true);
  if (!p.out) return;
  p.out = false;
  deal(s, me, 'locker', START_EACH, rng);
  deal(s, me, 'loot', START_EACH, rng);
  say(s, `${at(me)} started over with a fresh hand.`);
}
/** Cards over the limit go to whoever is furthest behind, or in the bin if that's you. */
function endTurn(s: State, spare: number[], rng: Rng) {
  const me = activeOf(s), p = s.people[me];
  if (spare.length) {
    spare.forEach((id) => drop(p.hand, id));
    const low = Math.min(...s.order.map((x) => s.people[x].rank)), behind = s.order.filter((x) => s.people[x].rank === low);
    if (behind.includes(me)) {
      toss(s, ...spare);
      say(s, `${at(me)} threw away ${plural(spare.length, 'card')}.`);
    } else {
      spare.forEach((id, i) => s.people[behind[i % behind.length]].hand.push(id));
      say(s, `${at(me)} passed ${plural(spare.length, 'card')} down to ${behind.map(at).join(' and ')}.`);
    }
  }
  s.turn = (s.turn + 1) % s.order.length;
  beginTurn(s, rng);
}

/** Someone other than the active player still has to say whether they'll interfere. */
const waitingOn = (s: State) => (s.fight?.closes ? s.order.filter((x) => x !== activeOf(s) && !s.fight!.passed.includes(x)) : []);
const turn = (s: State): string | null => (s.winner || s.phase === 'setup' ? null : s.phase === 'run' ? s.chases[0].player : activeOf(s));
const timeLeft = (s: State) => (s.winner || !s.fight?.closes ? null : s.fight.closes - Date.now());

const holds = (p: Person, id: number) => p.hand.includes(id) || p.stash.includes(id) || p.gear.includes(id);
/** Offers fall through once either side no longer has what was on the table. */
function sweep(s: State): State {
  s.trades = s.winner ? [] : s.trades.filter((t) => s.people[t.from] && s.people[t.to] && t.give.every((id) => holds(s.people[t.from], id)) && t.want.every((id) => s.people[t.to].stash.includes(id) || s.people[t.to].gear.includes(id)));
  return s;
}
const act = (prev: State, player: string, action: any, rng: Rng): State => sweep(step(prev, player, action, rng));

function step(prev: State, player: string, action: any, rng: Rng): State {
  if (prev.winner) throw new GameError('The game is over.');
  if (!prev.order.includes(player)) throw new GameError('You are not in this game.');
  const s = structuredClone(prev), me = s.people[player], active = activeOf(s), mine = player === active, f = s.fight;
  const need = (ok: unknown, message: string) => { if (!ok) throw new GameError(message); };
  const begun = () => need(s.phase !== 'setup', 'Wait until everyone is ready.');
  const calm = () => { begun(); need(mine, 'Wait for your turn.'); need(s.phase !== 'fight' && s.phase !== 'run', 'Not in the middle of a fight.'); };
  const held = (): Card => { need(me.hand.includes(action.card) || me.stash.includes(action.card), 'You don’t have that card.'); return card(action.card); };
  /** Jobs, quirks and gear can also go on during setup, by everyone at once. */
  const dressing = () => (s.phase === 'setup' ? need(!s.ready.includes(player), 'You’ve already said you’re ready.') : calm());
  const peaceful = () => { begun(); need(s.phase !== 'fight' && s.phase !== 'run', 'Wait until the fight is over.'); };
  const loose = (v: unknown): number[] => { const ids = Array.isArray(v) ? [...new Set<number>(v)] : []; need(ids.every((id) => Number.isInteger(id) && id >= 0 && id < CARDS.length && canTable(id)), 'Only loot with a price can go on the table.'); return ids; };
  const other = (id: unknown) => { need(typeof id === 'string' && s.order.includes(id) && id !== player, 'Pick another player.'); return id as string; };

  switch (action?.type) {
    case 'ready': {
      need(s.phase === 'setup', 'The game has already started.');
      need(!s.ready.includes(player), 'You’ve already said you’re ready.');
      s.ready.push(player);
      say(s, `${at(player)} got ready.`);
      if (s.ready.length === s.order.length) beginTurn(s, rng);
      return s;
    }
    case 'open': {
      begun();
      need(mine && s.phase === 'open', 'You can’t open a unit right now.');
      const id = draw(s, 'locker', rng);
      s.phase = 'choose';
      if (id === undefined) return s;
      s.opened = id;
      const c = card(id);
      if (c.type === 'critter') {
        say(s, `${at(player)} opened a unit: ${title(id)}!`);
        startFight(s, id);
      } else if (c.type === 'mishap') {
        say(s, `${at(player)} opened a unit: ${title(id)}!`);
        mishap(s, player, id, rng);
      } else {
        say(s, `${at(player)} opened a unit and found ${title(id)}.`);
        me.hand.push(id);
      }
      return s;
    }
    case 'pick': {
      need(mine && s.phase === 'choose', 'You can’t pick a fight right now.');
      need(held().type === 'critter', 'Pick a critter from your hand.');
      drop(me.hand, action.card);
      say(s, `${at(player)} picked a fight with ${title(action.card)}.`);
      startFight(s, action.card);
      return s;
    }
    case 'rummage': {
      need(mine && s.phase === 'choose', 'You can’t rummage right now.');
      const n = deal(s, player, 'locker', jobOf(me) === 'locksmith' ? 2 : 1, rng);
      say(s, `${at(player)} rummaged and took ${plural(n, 'card')}.`);
      s.phase = 'end';
      return s;
    }
    case 'play': {
      const c = held(), id = action.card as number;
      switch (c.type) {
        case 'job': case 'quirk': {
          dressing();
          spend(me, id);
          const old = me[c.type];
          if (old !== null) toss(s, old);
          me[c.type] = id;
          say(s, `${at(player)} is now ${named(id)}.`);
          refit(s, player);
          return s;
        }
        case 'gear': {
          dressing();
          need(canUse(me, c), 'You need the right job or quirk to use that.');
          need(roomFor(me, id), 'You can only have one bulky item. Pawn, trade or bin the other one first.');
          const off = clashes(me, id);
          spend(me, id);
          me.gear = [...me.gear.filter((x) => !off.includes(x)), id];
          me.stash.push(...off);
          say(s, `${at(player)} put on ${title(id)}.`.replace('put on', c.slot === 'hands' || c.slot === 'extra' ? 'picked up' : 'put on'));
          return s;
        }
        case 'rank':
          calm();
          need(me.rank < TOP_RANK - 1, 'You have to win a fight to reach rank 10.');
          spend(me, id);
          toss(s, id);
          gain(s, player, 1, false);
          say(s, `${at(player)} used ${title(id)} and reached rank ${me.rank}.`);
          return s;
        case 'haul':
          calm();
          spend(me, id);
          toss(s, id);
          say(s, `${at(player)} played ${title(id)} and drew ${deal(s, player, 'loot', c.n, rng)} loot.`);
          return s;
        case 'swipe': {
          calm();
          const to = other(action.target);
          need(me.rank < TOP_RANK - 1, 'You have to win a fight to reach rank 10.');
          need(s.people[to].rank > 1, 'They have no rank to take.');
          spend(me, id);
          toss(s, id);
          s.people[to].rank -= 1;
          gain(s, player, 1, false);
          say(s, `${at(player)} took a rank from ${at(to)} with ${title(id)}.`);
          return s;
        }
        case 'mishap': {
          begun();
          need(typeof action.target === 'string' && s.order.includes(action.target), 'Pick who it happens to.');
          need(s.phase !== 'run', 'Wait until everyone has stopped running.');
          need(!f || !isNextFight(c) || (action.target !== active && action.target !== f.helper), 'They’re in a fight already. That’s for their next one.');
          spend(me, id);
          say(s, `${at(player)} played ${title(id)} on ${at(action.target)}.`);
          if (f && (action.target === active || action.target === f.helper)) lay(f, id, player, 'hero');
          mishap(s, action.target, id, rng);
          if (f) reopen(f);
          return s;
        }
        case 'twist': case 'boost': case 'company': {
          if (!f || s.phase !== 'fight') throw new GameError('Save that for a fight.');
          if (c.type === 'boost') {
            need(action.side === 'hero' || action.side === 'foe', 'Pick a side.');
            spend(me, id);
            f.plays.push({ by: player, card: id, side: action.side, plus: c.plus });
            lay(f, id, player, action.side);
            say(s, `${at(player)} used ${title(id)} to help ${action.side === 'hero' ? (mine ? 'win the fight' : at(active)) : 'the other side'}: +${c.plus}.`);
          } else if (c.type === 'twist') {
            const foe = f.foes[action.foe ?? 0];
            need(foe, 'Pick a critter in the fight.');
            spend(me, id);
            foe.twists.push(id);
            lay(f, id, player, 'foe');
            say(s, `${at(player)} played ${title(id)} on ${title(foe.card)}: ${c.plus < 0 ? '−' : '+'}${Math.abs(c.plus)}.`);
          } else {
            need(me.hand.includes(action.critter) && card(action.critter).type === 'critter', 'Pick a critter from your hand to add.');
            spend(me, id);
            drop(me.hand, action.critter);
            toss(s, id);
            f.foes.push({ card: action.critter, twists: [] });
            lay(f, id, player, 'foe');
            say(s, `${at(player)} played ${title(id)}: ${title(action.critter)} joined the fight.`);
            // Some critters only take on one person at a time.
            if (f.helper && critterOf(action.critter).rule === 'alone') {
              say(s, `${at(f.helper)} had to step back.`);
              f.helper = null;
              f.share = 0;
            }
            if (critterOf(action.critter).rule === 'alone') f.offer = null;
          }
          reopen(f);
          return s;
        }
        case 'exit':
          need(s.phase === 'run' && s.chases[0].player === player, 'Save that for when you have to run.');
          spend(me, id);
          toss(s, id);
          say(s, `${at(player)} got away clean with ${title(id)}.`);
          s.chases = s.chases.filter((x) => x.player !== player);
          if (!s.chases.length) endRun(s);
          return s;
        default:
          throw new GameError(s.phase === 'choose' && mine ? 'Use “Pick a fight” for that.' : 'You can’t play that right now.');
      }
    }
    case 'stow': {
      dressing();
      drop(me.gear, action.card);
      me.stash.push(action.card);
      say(s, `${at(player)} set ${title(action.card)} aside on the table.`);
      return s;
    }
    case 'place': {
      calm();
      const ids = loose(action.cards);
      need(ids.length && ids.every((id) => me.hand.includes(id)), 'Pick loot from your hand.');
      for (const id of ids) {
        need(roomFor(me, id), 'You can only have one bulky item on the table.');
        drop(me.hand, id);
        me.stash.push(id);
      }
      say(s, `${at(player)} put ${list(ids)} on the table.`);
      return s;
    }
    case 'bin': {
      calm();
      need(me.gear.includes(action.card) || me.stash.includes(action.card), 'That isn’t on your table.');
      shed(me, [action.card]);
      toss(s, action.card);
      say(s, `${at(player)} threw away ${title(action.card)}.`);
      return s;
    }
    case 'steal': {
      calm();
      const from = other(action.target);
      need(jobOf(me) === 'magpie', 'Only a Magpie can do that.');
      need(!s.stole, 'You’ve already tried to steal this turn.');
      need(s.people[from].stash.includes(action.card), 'That isn’t set aside on their table.');
      need(roomFor(me, action.card), 'You can’t carry a second bulky item.');
      const die = rng(6) + 1, ok = die >= STEAL_ON;
      s.stole = true;
      s.roll = { player, die, total: die, ok, n: (s.roll?.n ?? 0) + 1, steal: true };
      if (ok) {
        drop(s.people[from].stash, action.card);
        me.stash.push(action.card);
        say(s, `${at(player)} rolled ${die} and stole ${title(action.card)} from ${at(from)}.`);
      } else {
        say(s, `${at(player)} rolled ${die} and got caught reaching for ${title(action.card)}.`);
        suffer(s, player, [{ do: 'hand', n: 1 }], rng);
      }
      return s;
    }
    case 'offer': {
      peaceful();
      const to = other(action.target), give = loose(action.give), want = loose(action.want), them = s.people[to];
      need(give.length + want.length > 0, 'Pick something to trade.');
      need(give.every((id) => holds(me, id)), 'You don’t have all of that.');
      need(want.every((id) => them.stash.includes(id) || them.gear.includes(id)), 'You can only ask for what they have in use or on the table.');
      s.trades = [...s.trades.filter((t) => t.from !== player), { from: player, to, give, want }];
      if (mine) s.offered = true;
      say(s, `${at(player)} offered ${at(to)} a trade.`);
      return s;
    }
    case 'withdraw': {
      need(s.trades.some((t) => t.from === player), 'You have no offer out.');
      s.trades = s.trades.filter((t) => t.from !== player);
      say(s, `${at(player)} took back an offer.`);
      return s;
    }
    case 'trade': {
      const t = s.trades.find((x) => x.from === action.from && x.to === player);
      if (!t) throw new GameError('That offer is gone.');
      // A changed offer must not be accepted by someone still looking at the old one.
      need(String(action.give) === String(t.give) && String(action.want) === String(t.want), 'They changed the offer. Take another look.');
      s.trades = s.trades.filter((x) => x !== t);
      if (action.yes !== true) {
        say(s, `${at(player)} turned down a trade with ${at(t.from)}.`);
        return s;
      }
      peaceful();
      const them = s.people[t.from], take = (p: Person, id: number) => drop([p.gear, p.stash, p.hand].find((x) => x.includes(id)) ?? p.hand, id);
      t.give.forEach((id) => take(them, id));
      t.want.forEach((id) => take(me, id));
      me.stash.push(...t.give);
      them.stash.push(...t.want);
      for (const [who, got] of [[player, t.give], [t.from, t.want]] as const) for (const id of got) need(roomFor(s.people[who], id), 'That would leave someone with two bulky items.');
      say(s, `${at(t.from)} traded ${list(t.give)} to ${at(player)} for ${list(t.want)}.`);
      return s;
    }
    case 'pawn': {
      calm();
      const ids: number[] = Array.isArray(action.cards) ? [...new Set<number>(action.cards)] : [], price = pawnPrice(me);
      need(ids.length && ids.every((id) => holds(me, id) && costOf(id) > 0), 'Pick things that are worth something.');
      const total = ids.reduce((sum, id) => sum + costOf(id), 0), ranks = Math.min(Math.floor(total / price), TOP_RANK - 1 - me.rank);
      need(me.rank < TOP_RANK - 1, 'You have to win a fight to reach rank 10.');
      need(ranks > 0, `A rank costs $${price.toLocaleString('en')}. That’s only $${total.toLocaleString('en')}.`);
      me.hand = me.hand.filter((id) => !ids.includes(id));
      me.gear = me.gear.filter((id) => !ids.includes(id));
      me.stash = me.stash.filter((id) => !ids.includes(id));
      toss(s, ...ids);
      gain(s, player, ranks, false);
      say(s, `${at(player)} pawned ${plural(ids.length, 'thing')} for $${total.toLocaleString('en')} and reached rank ${me.rank}.`);
      return s;
    }
    case 'throw': {
      need(mine && f && s.phase === 'fight', 'Save that for your own fight.');
      need(quirkOf(me) === 'scrappy', 'Only someone Scrappy can do that.');
      need(f!.throws < SCRAPPY_THROWS, 'That’s enough throwing for one fight.');
      need(me.hand.includes(action.card), 'Throw something from your hand.');
      drop(me.hand, action.card);
      f!.throws += 1;
      f!.plays.push({ by: player, card: action.card, side: 'hero', plus: 2 });
      lay(f!, action.card, player, 'hero');
      say(s, `${at(player)} threw a card for +2.`);
      reopen(f!);
      return s;
    }
    case 'ask': {
      if (!mine || !f || s.phase !== 'fight') throw new GameError('You can only ask for help in your own fight.');
      const to = other(action.target), prize = prizeOf(f.foes);
      need(!f.helper, 'You already have help.');
      need(!f.foes.some((x) => critterOf(x.card).rule === 'alone'), 'Nobody can help with this one.');
      need(Number.isInteger(action.share) && action.share >= 0 && action.share <= prize, `Offer between 0 and ${prize} loot.`);
      f.offer = { to, share: action.share, at: Date.now() };
      reopen(f);
      say(s, `${at(player)} asked ${at(to)} for help, for ${action.share} loot.`);
      return s;
    }
    case 'unask': {
      if (!mine || !f?.offer) throw new GameError('You haven’t asked anyone.');
      f.declined.push(f.offer.to);
      say(s, `${at(player)} stopped waiting for ${at(f.offer.to)}.`);
      f.offer = null;
      return s;
    }
    case 'answer': {
      if (f?.offer?.to !== player) throw new GameError('Nobody is asking you for help.');
      if (action.yes === true) {
        f.helper = player;
        f.share = f.offer.share;
        say(s, `${at(player)} agreed to help.`);
      } else {
        f.declined.push(player);
        say(s, `${at(player)} said no.`);
      }
      f.offer = null;
      reopen(f);
      return s;
    }
    case 'go': {
      if (!mine || !f || s.phase !== 'fight') throw new GameError('There is nothing to fight.');
      need(!f.closes, 'Give the others a moment.');
      need(!f.offer, 'Wait for an answer first.');
      need(beats(s.people, player, f), 'You aren’t strong enough yet.');
      say(s, `${at(player)} went for the win.`);
      f.closes = Date.now() + WINDOW_MS;
      f.passed = [];
      return s;
    }
    case 'pass': {
      if (!f || !waitingOn(s).includes(player)) throw new GameError('There is nothing to let go.');
      f.passed.push(player);
      if (!waitingOn(s).length) settle(s, rng);
      return s;
    }
    case 'run': {
      if (s.phase === 'run') {
        need(s.chases[0].player === player, 'It’s not your turn to run.');
        runOnce(s, rng);
        return s;
      }
      if (!mine || !f) throw new GameError('There is nothing to run from.');
      need(!beats(s.people, player, f), 'You’re winning this one.');
      f.offer = null;
      flee(s);
      return s;
    }
    case 'done': {
      need(mine && s.phase === 'end', 'You can’t end your turn yet.');
      const spare: number[] = Array.isArray(action.spare) ? [...new Set<number>(action.spare)] : [], over = Math.max(0, me.hand.length - handLimit(me));
      need(spare.length === over && spare.every((id) => me.hand.includes(id)), over ? `Pick ${plural(over, 'card')} to let go of.` : 'You can keep all of these.');
      endTurn(s, spare, rng);
      return s;
    }
    case 'end': // Moves the game along when a bot gets stuck.
      need(turn(s) === player, 'Wait for your turn.');
      if (s.phase === 'open') return act(prev, player, { type: 'open' }, rng);
      if (s.phase === 'choose') return act(prev, player, { type: 'rummage' }, rng);
      if (s.phase === 'run') return act(prev, player, { type: 'run' }, rng);
      if (s.phase === 'end') endTurn(s, me.hand.slice(handLimit(me)), rng);
      else settle(s, rng);
      return s;
    default:
      throw new GameError('Unknown move.');
  }
}

const leave = (prev: State, player: string, rng: Rng): State => sweep(remove(prev, player, rng));
function remove(prev: State, player: string, rng: Rng): State {
  const s = structuredClone(prev), index = s.order.indexOf(player);
  if (s.winner || index < 0) return s;
  const wasActive = activeOf(s) === player, p = s.people[player];
  say(s, `${at(player)} left.`);
  toss(s, ...p.hand, ...p.gear, ...p.stash, ...[p.job, p.quirk].filter((x) => x !== null));
  if (wasActive && s.fight) packFight(s);
  s.order.splice(index, 1);
  delete s.people[player];
  s.chases = wasActive ? [] : s.chases.filter((x) => x.player !== player);
  if (s.order.length === 1) {
    if (s.fight) packFight(s);
    s.winner = s.order[0];
    s.reason = 'is the last one standing';
    return s;
  }
  if (s.phase === 'setup') {
    s.ready = s.ready.filter((x) => x !== player);
    s.turn = 0;
    if (s.ready.length === s.order.length) beginTurn(s, rng);
    return s;
  }
  if (index < s.turn) s.turn -= 1;
  if (wasActive) {
    s.turn %= s.order.length;
    beginTurn(s, rng);
    return s;
  }
  const f = s.fight;
  if (!f) return s;
  if (s.phase === 'run') {
    if (!s.chases.length) endRun(s);
    return s;
  }
  if (f.offer?.to === player) f.offer = null;
  if (f.helper === player) {
    f.helper = null;
    f.share = 0;
    reopen(f);
  } else if (f.closes && !waitingOn(s).length) settle(s, rng);
  return s;
}

export const dibs: GameDef<State> = {
  id: 'dibs',
  setup(players, rng) {
    const s: State = {
      order: shuffle(players.map((_, i) => i), rng).map((i) => players[i]), people: {}, turn: 0, turnNo: 0, phase: 'setup', ready: [], fight: null, chases: [], luckUsed: [],
      locker: shuffle(LOCKER, rng), loot: shuffle(LOOT, rng), lockerOut: [], lootOut: [], opened: null, roll: null, trades: [], stole: false, offered: false, winner: null, reason: '', log: [],
    };
    for (const id of players) {
      s.people[id] = { rank: 1, job: null, quirk: null, gear: [], stash: [], hand: [], jinx: 0, out: false };
      deal(s, id, 'locker', START_EACH, rng);
      deal(s, id, 'loot', START_EACH, rng);
    }
    say(s, 'Getting ready', true);
    return s;
  },
  act,
  leave,
  turn,
  timeLeft,
  expire(prev) {
    const s = structuredClone(prev);
    // Everyone still deciding is taken to have let it go. The randomness only shuffles loot.
    if (s.fight?.closes && !s.winner) settle(s, (max) => Math.floor(Math.random() * max));
    return s;
  },
  result: (s): Result | null => (s.winner ? { winners: [s.winner], reason: s.reason } : null),
  view(s, viewer): DibsView {
    const { people, locker, loot, fight, ...rest } = s;
    return {
      ...rest,
      // Offers can include cards from someone's hand, so only the two traders see them.
      trades: s.trades.filter((t) => t.from === viewer || t.to === viewer),
      lockerLeft: locker.length, lootLeft: loot.length, hand: (viewer && people[viewer]?.hand) || [],
      people: Object.fromEntries(Object.entries(people).map(([id, { hand, ...p }]) => [id, { ...p, count: hand.length }])),
      fight: fight && {
        foes: fight.foes, plays: fight.plays, shown: fight.shown ?? [], throws: fight.throws, jinx: fight.jinx, helper: fight.helper, share: fight.share, declined: fight.declined, passed: fight.passed,
        offer: fight.offer && { to: fight.offer.to, share: fight.offer.share, waited: Date.now() - fight.offer.at },
        closing: fight.closes !== null, ...sidesOf(people, activeOf(s), fight), prize: prizeOf(fight.foes),
      },
    };
  },
};

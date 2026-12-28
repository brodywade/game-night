/** Every card in Dibs. Rooms store only card numbers, so changing the lists mixes up games already in progress. */

export const JOBS = {
  locksmith: { name: 'Locksmith', text: 'When you rummage, take 2 cards instead of 1.' },
  mover: { name: 'Mover', text: 'Use any number of bulky items. Each one gives you 1 extra strength.' },
  auctioneer: { name: 'Auctioneer', text: 'A rank costs you $700 at the pawn shop instead of $1,000.' },
  exterminator: { name: 'Exterminator', text: '+4 strength in any fight with a pest.' },
  ghostsitter: { name: 'Ghost Sitter', text: '+4 strength in any fight with something haunted.' },
  repair: { name: 'Repair Tech', text: '+4 strength in any fight with a machine.' },
  magpie: { name: 'Magpie', text: 'Once on your turn, outside a fight, try to steal a card off someone’s table. Roll 4 or more to get it. If you don’t, you lose 1 random card from your hand.' },
} as const;
export const QUIRKS = {
  nosy: { name: 'Nosy', text: 'Keep 7 cards at the end of your turn instead of 5.' },
  jumpy: { name: 'Jumpy', text: '+2 whenever you roll to escape.' },
  stubborn: { name: 'Stubborn', text: 'You win your own fights on a tie.' },
  neighborly: { name: 'Neighborly', text: 'When you help win a fight, draw 1 extra loot card.' },
  lucky: { name: 'Lucky', text: 'The first time you fail to escape in a fight, roll again.' },
  scrappy: { name: 'Scrappy', text: 'In your own fights, throw up to 2 cards from your hand for +2 each.' },
} as const;
export type JobId = keyof typeof JOBS;
export type QuirkId = keyof typeof QUIRKS;
export type Slot = 'head' | 'body' | 'feet' | 'hands' | 'extra';
export type Tag = 'pest' | 'haunted' | 'machine';

/** Things that go wrong, for mishaps and for critters that catch you. */
export type Hurt =
  | { do: 'ranks'; n: number } | { do: 'lose'; what: 'head' | 'body' | 'feet' | 'hands' | 'bulky' | 'best' | 'worst' }
  | { do: 'hand'; n: number } | { do: 'job' } | { do: 'quirk' } | { do: 'jinx'; n: number } | { do: 'hand-down' } | { do: 'cleaned-out' };

export type Look = { shape: 'blob' | 'box' | 'tall' | 'puff' | 'ghost' | 'round' | 'frame'; color: string; eyes: number; mouth: 'grin' | 'teeth' | 'flat' | 'oh' | 'slot'; extra?: 'legs' | 'antlers' | 'ears' | 'wings' | 'cables' | 'keys' | 'hat' | 'flames' | 'bow' | 'drip' | 'antenna' | 'bubbles' };
type Base = { key: string; name: string; text: string };
export type Critter = Base & {
  type: 'critter'; str: number; tag: Tag; loot: number; ranks: number; hurts: Hurt[]; look: Look;
  /** Extra strength against someone in the fight with this job or quirk. */
  foe?: { who: JobId | QuirkId | 'jobless'; plus: number };
  /** Never chases anyone at or below this rank. */
  mercy?: number;
  /** A house rule for fighting this one. */
  rule?: 'alone' | 'rankless' | 'gearless';
  /** Added to escape rolls. */
  speed?: number;
};
export type Gear = Base & { type: 'gear'; slot: Slot; hands?: 1 | 2; plus: number; cost: number; bulky?: boolean; only?: JobId | QuirkId; escape?: number; guard?: 'mishap' | 'escape'; icon: string };
export type Card =
  | Critter | Gear
  | (Base & { type: 'job'; job: JobId; icon: string }) | (Base & { type: 'quirk'; quirk: QuirkId; icon: string })
  | (Base & { type: 'mishap'; hurts: Hurt[]; icon: string })
  | (Base & { type: 'twist'; plus: number; loot: number; icon: string })
  | (Base & { type: 'company'; icon: string })
  | (Base & { type: 'boost'; plus: number; cost: number; icon: string })
  | (Base & { type: 'exit'; cost: number; icon: string })
  | (Base & { type: 'rank'; icon: string })
  | (Base & { type: 'haul'; n: number; icon: string })
  | (Base & { type: 'swipe'; icon: string });

const r = (n: number): Hurt => ({ do: 'ranks', n });
const lose = (what: Extract<Hurt, { do: 'lose' }>['what']): Hurt => ({ do: 'lose', what });
const hand = (n: number): Hurt => ({ do: 'hand', n });
const out: Hurt = { do: 'cleaned-out' };
const look = (shape: Look['shape'], color: string, eyes: number, mouth: Look['mouth'], extra?: Look['extra']): Look => ({ shape, color, eyes, mouth, extra });
const critter = (key: string, name: string, str: number, tag: Tag, loot: number, hurts: Hurt[], l: Look, text: string, more: Partial<Critter> = {}): Critter =>
  ({ type: 'critter', key, name, str, tag, loot, ranks: str >= 16 ? 2 : 1, hurts, look: l, text, ...more });

const critters: Critter[] = [
  critter('bunny', 'Dust Bunny Litter', 1, 'pest', 1, [hand(1)], look('puff', '#b9b3c9', 2, 'oh', 'ears'), 'There were two of them when the lease was signed.', { speed: 1 }),
  critter('sock', 'The Other Sock', 1, 'haunted', 1, [lose('feet')], look('tall', '#e58fb0', 2, 'flat'), 'You found it. It did not want to be found.'),
  critter('yogurt', 'Yogurt From Before', 2, 'pest', 1, [r(1)], look('blob', '#a8d8b0', 1, 'oh', 'bubbles'), 'The date on the lid is in a different alphabet.'),
  critter('meter', 'Feral Parking Meter', 2, 'machine', 1, [lose('worst')], look('tall', '#8fa3bf', 1, 'slot', 'legs'), 'It got out of the city and it is never going back.', { foe: { who: 'mover', plus: 3 } }),
  critter('moth', 'Moth With Opinions', 2, 'pest', 1, [lose('body')], look('puff', '#cda66f', 2, 'flat', 'wings'), 'Wool is “a bit much on you,” apparently.'),
  critter('lamp', 'Lamp That Blinks Back', 3, 'haunted', 1, [{ do: 'jinx', n: 3 }], look('round', '#ffd36b', 2, 'oh', 'antenna'), 'Once for yes. It has only ever said yes.'),
  critter('cables', 'Box of Every Cable', 4, 'machine', 2, [hand(2)], look('box', '#6f83c9', 2, 'flat', 'cables'), 'None of them fit. All of them are holding on.', { speed: -1 }),
  critter('pigeon', 'Pigeon Landlord', 4, 'pest', 1, [lose('worst')], look('round', '#8e9bb8', 2, 'flat', 'hat'), 'Rent is due in crumbs, on the first.', { foe: { who: 'jobless', plus: 3 } }),
  critter('karaoke', 'Karaoke Machine With Unfinished Business', 4, 'haunted', 2, [{ do: 'quirk' }], look('box', '#c56be0', 2, 'oh', 'keys'), 'Nobody leaves until it hits the high note.'),
  critter('treadmill', 'Treadmill of Broken Promises', 5, 'machine', 2, [lose('feet'), hand(1)], look('box', '#5fb0c9', 1, 'grin', 'legs'), 'It remembers January. It remembers all of them.', { speed: -1 }),
  critter('raccoons', 'Raccoon Subcommittee', 6, 'pest', 2, [hand(2)], look('puff', '#7d8596', 6, 'grin', 'ears'), 'The motion to take your lunch has been seconded.', { foe: { who: 'nosy', plus: 3 } }),
  critter('portrait', 'Portrait of Somebody’s Aunt', 6, 'haunted', 2, [{ do: 'job' }], look('frame', '#c98a5a', 2, 'flat', 'bow'), 'The eyes follow you. So does the sighing.', { foe: { who: 'jobless', plus: 4 } }),
  critter('printer', 'Printer, Offline', 6, 'machine', 2, [r(1)], look('box', '#aab4c4', 2, 'slot', 'antenna'), 'It is out of cyan. It is also out of patience.', { foe: { who: 'repair', plus: 3 } }),
  critter('couch', 'Couch With Something In It', 7, 'pest', 2, [lose('hands')], look('blob', '#d07a5b', 3, 'teeth', 'legs'), 'It has eaten nine remotes and is ready for a tenth.'),
  critter('mannequin', 'Mannequin That Moved', 8, 'haunted', 2, [lose('body'), lose('head')], look('tall', '#e8d2bf', 0, 'flat', 'hat'), 'It was facing the wall when you came in.'),
  critter('tube', 'Inflatable Dancing Guy, Unplugged', 8, 'machine', 2, [{ do: 'jinx', n: 5 }], look('tall', '#ff7a59', 2, 'grin', 'flames'), 'He is not plugged in. He is still dancing.', { speed: 1 }),
  critter('tenant', 'The Previous Tenant', 8, 'haunted', 2, [r(1), hand(1)], look('ghost', '#a9c9e8', 2, 'oh'), 'Technically, he paid through the end of the month.', { foe: { who: 'locksmith', plus: 4 } }),
  critter('vending', 'Vending Machine Holding a Grudge', 9, 'machine', 3, [lose('best')], look('box', '#e0525f', 2, 'slot', 'legs'), 'You shook it once in 2009. It kept your picture.'),
  critter('spider', 'Spider With a Lease', 10, 'pest', 3, [r(2)], look('round', '#5b5470', 8, 'teeth', 'legs'), 'You are the one trespassing. She has the paperwork.', { foe: { who: 'jumpy', plus: 4 } }),
  critter('alarms', 'Choir of Smoke Alarms', 10, 'machine', 3, [hand(3)], look('round', '#e6e8ee', 3, 'oh', 'antenna'), 'One low battery each, all in slightly different keys.', { rule: 'alone' }),
  critter('moose', 'Attic Moose', 10, 'pest', 3, [r(1), lose('bulky')], look('blob', '#8b5e3c', 2, 'flat', 'antlers'), 'There is no attic. There is a moose.', { mercy: 2 }),
  critter('clown', 'Clown Painting, Unsold', 11, 'haunted', 3, [r(2)], look('frame', '#f2b5c4', 2, 'grin', 'hat'), 'Four yard sales. Four owners. One painting.', { rule: 'rankless' }),
  critter('truck', 'Ice Cream Truck, Still Playing', 12, 'machine', 3, [r(2)], look('box', '#9fe0dc', 2, 'grin', 'bubbles'), 'The battery was taken out years ago.', { speed: 1 }),
  critter('dough', 'Sourdough Starter, Year Nine', 12, 'pest', 3, [lose('hands'), r(1)], look('blob', '#e9d6a8', 5, 'oh', 'drip'), 'It has a name, a passport and a plan.', { speed: 1, foe: { who: 'scrappy', plus: 4 } }),
  critter('hoa', 'Ghost of the Neighborhood Committee', 13, 'haunted', 3, [{ do: 'job' }, { do: 'quirk' }], look('ghost', '#b7a6e6', 2, 'flat', 'bow'), 'Your aura is two inches over the approved height.', { foe: { who: 'stubborn', plus: 4 } }),
  critter('ballpit', 'Ball Pit, Occupied', 14, 'pest', 4, [r(2), hand(2)], look('blob', '#55c2a0', 7, 'teeth', 'bubbles'), 'No shoes, no food, no survivors under four feet tall.', { mercy: 3 }),
  critter('checkout', 'Self-Checkout Sentinel', 14, 'machine', 4, [lose('best'), lose('worst')], look('box', '#6fd08c', 1, 'slot', 'antenna'), 'It does not believe that is your hat.', { rule: 'gearless', mercy: 3 }),
  critter('freezer', 'Freezer That Hums a Tune', 15, 'haunted', 4, [out], look('box', '#8fd3f0', 2, 'teeth', 'drip'), 'You know the song. You have never heard it before.', { mercy: 3 }),
  critter('heater', 'Whatever Is Behind the Water Heater', 16, 'pest', 4, [out], look('puff', '#4a3f63', 9, 'teeth', 'drip'), 'The plumber left a note. The note says “no.”', { mercy: 4 }),
  critter('piano', 'Grand Piano, Hungry', 18, 'haunted', 4, [out], look('frame', '#3c4257', 2, 'teeth', 'keys'), 'Eighty-eight teeth and perfect pitch.', { mercy: 4, foe: { who: 'mover', plus: 4 } }),
  critter('boiler', 'The Boiler Everyone Talks About', 18, 'machine', 5, [out], look('round', '#c4513a', 2, 'teeth', 'flames'), 'The rental agreement mentions it in a much smaller font.', { mercy: 4 }),
  critter('manager', 'The Regional Manager', 20, 'haunted', 5, [out], look('ghost', '#f0c64f', 2, 'teeth', 'hat'), 'Would like a quick word about all of this.', { mercy: 4, rule: 'alone' }),
];

type Locker = Exclude<Card, Critter | Gear>;
const mishap = (key: string, name: string, icon: string, text: string, ...hurts: Hurt[]): Locker => ({ type: 'mishap', key, name, icon, text, hurts });
const mishaps: Locker[] = [
  mishap('lateFee', 'Late Fee', 'bill', 'It is mostly made of other, smaller fees.', r(1)),
  mishap('form', 'Filled In the Wrong Form', 'bill', 'Pink copy. It is always the pink copy.', r(1)),
  mishap('sprinkler', 'The Sprinklers Work', 'cloud', 'Good to know, honestly.', lose('body')),
  mishap('duct', 'Low Ceiling Duct', 'pipe', 'You found it with your forehead.', lose('head')),
  mishap('cement', 'Fresh Cement', 'cloud', 'There was a sign. You are standing on it.', lose('feet')),
  mishap('grease', 'Suspiciously Greasy Handle', 'drip', 'Nobody has cooked here in years.', lose('hands')),
  mishap('towed', 'Towed', 'truck', 'It was not even a vehicle.', lose('bulky')),
  mishap('donation', 'Mixed Up With the Donations', 'box', 'Somewhere, a stranger looks fantastic.', lose('best')),
  mishap('zipper', 'Hole in Your Pocket', 'box', 'You have been leaving a trail this whole time.', lose('worst'), hand(1)),
  mishap('leak', 'Leaky Roof', 'drip', 'It leaks on exactly one spot, and it follows you.', hand(2)),
  mishap('layoff', 'Restructured', 'bill', 'You found out from the group chat.', { do: 'job' }),
  mishap('retreat', 'Mandatory Wellness Seminar', 'person', 'You came back calm, and a little less interesting.', { do: 'quirk' }),
  mishap('flat', 'Slept on It Funny', 'cloud', 'It is your neck’s turn to make the decisions.', { do: 'jinx', n: 5 }),
  mishap('hiccups', 'Hiccups', 'cloud', 'Try holding your breath. Try holding anything.', { do: 'jinx', n: 3 }),
  mishap('sharing', 'Voluntold to Share', 'box', 'Your most generous moment, and you had no say in it.', { do: 'hand-down' }),
  mishap('audit', 'Surprise Inventory', 'bill', 'Count everything twice. Come up short both times.', hand(1), r(1)),
];
const twist = (key: string, name: string, plus: number, loot: number, icon: string, text: string): Locker => ({ type: 'twist', key, name, plus, loot, icon, text });
const twists: Locker[] = [
  twist('growth', 'Overdue Growth Spurt', 5, 1, 'arrow', 'The door frame is now more of a collar.'),
  twist('coffee', 'Got Into the Coffee', 5, 1, 'cup', 'It can hear colors, and it hates yours.'),
  twist('basement', 'Raised in the Basement', 10, 2, 'pipe', 'No sunlight. No manners. Excellent cardio.'),
  twist('grudge', 'Knows Your Full Name', 5, 1, 'person', 'Middle one included.'),
  twist('famous', 'Has Its Own Documentary', 10, 2, 'star', 'Three episodes. You are in the last one.'),
  twist('nap', 'Just Woke Up', -5, 0, 'moon', 'Five more minutes would suit everyone.'),
  twist('discount', 'Floor Model', -5, 0, 'ticket', 'A few scratches and missing the scary bit.'),
];
const company = (key: string, name: string, text: string): Locker => ({ type: 'company', key, name, text, icon: 'door' });

const jobIcons: Record<JobId, string> = { locksmith: 'key', mover: 'truck', auctioneer: 'hammer', exterminator: 'spray', ghostsitter: 'ghost', repair: 'wrench', magpie: 'bird' };
const quirkIcons: Record<QuirkId, string> = { nosy: 'glass', jumpy: 'arrow', stubborn: 'brick', neighborly: 'cup', lucky: 'star', scrappy: 'fist' };
const jobTexts: Record<JobId, string> = {
  locksmith: 'Has never once been locked out. Has often been asked to leave.', mover: 'Lifts with the legs. Complains with everything else.',
  auctioneer: 'Going once. Going twice. Going on and on.', exterminator: 'Brings a very small clipboard for very small complaints.',
  ghostsitter: 'Bedtime is at eight. Rattling stops at nine.', repair: 'Has already turned it off and on again.', magpie: 'It was shiny. You were blinking.',
};
const quirkTexts: Record<QuirkId, string> = {
  nosy: 'Not snooping. Just reading everything.', jumpy: 'Already left. This is an afterimage.', stubborn: 'Has been “nearly done” since Tuesday.',
  neighborly: 'Knows whose ladder that is.', lucky: 'Falls down the stairs, finds five dollars.', scrappy: 'Will throw the chair, the table and the receipt.',
};
const twice = <T,>(make: (n: number) => T) => [make(1), make(2)];
const locker: Card[] = [
  ...critters, ...mishaps, ...twists,
  company('plusOne', 'Brought a Plus-One', 'It said it might. You did not listen.'),
  company('carpool', 'They Carpooled', 'It saves on gas.'),
  company('thinWalls', 'Thin Walls', 'The neighbors would like to complain in person.'),
  ...(Object.keys(JOBS) as JobId[]).flatMap((job) => twice((n): Card => ({ type: 'job', key: `${job}${n}`, name: JOBS[job].name, job, icon: jobIcons[job], text: jobTexts[job] }))),
  // One more than the other jobs, so what’s on the table is never quite safe.
  { type: 'job', key: 'magpie3', name: JOBS.magpie.name, job: 'magpie', icon: jobIcons.magpie, text: jobTexts.magpie },
  ...(Object.keys(QUIRKS) as QuirkId[]).flatMap((quirk) => twice((n): Card => ({ type: 'quirk', key: `${quirk}${n}`, name: QUIRKS[quirk].name, quirk, icon: quirkIcons[quirk], text: quirkTexts[quirk] }))),
];

const gear = (key: string, name: string, slot: Slot, plus: number, cost: number, icon: string, text: string, more: Partial<Gear> = {}): Gear =>
  ({ type: 'gear', key, name, slot, plus, cost, icon, text, ...(slot === 'hands' && { hands: 1 as const }), ...more });
const boost = (key: string, name: string, plus: number, cost: number, icon: string, text: string): Card => ({ type: 'boost', key, name, plus, cost, icon, text });
const rank = (key: string, name: string, icon: string, text: string): Card => ({ type: 'rank', key, name, icon, text });
const loot: Card[] = [
  gear('colander', 'Colander of Command', 'head', 1, 200, 'helmet', 'Drains pasta. Inspires troops.'),
  gear('lampshade', 'Party Lampshade', 'head', 2, 300, 'shade', 'You are now the life of it.'),
  gear('traffic', 'Traffic Cone', 'head', 2, 300, 'cone', 'People simply go around you.'),
  gear('welding', 'Welding Mask, Very Serious', 'head', 3, 500, 'helmet', 'Nobody can tell that you are nervous.', { only: 'repair' }),
  gear('tiara', 'Regional Pageant Tiara', 'head', 3, 500, 'crown', 'Runner-up. Do not bring it up.', { only: 'stubborn' }),
  gear('beekeeper', 'Beekeeper Hood', 'head', 4, 600, 'shade', 'The bees come separately. They always do.', { only: 'exterminator' }),
  gear('bathrobe', 'Bathrobe of Not Leaving the House', 'body', 1, 200, 'coat', 'It has pockets. It has seen things.'),
  gear('bubblewrap', 'Bubble Wrap Suit', 'body', 2, 300, 'coat', 'Safe, and deeply satisfying to hug.'),
  gear('shower', 'Shower Curtain Cape', 'body', 2, 300, 'cape', 'Rings included. Dignity sold separately.'),
  gear('leatherish', 'Nearly Leather Jacket', 'body', 3, 400, 'coat', 'Peeling, but in a cool way.'),
  gear('sandwichBoard', 'Double-Sided Sandwich Board', 'body', 4, 600, 'board', 'EVERYTHING MUST GO, it says, about you.', { bulky: true }),
  gear('fumigation', 'Hand-Me-Down Hazmat Suit', 'body', 5, 700, 'coat', 'Smells like the last person’s bad day.', { only: 'exterminator' }),
  gear('slippers', 'Slippers With Tiny Headlights', 'feet', 1, 300, 'shoe', 'High beams for the kitchen.', { escape: 1 }),
  gear('skates', 'One and a Half Roller Skates', 'feet', 0, 400, 'skate', 'Fast in general. Left in particular.', { escape: 2 }),
  gear('waders', 'Somebody’s Waders', 'feet', 2, 300, 'boot', 'Still a little wet. Do not think about it.'),
  gear('steeltoes', 'Steel Toes, Regular Heels', 'feet', 3, 400, 'boot', 'Only ever step forward.'),
  gear('spatula', 'Spatula of Turning Tables', 'hands', 1, 100, 'spatula', 'Also good for eggs.'),
  gear('flyswatter', 'Two-Time Champion Fly Swatter', 'hands', 2, 300, 'swatter', 'Ask the flies. You can’t.'),
  gear('potlid', 'Lid Without a Pot', 'hands', 2, 300, 'lid', 'Somewhere, there is a pot that misses it.'),
  gear('umbrella', 'Umbrella That Opens Indoors', 'hands', 3, 400, 'umbrella', 'Seven years of luck. It didn’t say what kind.'),
  gear('gavel', 'Oversized Gavel', 'hands', 4, 500, 'hammer', 'Order! Order. Two fries and a shake.', { only: 'auctioneer' }),
  gear('spiritLevel', 'Spirit Level', 'hands', 3, 400, 'level', 'Detects spirits. Confirms they are level.', { only: 'ghostsitter' }),
  gear('crowbar', 'Crowbar Named Diplomacy', 'hands', 3, 500, 'crowbar', 'You tried Diplomacy. It worked great.'),
  gear('leafblower', 'Indoor Leaf Blower', 'hands', 4, 600, 'blower', 'It’s 7 a.m. somewhere.', { hands: 2 }),
  gear('oar', 'Half of a Rowboat Set', 'hands', 3, 300, 'oar', 'The useful half, luckily.', { hands: 2 }),
  gear('floorlamp', 'Floor Lamp, Swung', 'hands', 5, 700, 'lamp', 'A bright idea with a heavy base.', { hands: 2, bulky: true }),
  gear('nailgun', 'Label Maker, Full Auto', 'hands', 4, 600, 'blower', 'Everyone in this room is now called BINDER.', { only: 'nosy' }),
  gear('vacuum', 'Vacuum With Ambitions', 'extra', 4, 600, 'vacuum', 'It has done the stairs. It wants the world.', { bulky: true }),
  gear('canoe', 'Emergency Canoe', 'extra', 3, 500, 'canoe', 'You will feel silly until you don’t.', { bulky: true }),
  gear('filing', 'Weaponized Filing Cabinet', 'extra', 5, 800, 'box', 'Filed under D, for duck.', { bulky: true, only: 'mover' }),
  gear('fannypack', 'Bottomless Fanny Pack', 'extra', 1, 200, 'bag', 'You put a sandwich in there in spring.'),
  gear('lanyard', 'Lanyard of Total Access', 'extra', 2, 400, 'ticket', 'Nobody has ever read what it says.'),
  gear('horseshoe', 'Rabbit’s Foot, Rabbit Attached', 'extra', 2, 400, 'rabbit', 'He says the luck is extra.', { escape: 1 }),
  gear('whistle', 'Coach’s Whistle', 'extra', 2, 300, 'whistle', 'Walk it off. Whatever it is.', { only: 'neighborly' }),
  gear('knuckle', 'Oven Mitts, Fighting Style', 'extra', 3, 400, 'mitt', 'Float like a butterfly, preheat to 350.', { only: 'scrappy' }),
  gear('warranty', 'Extended Warranty', 'extra', 0, 300, 'bill', 'They have been trying to reach you, and now you’re glad.', { guard: 'mishap' }),
  gear('intern', 'The Intern', 'extra', 1, 400, 'person', 'Here for the experience. Is getting it.', { guard: 'escape' }),
  gear('cutout', 'Cardboard Cutout of You', 'extra', 0, 300, 'person', 'Better posture than the original.', { guard: 'escape' }),

  boost('glitter', 'Glitter, Loose', 2, 100, 'star', 'You’ll be finding it at your own funeral.'),
  boost('soda', 'Shaken Soda', 2, 100, 'can', 'Open toward enemy.'),
  boost('hotsauce', 'Hot Sauce With a Waiver', 3, 100, 'bottle', 'Signed in triplicate, sweating.'),
  boost('marbles', 'Bag of Marbles', 3, 200, 'bag', 'You’d lost these. Everybody said so.'),
  boost('airhorn', 'Air Horn Etiquette', 3, 200, 'can', 'Three short blasts means “excuse me.”'),
  boost('pep', 'Laminated Pep Talk', 3, 100, 'ticket', 'You can do it! Wipe clean with damp cloth.'),
  boost('energy', 'Energy Drink, Discontinued', 5, 300, 'can', 'By several governments.'),
  boost('foam', 'Expired Fire Extinguisher', 5, 300, 'spray', 'The foam has formed opinions.'),
  boost('fireworks', 'Damp Fireworks', 5, 300, 'rocket', 'Two of them work. Not telling which two.'),
  boost('casserole', 'Frozen Casserole', 5, 300, 'box', 'Technically food. Practically masonry.'),
  boost('montage', 'Training Montage', 5, 400, 'star', 'Six weeks, over in ninety seconds.'),
  boost('disco', 'Falling Disco Ball', 8, 500, 'ball', 'The last dance, for whoever is under it.'),
  { type: 'exit', key: 'fireExit', name: 'Propped-Open Fire Exit', cost: 200, icon: 'door', text: 'An alarm will sound. Let it.' },
  { type: 'exit', key: 'phone', name: 'Fake Phone Call', cost: 200, icon: 'phone', text: '“Oh no. Now? Yes, right away.”' },
  { type: 'exit', key: 'smoke', name: 'Dramatic Fog Machine', cost: 200, icon: 'cloud', text: 'By the time it clears, so have you.' },
  rank('coupon', 'Stack of Expired Coupons', 'ticket', 'You argued. They folded.'),
  rank('trophy', 'Someone Else’s Trophy', 'crown', 'Congratulations, Deborah.'),
  rank('plaque', 'Employee of the Month (March)', 'star', 'It is not March. You don’t work here.'),
  rank('review', 'Glowing Online Review', 'star', 'Five stars, written by you, about you.'),
  rank('cushions', 'Money in the Cushions', 'bag', 'And a key. Best not to ask about the key.'),
  rank('loophole', 'Clause 14, Subsection B', 'bill', 'You read the whole contract. Nobody was ready.'),
  { type: 'haul', key: 'yardSale', name: 'Unlabeled Boxes', n: 3, icon: 'box', text: 'One of them says FRAGILE. It isn’t the fragile one.' },
  { type: 'haul', key: 'auction', name: 'Won the Bidding', n: 2, icon: 'hammer', text: 'You were only waving at someone.' },
  { type: 'swipe', key: 'credit', name: 'Taking the Credit', icon: 'fist', text: 'It was a team effort, and the team was you.' },
  { type: 'swipe', key: 'line', name: 'Cutting in Line', icon: 'arrow', text: 'You’re just asking a quick question.' },
];

export const CARDS: readonly Card[] = [...locker, ...loot];
export const LOCKER = locker.map((_, i) => i);
export const LOOT = loot.map((_, i) => i + locker.length);
export const isLoot = (id: number) => id >= locker.length;
export const costOf = (id: number) => { const c = CARDS[id]; return 'cost' in c ? c.cost : 0; };

const things = { head: 'headgear', body: 'body gear', feet: 'footwear', hands: 'everything in your hands', bulky: 'a bulky item', best: 'your best item', worst: 'your weakest item' };
export function hurtText(h: Hurt): string {
  switch (h.do) {
    case 'ranks': return `lose ${h.n} rank${h.n > 1 ? 's' : ''}`;
    case 'lose': return `lose ${h.what === 'head' || h.what === 'body' || h.what === 'feet' ? 'your ' : ''}${things[h.what]}`;
    case 'hand': return `lose ${h.n} random card${h.n > 1 ? 's' : ''} from your hand`;
    case 'job': return 'lose your job';
    case 'quirk': return 'lose your quirk';
    case 'jinx': return `−${h.n} strength in your next fight`;
    case 'hand-down': return 'give your best item to the lowest-ranked other player';
    case 'cleaned-out': return 'get cleaned out: lose your hand and all your gear';
  }
}
export const hurtsText = (hurts: Hurt[]) => hurts.map(hurtText).join(', and ').replace(/^./, (c) => c.toUpperCase()) + '.';
export const SLOTS: Record<Slot, string> = { head: 'Head', body: 'Body', feet: 'Feet', hands: 'Hands', extra: 'Extra' };
const whoName = (who: string) => (who in JOBS ? JOBS[who as JobId].name : who in QUIRKS ? QUIRKS[who as QuirkId].name : '');
/** “a Mover” or “an Auctioneer”. */
export const withA = (name: string) => `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`;
const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

/** What a card does, one rule per line. */
/** Mishaps that weaken someone’s next fight, so they can’t land on someone already in one. */
export const isNextFight = (c: Card) => c.type === 'mishap' && c.hurts.some((h) => h.do === 'jinx');
export function rulesOf(c: Card): string[] {
  switch (c.type) {
    case 'critter': return [
      c.rule === 'alone' ? 'Nobody can help you fight it.' : c.rule === 'rankless' ? 'Your rank doesn’t count.' : c.rule === 'gearless' ? 'Your gear doesn’t count.' : '',
      c.foe ? `+${c.foe.plus} against ${c.foe.who === 'jobless' ? 'anyone without a job' : c.foe.who in JOBS ? withA(whoName(c.foe.who)) : `anyone ${whoName(c.foe.who)}`}.` : '',
      c.speed ? `${signed(c.speed)} to escape it.` : '', c.mercy ? `Won’t chase rank ${c.mercy} or lower.` : '', `Beating it pays ${c.ranks} rank${c.ranks > 1 ? 's' : ''} and ${c.loot} loot card${c.loot > 1 ? 's' : ''}.`, `If it catches you: ${hurtsText(c.hurts).replace(/^./, (x) => x.toLowerCase())}`,
    ].filter(Boolean);
    case 'gear': return [
      c.plus ? `+${c.plus} strength.` : '', c.escape ? `+${c.escape} to escape.` : '', c.guard === 'mishap' ? 'Used up to cancel the next mishap that hits you.' : c.guard === 'escape' ? 'Used up to save you the next time you fail to escape.' : '',
      c.only ? `Only for ${c.only in JOBS ? withA(whoName(c.only)) : `someone ${whoName(c.only)}`}.` : '',
    ].filter(Boolean);
    case 'job': return [JOBS[c.job].text];
    case 'quirk': return [QUIRKS[c.quirk].text];
    case 'mishap': return [hurtsText(c.hurts), isNextFight(c) ? 'Play it on anyone who isn’t in a fight.' : 'Play it on anyone, any time.'];
    case 'twist': return [`${signed(c.plus)} to a critter in a fight.`, c.loot ? `Beating it pays ${c.loot} more loot.` : ''].filter(Boolean);
    case 'company': return ['Add a critter from your hand to any fight.'];
    case 'boost': return [`+${c.plus} to either side of any fight. Used once.`];
    case 'exit': return ['Escape from everything chasing you, without rolling.'];
    case 'rank': return ['Go up 1 rank. Can’t take you to rank 10.'];
    case 'haul': return [`Draw ${c.n} loot cards.`];
    case 'swipe': return ['Take 1 rank from another player. Can’t take you to rank 10.'];
  }
}
export const KINDS: Record<Card['type'], string> = { critter: 'Critter', gear: 'Gear', job: 'Job', quirk: 'Quirk', mishap: 'Mishap', twist: 'Twist', company: 'Company', boost: 'One-shot', exit: 'One-shot', rank: 'Rank up', haul: 'Haul', swipe: 'Rank up' };

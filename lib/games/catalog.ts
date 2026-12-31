/** What people can filter by on the home screen, in the order shown. */
export const CATEGORIES = { card: 'Card', board: 'Board', dice: 'Dice', strategy: 'Strategy', party: 'Party' } as const;
export type CategoryId = keyof typeof CATEGORIES;

/** Display details, safe to import from the browser. */
export const catalog = {
  'last-card': {
    name: 'Last Card', categories: ['card', 'party'], min: 2, max: 8, bots: true, players: '2 to 8 players',
    blurb: 'Match the color or number, empty your hand, and call it before someone catches you.',
  },
  chess: {
    name: 'Chess', categories: ['board', 'strategy'], min: 2, max: 2, bots: true, levels: true, times: true, players: '1 or 2 players',
    blurb: 'Bullet, blitz, rapid or no time limit. Play a friend, or a bot rated 100 to 2000.',
  },
  hexstead: {
    name: 'Hexstead', categories: ['board', 'dice', 'strategy'], min: 2, max: 4, bots: true, colors: true, players: '2 to 4 players',
    blurb: 'Roll for resources, trade with friends, and build roads, settlements and cities.',
  },
  river: {
    name: 'Up and Down the River', categories: ['card', 'strategy'], min: 2, max: 6, bots: true, rounds: true, players: '2 to 6 players',
    blurb: 'Bid how many tricks you’ll take, then take exactly that many. Spades and two jokers are trump.',
  },
  spades: {
    name: 'Spades', categories: ['card', 'strategy'], min: 4, max: 4, bots: true, teams: true, players: '1 to 4 players',
    blurb: 'Team up with the player across from you, bid your tricks together, and watch out for bags. Bots fill empty seats.',
  },
  ledge: {
    name: 'One More Ledge', categories: ['board', 'dice', 'party'], min: 2, max: 4, bots: true, colors: true, players: '2 to 4 players',
    blurb: 'Roll four dice, climb the columns, and stop before a bad roll costs you the lot. First to finish three wins.',
  },
  quintet: {
    name: 'Quintet', categories: ['dice', 'party'], min: 2, max: 6, bots: true, colors: true, players: '2 to 6 players',
    blurb: 'Roll five dice up to three times, then fill a box on your scorecard. Go for straights, full houses and five of a kind.',
  },
  wayback: {
    name: 'Way Back When', categories: ['card', 'party'], min: 2, max: 8, bots: true, players: '2 to 8 players',
    blurb: 'Which came first? Place events from 10,000 BC to today on your timeline, and steal the ones your friends get wrong.',
  },
  regroup: {
    name: 'Regroup', categories: ['board', 'strategy'], min: 2, max: 4, bots: true, turnTimes: true, players: '2 to 4 players',
    blurb: 'Build runs and groups of numbered tiles, then pull the whole table apart to make yours fit. First to empty their rack wins.',
  },
  dibs: {
    name: 'Dibs', categories: ['card', 'party'], min: 3, max: 6, bots: true, players: '3 to 6 players',
    blurb: 'Open storage units, fight what lives in them, and grab the loot. Team up when it helps, and sabotage whoever’s winning.',
  },
} as const satisfies Record<string, { categories: readonly CategoryId[] } & Record<string, unknown>>;

/** In Up and Down the River: the most cards a round can have before the 54 run out. */
export const topLimit = (players: number) => Math.floor(54 / Math.max(players, 2));
export const DEFAULT_TOP = 7;

/** In Spades: the scores a game can be played to. */
export const GOALS = [200, 300, 500] as const;
export const DEFAULT_GOAL = 500;

/** In Regroup: seconds each turn may take. 0 is no limit. */
export const TURN_TIMES = [60, 120, 0] as const;
export const DEFAULT_TURN_TIME = 60;

/** Piece colors players can pick from, in games that have them. */
export const COLORS = ['red', 'blue', 'white', 'purple', 'green', 'orange', 'pink', 'gold', 'black'] as const;
export type PieceColor = (typeof COLORS)[number];

/** Ratings a chess bot can have. */
export const LEVELS = Array.from({ length: 20 }, (_, i) => (i + 1) * 100);
export const DEFAULT_LEVEL = 800;

/** Time controls: minutes each to start with, and seconds added after every move. */
export const TIMES = {
  none: { label: 'No time limit', group: null, minutes: 0, add: 0 },
  '1+0': { label: '1 min', group: 'Bullet', minutes: 1, add: 0 },
  '1+1': { label: '1 + 1', group: 'Bullet', minutes: 1, add: 1 },
  '2+1': { label: '2 + 1', group: 'Bullet', minutes: 2, add: 1 },
  '3+0': { label: '3 min', group: 'Blitz', minutes: 3, add: 0 },
  '3+2': { label: '3 + 2', group: 'Blitz', minutes: 3, add: 2 },
  '5+0': { label: '5 min', group: 'Blitz', minutes: 5, add: 0 },
  '10+0': { label: '10 min', group: 'Rapid', minutes: 10, add: 0 },
  '10+5': { label: '10 + 5', group: 'Rapid', minutes: 10, add: 5 },
  '15+10': { label: '15 + 10', group: 'Rapid', minutes: 15, add: 10 },
} as const;
/** Colors to play against a bot. `turns` starts at random and swaps every game. */
export const SIDES = { white: 'White', black: 'Black', turns: 'Take turns' } as const;
export type Side = keyof typeof SIDES;
export const isSide = (v: unknown): v is Side => typeof v === 'string' && Object.hasOwn(SIDES, v);

export type TimeId = keyof typeof TIMES;
export const isTimeId = (v: unknown): v is TimeId => typeof v === 'string' && Object.hasOwn(TIMES, v);

export type GameId = keyof typeof catalog;
export const isGameId = (v: unknown): v is GameId => typeof v === 'string' && Object.hasOwn(catalog, v);

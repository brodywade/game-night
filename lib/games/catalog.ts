/** Display details, safe to import from the browser. */
export const catalog = {
  'last-card': {
    name: 'Last Card', min: 2, max: 8, players: '2 to 8 players',
    blurb: 'Match the color or number, empty your hand, and call it before someone catches you.',
  },
  chess: {
    name: 'Chess', min: 2, max: 2, players: '2 players',
    blurb: 'Full rules, no clock. Colors swap every rematch.',
  },
  hexstead: {
    name: 'Hexstead', min: 2, max: 4, bots: true, colors: true, players: '2 to 4 players',
    blurb: 'Roll for resources, trade with friends, and build roads, settlements and cities.',
  },
} as const;

/** Piece colors players can pick from, in games that have them. */
export const COLORS = ['red', 'blue', 'white', 'purple', 'green', 'orange', 'pink', 'gold', 'black'] as const;
export type PieceColor = (typeof COLORS)[number];

export type GameId = keyof typeof catalog;
export const isGameId = (v: unknown): v is GameId => typeof v === 'string' && Object.hasOwn(catalog, v);

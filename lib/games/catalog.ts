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
} as const;

export type GameId = keyof typeof catalog;
export const isGameId = (v: unknown): v is GameId => typeof v === 'string' && Object.hasOwn(catalog, v);

import { chess } from './chess.ts';
import { lastCard } from './last-card.ts';
import type { GameDef } from './types.ts';
import type { GameId } from './catalog.ts';

export const games: Record<GameId, GameDef> = { chess, 'last-card': lastCard };

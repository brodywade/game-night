import { chess } from './chess.ts';
import { chessBot } from './chess-bot.ts';
import { hexsteadBot } from './hexstead-bot.ts';
import { hexstead } from './hexstead.ts';
import { lastCard } from './last-card.ts';
import { river } from './river.ts';
import { riverBot } from './river-bot.ts';
import type { GameDef } from './types.ts';
import type { GameId } from './catalog.ts';

export const games: Record<GameId, GameDef> = { chess: { ...chess, bot: chessBot }, 'last-card': lastCard, hexstead: { ...hexstead, bot: hexsteadBot }, river: { ...river, bot: riverBot } };

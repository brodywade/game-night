import { chess } from './chess.ts';
import { chessBot } from './chess-bot.ts';
import { hexsteadBot } from './hexstead-bot.ts';
import { hexstead } from './hexstead.ts';
import { lastCard } from './last-card.ts';
import { lastCardBot } from './last-card-bot.ts';
import { ledge } from './ledge.ts';
import { ledgeBot } from './ledge-bot.ts';
import { quintet } from './quintet.ts';
import { quintetBot } from './quintet-bot.ts';
import { river } from './river.ts';
import { riverBot } from './river-bot.ts';
import { spades } from './spades.ts';
import { spadesBot } from './spades-bot.ts';
import type { GameDef } from './types.ts';
import type { GameId } from './catalog.ts';

export const games: Record<GameId, GameDef> = { chess: { ...chess, bot: chessBot }, 'last-card': { ...lastCard, bot: lastCardBot }, hexstead: { ...hexstead, bot: hexsteadBot }, river: { ...river, bot: riverBot }, ledge: { ...ledge, bot: ledgeBot }, spades: { ...spades, bot: spadesBot }, quintet: { ...quintet, bot: quintetBot } };

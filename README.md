# Game Night

Board and card games to play online with friends. Create a room, share the link, play. No account needed; signing in keeps your win record, with games against bots counted separately.

Play it at https://game-night-one-ruddy.vercel.app

Games so far: **Last Card** (2 to 8 players, color and number matching, against friends or bots), **Chess** (bullet, blitz, rapid or no time limit, against a friend or a bot rated 100 to 2000, with undo and your pick of color against bots), **Hexstead** (2 to 4 players: roll, trade, and build roads, settlements and cities, with bots if you're short of friends), **Up and Down the River** (2 to 6 players: bid your tricks exactly, with spades and two jokers as trump, against friends or bots), **Spades** (two teams of two, with nil bids and bags, to 200, 300 or 500 points; bots fill empty seats), **One More Ledge** (2 to 4 players: roll four dice, climb the columns, and stop before you go bust, against friends or bots), **Quintet** (2 to 6 players: roll five dice up to three times and fill a 13-box scorecard, against friends or bots), **Way Back When** (2 to 8 players: place events from 10,000 BC to today on your timeline, with a deck of 1,000, against friends or bots), **Regroup** (2 to 4 players: build runs and groups of numbered tiles, and rearrange the whole table to fit yours in, against friends or bots), and **Dibs** (3 to 6 players: open storage units, fight what lives in them, and race to rank 10 while everyone interferes, with an original deck of 148 cards, against friends or bots).

Bot ratings are a guide: the levels are spaced by playing the bots against each other, not measured against rated players. After a chess game, each person's moves are reviewed and rated on the same scale, and a walkthrough explains each move and what the best one was.

Hexstead has its own name, artwork, card names and rules text, and a new island every round. It isn't affiliated with or endorsed by any board game publisher, and neither are Regroup and Way Back When, whose list of events is in `lib/games/wayback-events.ts`.

## Run it locally

Needs Node 22 or newer.

```bash
npm install
npm run db    # local database, leave it running
npm run dev   # in a second terminal, then open http://localhost:3000
```

`npm test` checks the game rules. `npm run test:online` plays full rounds against the running site.

## Deploy to Vercel

1. Import the repository as a Vercel project.
2. Add a Neon Postgres database from the project's Storage tab. It sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
3. Add `BETTER_AUTH_SECRET` (`openssl rand -base64 32`).
4. Deploy. Tables are created during the build.

## Add a game

1. Write the rules in `lib/games/<name>.ts` as a `GameDef`. `view` decides what each player may see.
2. Register it in `lib/games/catalog.ts`, with the categories people can filter by, and in `lib/games/index.ts`.
3. Add its board to `boards` in `components/room-screen.tsx` and its artwork in `components/home.tsx`.

Rooms, invites, live updates, reconnecting, rematches and stats then work without further changes.

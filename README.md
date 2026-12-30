# Better-4Tip

The 4Tip Bot but upgraded and cleaner

## Requirements

- Node.js 20.19+, 22.12+ or 24+
- A Discord application with a bot token ([Discord Developer Portal](https://discord.com/developers/applications))

## Installation

Run every command from the root of the project.

1. Install the dependencies:

   ```
   npm install
   ```

2. Create the `src/.env` file:

   ```
   DISCORD_TOKEN=your_bot_token
   CLIENT_ID=your_application_id
   ```

3. Create the database and the Prisma client:

   ```
   npx prisma migrate dev
   npx prisma generate
   ```

## Usage

Register the slash commands on Discord (again each time a command is added, or its name or description changes):

```
node --env-file=src/.env src/config/deploy-commands.js
```

Start the bot:

```
node --env-file=src/.env src/app.js
```

## Commands

| Command | Description |
|---|---|
| `/help` | Lists the available commands |
| `/test` | Replies "Pong" (development only) |
| `/warn` | Warns a member with a reason and saves it (requires the "Timeout Members" permission) |
| `/timeout` | Times out a member for up to 28 days with a reason and saves it (you and the bot both need the "Timeout Members" permission) |
| `/kick` | Kicks a member with a reason, sent to them in a private message, and saves it (you and the bot both need the "Kick Members" permission) |
| `/ban` | Bans a member with a reason, sent to them in a private message, and saves it. Also accepts the ID of someone who left the server, without the private message (you and the bot both need the "Ban Members" permission) |
| `/infractions` | Shows the sanction history of a member, visible only to you. Also accepts the ID of someone who left the server (requires the "Timeout Members" permission) |
| `/clear` | Deletes the last messages of the channel, 100 at most and none older than 14 days (you and the bot both need the "Manage Messages" permission) |
| `/config` | Shows, changes or clears the server settings (log channel, welcome channel, event channel, ticket category, staff role), visible only to you (requires the "Manage Server" permission) |
| `/remind` | Schedules a reminder after a duration (`/remind dans`) or at a given date and time, Paris time (`/remind date`), 365 days ahead at most: the bot mentions you in the same channel when it is due (the bot needs the "View Channel", "Send Messages" and "Embed Links" permissions there) |
| `/event` | Posts an event with a title, a date and time (Paris time), and optionally a description and a number of places. Members register and unregister with buttons until it starts, and the bot then mentions them in the event channel set with `/config`, or in the channel of the event if none is set. The organizer, or anyone with the "Manage Events" permission, can cancel it, which mentions the members registered |
| `/tips` | Shows the Tips balance of a member (`/tips solde`), gives you a daily gift from midnight Paris time (`/tips quotidien`: 200 Tips, plus 50 for each day in a row, up to 500), gives Tips to a member (`/tips donner`) or shows the 10 richest members (`/tips classement`). Everyone starts with 1,000 Tips on each server |
| `/banque` | Borrows 100 to 5,000 Tips from the bank (`/banque emprunter`), to repay within 7 days with 10% interest, in one or several times (`/banque rembourser`), and shows your loan and the terms (`/banque pret`). One loan at a time, and no gifts to other members until it is repaid. When it is late, the bank takes what is owed from the balance, then again each day with a penalty of 5% of the amount borrowed (50% at most), and the shop is closed. The bot mentions you in the channel where you borrowed one day before the end and when it takes your Tips (it needs the "View Channel", "Send Messages" and "Embed Links" permissions there) |
| `/stats` | Shows the game statistics and the achievements of a member |
| `/profil` | Shows the level, XP, rank, messages and voice time of a member. A message gives 15 to 25 XP, once per minute at most, and each minute in voice gives 10 XP, with someone else in the channel and without being deafened |
| `/classement` | Shows the 10 members with the most XP, and your place |
| `/boutique` | Opens the shop, visible only to you: roles, name colors and card backs for the blackjack tables (for the roles and colors, the bot needs the "Manage Roles" permission and a role above the ones it gives) |
| `/boutique-gestion` | Puts a role on sale, changes its price (`vendre`) or withdraws it (`retirer`), 25 roles at most. Roles with sensitive permissions, on the server or in a channel, are refused (requires the "Manage Roles" permission) |
| `/blackjack` | Plays a blackjack game against the dealer for 10 to 1,000 Tips, with hit, stand, double, split and insurance. Two optional side bets of 10 to 500 Tips each: `paire` (Perfect Pairs) and `21-plus-3` (poker hand with the dealer's card). Without a move for 5 minutes, the bot stands for you |
| `/roulette` | Opens a roulette table in the channel, where up to 8 members bet 10 to 1,000 Tips each per round, on numbers or on the outside bets. The wheel spins 60 seconds after the first bet, or as soon as every member who bet has clicked "Lancer la roue" (the bot needs the "View Channel", "Send Messages", "Embed Links" and "Attach Files" permissions there) |
| `/machine-a-sous` | Spins a slot machine for 10 to 1,000 Tips. Three pandas also win a share of the jackpot of the server, in proportion to the bet (all of it for 1,000 Tips). The jackpot grows with 10% of the lost bets |
| `/grattage` | Buys a scratch card for 50, 200 or 1,000 Tips. Scratch its nine boxes one by one with the buttons: three identical symbols win their prize, up to 50,000 Tips. One card at a time per member, and after 10 minutes without a click, the bot scratches the rest for you |
| `/demineur` | Starts a minesweeper grid, free to play, at one of four levels: 5 x 5, 10 x 10, 15 x 15 or 20 x 15. A win gives 50, 200, 500 or 1,000 Tips, up to 2,000 Tips per day (Paris time) for all the levels together. The first dig is always safe, and every grid can be finished without guessing. The buttons show a zone of 5 x 5 cells, chosen in a menu, and dig or put flags. Several moves can also be typed at once (`B4 C7 !D5`, where `!` is a flag). One grid at a time per member, without a time limit |

To add a command, create a file in `src/commands` that exports `data` (its name and description) and `run`. `/help` picks it up automatically. If its messages have buttons that must survive a restart of the bot, start their custom ID with the command name (`event:join:12`) and also export `runComponent`, which receives them.

## Prisma

The data is stored in a SQLite database, `prisma/database.db`. This file is not in git, but the migrations in `prisma/migrations` must be committed.

| Table | Content |
| --- | --- |
| `Guild` | Settings of each Discord server |
| `Infraction` | Sanction history (warn, timeout, kick, ban) |
| `Reminder` | Scheduled reminders |
| `Event` | Events (a cancelled event is deleted) |
| `EventEntry` | Members registered to each event |
| `Wallet` | Tips balance of each member, per server |
| `Loan` | Last loan of each member at the bank, per server |
| `BlackjackGame` | Last blackjack game of each member, per server |
| `RouletteTable` | Roulette table of each channel, with its last numbers |
| `RoulettePlayer` | Chips and bets of each member at a roulette table |
| `SlotJackpot` | Jackpot of the slot machine, per server |
| `SlotSpin` | Slot machine spins whose result is not shown yet |
| `ScratchCard` | Last scratch card of each member, per server |
| `MinesweeperGame` | Last minesweeper grid of each member, per server |
| `MinesweeperRecord` | Best time of each member at each minesweeper level, and what they won that day |
| `GameStats` | Statistics of each member, per server and game |
| `Achievement` | Achievements unlocked by each member |
| `MemberXp` | XP, messages and voice time of each member, per server |
| `Purchase` | What each member bought in the shop |
| `ShopRole` | Roles on sale |
| `ColorRole` | Roles created by the bot for the name colors |

`/warn`, `/timeout`, `/kick` and `/ban` write to `Infraction`, and create the `Guild` row if it is missing. `/infractions` reads this history. `/config` reads and writes the settings in `Guild`, and only `/event` uses them for now. `/remind` writes to `Reminder`, and `src/services/reminders.js` checks this table every 10 seconds to send the reminders that are due, including those missed while the bot was off. `/event` writes to `Event` and `EventEntry`, and `src/services/events.js` checks these tables every 10 seconds to mention the members registered to the events that have started.

`/tips` and `/blackjack` move Tips in `Wallet` through `src/services/wallet.js`, always in a transaction. `/blackjack` saves each move in `BlackjackGame`, so a game continues after a restart of the bot, and `src/services/blackjack.js` checks this table every 10 seconds to finish the abandoned games.

`/banque` writes to `Loan`, and `src/services/bank.js` checks this table every minute to remind the members, and to take what is owed when a loan is late. The ranking of `/tips classement` deducts the debts.

`/roulette` takes the bets from `Wallet` as soon as they are placed, and pays the winnings in the same transaction as the draw. `src/services/roulette.js` checks `RouletteTable` every second to spin the wheels that are due, and shows the results that a restart of the bot interrupted.

`/machine-a-sous` takes the bet, draws the reels, pays the winnings and updates the jackpot in one transaction, before the animation. `src/services/slots.js` checks `SlotSpin` every 10 seconds to show the results that a restart of the bot interrupted.

`/grattage` takes the price and draws the whole card in one transaction, but only pays the winnings once the card is finished, so that `/tips` and `/stats` don't give the result away. `src/services/scratch.js` checks `ScratchCard` every 10 seconds to finish the abandoned cards, and shows the results that a restart of the bot interrupted.

`/demineur` places the mines at the first dig and saves each move in `MinesweeperGame`, so a game continues after a restart of the bot. The win is paid in the same transaction as the last move, within the daily limit counted in `MinesweeperRecord`.

`/boutique` takes the Tips and saves the purchase together, then gives the role. If Discord refuses it, the purchase is cancelled and the Tips are given back. A color role is created the first time someone buys it. The statistics and the achievements are saved in the same transaction as the winnings.

`src/services/xp.js` counts each message in `MemberXp` as it arrives (the bot doesn't read its content), and looks at who is in voice every minute, so a restart of the bot loses one minute at most. The AFK channel doesn't count.

### Tips and games

- `src/config/currency.js`: name of the currency, starting balance, daily gift and its bonus. After renaming it, register the slash commands again
- `src/config/bank.js`: limits, interest, duration and penalties of the loans. After a change, register the slash commands again
- `src/config/shop.js`: names and prices of the colors and card backs
- `src/config/xp.js`: XP given by the messages and the voice channels, and the cost of each level
- `src/profile/card.js`: drawing of the profile
- `src/services/achievements.js`: list of the achievements
- `src/games/blackjack/rules.js`: rules, side bets and bet limits. After a change of the side bets, `node -p "require('./src/games/blackjack/rules').getSideReturn('pair')"` (or `'trio'`) gives the share they give back in the long run, which must stay below 1
- `src/games/blackjack/table.js`: drawing of the table and the cards
- `src/games/blackjack/backs.js`: drawing of the card backs
- `src/games/roulette/rules.js`: bets, payouts, chips and bet limits
- `src/games/roulette/table.js`: drawing of the table and the chips
- `src/games/roulette/wheel.js` and `spin.js`: drawing of the wheel, and its animation
- `src/games/slots/rules.js`: reels, payouts, jackpot and bet limits. The machine gives back 95% of the bets in the long run: after a change, `node -p "require('./src/games/slots/rules').getReturn()"` gives the new rate, whose sum must stay below 1
- `src/games/slots/machine.js`, `symbols.js` and `spin.js`: drawing of the machine and its symbols, and its animation
- `src/games/scratch/rules.js`: prices, prizes and chances of the scratch cards. They give back 93 to 95% of the prices in the long run: after a change, `node -p "require('./src/games/scratch/rules').getReturn('gold')"` gives the new rate of a card (`bamboo`, `lantern` or `gold`), which must stay below 1
- `src/games/scratch/card.js`: drawing of the scratch cards
- `src/games/minesweeper/rules.js`: levels, rewards and daily limit. The columns and rows must be multiples of 5, 20 x 15 at most. After a change of the levels or the rewards, register the slash commands again
- `src/games/minesweeper/generator.js`: places the mines so that logic is enough to finish the grid
- `src/games/minesweeper/board.js`: drawing of the grid
- `src/games/drawing.js`: what the drawings of all the games share (fonts, cloth, panels, chips, panda)

### Interesting commands

| Command | Use |
| --- | --- |
| `npx prisma studio` | Browse and edit the data in the browser |
| `npx prisma migrate dev --name my_change` | Update the database after editing `prisma/schema.prisma` |
| `npx prisma migrate deploy` | Apply the new migrations, without ever resetting the data |
| `npx prisma generate` | Regenerate the client, after each schema change |
| `npx prisma migrate status` | Check that the database is up to date |

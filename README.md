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

`/warn`, `/timeout`, `/kick` and `/ban` write to `Infraction`, and create the `Guild` row if it is missing. `/infractions` reads this history. `/config` reads and writes the settings in `Guild`, and only `/event` uses them for now. `/remind` writes to `Reminder`, and `src/services/reminders.js` checks this table every 10 seconds to send the reminders that are due, including those missed while the bot was off. `/event` writes to `Event` and `EventEntry`, and `src/services/events.js` checks these tables every 10 seconds to mention the members registered to the events that have started.

### Interesting commands

| Command | Use |
| --- | --- |
| `npx prisma studio` | Browse and edit the data in the browser |
| `npx prisma migrate dev --name my_change` | Update the database after editing `prisma/schema.prisma` |
| `npx prisma generate` | Regenerate the client, after each schema change |
| `npx prisma migrate status` | Check that the database is up to date |

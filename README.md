# CERTIFIED NPCs: website and stats bot

## 1. Discord
1. Open the Discord Developer Portal, pick your bot, then **Bot**.
2. Turn on **Server Members Intent** (needed to count joins).
3. Make sure the bot is in your server and can see the channels you want counted.
4. In Discord, turn on Developer Mode, right-click your server and **Copy Server ID**.

## 2. Railway
1. Put this folder in a **private** GitHub repo and create a Railway project from it.
   (Or run `railway up` from this folder with the Railway CLI.)
2. Add a **volume** to the service, mounted at `/data`. Without it, stats and comments are wiped on every deploy.
3. Add these variables:

| Name | Value |
|---|---|
| `DISCORD_TOKEN` | your bot token (never put it in the code) |
| `GUILD_ID` | your server ID |
| `ADMIN_KEY` | a long password you make up, for deleting comments |
| `DATA_DIR` | `/data` |

4. Under the service's networking settings, generate a public domain. That is your website.

## Using it
- The logs should show `Bot online as ...`.
- To delete comments, open `https://your-domain/#admin`, reload, and enter your `ADMIN_KEY`.
- "Today" resets at midnight India time. "This week" is the last 7 days.
- Keep only one copy of this service running.

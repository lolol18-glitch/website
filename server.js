const express = require("express");
const { DatabaseSync } = require("node:sqlite");
const { Client, GatewayIntentBits, Events } = require("discord.js");
const fs = require("node:fs");
const path = require("node:path");

const { DISCORD_TOKEN, GUILD_ID, ADMIN_KEY, DATA_DIR = "./data", PORT = 3000 } = process.env;
const OFFSET = 5.5 * 3600e3; // "Today" starts at midnight India time

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, "npcs.db"));
db.exec(`
  CREATE TABLE IF NOT EXISTS events (kind TEXT, user TEXT, name TEXT, amount INTEGER, at INTEGER);
  CREATE INDEX IF NOT EXISTS events_at ON events (at);
  CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY, name TEXT, text TEXT, at INTEGER);
`);
const insert = db.prepare("INSERT INTO events VALUES (?, ?, ?, ?, ?)");
const record = (kind, member, amount) => insert.run(kind, member.id, member.displayName, amount, Date.now());

// ---------- Discord bot ----------
const bot = new Client({ intents: [
  GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers,
  GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildVoiceStates,
] });
let counts = { members: null, online: null };

bot.on(Events.GuildMemberAdd, m => { if (m.guild.id === GUILD_ID && !m.user.bot) record("join", m, 1); });
bot.on(Events.MessageCreate, msg => {
  if (msg.guildId === GUILD_ID && !msg.author.bot && msg.member) record("msg", msg.member, 1);
});

async function refreshCounts() {
  const g = await bot.guilds.fetch({ guild: GUILD_ID, withCounts: true, force: true });
  counts = { members: g.approximateMemberCount, online: g.approximatePresenceCount };
}
// Once a minute, give one voice minute to everyone sitting in a voice channel
function tickVoice() {
  const g = bot.guilds.cache.get(GUILD_ID);
  if (!g) return;
  for (const s of g.voiceStates.cache.values()) {
    if (s.channelId && s.channelId !== g.afkChannelId && s.member && !s.member.user.bot) record("voice", s.member, 1);
  }
}
bot.once(Events.ClientReady, () => {
  console.log(`Bot online as ${bot.user.tag}`);
  const safe = () => refreshCounts().catch(e => console.error("Counts:", e.message));
  safe();
  setInterval(safe, 5 * 60e3);
  setInterval(tickVoice, 60e3);
  setInterval(() => db.prepare("DELETE FROM events WHERE at < ?").run(Date.now() - 9 * 864e5), 3600e3);
});

if (DISCORD_TOKEN && GUILD_ID) bot.login(DISCORD_TOKEN).catch(e => console.error("Bot login failed:", e.message));
else console.warn("DISCORD_TOKEN or GUILD_ID missing: website runs without the bot.");

// ---------- Website and API ----------
function stats(since) {
  const total = kind => db.prepare("SELECT COALESCE(SUM(amount),0) n FROM events WHERE kind=? AND at>=?").get(kind, since).n;
  const top = kind => db.prepare(
    "SELECT name, SUM(amount) n, MAX(at) FROM events WHERE kind=? AND at>=? GROUP BY user ORDER BY n DESC LIMIT 5"
  ).all(kind, since);
  const hours = min => (min / 60).toFixed(1);
  return {
    joins: total("join"), messages: total("msg"), voice: hours(total("voice")),
    topText: top("msg").map(r => [r.name, String(r.n)]),
    topVoice: top("voice").map(r => [r.name, hours(r.n) + " h"]),
  };
}

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "2kb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/stats", (req, res) => {
  const today = Math.floor((Date.now() + OFFSET) / 864e5) * 864e5 - OFFSET;
  res.json({ ...counts, day: stats(today), week: stats(today - 6 * 864e5) });
});

app.get("/api/comments", (req, res) =>
  res.json(db.prepare("SELECT * FROM comments ORDER BY at DESC LIMIT 100").all()));

const lastPost = new Map();
app.post("/api/comments", (req, res) => {
  const clean = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
  const name = clean(req.body?.name, 30), text = clean(req.body?.text, 300);
  if (!name || !text) return res.status(400).json({ error: "Add your name and a comment." });
  if (Date.now() - (lastPost.get(req.ip) || 0) < 30e3) return res.status(429).json({ error: "Wait 30 seconds, then post again." });
  lastPost.set(req.ip, Date.now());
  db.prepare("INSERT INTO comments (name, text, at) VALUES (?, ?, ?)").run(name, text, Date.now());
  res.sendStatus(201);
});

app.delete("/api/comments/:id", (req, res) => {
  if (!ADMIN_KEY || req.get("x-admin-key") !== ADMIN_KEY) return res.sendStatus(403);
  db.prepare("DELETE FROM comments WHERE id=?").run(Number(req.params.id) || 0);
  res.sendStatus(204);
});

app.listen(PORT, () => console.log(`Website on port ${PORT}`));

// Shared helpers for the API routes: database, password hashing, sessions.
const crypto = require("crypto");
const { promisify } = require("util");
const { neon } = require("@neondatabase/serverless");

const scrypt = promisify(crypto.scrypt);
const sql = neon(process.env.DATABASE_URL);

const COOKIE = "sid";
const SESSION_DAYS = 30;

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch (err) { return {}; }
  }
  return {};
}

function newId() {
  return crypto.randomBytes(9).toString("base64url"); // 12 URL-safe characters
}

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

// scrypt is a slow, memory-hard hash built into Node. Each user gets a random salt.
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, 64);
  return { hash: key.toString("hex"), salt };
}

async function checkPassword(password, salt, hash) {
  const key = await scrypt(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return expected.length === key.length && crypto.timingSafeEqual(key, expected);
}

function cookieValue(req, name) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

// The browser only ever holds a random token. The database keeps a hash of it.
async function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await sql`INSERT INTO sessions (token_hash, user_id, expires_at)
            VALUES (${sha256(token)}, ${userId}, ${expires})`;
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}`
  );
}

async function currentUser(req) {
  const token = cookieValue(req, COOKIE);
  if (!token) return null;
  const rows = await sql`SELECT u.id, u.email FROM sessions s
                         JOIN users u ON u.id = s.user_id
                         WHERE s.token_hash = ${sha256(token)} AND s.expires_at > now()`;
  return rows[0] || null;
}

async function endSession(req, res) {
  const token = cookieValue(req, COOKIE);
  if (token) await sql`DELETE FROM sessions WHERE token_hash = ${sha256(token)}`;
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`);
}

// Client IP (Vercel puts the real address first in x-forwarded-for)
// The first entry is typed by the client; the last one is added by Vercel, so only that one is trusted.
function clientIp(req) {
  const parts = String(req.headers["x-forwarded-for"] || "").split(",");
  const fwd = (parts[parts.length - 1] || "").trim();
  return (fwd || (req.socket && req.socket.remoteAddress) || "unknown").slice(0, 64);
}

// Allows at most `max` hits per `minutes` for this key. Returns true if the hit is allowed.
async function rateLimit(rawKey, max, minutes) {
  const key = sha256(rawKey).slice(0, 40); // never store the raw IP here
  const rows = await sql`INSERT INTO rate_limits (key, window_start, hits) VALUES (${key}, now(), 1)
    ON CONFLICT (key) DO UPDATE SET
      window_start = CASE WHEN rate_limits.window_start < now() - make_interval(mins => ${minutes})
                          THEN now() ELSE rate_limits.window_start END,
      hits = CASE WHEN rate_limits.window_start < now() - make_interval(mins => ${minutes})
                  THEN 1 ELSE rate_limits.hits + 1 END
    RETURNING hits`;
  return rows[0].hits <= max;
}

// Only keeps the fields the page understands, with safe colours and images
const COLOR = /^#[0-9a-fA-F]{6}$/;
const IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+\/=]+$/;
const SPOTIFY = /^https:\/\/open\.spotify\.com\/(intl-[a-z]{2}\/)?(track|album|playlist|episode)\/[A-Za-z0-9]{10,40}(\?[^\s]*)?$/;
function spotify(v) { return typeof v === "string" && v.length <= 200 && SPOTIFY.test(v) ? v : ""; }
const STYLES = ["text", "box", "circle", "star", "ticket", "sticky", "bubble", "heart", "ribbon", "neon", "polaroid"];

function str(v, max) { return String(v == null ? "" : v).slice(0, max); }
function style(v) { return STYLES.indexOf(v) >= 0 ? v : "text"; }
function color(v, d) { return typeof v === "string" && COLOR.test(v) ? v : d; }
function image(v) {
  return typeof v === "string" && v.length <= 3000000 && (v === "" || IMAGE.test(v)) ? v : "";
}
function places(list) {
  return (Array.isArray(list) ? list : []).slice(0, 20).map(function (s) { return str(s, 60).trim(); }).filter(Boolean);
}
function cleanConfig(c) {
  c = c && typeof c === "object" ? c : {};
  const extra = (Array.isArray(c.extra) ? c.extra : []).slice(0, 50).map(function (x) {
    x = x || {};
    return { q: str(x.q, 200), style: style(x.style), type: x.type === "text" ? "text" : "options",
             msg: str(x.msg, 500), places: places(x.places) };
  });
  return {
    title: str(c.title, 120), q1: str(c.q1, 200), q1Style: style(c.q1Style), msg1: str(c.msg1, 500),
    q2: str(c.q2, 200), q2Style: style(c.q2Style), places: places(c.places),
    q3: str(c.q3, 200), q3Style: style(c.q3Style), msg3: str(c.msg3, 500),
    type1: c.type1 === "text" ? "text" : "options", type2: c.type2 === "text" ? "text" : "options",
    bg: color(c.bg, "#ff8fab"), fg: color(c.fg, "#1d1d1f"), btn: color(c.btn, "#ffffff"), btnFg: color(c.btnFg, "#1d1d1f"),
    bgImg: image(c.bgImg), photoImg: image(c.photoImg), song: spotify(c.song), extra: extra
  };
}

module.exports = {
  clientIp, rateLimit, cleanConfig,
  sql, json, readBody, newId, hashPassword, checkPassword,
  createSession, currentUser, endSession,
};

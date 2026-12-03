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

module.exports = {
  sql, json, readBody, newId, hashPassword, checkPassword,
  createSession, currentUser, endSession,
};

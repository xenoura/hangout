const crypto = require("crypto");
const { sql, json } = require("../lib/auth");

function sameSecret(header, secret) {
  const a = Buffer.from(String(header || ""));
  const b = Buffer.from("Bearer " + secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Runs once a day (see vercel.json). Vercel sends "Authorization: Bearer CRON_SECRET".
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(req.headers["authorization"], secret)) {
    return json(res, 401, { error: "Not allowed" });
  }

  // Invites made without an account, older than 30 days (their views are removed too)
  await sql`DELETE FROM invites WHERE user_id IS NULL AND created_at < now() - interval '30 days'`;
  // Entries older than 30 days
  await sql`DELETE FROM login_events WHERE created_at < now() - interval '30 days'`;
  await sql`DELETE FROM site_visits WHERE created_at < now() - interval '30 days'`;
  await sql`DELETE FROM invite_answers WHERE created_at < now() - interval '30 days'`;
  await sql`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`;
  // Failed login records older than a day, and expired sessions
  await sql`DELETE FROM login_attempts WHERE attempted_at < now() - interval '1 day'`;
  await sql`DELETE FROM sessions WHERE expires_at < now()`;

  return json(res, 200, { ok: true });
};

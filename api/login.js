const { sql, json, readBody, checkPassword, createSession, clientIp, rateLimit } = require("../lib/auth");

// After 5 wrong passwords for one email, block further attempts for 15 minutes
const MAX_FAILED = 5;
const WINDOW_MINUTES = 15;

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });

  if (!(await rateLimit("login-ip:" + clientIp(req), 40, 15))) {
    return json(res, 429, { error: "Too many attempts. Wait 15 minutes and try again." });
  }

  const body = readBody(req);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  const recent = await sql`SELECT COUNT(*)::int AS n FROM login_attempts
                           WHERE email = ${email}
                             AND attempted_at > now() - make_interval(mins => ${WINDOW_MINUTES})`;
  if (recent[0].n >= MAX_FAILED) {
    return json(res, 429, { error: "Too many wrong attempts. Wait 15 minutes and try again." });
  }

  const rows = await sql`SELECT id, email, password_hash, salt FROM users WHERE email = ${email}`;
  const user = rows[0];
  const ok = user && (await checkPassword(password, user.salt, user.password_hash));

  if (!ok) {
    await sql`INSERT INTO login_attempts (email) VALUES (${email})`;
    return json(res, 401, { error: "Wrong email or password" });
  }

  await sql`DELETE FROM login_attempts WHERE email = ${email}`;
  const ua = String(req.headers["user-agent"] || "").slice(0, 300);
  await sql`INSERT INTO login_events (user_id, user_agent) VALUES (${user.id}, ${ua})`;
  await createSession(res, user.id);
  return json(res, 200, { user: { email: user.email } });
};

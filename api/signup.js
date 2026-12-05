const { sql, json, readBody, hashPassword, createSession, clientIp, rateLimit } = require("../lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });

  if (!(await rateLimit("signup:" + clientIp(req), 10, 60))) {
    return json(res, 429, { error: "Too many sign-ups. Try again later." });
  }

  const body = readBody(req);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res, 400, { error: "Enter a valid email" });
  if (password.length < 8) return json(res, 400, { error: "Password must be at least 8 characters" });

  const existing = await sql`SELECT id FROM users WHERE email = ${email}`;
  if (existing.length) return json(res, 409, { error: "Não foi possível criar a conta com este email. Tenta outro ou entra na tua conta." });

  const { hash, salt } = await hashPassword(password);
  const rows = await sql`INSERT INTO users (email, password_hash, salt)
                         VALUES (${email}, ${hash}, ${salt}) RETURNING id, email`;
  const ua = String(req.headers["user-agent"] || "").slice(0, 300);
  await sql`INSERT INTO login_events (user_id, user_agent) VALUES (${rows[0].id}, ${ua})`;
  await createSession(res, rows[0].id);
  return json(res, 200, { user: { email: rows[0].email } });
};

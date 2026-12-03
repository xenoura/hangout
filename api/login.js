const { sql, json, readBody, checkPassword, createSession } = require("../lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });

  const body = readBody(req);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  const rows = await sql`SELECT id, email, password_hash, salt FROM users WHERE email = ${email}`;
  const user = rows[0];
  const ok = user && (await checkPassword(password, user.salt, user.password_hash));
  if (!ok) return json(res, 401, { error: "Wrong email or password" });

  await createSession(res, user.id);
  return json(res, 200, { user: { email: user.email } });
};

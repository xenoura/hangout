const crypto = require("crypto");
const { sql, json, readBody, clientIp, rateLimit, currentUser } = require("../lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });
  const ip = clientIp(req);
  if (!(await rateLimit("visit:" + ip, 300, 60))) return json(res, 429, { error: "Too many requests" });

  const body = readBody(req);
  const path = String(body.path || "/").slice(0, 200);
  const ua = String(req.headers["user-agent"] || "").slice(0, 300);

  // Same person on the same day gets the same hash; a new day gives a new one.
  const day = new Date().toISOString().slice(0, 10);
  const visitor = crypto.createHash("sha256").update(day + "|" + ip + "|" + ua + "|" + (process.env.VISIT_SALT || "hangout")).digest("hex").slice(0, 32);

  const user = await currentUser(req);
  await sql`INSERT INTO site_visits (visitor_hash, user_id, user_agent, path)
            VALUES (${visitor}, ${user ? user.id : null}, ${ua}, ${path})`;
  return json(res, 200, { ok: true });
};

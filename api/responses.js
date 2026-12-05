const crypto = require("crypto");
const { sql, json, readBody, clientIp, rateLimit } = require("../lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });
  if (!(await rateLimit("responses:" + clientIp(req), 60, 60))) return json(res, 429, { error: "Demasiados pedidos. Tenta daqui a pouco." });

  const body = readBody(req);
  const token = String(body.token || "").slice(0, 100);
  if (!token) return json(res, 400, { error: "Link inválido." });

  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const rows = await sql`SELECT id, title, user_id, created_at, results_expires, disabled FROM invites WHERE results_hash = ${hash}`;
  const inv = rows[0];
  if (!inv || !inv.results_expires || new Date(inv.results_expires).getTime() <= Date.now()) {
    return json(res, 404, { error: "Este link expirou ou não existe." });
  }
  if (inv.user_id === null && Date.now() - new Date(inv.created_at).getTime() > 30 * 86400000) {
    return json(res, 404, { error: "Este link expirou." });
  }

  if (body.action === "disable" || body.action === "enable") {
    const off = body.action === "disable";
    await sql`UPDATE invites SET disabled = ${off} WHERE id = ${inv.id}`;
    return json(res, 200, { disabled: off });
  }

  const answers = await sql`SELECT answers, created_at FROM invite_answers
                            WHERE invite_id = ${inv.id} ORDER BY created_at DESC LIMIT 500`;
  const count = await sql`SELECT COUNT(*)::int AS n FROM invite_answers WHERE invite_id = ${inv.id}`;
  return json(res, 200, { title: inv.title, expires: inv.results_expires, disabled: inv.disabled, count: count[0].n, answers: answers });
};

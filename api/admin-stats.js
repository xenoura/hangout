const { sql, json, currentUser } = require("../lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "GET") return json(res, 405, { error: "Method not allowed" });

  const user = await currentUser(req);
  if (!user) return json(res, 401, { error: "Log in first" });

  const admin = await sql`SELECT is_admin FROM users WHERE id = ${user.id}`;
  if (!admin.length || !admin[0].is_admin) return json(res, 403, { error: "Sem acesso" });

  // Distinct users who entered per day (Lisbon time), last 30 days
  const days = await sql`SELECT to_char(e.created_at AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD') AS day,
                                COUNT(DISTINCT e.user_id)::int AS count,
                                ARRAY_AGG(DISTINCT u.email ORDER BY u.email) AS emails
                         FROM login_events e
                         JOIN users u ON u.id = e.user_id
                         WHERE e.created_at > now() - interval '30 days'
                         GROUP BY 1
                         ORDER BY 1`;

  // Every entry in the last 30 days, newest first, with the browser info
  const recent = await sql`SELECT u.email, e.created_at, e.user_agent
                           FROM login_events e
                           JOIN users u ON u.id = e.user_id
                           WHERE e.created_at > now() - interval '30 days'
                           ORDER BY e.created_at DESC
                           LIMIT 300`;

  return json(res, 200, { days: days, recent: recent });
};

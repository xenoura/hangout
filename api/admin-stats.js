const { sql, json, currentUser } = require("../lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "GET") return json(res, 405, { error: "Method not allowed" });

  const user = await currentUser(req);
  if (!user) return json(res, 401, { error: "Log in first" });

  const admin = await sql`SELECT is_admin FROM users WHERE id = ${user.id}`;
  if (!admin.length || !admin[0].is_admin) return json(res, 403, { error: "Sem acesso" });

  // Distinct visitors per day (Lisbon time), last 30 days; emails only for people with an account
  const days = await sql`SELECT to_char(v.created_at AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD') AS day,
                                COUNT(DISTINCT v.visitor_hash)::int AS count,
                                ARRAY_AGG(DISTINCT u.email ORDER BY u.email) FILTER (WHERE u.email IS NOT NULL) AS emails
                         FROM site_visits v
                         LEFT JOIN users u ON u.id = v.user_id
                         WHERE v.created_at > now() - interval '30 days'
                         GROUP BY 1
                         ORDER BY 1`;

  // Every visit in the last 30 days, newest first
  const recent = await sql`SELECT u.email, v.visitor_hash, v.created_at, v.user_agent, v.path, v.ip
                           FROM site_visits v
                           LEFT JOIN users u ON u.id = v.user_id
                           WHERE v.created_at > now() - interval '30 days'
                           ORDER BY v.created_at DESC
                           LIMIT 500`;

  return json(res, 200, { days: days, recent: recent });
};

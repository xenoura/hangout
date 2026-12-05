const { sql, json, readBody, clientIp, rateLimit } = require("../lib/auth");

const EVENTS = ["open", "finish"];

// Records that someone opened an invite ("open") or reached its last screen ("finish").
// visitor is a random id kept in the browser. Each visitor counts once per event.
module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });

  if (!(await rateLimit("track:" + clientIp(req), 120, 60))) return json(res, 429, { error: "Too many requests" });

  const body = readBody(req);
  const id = String(body.id || "").slice(0, 64);
  const visitor = String(body.visitor || "").slice(0, 64);
  const event = String(body.event || "");

  if (!id || !visitor || EVENTS.indexOf(event) < 0) return json(res, 400, { error: "Bad request" });

  // Caps how fast one invite can gain views or finishes, whatever visitor ids are sent
  if (!(await rateLimit("track-invite:" + id, 200, 60))) return json(res, 429, { error: "Too many requests" });

  await sql`INSERT INTO invite_events (invite_id, visitor_id, event)
            SELECT i.id, ${visitor}, ${event} FROM invites i
            WHERE i.id = ${id}
              AND NOT EXISTS (SELECT 1 FROM invite_events e
                              WHERE e.invite_id = i.id AND e.visitor_id = ${visitor} AND e.event = ${event})`;

  if (event === "finish" && Array.isArray(body.answers)) {
    const list = body.answers.slice(0, 60).map(function (x) {
      return { q: String((x && x.q) || "").slice(0, 200), a: String((x && x.a) || "").slice(0, 200) };
    });
    if (list.length) {
      await sql`INSERT INTO invite_answers (invite_id, visitor_id, answers)
                SELECT i.id, ${visitor}, ${JSON.stringify(list)}::jsonb FROM invites i WHERE i.id = ${id}
                ON CONFLICT (invite_id, visitor_id) DO NOTHING`;
    }
  }
  return json(res, 200, { ok: true });
};

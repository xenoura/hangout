const { sql, json, readBody } = require("../lib/auth");

const EVENTS = ["open", "finish"];

// Records that someone opened an invite ("open") or reached its last screen ("finish").
// visitor is a random id kept in the browser, so the same person is counted once.
module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });

  const body = readBody(req);
  const id = String(body.id || "").slice(0, 64);
  const visitor = String(body.visitor || "").slice(0, 64);
  const event = String(body.event || "");

  if (!id || !visitor || EVENTS.indexOf(event) < 0) return json(res, 400, { error: "Bad request" });

  // Only records the event if the invite exists
  await sql`INSERT INTO invite_events (invite_id, visitor_id, event)
            SELECT id, ${visitor}, ${event} FROM invites WHERE id = ${id}`;
  return json(res, 200, { ok: true });
};

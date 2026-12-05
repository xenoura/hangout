const crypto = require("crypto");
const { sql, json, readBody, newId, currentUser, clientIp, rateLimit, cleanConfig } = require("../lib/auth");

const sha256hex = (t) => crypto.createHash("sha256").update(t).digest("hex");

const MAX_CONFIG_CHARS = 4000000;
const MAX_ANON_CONFIG_CHARS = 1500000; // without an account: about one photo and one background

module.exports = async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const id = url.searchParams.get("id");

  // Anyone with the link can view an invite
  if (req.method === "GET" && id) {
    const rows = await sql`SELECT title, config, user_id, created_at, disabled FROM invites WHERE id = ${id}`;
    if (!rows.length) return json(res, 404, { error: "Invite not found" });
    if (rows[0].disabled) return json(res, 404, { error: "Este convite já não está disponível." });
    // Invites made without an account expire after 30 days
    const expired = rows[0].user_id === null &&
      Date.now() - new Date(rows[0].created_at).getTime() > 30 * 86400000;
    if (expired) return json(res, 404, { error: "Este convite expirou" });
    return json(res, 200, { title: rows[0].title, config: rows[0].config });
  }

  // Login is optional: it is only needed to see and manage your saved invites
  const user = await currentUser(req);

  if (req.method === "GET") {
    if (!user) return json(res, 401, { error: "Log in to see your saved invites" });
    const rows = await sql`SELECT i.id, i.title, i.updated_at,
                             (SELECT COUNT(DISTINCT e.visitor_id) FROM invite_events e
                               WHERE e.invite_id = i.id AND e.event = 'open')::int AS views,
                             (SELECT COUNT(DISTINCT e.visitor_id) FROM invite_events e
                               WHERE e.invite_id = i.id AND e.event = 'finish')::int AS finished
                           FROM invites i
                           WHERE i.user_id = ${user.id} ORDER BY i.updated_at DESC`;
    return json(res, 200, { invites: rows });
  }

  if (req.method === "POST") {
    const body = readBody(req);

    // Owner asks for a new results link (the old one stops working)
    if (body.results === true && body.id) {
      if (!user) return json(res, 401, { error: "Log in to change a saved invite" });
      const token = crypto.randomBytes(24).toString("base64url");
      const rows = await sql`UPDATE invites SET results_hash = ${sha256hex(token)},
                               results_expires = now() + interval '30 days'
                             WHERE id = ${String(body.id)} AND user_id = ${user.id} RETURNING id`;
      if (!rows.length) return json(res, 404, { error: "Invite not found" });
      return json(res, 200, { id: rows[0].id, results: token });
    }
    const title = String(body.title || "Untitled invite").trim().slice(0, 120) || "Untitled invite";
    if (!body.config || typeof body.config !== "object") return json(res, 400, { error: "Missing invite" });

    const text = JSON.stringify(cleanConfig(body.config));
    const limit = user ? MAX_CONFIG_CHARS : MAX_ANON_CONFIG_CHARS;
    if (text.length > limit) return json(res, 413, { error: "The image is too large. Use a smaller one." });

    // Changing an existing invite needs the owner to be logged in
    if (body.id) {
      if (!user) return json(res, 401, { error: "Log in to change a saved invite" });
      const rows = await sql`UPDATE invites SET title = ${title}, config = ${text}::jsonb, updated_at = now()
                             WHERE id = ${String(body.id)} AND user_id = ${user.id} RETURNING id`;
      if (!rows.length) return json(res, 404, { error: "Invite not found" });
      return json(res, 200, { id: rows[0].id });
    }

    // New invite: works with or without login. Without login, user_id stays empty.
    if (!user && !(await rateLimit("invite:" + clientIp(req), 20, 60))) {
      return json(res, 429, { error: "Muitos convites criados seguidos. Tenta daqui a pouco." });
    }
    const newInvite = newId();
    const ownerId = user ? user.id : null;
    const token = crypto.randomBytes(24).toString("base64url");
    await sql`INSERT INTO invites (id, user_id, title, config, results_hash, results_expires)
              VALUES (${newInvite}, ${ownerId}, ${title}, ${text}::jsonb,
                      ${sha256hex(token)}, now() + interval '30 days')`;
    return json(res, 200, { id: newInvite, results: token });
  }

  if (req.method === "DELETE" && id) {
    if (!user) return json(res, 401, { error: "Log in to delete an invite" });
    await sql`DELETE FROM invites WHERE id = ${id} AND user_id = ${user.id}`;
    return json(res, 200, { ok: true });
  }

  return json(res, 405, { error: "Method not allowed" });
};

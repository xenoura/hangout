const { json, endSession } = require("../lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });
  await endSession(req, res);
  return json(res, 200, { ok: true });
};

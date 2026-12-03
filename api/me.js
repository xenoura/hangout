const { json, currentUser } = require("../lib/auth");

module.exports = async (req, res) => {
  const user = await currentUser(req);
  return json(res, 200, { user: user ? { email: user.email } : null });
};

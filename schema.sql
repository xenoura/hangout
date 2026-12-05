-- Run this once in the Neon SQL Editor (Neon dashboard → SQL Editor → paste → Run).

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  salt          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS invites (
  id         TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL DEFAULT 'Untitled invite',
  config     JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invites_user_idx ON invites(user_id);

-- Added later: failed login attempts, used for the login limit
CREATE TABLE IF NOT EXISTS login_attempts (
  id           BIGSERIAL PRIMARY KEY,
  email        TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_attempts_email_idx ON login_attempts(email, attempted_at);

-- Added later: invites can be created without an account (user_id may be empty)
ALTER TABLE invites ALTER COLUMN user_id DROP NOT NULL;

-- Added later: view statistics for invites
CREATE TABLE IF NOT EXISTS invite_events (
  id         BIGSERIAL PRIMARY KEY,
  invite_id  TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
  visitor_id TEXT NOT NULL,
  event      TEXT NOT NULL CHECK (event IN ('open', 'finish')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invite_events_invite_idx ON invite_events(invite_id, event);

-- Added later: admin dashboard and entry chart
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS login_events (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_events_created_idx ON login_events(created_at);

-- Added later: device and browser of each entry
ALTER TABLE login_events ADD COLUMN IF NOT EXISTS user_agent TEXT;

-- Added later: invites without an account expire after 30 days; entries are kept 30 days
-- (the cleanup job in api/cleanup.js does the deleting once a day)

-- Added later: rate limits (protects sign-up, login, invite creation and view counting)
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  hits         INTEGER NOT NULL DEFAULT 0
);

-- Added later: every visit to the site (for the admin chart)
CREATE TABLE IF NOT EXISTS site_visits (
  id           BIGSERIAL PRIMARY KEY,
  visitor_hash TEXT NOT NULL,
  user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  user_agent   TEXT,
  path         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_visits_created_idx ON site_visits(created_at);

-- Added later: IP of each visit (shown in the admin dashboard, deleted after 30 days)
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS ip TEXT;

-- Added later: answers and the results link (expires after 30 days)
ALTER TABLE invites ADD COLUMN IF NOT EXISTS results_hash TEXT;
ALTER TABLE invites ADD COLUMN IF NOT EXISTS results_expires TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS invite_answers (
  id         BIGSERIAL PRIMARY KEY,
  invite_id  TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
  visitor_id TEXT NOT NULL,
  answers    JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (invite_id, visitor_id)
);

-- Added later: the creator can switch an invite off (and on again)
ALTER TABLE invites ADD COLUMN IF NOT EXISTS disabled BOOLEAN NOT NULL DEFAULT false;

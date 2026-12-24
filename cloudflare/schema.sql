-- CITS Attendance - D1 schema (normalized)
-- Run: wrangler d1 execute cits-attendance-db --remote --file=schema.sql
-- Note: worker runtime me missing tables/columns ensureSessionTables() se bhi ban jate hain.

CREATE TABLE IF NOT EXISTS trainees (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  roll         TEXT DEFAULT '',
  batch        TEXT DEFAULT '',
  email        TEXT DEFAULT '',
  mobile       TEXT DEFAULT '',
  total_leave  REAL DEFAULT 12,
  active       INTEGER DEFAULT 1,
  updated_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_trainees_email  ON trainees(email);
CREATE INDEX IF NOT EXISTS idx_trainees_mobile ON trainees(mobile);

CREATE TABLE IF NOT EXISTS attendance (
  id          TEXT PRIMARY KEY,
  trainee_id  TEXT NOT NULL,
  date        TEXT NOT NULL,
  in_time     TEXT,
  out_time    TEXT,
  status      TEXT DEFAULT 'PRESENT',
  leave_days  REAL DEFAULT 0,
  source      TEXT DEFAULT 'manual',   -- manual | admin-import | admin-approved | trainee_pending | trainee
  note        TEXT DEFAULT '',
  updated_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_att_trainee_date ON attendance(trainee_id, date);
CREATE INDEX IF NOT EXISTS idx_att_date         ON attendance(date);

CREATE TABLE IF NOT EXISTS registrations (
  email           TEXT PRIMARY KEY,
  name            TEXT DEFAULT '',
  address         TEXT DEFAULT '',
  cits_no         TEXT DEFAULT '',
  mobile          TEXT DEFAULT '',
  trade           TEXT DEFAULT '',
  gender          TEXT DEFAULT '',
  institute       TEXT DEFAULT '',
  institute_city  TEXT DEFAULT '',
  status          TEXT DEFAULT 'pending', -- pending | approved | rejected | deleted
  email_verified  INTEGER DEFAULT 0,
  mobile_verified INTEGER DEFAULT 0,
  via             TEXT DEFAULT 'web',
  created_at      TEXT,
  reviewed_at     TEXT,
  pass_hash       TEXT,
  pass_salt       TEXT
);
CREATE INDEX IF NOT EXISTS idx_reg_status ON registrations(status);
CREATE INDEX IF NOT EXISTS idx_reg_mobile ON registrations(mobile);

CREATE TABLE IF NOT EXISTS holidays (
  date TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  email     TEXT PRIMARY KEY,
  name      TEXT DEFAULT '',
  photo_url TEXT DEFAULT '',
  is_admin  INTEGER DEFAULT 0,
  last_seen TEXT
);

CREATE TABLE IF NOT EXISTS otp (
  email      TEXT PRIMARY KEY,
  otp        TEXT NOT NULL,             -- HMAC hash, plaintext nahi
  expires_at INTEGER NOT NULL,
  payload    TEXT
);

CREATE TABLE IF NOT EXISTS links (
  token      TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- legacy single-document store (migration / kv-backed rate limits & flags)
CREATE TABLE IF NOT EXISTS kv (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- session lifecycle / archive tables (worker ensureSessionTables bhi banata hai)
CREATE TABLE IF NOT EXISTS sessions (
  code          TEXT PRIMARY KEY,
  start_date    TEXT NOT NULL,
  end_date      TEXT NOT NULL,
  archive_after TEXT,
  active        INTEGER DEFAULT 1,
  archived_at   TEXT,
  created_at    TEXT
);

CREATE TABLE IF NOT EXISTS archive_attendance (
  session     TEXT,
  trainee_id  TEXT,
  email       TEXT,
  name        TEXT,
  date        TEXT,
  in_time     TEXT,
  out_time    TEXT,
  status      TEXT,
  source      TEXT,
  archived_at TEXT
);

CREATE TABLE IF NOT EXISTS archive_registrations (
  session     TEXT,
  email       TEXT,
  name        TEXT,
  cits_no     TEXT,
  mobile      TEXT,
  trade       TEXT,
  institute   TEXT,
  status      TEXT,
  created_at  TEXT,
  archived_at TEXT
);

CREATE TABLE IF NOT EXISTS archive_backups (
  id                  TEXT PRIMARY KEY,
  session             TEXT,
  created_at          TEXT,
  attendance_count    INTEGER,
  registrations_count INTEGER,
  payload             TEXT
);

CREATE TABLE IF NOT EXISTS admin_audit (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  actor  TEXT,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  ip     TEXT
);

-- per-session revocation (worker ensureSessionTables bhi banata hai)
CREATE TABLE IF NOT EXISTS user_sessions (
  jti        TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_email ON user_sessions(email);

CREATE TABLE IF NOT EXISTS admin_sessions (
  jti        TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS deleted_registrations (
  email          TEXT PRIMARY KEY,
  name           TEXT,
  cits_no        TEXT,
  mobile         TEXT,
  trade          TEXT,
  gender         TEXT,
  institute      TEXT,
  institute_city TEXT,
  address        TEXT,
  status         TEXT,
  deleted_at     TEXT,
  deleted_by     TEXT,
  payload        TEXT
);

CREATE TABLE android_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  name TEXT NOT NULL DEFAULT '',
  name_encoding TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX android_sessions_expiry ON android_sessions(expires_at);

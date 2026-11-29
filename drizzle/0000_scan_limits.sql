CREATE TABLE scan_limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX scan_limits_expiry ON scan_limits(expires_at);

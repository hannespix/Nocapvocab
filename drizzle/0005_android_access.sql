ALTER TABLE android_sessions ADD COLUMN allow_ai INTEGER NOT NULL DEFAULT 0 CHECK (allow_ai IN (0, 1));
--> statement-breakpoint
CREATE INDEX android_sessions_user ON android_sessions(user_id);

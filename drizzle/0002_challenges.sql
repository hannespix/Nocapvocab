CREATE TABLE challenges (
 id TEXT PRIMARY KEY NOT NULL,
 owner_id TEXT NOT NULL,
 payload TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX challenges_owner_created ON challenges(owner_id,created_at);
--> statement-breakpoint
CREATE INDEX challenges_created ON challenges(created_at);

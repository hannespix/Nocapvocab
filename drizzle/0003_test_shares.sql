CREATE TABLE test_shares (
 id TEXT PRIMARY KEY NOT NULL,
 owner_id TEXT NOT NULL,
 test_id TEXT NOT NULL,
 payload TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX test_shares_owner ON test_shares(owner_id,created_at);
--> statement-breakpoint
CREATE INDEX test_shares_created ON test_shares(created_at);
--> statement-breakpoint
CREATE TABLE test_suggestions (
 id TEXT PRIMARY KEY NOT NULL,
 share_id TEXT NOT NULL,
 author_id TEXT NOT NULL,
 nickname TEXT NOT NULL,
 payload TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 reply TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL,
 resolved_at INTEGER
);
--> statement-breakpoint
CREATE INDEX test_suggestions_share ON test_suggestions(share_id,created_at);
--> statement-breakpoint
CREATE INDEX test_suggestions_author ON test_suggestions(author_id,created_at);

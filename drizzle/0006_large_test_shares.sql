ALTER TABLE test_shares ADD COLUMN total_items INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE test_shares ADD COLUMN uploaded_items INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE test_share_words (
 share_id TEXT NOT NULL REFERENCES test_shares(id) ON DELETE CASCADE,
 position INTEGER NOT NULL,
 word_id TEXT NOT NULL,
 payload TEXT NOT NULL,
 PRIMARY KEY (share_id,position),
 UNIQUE (share_id,word_id)
);

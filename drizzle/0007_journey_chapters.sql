CREATE TABLE IF NOT EXISTS journey_chapters (
  owner_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  payload TEXT,
  PRIMARY KEY (owner_id, chapter_id)
);

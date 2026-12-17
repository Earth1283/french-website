CREATE TABLE content_audio (
  content_id TEXT PRIMARY KEY REFERENCES content_items(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL,
  bytes BLOB NOT NULL
);

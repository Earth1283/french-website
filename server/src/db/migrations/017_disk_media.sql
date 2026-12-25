CREATE TABLE content_audio_new (
  content_id TEXT PRIMARY KEY REFERENCES content_items(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL,
  file_path TEXT NOT NULL,
  byte_size INTEGER NOT NULL
);

INSERT INTO content_audio_new (content_id, mime_type, file_path, byte_size)
SELECT content_id,
       mime_type,
       'audio/' || content_id || '.' || CASE mime_type
         WHEN 'audio/wav' THEN 'wav'
         WHEN 'audio/mpeg' THEN 'mp3'
         WHEN 'audio/ogg' THEN 'ogg'
         WHEN 'audio/mp4' THEN 'm4a'
         WHEN 'audio/flac' THEN 'flac'
         WHEN 'audio/webm' THEN 'webm'
         ELSE 'bin'
       END,
       length(bytes)
FROM content_audio;

DROP TABLE content_audio;
ALTER TABLE content_audio_new RENAME TO content_audio;

CREATE TABLE textbooks_new (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  format TEXT NOT NULL CHECK(format IN ('pdf','epub')),
  kind TEXT NOT NULL DEFAULT 'textbook' CHECK(kind IN ('textbook','reading')),
  file_path TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO textbooks_new (id, class_id, title, format, kind, file_path, byte_size)
SELECT id, class_id, title, format, 'textbook', 'textbooks/' || id || '.' || format, length(data)
FROM textbooks;

DROP TABLE textbooks;
ALTER TABLE textbooks_new RENAME TO textbooks;
CREATE INDEX textbooks_class ON textbooks(class_id);

CREATE TABLE textbooks (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  format TEXT NOT NULL CHECK(format IN ('pdf','epub')),
  data BLOB NOT NULL
);
CREATE INDEX textbooks_class ON textbooks(class_id);

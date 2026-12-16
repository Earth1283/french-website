ALTER TABLE classes ADD COLUMN workspace TEXT NOT NULL DEFAULT '{}';
ALTER TABLE assignments ADD COLUMN module TEXT NOT NULL DEFAULT '';
ALTER TABLE assignments ADD COLUMN release_at TEXT;
CREATE TABLE assignment_notes (
 id INTEGER PRIMARY KEY,
 assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
 student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 author TEXT NOT NULL,
 message TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX notes_by_assignment ON assignment_notes(assignment_id, student_id);

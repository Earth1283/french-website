CREATE TABLE class_teachers (
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'co_teacher' CHECK (role IN ('owner', 'co_teacher')),
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (class_id, teacher_id)
);
CREATE INDEX idx_class_teachers_teacher ON class_teachers(teacher_id);

INSERT OR IGNORE INTO class_teachers (class_id, teacher_id, role, added_at)
SELECT id, teacher_id, 'owner', created_at FROM classes;

ALTER TABLE classes ADD COLUMN teacher_invite_code TEXT;
CREATE UNIQUE INDEX idx_classes_teacher_invite_code
  ON classes(teacher_invite_code)
  WHERE teacher_invite_code IS NOT NULL;

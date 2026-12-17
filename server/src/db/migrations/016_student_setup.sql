CREATE TABLE student_setup_codes (
  digest TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  FOREIGN KEY (student_id, class_id) REFERENCES enrollments(student_id, class_id) ON DELETE CASCADE
);
CREATE INDEX setup_student ON student_setup_codes(student_id, class_id);

CREATE TABLE teachers_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  username TEXT COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  recovery_code_hash TEXT,
  CHECK (username IS NOT NULL OR email IS NOT NULL)
);

INSERT INTO teachers_new (id, name, email, password_hash, token_version, created_at, recovery_code_hash)
SELECT id, name, email, password_hash, token_version, created_at, recovery_code_hash FROM teachers;

DROP TABLE teachers;
ALTER TABLE teachers_new RENAME TO teachers;

CREATE TABLE students_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  username TEXT COLLATE NOCASE UNIQUE,
  level TEXT CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
  password_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  recovery_code_hash TEXT,
  CHECK (username IS NOT NULL OR email IS NOT NULL)
);

INSERT INTO students_new (id, name, email, password_hash, token_version, created_at, recovery_code_hash)
SELECT id, name, email, password_hash, token_version, created_at, recovery_code_hash FROM students;

DROP TABLE students;
ALTER TABLE students_new RENAME TO students;

import { randomUUID } from 'node:crypto';
import { prepare } from '../connection.js';

export interface TeacherRow {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  password_hash: string;
  token_version: number;
  created_at: string;
  recovery_code_hash: string | null;
}

export function countTeachers(): number {
  const row = prepare('SELECT COUNT(*) AS n FROM teachers').get() as { n: number };
  return row.n;
}

export function createTeacher(
  name: string, email: string | null, passwordHash: string, recoveryCodeHash: string | null, username?: string,
): TeacherRow {
  const id = randomUUID();
  prepare('INSERT INTO teachers (id, name, email, password_hash, recovery_code_hash, username) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, name, email, passwordHash, recoveryCodeHash, username ?? null);
  return getTeacherById(id)!;
}

export function getTeacherByLogin(identifier: string): TeacherRow | undefined {
  return identifier.includes('@')
    ? prepare('SELECT * FROM teachers WHERE email = ?').get(identifier) as TeacherRow | undefined
    : prepare('SELECT * FROM teachers WHERE username = ?').get(identifier) as TeacherRow | undefined;
}

export function getTeacherById(id: string): TeacherRow | undefined {
  return prepare('SELECT * FROM teachers WHERE id = ?').get(id) as TeacherRow | undefined;
}

// Bumping token_version invalidates every outstanding login for this
// account, which is the right default whenever a password changes.
export function updateTeacherPassword(id: string, passwordHash: string): void {
  prepare('UPDATE teachers SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(
    passwordHash,
    id
  );
}

// The recovery code is single-use — resetting a password (or explicitly
// regenerating) always issues a fresh one and invalidates the old.
export function updateTeacherRecoveryCodeHash(id: string, recoveryCodeHash: string): void {
  prepare('UPDATE teachers SET recovery_code_hash = ? WHERE id = ?').run(recoveryCodeHash, id);
}

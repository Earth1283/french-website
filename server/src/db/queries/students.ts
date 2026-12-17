import { randomUUID } from 'node:crypto';
import type { StudentLevel } from '../../lib/validation.js';
import { prepare } from '../connection.js';

export interface StudentRow {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  level: StudentLevel | null;
  must_change_password: number;
  password_hash: string;
  token_version: number;
  created_at: string;
  recovery_code_hash: string | null;
}

export function createStudent(
  name: string, email: string | null, passwordHash: string, recoveryCodeHash: string | null,
  options: { username?: string; level?: StudentLevel; temporaryPassword?: boolean } = {},
): StudentRow {
  const id = randomUUID();
  prepare(`INSERT INTO students (id, name, email, password_hash, recovery_code_hash, username, level, must_change_password)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id, name, email, passwordHash, recoveryCodeHash, options.username ?? null, options.level ?? null,
    options.temporaryPassword ? 1 : 0,
  );
  return getStudentById(id)!;
}

export function getStudentByLogin(identifier: string): StudentRow | undefined {
  return identifier.includes('@')
    ? prepare('SELECT * FROM students WHERE email = ?').get(identifier) as StudentRow | undefined
    : prepare('SELECT * FROM students WHERE username = ?').get(identifier) as StudentRow | undefined;
}

export function getStudentById(id: string): StudentRow | undefined {
  return prepare('SELECT * FROM students WHERE id = ?').get(id) as StudentRow | undefined;
}

export function updateStudentPassword(
  id: string, passwordHash: string, temporaryPassword = false, expectedVersion: number | null = null,
): boolean {
  return prepare(`UPDATE students SET password_hash = ?, must_change_password = ?, token_version = token_version + 1
    WHERE id = ? AND (? IS NULL OR token_version = ?)`)
    .run(passwordHash, temporaryPassword ? 1 : 0, id, expectedVersion, expectedVersion).changes === 1;
}

export function finishTemporaryPassword(id: string, expectedVersion: number, passwordHash: string, recoveryCodeHash: string) {
  return prepare(`UPDATE students SET password_hash = ?, recovery_code_hash = ?,
    must_change_password = 0, token_version = token_version + 1
    WHERE id = ? AND token_version = ? AND must_change_password = 1`)
    .run(passwordHash, recoveryCodeHash, id, expectedVersion).changes === 1;
}

export function updateStudentRecoveryCodeHash(id: string, recoveryCodeHash: string): void {
  prepare('UPDATE students SET recovery_code_hash = ? WHERE id = ?').run(recoveryCodeHash, id);
}

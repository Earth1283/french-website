import { createHash, randomBytes } from 'node:crypto';
import { db, prepare } from '../connection.js';
import { finishTemporaryPassword, getStudentById } from './students.js';

const digest = (code: string) => createHash('sha256').update(code).digest('hex');

export function printAccounts(classId: string, ids?: string[]) {
  return db.transaction(() => {
    const expires = Date.now() + 7 * 86400000;
    prepare('DELETE FROM student_setup_codes WHERE expires <= ?').run(Date.now());
    const students = prepare(`SELECT s.id, s.name, s.username, s.email, s.level, s.token_version, s.must_change_password
      FROM students s JOIN enrollments e ON e.student_id = s.id
      WHERE e.class_id = ? ORDER BY s.name COLLATE NOCASE`).all(classId) as Array<{
        id: string; name: string; username: string | null; email: string | null; level: string | null;
        token_version: number; must_change_password: number;
      }>;
    const accounts = students.filter(s => !ids || ids.includes(s.id)).map(s => {
      const code = s.must_change_password ? randomBytes(32).toString('base64url') : null;
      if (code) {
        prepare('INSERT INTO student_setup_codes (digest, class_id, student_id, version, expires) VALUES (?, ?, ?, ?, ?)')
          .run(digest(code), classId, s.id, s.token_version, expires);
      }
      return { name: s.name, login: s.username ?? s.email, level: s.level, code };
    });
    return { accounts, expires };
  })();
}

export function pendingAccount(code: string) {
  return prepare(`SELECT s.id, s.name, s.token_version AS version, c.name AS className
    FROM student_setup_codes k JOIN students s ON s.id = k.student_id
    JOIN classes c ON c.id = k.class_id
    WHERE k.digest = ? AND k.expires > ? AND c.archived_at IS NULL
      AND s.must_change_password = 1 AND s.token_version = k.version`)
    .get(digest(code), Date.now()) as { id: string; name: string; className: string; version: number } | undefined;
}

export function redeemSetup(code: string, passwordHash: string, recoveryHash: string) {
  // Recheck after hashing. A reset, unenrollment, or concurrent redemption can invalidate every printed copy.
  return db.transaction(() => {
    const account = pendingAccount(code);
    if (!account || !finishTemporaryPassword(account.id, account.version, passwordHash, recoveryHash)) return;
    prepare('DELETE FROM student_setup_codes WHERE student_id = ?').run(account.id);
    return getStudentById(account.id);
  })();
}

import { randomUUID } from 'node:crypto';
import { db, prepare } from '../connection.js';
import { generateJoinCode } from '../../lib/joinCode.js';

export type ClassRole = 'owner' | 'co_teacher';

export interface ClassRow {
  id: string;
  teacher_id: string;
  name: string;
  join_code: string;
  teacher_invite_code: string | null;
  archived_at: string | null;
  created_at: string;
}

export interface ClassWithRoleRow extends ClassRow {
  role: ClassRole;
}

export interface ClassTeacherEntry {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  role: ClassRole;
  addedAt: string;
}

export function createClass(teacherId: string, name: string): ClassRow {
  const id = randomUUID();
  // Join codes are short and drawn from a decent-sized alphabet, so a
  // collision is rare but not impossible — retry a few times before giving up.
  for (let attempt = 0; attempt < 10; attempt++) {
    const joinCode = generateJoinCode();
    try {
      db.transaction(() => {
        prepare(
          'INSERT INTO classes (id, teacher_id, name, join_code) VALUES (?, ?, ?, ?)'
        ).run(id, teacherId, name, joinCode);
        prepare(
          "INSERT INTO class_teachers (class_id, teacher_id, role) VALUES (?, ?, 'owner')"
        ).run(id, teacherId);
      })();
      return getClassById(id)!;
    } catch (err) {
      if (attempt === 9) throw err;
    }
  }
  throw new Error('Failed to allocate a unique join code');
}

export function listClassesByTeacher(teacherId: string): ClassWithRoleRow[] {
  return prepare(
    `SELECT c.*, ct.role
     FROM classes c
     JOIN class_teachers ct ON ct.class_id = c.id
     WHERE ct.teacher_id = ?
     ORDER BY c.created_at DESC`
  ).all(teacherId) as ClassWithRoleRow[];
}

export function getClassById(id: string): ClassRow | undefined {
  return prepare('SELECT * FROM classes WHERE id = ?').get(id) as ClassRow | undefined;
}

export function getClassByJoinCode(joinCode: string): ClassRow | undefined {
  return prepare('SELECT * FROM classes WHERE join_code = ?').get(joinCode) as ClassRow | undefined;
}

export function updateClass(id: string, fields: { name?: string; archived?: boolean; workspace?: object }): ClassRow | undefined {
  if (fields.workspace) prepare('UPDATE classes SET workspace = ? WHERE id = ?').run(JSON.stringify(fields.workspace),id);
  if (fields.name !== undefined) {
    prepare('UPDATE classes SET name = ? WHERE id = ?').run(fields.name, id);
  }
  if (fields.archived !== undefined) {
    prepare('UPDATE classes SET archived_at = ? WHERE id = ?').run(
      fields.archived ? new Date().toISOString() : null,
      id
    );
  }
  return getClassById(id);
}

export function rotateJoinCode(id: string): ClassRow | undefined {
  for (let attempt = 0; attempt < 10; attempt++) {
    const joinCode = generateJoinCode();
    try {
      prepare('UPDATE classes SET join_code = ? WHERE id = ?').run(joinCode, id);
      return getClassById(id);
    } catch (err) {
      if (attempt === 9) throw err;
    }
  }
  return getClassById(id);
}

export function getTeacherClassRole(classId: string, teacherId: string): ClassRole | null {
  const row = prepare('SELECT role FROM class_teachers WHERE class_id = ? AND teacher_id = ?').get(
    classId,
    teacherId
  ) as { role: ClassRole } | undefined;
  return row?.role ?? null;
}

export function listClassTeachers(classId: string): ClassTeacherEntry[] {
  return prepare(
    `SELECT t.id, t.name, t.email, t.username, ct.role, ct.added_at AS addedAt
     FROM class_teachers ct
     JOIN teachers t ON t.id = ct.teacher_id
     WHERE ct.class_id = ?
     ORDER BY CASE WHEN ct.role = 'owner' THEN 0 ELSE 1 END, ct.added_at ASC`
  ).all(classId) as ClassTeacherEntry[];
}

export function addCoTeacher(classId: string, teacherId: string): boolean {
  const info = prepare(
    "INSERT OR IGNORE INTO class_teachers (class_id, teacher_id, role) VALUES (?, ?, 'co_teacher')"
  ).run(classId, teacherId);
  return info.changes > 0;
}

export function removeCoTeacher(classId: string, teacherId: string): boolean {
  const info = prepare(
    "DELETE FROM class_teachers WHERE class_id = ? AND teacher_id = ? AND role = 'co_teacher'"
  ).run(classId, teacherId);
  return info.changes > 0;
}

export function rotateTeacherInviteCode(id: string): ClassRow | undefined {
  for (let attempt = 0; attempt < 10; attempt++) {
    const inviteCode = generateJoinCode();
    try {
      prepare('UPDATE classes SET teacher_invite_code = ? WHERE id = ?').run(inviteCode, id);
      return getClassById(id);
    } catch (err) {
      if (attempt === 9) throw err;
    }
  }
  return getClassById(id);
}

export function revokeTeacherInviteCode(id: string): ClassRow | undefined {
  prepare('UPDATE classes SET teacher_invite_code = NULL WHERE id = ?').run(id);
  return getClassById(id);
}

export function getClassByTeacherInviteCode(inviteCode: string): ClassRow | undefined {
  return prepare('SELECT * FROM classes WHERE teacher_invite_code = ?').get(inviteCode) as ClassRow | undefined;
}

export function listClassesForStudent(studentId: string): ClassRow[] {
  return prepare(
      `SELECT c.* FROM classes c
       JOIN enrollments e ON e.class_id = c.id
       WHERE e.student_id = ?
       ORDER BY e.joined_at DESC`
    )
    .all(studentId) as ClassRow[];
}

export function isEnrolled(studentId: string, classId: string): boolean {
  const row = prepare('SELECT 1 FROM enrollments WHERE student_id = ? AND class_id = ?')
    .get(studentId, classId);
  return !!row;
}

export function enrollStudent(studentId: string, classId: string): void {
  prepare(
    'INSERT OR IGNORE INTO enrollments (student_id, class_id) VALUES (?, ?)'
  ).run(studentId, classId);
}

export function unenrollStudent(studentId: string, classId: string): void {
  prepare('DELETE FROM enrollments WHERE student_id = ? AND class_id = ?').run(studentId, classId);
  prepare(
    `DELETE FROM attempts WHERE student_id = ?
     AND assignment_id IN (SELECT id FROM assignments WHERE class_id = ?)`
  ).run(studentId, classId);
  prepare(
    `DELETE FROM flags WHERE student_id = ?
     AND assignment_id IN (SELECT id FROM assignments WHERE class_id = ?)`
  ).run(studentId, classId);
}

export interface RosterEntry {
  level: string | null;
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  joinedAt: string;
  completedAssignments: number;
  totalAssignments: number;
  averageScore: number;
  lastActiveAt: string | null;
  awaitingReview: number;
}

export function getRoster(classId: string): RosterEntry[] {
  const totalAssignments = (
    prepare('SELECT COUNT(*) AS n FROM assignments WHERE class_id = ?').get(classId) as { n: number }
  ).n;

  const students = prepare(
    `SELECT s.id, s.name, s.email, s.username, s.level, e.joined_at AS joinedAt,
            COUNT(done.id) AS completedAssignments,
            AVG(done.score) AS averageScore,
            MAX(done.completed_at) AS lastActiveAt,
            SUM(CASE WHEN done.score IS NULL AND done.submission_text IS NOT NULL THEN 1 ELSE 0 END) AS awaitingReview
     FROM enrollments e
     JOIN students s ON s.id = e.student_id
     LEFT JOIN (
       SELECT att.id, att.student_id, att.score, att.completed_at, att.submission_text
       FROM attempts att
       JOIN assignments asg ON asg.id = att.assignment_id
       WHERE asg.class_id = @classId AND att.completed_at IS NOT NULL
     ) done ON done.student_id = s.id
     WHERE e.class_id = @classId
     GROUP BY s.id
     ORDER BY s.name COLLATE NOCASE`
  ).all({ classId }) as Array<
    Omit<RosterEntry, 'totalAssignments' | 'averageScore' | 'awaitingReview'> & {
      averageScore: number | null;
      awaitingReview: number | null;
    }
  >;

  return students.map((s) => ({
    ...s,
    totalAssignments,
    averageScore: s.averageScore ?? 0,
    awaitingReview: s.awaitingReview ?? 0,
  }));
}

export interface GradebookCell {
  studentId: string;
  assignmentId: string;
  completed: boolean;
  score: number | null;
}

export function getGradebookCells(classId: string): GradebookCell[] {
  const rows = prepare(
    `SELECT att.student_id AS studentId, att.assignment_id AS assignmentId,
            CASE WHEN att.completed_at IS NOT NULL THEN 1 ELSE 0 END AS completed,
            att.score AS score
     FROM attempts att
     JOIN assignments asg ON asg.id = att.assignment_id
     JOIN enrollments e ON e.student_id = att.student_id AND e.class_id = asg.class_id
     WHERE asg.class_id = ?`
  ).all(classId) as Array<Omit<GradebookCell, 'completed'> & { completed: number }>;
  return rows.map((r) => ({ ...r, completed: !!r.completed }));
}

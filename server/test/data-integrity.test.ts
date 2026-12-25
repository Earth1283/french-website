import type Database from 'better-sqlite3';
import type { Express } from 'express';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, resetDb } from './setup.js';

let app: Express;
let db: Database.Database;

const lessonBody = {
  title: 'Greetings',
  subtitle: 'Say hello',
  body: {
    kind: 'lesson',
    vocab: [{ french: 'Bonjour', english: 'Hello', pronunciation: 'bohn-zhoor' }],
    exercises: [
      { type: 'multiple-choice', prompt: 'How do you say hello?', answer: 'Bonjour', options: ['Bonjour', 'Merci'] },
    ],
    xpReward: 10,
  },
};

async function setupClassroom() {
  const teacherReg = await request(app)
    .post('/api/auth/teacher/register')
    .send({ name: 'Ms. Curie', email: 'curie@example.com', password: 'supersecret1' });
  const teacherToken = teacherReg.body.token;

  const classRes = await request(app)
    .post('/api/teacher/classes')
    .set('Authorization', `Bearer ${teacherToken}`)
    .send({ name: 'Period 1' });
  const classId = classRes.body.class.id;
  const joinCode = classRes.body.class.join_code;

  const contentRes = await request(app)
    .post('/api/teacher/content')
    .set('Authorization', `Bearer ${teacherToken}`)
    .send(lessonBody);
  const contentId = contentRes.body.content.id;

  const assignmentRes = await request(app)
    .post(`/api/teacher/classes/${classId}/assignments`)
    .set('Authorization', `Bearer ${teacherToken}`)
    .send({ contentId });
  const assignmentId = assignmentRes.body.assignment.id;

  const studentReg = await request(app)
    .post('/api/auth/student/register')
    .send({ name: 'Alex', email: 'alex@example.com', password: 'studentpass1' });
  const studentToken = studentReg.body.token;
  await request(app).post('/api/student/enroll').set('Authorization', `Bearer ${studentToken}`).send({ joinCode });

  return { teacherToken, studentToken, classId, contentId, assignmentId };
}

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});

beforeEach(() => resetDb(db));

describe('retaking an assignment', () => {
  it('replaces the previous attempt instead of adding a second one', async () => {
    const { teacherToken, studentToken, classId, assignmentId } = await setupClassroom();

    await request(app)
      .post(`/api/student/assignments/${assignmentId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responses: [{ index: 0, answerGiven: 'Merci' }] });

    await request(app)
      .post(`/api/student/assignments/${assignmentId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responses: [{ index: 0, answerGiven: 'Bonjour' }] });

    const list = await request(app)
      .get(`/api/student/classes/${classId}/assignments`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(list.body.assignments).toHaveLength(1);
    expect(list.body.assignments[0].score).toBe(100);

    const roster = await request(app)
      .get(`/api/teacher/classes/${classId}/roster`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(roster.body.roster[0].completedAssignments).toBe(1);
    expect(roster.body.roster[0].totalAssignments).toBe(1);

    const results = await request(app)
      .get(`/api/teacher/classes/${classId}/assignments/${assignmentId}/results`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(results.body.questions[0].totalCount).toBe(1);
    expect(results.body.questions[0].correctCount).toBe(1);
  });

  it('surfaces the previous attempt to the student before they redo it', async () => {
    const { studentToken, assignmentId } = await setupClassroom();
    await request(app)
      .post(`/api/student/assignments/${assignmentId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responses: [{ index: 0, answerGiven: 'Bonjour' }] });

    const res = await request(app)
      .get(`/api/student/assignments/${assignmentId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(res.body.previousAttempt).toEqual({ score: 100, xpEarned: 10 });
  });
});

describe('deleting content', () => {
  it('is a soft delete that preserves assignment and attempt history', async () => {
    const { teacherToken, studentToken, classId, contentId, assignmentId } = await setupClassroom();

    await request(app)
      .post(`/api/student/assignments/${assignmentId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responses: [{ index: 0, answerGiven: 'Bonjour' }] });

    const del = await request(app)
      .delete(`/api/teacher/content/${contentId}`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(del.status).toBe(204);

    // Gone from the content library...
    const list = await request(app).get('/api/teacher/content').set('Authorization', `Bearer ${teacherToken}`);
    expect(list.body.content.find((c: { id: string }) => c.id === contentId)).toBeUndefined();

    // ...but the roster, assignment, and attempt history are untouched.
    const roster = await request(app)
      .get(`/api/teacher/classes/${classId}/roster`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(roster.body.roster[0].completedAssignments).toBe(1);

    const results = await request(app)
      .get(`/api/teacher/classes/${classId}/assignments/${assignmentId}/results`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(results.body.questions[0].totalCount).toBe(1);
    expect(results.body.assignment.id).toBe(assignmentId);
  });

  it('cannot be re-assigned or edited once deleted', async () => {
    const { teacherToken, contentId } = await setupClassroom();
    await request(app).delete(`/api/teacher/content/${contentId}`).set('Authorization', `Bearer ${teacherToken}`);

    const editRes = await request(app)
      .put(`/api/teacher/content/${contentId}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ title: 'Resurrected' });
    expect(editRes.status).toBe(404);
  });
});

it('preserves populated version 11 classrooms and verifies the recovery copy', async () => {
  const { studentToken, assignmentId } = await setupClassroom();
  await request(app)
    .post('/api/student/assignments/' + assignmentId + '/attempts')
    .set('Authorization', 'Bearer ' + studentToken)
    .send({ responses: [{ index: 0, answerGiven: 'Bonjour' }] });
  const { default: Database } = await import('better-sqlite3');
  const { runMigrations } = await import('../src/db/migrate.js');
  const { dirname, join } = await import('node:path');
  const { readdirSync } = await import('node:fs');
  const dir = dirname(db.name);
  const path = join(dir, 'upgrade.sqlite3');
  await db.backup(path);
  const fixture = new Database(path);
  fixture.exec(`DROP TABLE assignment_notes;
    ALTER TABLE classes DROP COLUMN workspace;
    ALTER TABLE assignments DROP COLUMN module;
    ALTER TABLE assignments DROP COLUMN release_at;
    DELETE FROM schema_migrations WHERE name='012_workspace.sql'`);
  function snapshot(database: Database.Database) {
    return [
      'teachers',
      'students',
      'classes',
      'class_teachers',
      'enrollments',
      'content_items',
      'assignments',
      'attempts',
    ].map((table) => database.prepare('SELECT * FROM ' + table).all());
  }
  const before = snapshot(fixture);
  expect(before.every((rows) => rows.length === 1)).toBe(true);
  runMigrations(fixture);
  runMigrations(fixture);
  expect(snapshot(fixture)).toMatchObject(before);
  expect(fixture.pragma('foreign_key_check')).toEqual([]);
  fixture.close();
  const backups = readdirSync(dir).filter((n) => n.startsWith('upgrade.sqlite3.before-'));
  expect(backups).toHaveLength(1);
  const backup = new Database(join(dir, backups[0]), { readonly: true });
  expect(snapshot(backup)).toEqual(before);
  backup.close();
});

it('extracts existing SQLite audio and textbook BLOBs to disk pointers during migration 017', async () => {
  const { default: Database } = await import('better-sqlite3');
  const { runMigrations } = await import('../src/db/migrate.js');
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');

  const dir = mkdtempSync(join(tmpdir(), 'mig-017-'));
  try {
    const fixture = new Database(join(dir, 'legacy.sqlite3'));
    fixture.exec(`
      CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE teachers (id TEXT PRIMARY KEY);
      CREATE TABLE classes (id TEXT PRIMARY KEY);
      CREATE TABLE content_items (id TEXT PRIMARY KEY);
      INSERT INTO teachers VALUES ('t1');
      INSERT INTO classes VALUES ('c1');
      INSERT INTO content_items VALUES ('ci1');
      CREATE TABLE content_audio (
        content_id TEXT PRIMARY KEY REFERENCES content_items(id) ON DELETE CASCADE,
        mime_type TEXT NOT NULL,
        bytes BLOB NOT NULL
      );
      CREATE TABLE textbooks (
        id TEXT PRIMARY KEY,
        class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        format TEXT NOT NULL CHECK(format IN ('pdf','epub')),
        data BLOB NOT NULL
      );
    `);
    for (let i = 1; i <= 16; i++) {
      const files = [
        '001_init.sql', '002_flags.sql', '003_attempt_unique.sql', '004_content_soft_delete.sql',
        '005_recovery_codes.sql', '006_reading_content.sql', '007_listening_writing.sql', '008_announcements.sql',
        '009_attempt_controls_and_bank.sql', '010_reading_questions_bank_link.sql', '011_class_teachers.sql',
        '012_workspace.sql', '013_content_audio.sql', '014_classroom_usernames.sql', '015_textbooks.sql',
        '016_student_setup.sql',
      ];
      fixture.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(files[i - 1]);
    }
    const audioBytes = Buffer.from('RIFF1234WAVElegacy');
    const pdfBytes = Buffer.from('%PDF-1.4\nlegacy-textbook');
    fixture.prepare('INSERT INTO content_audio VALUES (?, ?, ?)').run('ci1', 'audio/wav', audioBytes);
    fixture.prepare('INSERT INTO textbooks VALUES (?, ?, ?, ?, ?)').run('tb1', 'c1', 'Legacy Book', 'pdf', pdfBytes);

    runMigrations(fixture, dir);

    const audioRow = fixture.prepare('SELECT file_path, byte_size FROM content_audio WHERE content_id = ?').get('ci1') as { file_path: string; byte_size: number };
    expect(audioRow).toEqual({ file_path: 'audio/ci1.wav', byte_size: audioBytes.length });
    expect(readFileSync(join(dir, audioRow.file_path))).toEqual(audioBytes);

    const tbRow = fixture.prepare('SELECT file_path, byte_size, kind FROM textbooks WHERE id = ?').get('tb1') as { file_path: string; byte_size: number; kind: string };
    expect(tbRow).toEqual({ file_path: 'textbooks/tb1.pdf', byte_size: pdfBytes.length, kind: 'textbook' });
    expect(readFileSync(join(dir, tbRow.file_path))).toEqual(pdfBytes);

    expect((fixture.pragma('table_info(content_audio)') as Array<{ name: string }>).map(c => c.name)).not.toContain('bytes');
    expect((fixture.pragma('table_info(textbooks)') as Array<{ name: string }>).map(c => c.name)).not.toContain('data');
    fixture.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

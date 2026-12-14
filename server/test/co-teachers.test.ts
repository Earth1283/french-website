import type Database from 'better-sqlite3';
import type { Express } from 'express';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, resetDb } from './setup.js';

let app: Express;
let db: Database.Database;

async function registerTeacher(email: string, name = 'Teacher') {
  const res = await request(app)
    .post('/api/auth/teacher/register')
    .send({ name, email, password: 'supersecret1', signupCode: 'test-invite-code' });
  return { token: res.body.token as string, id: res.body.teacher.id as string };
}

async function registerStudent(email: string, name = 'Student') {
  const res = await request(app)
    .post('/api/auth/student/register')
    .send({ name, email, password: 'supersecret1' });
  return { token: res.body.token as string, id: res.body.student.id as string };
}

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});

beforeEach(() => resetDb(db));

describe('co-teachers', () => {
  it('adds a co-teacher by email and handles unknown, duplicate, and non-owner requests', async () => {
    const owner = await registerTeacher('owner@example.com', 'Owner');
    const co = await registerTeacher('co@example.com', 'Co');
    const other = await registerTeacher('other@example.com', 'Other');

    const clsRes = await request(app)
      .post('/api/teacher/classes')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'French 101' });
    const classId = clsRes.body.class.id as string;

    const unknown = await request(app)
      .post(`/api/teacher/classes/${classId}/teachers`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'nobody@example.com' });
    expect(unknown.status).toBe(404);

    const added = await request(app)
      .post(`/api/teacher/classes/${classId}/teachers`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'CO@example.com' });
    expect(added.status).toBe(201);
    expect(added.body.teachers).toHaveLength(2);
    expect(added.body.teachers.map((t: { role: string }) => t.role)).toEqual(['owner', 'co_teacher']);

    const dup = await request(app)
      .post(`/api/teacher/classes/${classId}/teachers`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'co@example.com' });
    expect(dup.status).toBe(409);

    const forbidden = await request(app)
      .post(`/api/teacher/classes/${classId}/teachers`)
      .set('Authorization', `Bearer ${co.token}`)
      .send({ email: 'other@example.com' });
    expect(forbidden.status).toBe(403);

    const notFound = await request(app)
      .post(`/api/teacher/classes/${classId}/teachers`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ email: 'co@example.com' });
    expect(notFound.status).toBe(404);
  });

  it('supports generating, joining with, rotating, and revoking a co-teacher invite code', async () => {
    const owner = await registerTeacher('owner@example.com');
    const co = await registerTeacher('co@example.com');
    const late = await registerTeacher('late@example.com');

    const clsRes = await request(app)
      .post('/api/teacher/classes')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'French 201' });
    const classId = clsRes.body.class.id as string;

    const gen = await request(app)
      .post(`/api/teacher/classes/${classId}/teacher-invite-code`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(gen.status).toBe(200);
    const code1 = gen.body.class.teacher_invite_code as string;
    expect(code1).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Non-owner cannot rotate or revoke
    const coGen = await request(app)
      .post(`/api/teacher/classes/${classId}/teacher-invite-code`)
      .set('Authorization', `Bearer ${co.token}`);
    expect(coGen.status).toBe(404);

    // Join case-insensitively
    const joined = await request(app)
      .post('/api/teacher/classes/join')
      .set('Authorization', `Bearer ${co.token}`)
      .send({ inviteCode: code1.toLowerCase() });
    expect(joined.status).toBe(201);
    expect(joined.body.alreadyMember).toBe(false);
    expect(joined.body.class.role).toBe('co_teacher');
    expect(joined.body.class.teacher_invite_code).toBeNull();

    // Already-member join is idempotent
    const rejoin = await request(app)
      .post('/api/teacher/classes/join')
      .set('Authorization', `Bearer ${co.token}`)
      .send({ inviteCode: code1 });
    expect(rejoin.status).toBe(200);
    expect(rejoin.body.alreadyMember).toBe(true);

    // Rotate invalidates old code
    const rotated = await request(app)
      .post(`/api/teacher/classes/${classId}/teacher-invite-code`)
      .set('Authorization', `Bearer ${owner.token}`);
    const code2 = rotated.body.class.teacher_invite_code as string;
    expect(code2).not.toBe(code1);

    const oldAttempt = await request(app)
      .post('/api/teacher/classes/join')
      .set('Authorization', `Bearer ${late.token}`)
      .send({ inviteCode: code1 });
    expect(oldAttempt.status).toBe(404);

    // Archived class rejects new co-teachers
    await request(app)
      .patch(`/api/teacher/classes/${classId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ archived: true });
    const archivedJoin = await request(app)
      .post('/api/teacher/classes/join')
      .set('Authorization', `Bearer ${late.token}`)
      .send({ inviteCode: code2 });
    expect(archivedJoin.status).toBe(403);

    // Unarchive, revoke code
    await request(app)
      .patch(`/api/teacher/classes/${classId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ archived: false });
    const revoked = await request(app)
      .delete(`/api/teacher/classes/${classId}/teacher-invite-code`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(revoked.status).toBe(200);
    expect(revoked.body.class.teacher_invite_code).toBeNull();

    const revokedJoin = await request(app)
      .post('/api/teacher/classes/join')
      .set('Authorization', `Bearer ${late.token}`)
      .send({ inviteCode: code2 });
    expect(revokedJoin.status).toBe(404);
  });

  it('enforces owner vs co-teacher permissions and shares assigned content', async () => {
    const owner = await registerTeacher('owner@example.com', 'Owner');
    const co = await registerTeacher('co@example.com', 'Co');
    const student = await registerStudent('student@example.com', 'Student');

    const clsRes = await request(app)
      .post('/api/teacher/classes')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'AP French' });
    const classId = clsRes.body.class.id as string;
    const joinCode = clsRes.body.class.join_code as string;

    await request(app)
      .post(`/api/teacher/classes/${classId}/teacher-invite-code`)
      .set('Authorization', `Bearer ${owner.token}`);

    await request(app)
      .post(`/api/teacher/classes/${classId}/teachers`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'co@example.com' });

    // Student enrolls
    await request(app)
      .post('/api/student/enroll')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ joinCode });

    // Co-teacher sees class in GET /classes without teacher_invite_code
    const coClasses = await request(app).get('/api/teacher/classes').set('Authorization', `Bearer ${co.token}`);
    expect(coClasses.status).toBe(200);
    expect(coClasses.body.classes).toHaveLength(1);
    expect(coClasses.body.classes[0].role).toBe('co_teacher');
    expect(coClasses.body.classes[0].teacher_invite_code).toBeNull();

    // Co-teacher blocked (403) from owner-only actions
    expect(
      (await request(app).patch(`/api/teacher/classes/${classId}`).set('Authorization', `Bearer ${co.token}`).send({ name: 'Hacked' }))
        .status
    ).toBe(403);
    expect(
      (await request(app).post(`/api/teacher/classes/${classId}/rotate-join-code`).set('Authorization', `Bearer ${co.token}`)).status
    ).toBe(403);
    expect(
      (await request(app).post(`/api/teacher/classes/${classId}/teacher-invite-code`).set('Authorization', `Bearer ${co.token}`)).status
    ).toBe(403);
    expect(
      (await request(app).delete(`/api/teacher/classes/${classId}/teacher-invite-code`).set('Authorization', `Bearer ${co.token}`)).status
    ).toBe(403);

    // Owner creates two content items; assigns only one
    const assignedContentRes = await request(app)
      .post('/api/teacher/content')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Shared Writing',
        subtitle: '',
        body: { kind: 'writing', level: 'b1', consigne: 'Write an essay', minWords: 50, checklist: [] },
      });
    const assignedContentId = assignedContentRes.body.content.id as string;

    const privateContentRes = await request(app)
      .post('/api/teacher/content')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Private Quiz',
        subtitle: '',
        body: {
          kind: 'quiz',
          items: [{ type: 'translation', prompt: 'Hello', answer: 'Bonjour' }],
          xpReward: 10,
        },
      });
    const privateContentId = privateContentRes.body.content.id as string;

    const assignRes = await request(app)
      .post(`/api/teacher/classes/${classId}/assignments`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ contentId: assignedContentId, maxAttempts: 1 });
    expect(assignRes.status).toBe(201);
    const assignmentId = assignRes.body.assignment.id as string;

    // Co-teacher can teach: roster, gradebook, attention, announcements, assignments, review, flags, retake, duplicate
    expect((await request(app).get(`/api/teacher/classes/${classId}/roster`).set('Authorization', `Bearer ${co.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/teacher/classes/${classId}/gradebook`).set('Authorization', `Bearer ${co.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/teacher/classes/${classId}/attention`).set('Authorization', `Bearer ${co.token}`)).status).toBe(200);

    const annRes = await request(app)
      .post(`/api/teacher/classes/${classId}/announcements`)
      .set('Authorization', `Bearer ${co.token}`)
      .send({ title: 'Bienvenue', body: 'Hello class', pinned: true });
    expect(annRes.status).toBe(201);

    // Student submits writing & flags a question
    const submitRes = await request(app)
      .post(`/api/student/assignments/${assignmentId}/attempts`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ responses: [], text: 'Voici mon essai en français avec beaucoup de mots.' });
    expect(submitRes.status).toBe(201);
    const attemptId = submitRes.body.attempt.id as string;

    const reviewRes = await request(app)
      .post(`/api/teacher/attempts/${attemptId}/review`)
      .set('Authorization', `Bearer ${co.token}`)
      .send({ bands: { task: 2, coherence: 2, sociolinguistic: 2, lexicon: 2, morphosyntax: 2 }, feedback: 'Bien!' });
    expect(reviewRes.status).toBe(200);

    const retakeRes = await request(app)
      .post(`/api/teacher/assignments/${assignmentId}/students/${student.id}/retake`)
      .set('Authorization', `Bearer ${co.token}`);
    expect(retakeRes.status).toBe(200);

    // Shared content access
    const coLib = await request(app).get('/api/teacher/content').set('Authorization', `Bearer ${co.token}`);
    expect(coLib.body.content.map((c: { id: string }) => c.id)).toEqual([assignedContentId]);

    expect((await request(app).get(`/api/teacher/content/${assignedContentId}`).set('Authorization', `Bearer ${co.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/teacher/content/${privateContentId}`).set('Authorization', `Bearer ${co.token}`)).status).toBe(404);

    const coEdit = await request(app)
      .put(`/api/teacher/content/${assignedContentId}`)
      .set('Authorization', `Bearer ${co.token}`)
      .send({ title: 'Shared Writing Edited' });
    expect(coEdit.status).toBe(200);
    expect(coEdit.body.content.title).toBe('Shared Writing Edited');

    const coDupContent = await request(app)
      .post(`/api/teacher/content/${assignedContentId}/duplicate`)
      .set('Authorization', `Bearer ${co.token}`)
      .send({});
    expect(coDupContent.status).toBe(201);

    // Co-teacher cannot delete owner's content
    expect((await request(app).delete(`/api/teacher/content/${assignedContentId}`).set('Authorization', `Bearer ${co.token}`)).status).toBe(404);

    // Co-teacher can duplicate the class (becomes owner of the copy)
    const dupCls = await request(app)
      .post(`/api/teacher/classes/${classId}/duplicate`)
      .set('Authorization', `Bearer ${co.token}`)
      .send({ name: 'My Copy', copyAssignments: true, copyAnnouncements: true });
    expect(dupCls.status).toBe(201);
  });

  it('supports removing a co-teacher and leaving a class, and revokes access afterwards', async () => {
    const owner = await registerTeacher('owner@example.com');
    const co1 = await registerTeacher('co1@example.com');
    const co2 = await registerTeacher('co2@example.com');

    const clsRes = await request(app)
      .post('/api/teacher/classes')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'French 301' });
    const classId = clsRes.body.class.id as string;

    const contentRes = await request(app)
      .post('/api/teacher/content')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Assigned Lesson',
        subtitle: '',
        body: {
          kind: 'quiz',
          items: [{ type: 'translation', prompt: 'Cat', answer: 'Chat' }],
          xpReward: 10,
        },
      });
    const contentId = contentRes.body.content.id as string;

    await request(app)
      .post(`/api/teacher/classes/${classId}/assignments`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ contentId });

    await request(app)
      .post(`/api/teacher/classes/${classId}/teachers`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'co1@example.com' });
    await request(app)
      .post(`/api/teacher/classes/${classId}/teachers`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'co2@example.com' });

    // Owner cannot remove self or leave
    expect(
      (await request(app).delete(`/api/teacher/classes/${classId}/teachers/${owner.id}`).set('Authorization', `Bearer ${owner.token}`)).status
    ).toBe(400);
    expect(
      (await request(app).post(`/api/teacher/classes/${classId}/leave`).set('Authorization', `Bearer ${owner.token}`)).status
    ).toBe(400);

    // Owner removes co1
    const removeRes = await request(app)
      .delete(`/api/teacher/classes/${classId}/teachers/${co1.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(removeRes.status).toBe(204);

    expect((await request(app).get(`/api/teacher/classes/${classId}/roster`).set('Authorization', `Bearer ${co1.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/teacher/content/${contentId}`).set('Authorization', `Bearer ${co1.token}`)).status).toBe(404);

    // co2 leaves on their own
    const leaveRes = await request(app)
      .post(`/api/teacher/classes/${classId}/leave`)
      .set('Authorization', `Bearer ${co2.token}`);
    expect(leaveRes.status).toBe(204);

    expect((await request(app).get(`/api/teacher/classes/${classId}/roster`).set('Authorization', `Bearer ${co2.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/teacher/content/${contentId}`).set('Authorization', `Bearer ${co2.token}`)).status).toBe(404);
  });
});

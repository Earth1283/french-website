import type { Express } from 'express';
import request from 'supertest';
import { beforeAll, expect, it } from 'vitest';
import { createTestApp } from './setup.js';

let app: Express;

beforeAll(async () => {
  ({ app } = await createTestApp());
});

it('enrolls email-free accounts, gates temporary access, and serves recordings only to the assigned class', async () => {
  const api = request(app);
  const teacher = await api.post('/api/auth/teacher/register')
    .send({ username: 'madame-curie', name: 'Marie Curie', password: 'teacher-pass' }).expect(201);
  expect(teacher.body.teacher).toMatchObject({ username: 'madame-curie', email: null });
  const teacherAuth = { Authorization: 'Bearer ' + teacher.body.token };
  const loggedIn = await api.post('/api/auth/teacher/login')
    .send({ identifier: 'MADAME-CURIE', password: 'teacher-pass' }).expect(200);
  expect(loggedIn.body.teacher.id).toBe(teacher.body.teacher.id);
  const created = await api.post('/api/teacher/classes').set(teacherAuth).send({ name: 'French' }).expect(201);
  const classPath = '/api/teacher/classes/' + created.body.class.id;

  const batch = await api.post(classPath + '/students/batch').set(teacherAuth).send({
    students: [{ name: 'Léa Petit', level: 'A2' }, { name: 'Léa Petit', level: 'C1' }],
  }).expect(201);
  expect(batch.headers['cache-control']).toBe('no-store');
  const [first, second] = batch.body.students;
  expect(first.username).not.toBe(second.username);
  expect(first.password).not.toBe(second.password);
  const roster = await api.get(classPath + '/roster').set(teacherAuth).expect(200);
  expect(roster.body.roster).toEqual(expect.arrayContaining([
    expect.objectContaining({ username: first.username, level: 'A2', email: null }),
    expect.objectContaining({ username: second.username, level: 'C1', email: null }),
  ]));
  const pending = await api.post('/api/auth/student/login')
    .send({ identifier: first.username, password: first.password }).expect(200);
  expect(pending.body).toEqual({ requiresPasswordChange: true });
  const permanent = await api.post('/api/auth/student/set-permanent-password').send({
    identifier: first.username, currentPassword: first.password, newPassword: 'permanent-pass',
  }).expect(200);
  expect(permanent.body.recoveryCode).toBeTruthy();
  await api.post('/api/auth/student/login').send({ identifier: first.username, password: first.password }).expect(401);
  const studentAuth = { Authorization: 'Bearer ' + permanent.body.token };
  await api.get('/api/student/classes').set(studentAuth).expect(200);
  const outside = await api.post('/api/auth/student/register').send({
    username: 'outside-student', name: 'Another Student', password: 'another-pass',
  }).expect(201);

  const audio = Buffer.from('RIFF1234WAVEdata');
  const listening = {
    title: 'Un enregistrement', body: {
      kind: 'listening', script: [], audio: { name: 'recording.wav' },
      questions: [{ type: 'short', prompt: 'Quel mot ?', answer: 'Bonjour' }],
    },
  };
  await api.post('/api/teacher/content').set(teacherAuth).send(listening).expect(400);
  await api.post('/api/teacher/content').set(teacherAuth).field('content', JSON.stringify(listening))
    .attach('audio', Buffer.from('not audio'), 'recording.wav').expect(400);
  const content = await api.post('/api/teacher/content').set(teacherAuth).field('content', JSON.stringify(listening))
    .attach('audio', audio, 'recording.wav').expect(201);
  const contentId = content.body.content.id;
  const assignment = await api.post(classPath + '/assignments').set(teacherAuth).send({ contentId }).expect(201);
  const assignmentPath = '/api/student/assignments/' + assignment.body.assignment.id;
  const detail = await api.get(assignmentPath).set(studentAuth).expect(200);
  expect(detail.body.content.body.audio).toEqual({ name: 'recording.wav', allowSeeking: false });
  await api.get(assignmentPath + '/audio').expect(401);
  await api.get(assignmentPath + '/audio').set('Authorization', 'Bearer ' + outside.body.token).expect(404);
  const media = await api.get(assignmentPath + '/audio').set(studentAuth).expect('Content-Type', /audio\/wav/).expect(200);
  expect(media.headers['content-length']).toBe(String(audio.length));
  expect(media.headers['cache-control']).toBe('private, no-store');

  await api.put('/api/teacher/content/' + contentId).set(teacherAuth)
    .send({ body: { ...listening.body, audio: { name: 'recording.wav', allowSeeking: true } } }).expect(200);
  const enabled = await api.get(assignmentPath).set(studentAuth).expect(200);
  expect(enabled.body.content.body.audio.allowSeeking).toBe(true);

  await api.patch('/api/teacher/assignments/' + assignment.body.assignment.id).set(teacherAuth)
    .send({ releaseAt: '2099-01-01T00:00:00.000Z' }).expect(200);
  await api.get(assignmentPath + '/audio').set(studentAuth).expect(404);
});
